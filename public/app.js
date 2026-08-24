/* AvidXchange Conference · portrait kiosk (1080×1920) */
(function () {
  "use strict";

  const EVENT_NAME = "AvidXchange Conference";
  const LOGO_URL = "/assets/avidxchange-logo-white.png";

  const $ = (sel, root) => (root || document).querySelector(sel);

  const attractOverlay = $("#attractOverlay");
  const heroStart = $("#heroStart");
  const boothCam = $("#boothCam");
  const boothPreview = $("#boothPreview");
  const boothCanvas = $("#boothCanvas");
  const boothCountdown = $("#boothCountdown");
  const boothFlash = $("#boothFlash");
  const boothCapture = $("#boothCapture");
  const boothRetake = $("#boothRetake");
  const boothContinue = $("#boothContinue");
  const boothControls = $("#boothControls");
  const boothErr = $("#boothErr");
  const boothQueue = $("#boothQueue");
  const boothWaitCopy = $("#boothWaitCopy");
  const boothHud = $("#boothHud");

  const leadModal = $("#leadModal");
  const leadName = $("#leadName");
  const leadEmail = $("#leadEmail");
  const leadCompany = $("#leadCompany");
  const leadTitle = $("#leadTitle");
  const leadPhone = $("#leadPhone");
  const leadConsent = $("#leadConsent");
  const leadModalErr = $("#leadModalErr");
  const leadModalOk = $("#leadModalOk");
  const leadModalCancel = $("#leadModalCancel");

  const resModal = $("#resModal");
  const resModalImg = $("#resModalImg");
  const resModalQr = $("#resModalQr");
  const resModalStatus = $("#resModalStatus");
  const resModalEmailBtn = $("#resModalEmailBtn");
  const resModalDone = $("#resModalDone");
  const resModalTimer = $("#resModalTimer");
  const toaster = $("#toaster");

  let stream = null;
  let capturedBlob = null;
  let lastResultBlob = null;
  let lastClaimUrl = "";
  let lastLead = null;
  let activeJobs = 0;
  let resModalTimerId = null;
  let countdownTickId = null;

  const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((s || "").trim());

  function showError(msg) { boothErr.textContent = msg || ""; }

  function toast(html, ms) {
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = html;
    toaster.appendChild(el);
    requestAnimationFrame(() => el.classList.add("is-in"));
    setTimeout(() => {
      el.classList.remove("is-in");
      setTimeout(() => el.remove(), 260);
    }, ms || 5000);
  }

  function updateQueueIndicator() {
    if (activeJobs > 0) {
      boothQueue.textContent = `${activeJobs} portrait${activeJobs === 1 ? "" : "s"} painting — next guest can step up`;
      boothQueue.classList.add("is-active");
    } else {
      boothQueue.classList.remove("is-active");
      boothQueue.textContent = "";
    }
  }

  async function startCamera() {
    showError("");
    if (stream) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1080 },
          height: { ideal: 1920 },
          aspectRatio: { ideal: 9 / 16 },
        },
        audio: false,
      });
      boothCam.srcObject = stream;
      boothCam.hidden = false;
    } catch (e) {
      console.error("camera error", e);
      showError("Camera access blocked. Enable camera permissions for this kiosk.");
    }
  }

  function stopCamera() {
    if (!stream) return;
    try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    stream = null;
    boothCam.srcObject = null;
  }

  function hideCountdown() {
    if (countdownTickId !== null) {
      clearInterval(countdownTickId);
      countdownTickId = null;
    }
    boothCountdown.hidden = true;
    boothCountdown.textContent = "";
  }

  function runCountdown(seconds) {
    return new Promise(resolve => {
      hideCountdown();
      let n = seconds;
      boothCountdown.hidden = false;
      boothCountdown.textContent = String(n);
      countdownTickId = setInterval(() => {
        n -= 1;
        if (n <= 0) { hideCountdown(); resolve(); }
        else boothCountdown.textContent = String(n);
      }, 1000);
    });
  }

  function flash() {
    boothFlash.classList.add("is-flash");
    setTimeout(() => boothFlash.classList.remove("is-flash"), 200);
  }

  async function captureFrame() {
    const v = boothCam;
    if (!v.videoWidth || !v.videoHeight) throw new Error("Camera not ready");
    const srcW = v.videoWidth, srcH = v.videoHeight;
    const targetAspect = 9 / 16;
    let cropW, cropH;
    if (srcW / srcH > targetAspect) {
      cropH = srcH;
      cropW = Math.round(srcH * targetAspect);
    } else {
      cropW = srcW;
      cropH = Math.round(srcW / targetAspect);
    }
    const sx = Math.round((srcW - cropW) / 2);
    const sy = Math.round((srcH - cropH) / 2);
    const outW = Math.min(1080, cropW);
    const outH = Math.round(outW * 16 / 9);
    boothCanvas.width = outW;
    boothCanvas.height = outH;
    const ctx = boothCanvas.getContext("2d");
    ctx.save();
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, sx, sy, cropW, cropH, 0, 0, outW, outH);
    ctx.restore();
    const blob = await new Promise(res => boothCanvas.toBlob(res, "image/jpeg", 0.92));
    if (!blob) throw new Error("Could not encode frame");
    return blob;
  }

  function resetCaptureUi() {
    if (boothPreview.src) URL.revokeObjectURL(boothPreview.src);
    boothPreview.src = "";
    boothPreview.hidden = true;
    boothCam.hidden = false;
    capturedBlob = null;
    boothCapture.hidden = false;
    boothRetake.hidden = true;
    boothContinue.hidden = true;
  }

  function enterBooth() {
    attractOverlay.hidden = true;
    boothControls.hidden = false;
    boothHud.style.opacity = "1";
    resetCaptureUi();
    startCamera();
  }

  function showAttract() {
    hideCountdown();
    boothWaitCopy.hidden = true;
    attractOverlay.hidden = false;
    boothControls.hidden = true;
    resetCaptureUi();
  }

  async function doCapture() {
    showError("");
    boothCapture.disabled = true;
    try {
      await runCountdown(5);
      flash();
      capturedBlob = await captureFrame();
      const url = URL.createObjectURL(capturedBlob);
      boothPreview.src = url;
      boothPreview.hidden = false;
      boothCam.hidden = true;
      boothCapture.hidden = true;
      boothRetake.hidden = false;
      boothContinue.hidden = false;
    } catch (e) {
      console.error("capture error", e);
      showError("Capture failed — please try again.");
    } finally {
      hideCountdown();
      boothCapture.disabled = false;
    }
  }

  function openLeadModal() {
    leadModalErr.textContent = "";
    leadModalOk.disabled = false;
    leadModalOk.textContent = "Paint my portrait";
    leadModal.classList.add("is-open");
    leadModal.setAttribute("aria-hidden", "false");
    setTimeout(() => { try { leadName.focus(); } catch (_) {} }, 80);
  }

  function closeLeadModal() {
    leadModal.classList.remove("is-open");
    leadModal.setAttribute("aria-hidden", "true");
    if (window.OSK && typeof window.OSK.close === "function") {
      try { window.OSK.close(); } catch (_) {}
    }
  }

  function qrSrc(data) {
    return "https://api.qrserver.com/v1/create-qr-code/?size=280x280&ecc=M&margin=8&data=" + encodeURIComponent(data);
  }

  function openResultModal(imageUrl, claimUrl) {
    resModalImg.src = imageUrl;
    lastClaimUrl = claimUrl || imageUrl;
    resModalQr.src = qrSrc(lastClaimUrl);
    resModal.classList.add("is-open");
    resModal.setAttribute("aria-hidden", "false");
    let remaining = 40;
    resModalTimer.textContent = String(remaining);
    clearInterval(resModalTimerId);
    resModalTimerId = setInterval(() => {
      remaining -= 1;
      resModalTimer.textContent = String(Math.max(0, remaining));
      if (remaining <= 0) closeResultModal();
    }, 1000);
  }

  function closeResultModal() {
    resModal.classList.remove("is-open");
    resModal.setAttribute("aria-hidden", "true");
    clearInterval(resModalTimerId);
    resModalTimerId = null;
    if (resModalImg.src && resModalImg.src.startsWith("blob:")) {
      URL.revokeObjectURL(resModalImg.src);
    }
    resModalImg.src = "";
    lastResultBlob = null;
    showAttract();
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || "");
        const comma = s.indexOf(",");
        resolve(comma >= 0 ? s.slice(comma + 1) : s);
      };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  async function stampBranding(blob) {
    try {
      const img = await loadImageFromBlob(blob);
      const logo = await loadImage(LOGO_URL).catch(() => null);
      const W = img.naturalWidth || img.width;
      const H = img.naturalHeight || img.height;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, W, H);

      const pad = Math.round(H * 0.018);
      const barH = Math.round(H * 0.07);
      ctx.fillStyle = "rgba(4, 16, 31, 0.72)";
      ctx.fillRect(0, H - barH, W, barH);

      if (logo) {
        const logoH = Math.round(barH * 0.48);
        const logoW = Math.round(logoH * (logo.width / Math.max(1, logo.height)));
        ctx.drawImage(logo, pad, H - barH + Math.round((barH - logoH) / 2), logoW, logoH);
      }

      ctx.font = `600 ${Math.round(H * 0.016)}px Manrope, Arial, sans-serif`;
      ctx.fillStyle = "#9BB6D4";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(EVENT_NAME, W - pad, H - barH / 2);

      const stamped = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      return stamped || blob;
    } catch (e) {
      console.error("stampBranding", e);
      return blob;
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  async function sendPortraitEmail(lead, imageBlob) {
    const b64 = await blobToBase64(imageBlob);
    const sendRes = await fetch("/api/send-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: lead.email,
        name: lead.name,
        filename: "avidxchange-portrait.png",
        mimeType: "image/png",
        imageBase64: b64,
      }),
    });
    if (sendRes.ok) return { ok: true };
    const errText = await sendRes.text().catch(() => "");
    return { ok: false, error: errText || `Server returned ${sendRes.status}` };
  }

  async function saveLead(lead, extra) {
    try {
      await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...lead, ...extra }),
      });
    } catch (e) {
      console.error("lead save", e);
    }
  }

  async function runGenerationJob(blob, lead) {
    activeJobs += 1;
    updateQueueIndicator();
    boothWaitCopy.hidden = false;
    try {
      const fd = new FormData();
      fd.append("image", blob, "capture.jpg");
      fd.append("email", lead.email || "");

      const res = await fetch("/api/banana", { method: "POST", body: fd });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Painter error (${res.status})`);
      }
      const photoUrl = res.headers.get("X-Photo-Url") || "";
      const photoId = res.headers.get("X-Photo-Id") || "";
      const imageBuf = await res.arrayBuffer();
      const rawBlob = new Blob([imageBuf], { type: "image/png" });
      const imageBlob = await stampBranding(rawBlob);
      const imageUrl = URL.createObjectURL(imageBlob);
      lastResultBlob = imageBlob;

      const claimUrl = photoUrl
        ? `${location.origin}/claim?u=${encodeURIComponent(photoUrl)}&id=${encodeURIComponent(photoId)}`
        : imageUrl;

      await saveLead(lead, { photoUrl, photoId, consent: true });
      const mailed = await sendPortraitEmail(lead, imageBlob);
      resModalStatus.hidden = false;
      resModalStatus.textContent = mailed.ok
        ? `Sent to ${lead.email}`
        : "Portrait ready — email could not send, use the QR.";

      openResultModal(imageUrl, photoUrl || claimUrl);
      toast("Portrait ready — scan the QR or check email.", 5500);
    } catch (e) {
      console.error("generation error", e);
      toast(`Painter error: ${escapeHtml(String(e.message || e))}`, 7000);
      showError(String(e.message || e));
      enterBooth();
    } finally {
      activeJobs -= 1;
      if (activeJobs < 0) activeJobs = 0;
      updateQueueIndicator();
      if (activeJobs === 0) boothWaitCopy.hidden = true;
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function readLead() {
    return {
      name: (leadName.value || "").trim(),
      email: (leadEmail.value || "").trim(),
      company: (leadCompany.value || "").trim(),
      title: (leadTitle.value || "").trim(),
      phone: (leadPhone.value || "").trim(),
      consent: !!leadConsent.checked,
    };
  }

  heroStart.addEventListener("click", enterBooth);
  boothCapture.addEventListener("click", doCapture);
  boothRetake.addEventListener("click", () => {
    hideCountdown();
    resetCaptureUi();
    showError("");
  });
  boothContinue.addEventListener("click", () => {
    if (!capturedBlob) { showError("Please take a photo first."); return; }
    openLeadModal();
  });

  leadModalCancel.addEventListener("click", closeLeadModal);
  leadModalOk.addEventListener("click", async () => {
    const lead = readLead();
    if (!lead.name) { leadModalErr.textContent = "Please enter your name."; return; }
    if (!isEmail(lead.email)) { leadModalErr.textContent = "Please enter a valid work email."; return; }
    if (!lead.company) { leadModalErr.textContent = "Please enter your company."; return; }
    if (!lead.consent) { leadModalErr.textContent = "Please confirm the one-time email consent."; return; }
    if (!capturedBlob) { leadModalErr.textContent = "Photo missing — retake from the booth."; return; }

    lastLead = lead;
    const blob = capturedBlob;
    capturedBlob = null;
    closeLeadModal();
    resetCaptureUi();
    boothControls.hidden = true;
    runGenerationJob(blob, lead);
  });

  resModalDone.addEventListener("click", closeResultModal);
  resModalEmailBtn.addEventListener("click", async () => {
    if (!lastResultBlob || !lastLead) {
      toast("Portrait not ready to resend.", 4000);
      return;
    }
    resModalEmailBtn.disabled = true;
    try {
      const mailed = await sendPortraitEmail(lastLead, lastResultBlob);
      resModalStatus.hidden = false;
      resModalStatus.textContent = mailed.ok ? `Resent to ${lastLead.email}` : (mailed.error || "Resend failed");
    } finally {
      resModalEmailBtn.disabled = false;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopCamera();
    else if (attractOverlay.hidden) startCamera();
  });

  if (window.OSK && typeof window.OSK.attach === "function") {
    try {
      window.OSK.attach({
        targets: ["#leadName", "#leadEmail", "#leadCompany", "#leadTitle", "#leadPhone"],
      });
    } catch (e) {
      console.warn("osk init", e);
    }
  }

  startCamera();
})();
