/**
 * AvidXchange Conference — lead capture
 *
 * POST JSON: { name, email, company, title, phone, consent, photoUrl, photoId }
 * Stores to Supabase when configured. Never emails the client contact.
 *
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY
 */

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
      if (raw.length > 256 * 1024) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || "");
const clean = s => String(s || "").trim().slice(0, 200);

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") { res.statusCode = 405; return res.end("Method not allowed"); }

  let body;
  try { body = await readJson(req); }
  catch (e) { res.statusCode = 400; return res.end("Invalid JSON: " + e.message); }

  const name = clean(body.name);
  const email = clean(body.email).toLowerCase();
  const company = clean(body.company);
  const title = clean(body.title);
  const phone = clean(body.phone);
  const consent = Boolean(body.consent);
  const photoUrl = clean(body.photoUrl).slice(0, 2000);
  const photoId = clean(body.photoId);

  if (!name) { res.statusCode = 400; return res.end("Name is required"); }
  if (!isEmail(email)) { res.statusCode = 400; return res.end("Valid email is required"); }
  if (!consent) { res.statusCode = 400; return res.end("Consent is required"); }

  const row = {
    name,
    email,
    company,
    title,
    phone,
    consent,
    photo_url: photoUrl || null,
    photo_id: photoId || null,
    source: "avidxchange-kiosk",
    event_name: "AvidXchange Conference",
    created_at: new Date().toISOString(),
  };

  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.warn("lead captured without supabase", { email, company });
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ ok: true, stored: false, reason: "supabase_not_configured" }));
  }

  const tables = ["kiosk_leads", "avidxchange_leads"];
  let stored = false;
  let lastErr = "";
  for (const table of tables) {
    try {
      const r = await fetch(`${supabaseUrl}/rest/v1/${table}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${supabaseKey}`,
          apikey: supabaseKey,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify(row),
      });
      if (r.ok || r.status === 201) {
        stored = true;
        break;
      }
      lastErr = `${table} HTTP ${r.status} ${await r.text().catch(() => "")}`.slice(0, 300);
    } catch (e) {
      lastErr = e.message;
    }
  }

  if (!stored) console.error("lead insert failed", lastErr);

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  return res.end(JSON.stringify({ ok: true, stored, reason: stored ? null : lastErr || "insert_failed" }));
};
