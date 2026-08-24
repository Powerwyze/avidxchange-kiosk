/**
 * AvidXchange Conference Photo Booth — AI portrait restyle
 *
 * POST multipart/form-data: `image` (jpeg) + optional `email`
 * Tries OpenAI Image Edit first, then Gemini image generation.
 * Optionally uploads the result to Supabase Storage for QR delivery.
 *
 * Env:
 *   OPENAI_API_KEY, OPENAI_IMAGE_MODEL, OPENAI_IMAGE_SIZE, OPENAI_IMAGE_QUALITY
 *   GEMINI_API_KEY
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_BUCKET
 */

const formidableModule = require("formidable");
const formidable = formidableModule.default || formidableModule;
const fs = require("node:fs");
const crypto = require("node:crypto");

const OPENAI_URL = "https://api.openai.com/v1/images/edits";
const GEMINI_MODEL = "gemini-2.5-flash-image";

const PROMPT = [
  "Create a premium vertical 9:16 editorial portrait of the person from the supplied selfie, restyled as a confident finance professional at a generic AvidXchange conference booth activation.",
  "IDENTITY LOCK (CRITICAL): preserve the subject's face shape, hair color and style, skin tone, ethnicity, age, gender presentation, and distinctive features so friends would recognize them immediately. Do not beautify into a generic model. Do not change identity.",
  "Wardrobe: tailored, brand-safe business attire in navy, charcoal, white, or soft steel — blazer or blouse, no logos other than implied professionalism. Never sexualize. Exactly one person, one head, two arms, two hands with five fingers each.",
  "Setting: a modern glass convention-center interior at an AvidXchange conference. Deep navy architecture (#082C54) with bright AvidXchange cobalt lighting (#1C84FC). Soft bokeh of a booth hall, cool LED edge lighting, a subtle luminous exchanging-X geometric light motif in the background (abstract chevron/X made of light, NOT a readable logo, NOT letters, NOT a website URL).",
  "Mood: approachable fintech, efficient, confident, AI-powered accounts payable energy — pay smarter, move faster — without any on-image slogans.",
  "Style: cohesive cinematic editorial illustration with painterly light, crisp focus on the face, slight filmic grain. The entire image must be one consistent illustrated treatment — no photographic head on an illustrated body.",
  "Composition: portrait 9:16, subject from mid-chest up, looking toward camera with a genuine professional smile. Leave a little clean space at the bottom for a later overlay. NO TEXT, NO watermarks, NO logos, NO dates, NO venue names, NO invented conference titles in the artwork.",
  "Do not invent a specific event name, city, or date. This is a generic AvidXchange conference portrait.",
].join(" ");

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

async function generateOpenAI(fileBuf, mime) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-1";
  const size = process.env.OPENAI_IMAGE_SIZE || "1024x1536";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "high";

  const fd = new FormData();
  fd.append("model", model);
  fd.append("prompt", PROMPT);
  fd.append("size", size);
  fd.append("quality", quality);
  fd.append("n", "1");
  fd.append("image", new Blob([fileBuf], { type: mime || "image/jpeg" }), "input.jpg");

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 280000);
  let upstream;
  try {
    upstream = await fetch(OPENAI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(t);
  }

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => "");
    const err = new Error(`OpenAI HTTP ${upstream.status}: ${errText.slice(0, 400)}`);
    err.status = upstream.status;
    throw err;
  }

  const data = await upstream.json();
  const item = data?.data?.[0];
  if (item?.b64_json) return Buffer.from(item.b64_json, "base64");
  if (item?.url) {
    const r = await fetch(item.url);
    return Buffer.from(await r.arrayBuffer());
  }
  throw new Error("No image in OpenAI response");
}

async function generateGemini(fileBuf, mime) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{
      parts: [
        { text: PROMPT },
        { inlineData: { mimeType: mime || "image/jpeg", data: fileBuf.toString("base64") } },
      ],
    }],
    generationConfig: {
      responseModalities: ["IMAGE"],
    },
  };

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 120000);
  let upstream;
  try {
    upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(t);
  }

  if (!upstream.ok) {
    const errText = await upstream.text().catch(() => "");
    const err = new Error(`Gemini HTTP ${upstream.status}: ${errText.slice(0, 400)}`);
    err.status = upstream.status;
    throw err;
  }

  const data = await upstream.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const b64 = part.inlineData?.data || part.inline_data?.data;
    if (b64) return Buffer.from(b64, "base64");
  }
  throw new Error("Gemini returned no image");
}

async function uploadSupabase(pngBuf) {
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseKey = process.env.SUPABASE_ANON_KEY;
  const bucket = process.env.SUPABASE_BUCKET || "kiosk-photos";
  if (!supabaseUrl || !supabaseKey) return null;

  const id = crypto.randomUUID();
  const filename = `avidxchange/${id}.png`;
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${filename}`;

  const up = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${supabaseKey}`,
      apikey: supabaseKey,
      "Content-Type": "image/png",
      "x-upsert": "true",
    },
    body: pngBuf,
  });
  if (!up.ok) {
    const t = await up.text().catch(() => "");
    console.error("supabase upload failed", up.status, t.slice(0, 400));
    return null;
  }

  const publicUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${filename}`;

  // Best-effort row insert; ignore if the table does not exist yet.
  try {
    await fetch(`${supabaseUrl}/rest/v1/kiosk_photos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${supabaseKey}`,
        apikey: supabaseKey,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        id,
        storage_path: filename,
        public_url: publicUrl,
        source: "avidxchange-kiosk",
      }),
    });
  } catch (e) {
    console.error("supabase insert skipped", e.message);
  }

  return { photo_id: id, public_url: publicUrl };
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") { res.statusCode = 405; return res.end("Method not allowed"); }

  if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) {
    res.statusCode = 500;
    return res.end("No image provider configured (OPENAI_API_KEY or GEMINI_API_KEY)");
  }

  let imagePath = null;
  let mime = "image/jpeg";
  try {
    const form = formidable({ multiples: false, maxFileSize: 25 * 1024 * 1024 });
    const [fields, files] = await form.parse(req);
    void fields;
    const f = files.image?.[0] || (Array.isArray(files.image) ? files.image[0] : files.image);
    if (!f) { res.statusCode = 400; return res.end("Missing image"); }
    imagePath = f.filepath;
    mime = f.mimetype || "image/jpeg";
  } catch (e) {
    console.error("parse error", e);
    res.statusCode = 400;
    return res.end("Invalid form data: " + e.message);
  }

  let fileBuf;
  try {
    fileBuf = fs.readFileSync(imagePath);
  } catch (e) {
    res.statusCode = 500;
    return res.end("Failed reading upload: " + e.message);
  } finally {
    try { fs.unlinkSync(imagePath); } catch (_) {}
  }

  let buffer = null;
  let lastErr = null;
  try {
    buffer = await generateOpenAI(fileBuf, mime);
  } catch (e) {
    lastErr = e;
    console.error("openai failed", e.message);
  }
  if (!buffer) {
    try {
      buffer = await generateGemini(fileBuf, mime);
    } catch (e) {
      lastErr = e;
      console.error("gemini failed", e.message);
    }
  }
  if (!buffer) {
    res.statusCode = lastErr?.status || 502;
    return res.end(lastErr?.message || "Image generation failed");
  }

  let stored = null;
  try {
    stored = await uploadSupabase(buffer);
  } catch (e) {
    console.error("supabase optional upload error", e);
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "no-store");
  if (stored?.public_url) res.setHeader("X-Photo-Url", stored.public_url);
  if (stored?.photo_id) res.setHeader("X-Photo-Id", stored.photo_id);
  return res.end(buffer);
};

module.exports.config = {
  api: { bodyParser: false },
};
