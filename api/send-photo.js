/**
 * AvidXchange Conference Photo Booth — Email delivery
 *
 * POST JSON: { email, name, filename, mimeType, imageBase64 }
 *
 * Env (preferred — wyzer):
 *   WYZER_APP_PASSWORD, WYZER_GMAIL_USER
 * Env (fallback):
 *   GOOGLE_APP_PASSWORD, GMAIL_USER
 *   FROM_NAME   default: "AvidXchange Conference"
 */

const nodemailer = require("nodemailer");

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

async function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", c => {
      raw += c;
      if (raw.length > 12 * 1024 * 1024) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || "");
const esc = s => String(s || "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") { res.statusCode = 405; return res.end("Method not allowed"); }

  let body;
  try { body = await readJson(req); }
  catch (e) { res.statusCode = 400; return res.end("Invalid JSON: " + e.message); }

  const { email, name, filename, mimeType, imageBase64 } = body || {};
  if (!isEmail(email)) { res.statusCode = 400; return res.end("Invalid email"); }
  if (!imageBase64) { res.statusCode = 400; return res.end("Missing imageBase64"); }

  const pass = process.env.WYZER_APP_PASSWORD || process.env.GOOGLE_APP_PASSWORD;
  if (!pass) {
    res.statusCode = 500;
    return res.end("App password not configured (WYZER_APP_PASSWORD)");
  }

  const user = process.env.WYZER_GMAIL_USER
    || process.env.GMAIL_USER
    || "wyzer@powerwyze.com";
  const fromName = process.env.FROM_NAME || "AvidXchange Conference";
  const greet = name ? esc(String(name).split(" ")[0]) : "there";

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });

  const safeFilename = String(filename || "avidxchange-portrait.png")
    .replace(/[^a-z0-9@._-]/gi, "_")
    .slice(0, 200);

  const html = `<!doctype html><html><body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#04101F;color:#FFFFFF">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#04101F;padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;background:linear-gradient(180deg,#0B2A4E 0%,#082C54 100%);border:1px solid rgba(28,132,252,0.35);border-radius:20px;overflow:hidden;color:#FFFFFF">
          <tr><td style="padding:28px 32px 18px;text-align:center;border-bottom:1px solid rgba(255,255,255,0.10)">
            <div style="font-size:11px;letter-spacing:0.28em;color:#1C84FC;font-weight:700;text-transform:uppercase">AvidXchange Conference</div>
            <div style="font-size:26px;font-weight:700;color:#FFFFFF;margin-top:8px;line-height:1.15">Your AI portrait is attached</div>
            <div style="margin-top:8px;font-size:12px;letter-spacing:0.16em;color:#9BB6D4;text-transform:uppercase">AI-Powered AP · Booth activation</div>
          </td></tr>
          <tr><td style="padding:26px 32px 8px;text-align:center">
            <p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#D5E4F5">
              Hi ${greet} — thanks for stopping by the AvidXchange booth. Your conference portrait is attached.
            </p>
          </td></tr>
          <tr><td style="padding:8px 32px 24px;text-align:center">
            <div style="background:rgba(28,132,252,0.12);border:1px solid rgba(28,132,252,0.4);border-radius:14px;padding:18px 20px">
              <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#1C84FC;font-weight:700;margin-bottom:8px">Pay smarter. Move faster.</div>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#FFFFFF">
                AI-powered accounts payable that takes care of the routine — so finance teams can focus on the work that matters.
              </p>
              <a href="https://www.avidxchange.com/" style="display:inline-block;margin-top:14px;background:#1C84FC;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:0.06em;padding:12px 22px;border-radius:999px">Explore AvidXchange →</a>
            </div>
          </td></tr>
          <tr><td style="padding:18px 32px 26px;border-top:1px solid rgba(255,255,255,0.10);text-align:center;font-size:11px;color:#9BB6D4;line-height:1.6">
            AvidXchange Conference · Painted by <strong style="color:#FFFFFF">PowerWyze</strong><br/>
            <span style="color:#6A86A6;font-size:10px">You're receiving this because you created a portrait at the AvidXchange booth.</span>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`;

  const text = [
    `Hi ${name || "there"},`,
    "",
    "Thanks for stopping by the AvidXchange booth. Your conference portrait is attached.",
    "",
    "Pay smarter. Move faster. — https://www.avidxchange.com/",
    "",
    "AvidXchange Conference · Painted by PowerWyze",
  ].join("\n");

  try {
    await transporter.sendMail({
      from: `"${fromName}" <${user}>`,
      to: email,
      subject: "Your AvidXchange Conference portrait",
      text,
      html,
      attachments: [{
        filename: safeFilename,
        content: Buffer.from(imageBase64, "base64"),
        contentType: mimeType || "image/png",
      }],
    });
  } catch (e) {
    console.error("smtp error", e);
    res.statusCode = 502;
    return res.end("SMTP error: " + e.message);
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify({ ok: true }));
};
