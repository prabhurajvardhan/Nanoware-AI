/**
 * Nanoware AI — Personal Executive Autopilot — Backend Worker
 * Built & Engineered by Nanoware AI (nanowareai.in)
 *
 * Routes: POST /run  POST /webhook  POST /reset-slots  POST /audit  GET /health
 *
 * KV namespace binding: LICENSES_KV
 * AI binding (Workers AI): AI
 * Secrets (wrangler secret put): WEBHOOK_SECRET, OPENROUTER_API_KEY
 *
 * License record shape in KV (key = license_key):
 * {
 *   "status": "active" | "revoked",
 *   "buyer_email": "buyer@example.com",
 *   "tier": "standard" | "distributor_demo",
 *   "bound_accounts": ["userA@gmail.com", "userB@gmail.com"],   // max per tier
 *   "max_seats": 3,
 *   "run_counts": { "2026-12-04": 17 },                         // per-day counters
 *   "created_at": "2026-12-04T00:00:00.000Z"
 * }
 *
 * NOTE ON /audit: this endpoint is a public, no-license lead-magnet route hit
 * from the landing page's "60-Second Audit" widget. It never touches a real
 * license record — only a per-IP daily counter — because it is meant to be
 * reachable by anonymous prospects scanning a counter QR code.
 */

const MAX_SEATS = 3;
const DISTRIBUTOR_DEMO_SEATS = 1;
const DAILY_RUN_LIMIT = 100;
const DISTRIBUTOR_DAILY_RUN_LIMIT = 15;   // strict cap for distributor_demo licenses
const DISTRIBUTOR_DAILY_AI_LIMIT = 5;     // of those runs, at most this many may touch paid-adjacent AI tiers
const DISTRIBUTOR_SALES_FOR_AUTO_UPGRADE = 3; // non-refunded, affiliate-attributed sales before a demo license auto-upgrades to standard
const AUDIT_DAILY_LIMIT_PER_IP = 20;

const TIER_SEAT_CAPS = {
  standard: MAX_SEATS,
  distributor_demo: DISTRIBUTOR_DEMO_SEATS,
};

function todayKey() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type, authorization, x-admin-secret, x-webhook-secret",
      "access-control-allow-methods": "POST, GET, OPTIONS",
      ...extraHeaders,
    },
  });
}

function badRequest(msg) {
  return json({ ok: false, error: msg }, 400);
}

function unauthorized(msg) {
  return json({ ok: false, error: msg }, 401);
}

async function getLicense(env, licenseKey) {
  const raw = await env.LICENSES_KV.get(`license:${licenseKey}`);
  return raw ? JSON.parse(raw) : null;
}

async function putLicense(env, licenseKey, record) {
  await env.LICENSES_KV.put(`license:${licenseKey}`, JSON.stringify(record));
}

/**
 * Validates license + seat + rate limit. Mutates and persists the record
 * (binds new account if under seat cap, increments today's run counter).
 * Returns { ok: true } or { ok: false, status, error }.
 */
async function authorizeRun(env, licenseKey, userEmail) {
  if (!licenseKey || !userEmail) {
    return { ok: false, status: 400, error: "Missing license_key or user_email" };
  }

  const record = await getLicense(env, licenseKey);
  if (!record) return { ok: false, status: 401, error: "Unknown license key" };
  if (record.status !== "active") {
    return { ok: false, status: 403, error: "License is revoked or inactive" };
  }

  const bound = record.bound_accounts || [];
  const seatCap = record.max_seats || MAX_SEATS;

  if (!bound.includes(userEmail)) {
    if (bound.length >= seatCap) {
      return {
        ok: false,
        status: 403,
        error: `Seat limit reached (${seatCap} accounts). Ask the account owner to free a seat via /reset-slots.`,
      };
    }
    bound.push(userEmail);
    record.bound_accounts = bound;
  }

  const dailyCap = record.tier === "distributor_demo" ? DISTRIBUTOR_DAILY_RUN_LIMIT : DAILY_RUN_LIMIT;
  const day = todayKey();
  const counts = record.run_counts || {};
  const used = counts[day] || 0;
  if (used >= dailyCap) {
    return { ok: false, status: 429, error: `Daily run limit (${dailyCap}) reached. Try again tomorrow.` };
  }
  counts[day] = used + 1;
  // keep only last 3 days of counters to bound record size
  record.run_counts = Object.fromEntries(
    Object.entries(counts)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 3)
  );

  await putLicense(env, licenseKey, record);
  return { ok: true, record };
}

/* ---------------------------------------------------------------------- *
 * Deterministic (regex) fast-path parsers — zero AI cost, run first.
 * ---------------------------------------------------------------------- */

const AMOUNT_RE = /(?:USD\s*)?\$\s?([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/;
const RECURRING_WORDS = /\b(subscription|renews|renewal|auto-renew|monthly|annual|billing cycle|recurring)\b/i;
const VENDOR_FROM_DOMAIN = (fromHeader) => {
  const m = /@([a-zA-Z0-9.-]+)\./.exec(fromHeader || "");
  if (!m) return null;
  return m[1].split(".").slice(-2)[0].replace(/^\w/, (c) => c.toUpperCase());
};
const DATE_RE = /\b(\d{4}-\d{2}-\d{2})\b/;

function deterministicParseEmail(input) {
  const { subject = "", body = "", from = "" } = input;
  const text = `${subject}\n${body}`;
  const amountMatch = AMOUNT_RE.exec(text);
  if (!amountMatch) return null; // can't confidently extract -> fall through to AI

  const amount = parseFloat(amountMatch[1].replace(/,/g, ""));
  const vendor = VENDOR_FROM_DOMAIN(from) || (subject.split(/[-|]/)[0] || "Unknown").trim();
  const isRecurring = RECURRING_WORDS.test(text);
  const dateMatch = DATE_RE.exec(text);

  return {
    vendor,
    amount,
    currency: "USD",
    category: "Uncategorized",
    is_recurring: isRecurring,
    renewal_date: dateMatch ? dateMatch[1] : null,
  };
}

function deterministicIsNoreply(fromHeader) {
  return /no-?reply|notifications?@|do-?not-?reply|automated/i.test(fromHeader || "");
}

/* ---------------------------------------------------------------------- *
 * 3-tier AI router: deterministic JS -> Workers AI (1B) -> OpenRouter free
 * -> pure JS extractive fallback. Each mode has its own prompt builder.
 * ---------------------------------------------------------------------- */

function buildPrompt(mode, input) {
  switch (mode) {
    case "parse_email":
      return `Extract purchase info from this email as compact JSON only, no prose. ` +
        `Schema: {"vendor":string,"amount":number,"currency":string,"category":string,"is_recurring":boolean,"renewal_date":string|null}.\n` +
        `Subject: ${input.subject}\nFrom: ${input.from}\nBody:\n${(input.body || "").slice(0, 2000)}`;
    case "draft_followup":
      return `Write a brief, polite, natural-sounding 2-sentence follow-up reply to this email thread. ` +
        `No greeting boilerplate beyond what's natural, no signature, just the message body.\n` +
        `Thread:\n${(input.thread_text || "").slice(0, 2000)}`;
    case "morning_brief":
      return `You are drafting a crisp HTML email briefing, under 150 words total, for a busy professional. ` +
        `Sections: Urgent Replies, Bills Due, Today's Schedule. Use <h3> and <ul><li>. ` +
        `Be concise, no fluff, no greeting.\nData:\n${JSON.stringify(input).slice(0, 3000)}`;
    case "cancel_script":
      return `Write a short, firm, polite copy-paste script (3-4 sentences) a customer can send to ${input.vendor} ` +
        `support to cancel or request a price match, referencing their price increase from $${input.old_amount} to $${input.new_amount}.`;
    default:
      return null;
  }
}

async function tryWorkersAI(env, mode, input) {
  if (!env.AI) return null;
  const prompt = buildPrompt(mode, input);
  if (!prompt) return null;
  try {
    const res = await env.AI.run("@cf/meta/llama-3.2-1b-instruct", {
      messages: [
        { role: "system", content: "Respond with only what is asked for. Be terse." },
        { role: "user", content: prompt },
      ],
    });
    const text = res?.response || res?.result?.response;
    return text ? text.trim() : null;
  } catch (e) {
    return null;
  }
}

async function tryOpenRouterFree(env, mode, input) {
  if (!env.OPENROUTER_API_KEY) return null;
  const prompt = buildPrompt(mode, input);
  if (!prompt) return null;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      },
      body: JSON.stringify({
        model: "meta-llama/llama-3.2-3b-instruct:free",
        messages: [
          { role: "system", content: "Respond with only what is asked for. Be terse." },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    return null;
  }
}

function extractJsonLoose(text) {
  if (!text) return null;
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function pureJsFallback(mode, input) {
  switch (mode) {
    case "parse_email":
      return deterministicParseEmail(input) || {
        vendor: input.from || "Unknown",
        amount: 0,
        currency: "USD",
        category: "Uncategorized",
        is_recurring: false,
        renewal_date: null,
      };
    case "draft_followup":
      return { text: "Just following up on this when you get a chance — happy to hop on a quick call if easier. Thanks!" };
    case "morning_brief":
      return { html: `<h3>Briefing</h3><p>You have ${input.unread_count || 0} unread items today.</p>` };
    case "cancel_script":
      return {
        text: `Hi, I noticed my ${input.vendor} charge increased from $${input.old_amount} to $${input.new_amount}. ` +
          `I'd like to either cancel my subscription or have the previous rate honored. Please confirm how you can help. Thank you.`,
      };
    default:
      return null;
  }
}

/**
 * distributor_demo licenses get a hard cap on how many of today's runs may
 * touch the AI tiers (Workers AI / OpenRouter) — the rest fall straight to
 * the zero-cost deterministic/JS path. This keeps a leaked or widely-shared
 * demo key from running up real AI usage. Returns true if this call may use
 * AI, and increments+persists the counter when it reserves a slot.
 */
async function reserveAiBudgetIfNeeded(env, licenseKey, record, mode, input) {
  if (record.tier !== "distributor_demo") return true;
  if (mode === "parse_email" && deterministicParseEmail(input)) return true; // never needs AI

  const day = todayKey();
  const aiCounts = record.ai_counts || {};
  const used = aiCounts[day] || 0;
  if (used >= DISTRIBUTOR_DAILY_AI_LIMIT) return false;

  aiCounts[day] = used + 1;
  record.ai_counts = Object.fromEntries(
    Object.entries(aiCounts).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 3)
  );
  await putLicense(env, licenseKey, record);
  return true;
}

async function runMode(env, mode, input, opts = {}) {
  const aiAllowed = opts.aiAllowed !== false;

  // Step 1: deterministic fast path (only meaningful for parse_email right now)
  if (mode === "parse_email") {
    const det = deterministicParseEmail(input);
    if (det) return { source: "deterministic", data: det };
  }

  if (!aiAllowed) {
    return { source: "js-fallback", data: pureJsFallback(mode, input) };
  }

  // Step 2: Workers AI (free tier)
  const aiText = await tryWorkersAI(env, mode, input);
  if (aiText) {
    if (mode === "parse_email") {
      const parsed = extractJsonLoose(aiText);
      if (parsed) return { source: "workers-ai", data: parsed };
    } else {
      return { source: "workers-ai", data: mode === "morning_brief" ? { html: aiText } : { text: aiText } };
    }
  }

  // Step 3: OpenRouter free model
  const orText = await tryOpenRouterFree(env, mode, input);
  if (orText) {
    if (mode === "parse_email") {
      const parsed = extractJsonLoose(orText);
      if (parsed) return { source: "openrouter-free", data: parsed };
    } else {
      return { source: "openrouter-free", data: mode === "morning_brief" ? { html: orText } : { text: orText } };
    }
  }

  // Step 4: pure JS extractive fallback — always succeeds
  return { source: "js-fallback", data: pureJsFallback(mode, input) };
}

/* ---------------------------------------------------------------------- *
 * Public "60-Second Audit" lead-magnet scorecard — no license required.
 * Accepts an array of lightweight email summaries (subject/from/snippet/date)
 * either pasted as samples on the landing page, or read from a consenting
 * visitor's own Gmail via Google Identity Services in the browser and sent
 * here read-only. We never store the email content itself — only the
 * aggregate scorecard numbers are returned, and the per-IP counter below
 * exists purely to stop the public endpoint from being hammered.
 * ---------------------------------------------------------------------- */

async function auditRateLimit(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const previewKey = `audit_preview_rl:${ip}`;
  const previewUsed = await env.LICENSES_KV.get(previewKey);
  if (previewUsed) {
    return { ok: false, status: 429, error: "Please wait 60 seconds before running another audit." };
  }
  await env.LICENSES_KV.put(previewKey, "1", { expirationTtl: 60 });

  const key = `audit_rl:${ip}:${todayKey()}`;
  const used = parseInt((await env.LICENSES_KV.get(key)) || "0", 10);
  if (used >= AUDIT_DAILY_LIMIT_PER_IP) {
    return { ok: false, status: 429, error: "Too many audit requests from this network today. Try again tomorrow." };
  }
  await env.LICENSES_KV.put(key, String(used + 1), { expirationTtl: 60 * 60 * 26 });
  return { ok: true };
}

function computeAuditScorecard(emails) {
  let unfiledReceiptTotal = 0;
  let unfiledReceiptCount = 0;
  let priceHikeOrRenewalCount = 0;
  let unansweredHumanCount = 0;

  const now = Date.now();

  emails.forEach((e) => {
    const subject = e.subject || "";
    const from = e.from || "";
    const snippet = e.snippet || e.body || "";
    const text = `${subject}\n${snippet}`;

    const amountMatch = AMOUNT_RE.exec(text);
    if (amountMatch) {
      unfiledReceiptTotal += parseFloat(amountMatch[1].replace(/,/g, ""));
      unfiledReceiptCount += 1;
    }

    if (RECURRING_WORDS.test(text) || /renew|trial ends|price (increase|change)/i.test(text)) {
      priceHikeOrRenewalCount += 1;
    }

    if (!deterministicIsNoreply(from) && e.date) {
      const ageHours = (now - new Date(e.date).getTime()) / 3600000;
      if (ageHours >= 48 && e.replied === false) {
        unansweredHumanCount += 1;
      }
    }
  });

  return {
    unfiled_receipts_amount: Math.round(unfiledReceiptTotal * 100) / 100,
    unfiled_receipts_count: unfiledReceiptCount,
    price_hikes_or_renewals: priceHikeOrRenewalCount,
    unanswered_human_emails: unansweredHumanCount,
  };
}

async function handleAudit(request, env) {
  const limit = await auditRateLimit(env, request);
  if (!limit.ok) return json({ ok: false, error: limit.error }, limit.status);

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const emails = Array.isArray(body.emails) ? body.emails.slice(0, 200) : [];
  if (emails.length === 0) return badRequest("Provide a non-empty emails[] array");

  const scorecard = computeAuditScorecard(emails);
  return json({ ok: true, scorecard, sample_size: emails.length, ref: body.ref || null });
}

/* ---------------------------------------------------------------------- *
 * Distributor onboarding — invite-only, NOT gated on Gumroad's own
 * affiliate program (anyone can join Gumroad's "Global Affiliates" with
 * zero vetting, so an affiliate_id alone proves nothing about trust).
 * Nanoware AI vets a shop manually, then mints a one-time invite token via
 * /admin/distributors/invite and sends it out of band (email/WhatsApp).
 * The shop redeems it once via /distributor/activate to get a short-lived
 * session token, which unlocks /distributor/me (license key + locked
 * affiliate_id) and /distributor/bundle (the buyer zip) — and nothing else.
 * ---------------------------------------------------------------------- */

function toB64Url(bufOrBytes) {
  const bytes = bufOrBytes instanceof Uint8Array ? bufOrBytes : new Uint8Array(bufOrBytes);
  let str = "";
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(str) {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function hmacKey(env) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw", enc.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
}

async function createSessionToken(env, payload) {
  const enc = new TextEncoder();
  const payloadB64 = toB64Url(enc.encode(JSON.stringify(payload)));
  const key = await hmacKey(env);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payloadB64));
  return `${payloadB64}.${toB64Url(sig)}`;
}

async function verifySessionToken(env, token) {
  const parts = (token || "").split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const enc = new TextEncoder();
    const key = await hmacKey(env);
    const valid = await crypto.subtle.verify("HMAC", key, fromB64Url(sigB64), enc.encode(payloadB64));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64Url(payloadB64)));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function randomToken(bytes = 24) {
  return toB64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function handleAdminInviteDistributor(request, env) {
  const secret = request.headers.get("X-Admin-Secret");
  if (!secret || secret !== env.ADMIN_SECRET) return unauthorized("Bad admin secret");

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { affiliate_id, shop_name, contact_email, gumroad_affiliate_email, expires_in_days } = body;
  if (!affiliate_id || !contact_email) return badRequest("Missing affiliate_id or contact_email");

  // The email Gumroad's Ping sends in its "affiliate" field is whatever
  // email their Gumroad account uses — which may differ from the contact
  // email you invited them at. Pass gumroad_affiliate_email explicitly if
  // it's different, so sales can actually be matched back to this shop.
  const affiliateEmail = (gumroad_affiliate_email || contact_email).toLowerCase();

  const inviteToken = randomToken();
  const ttlDays = expires_in_days || 7;
  const record = {
    affiliate_id,
    shop_name: shop_name || "",
    contact_email,
    gumroad_affiliate_email: affiliateEmail,
    status: "pending",
    license_key: null,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + ttlDays * 86400000).toISOString(),
  };

  await env.LICENSES_KV.put(`distributor_invite:${inviteToken}`, JSON.stringify(record), {
    expirationTtl: ttlDays * 86400,
  });
  // Indexed up front (not just at activation) so a Gumroad sale can be
  // attributed even before the shop has activated their invite.
  await env.LICENSES_KV.put(`distributor_by_email:${affiliateEmail}`, affiliate_id);
  // Keep the admin revoke-by-affiliate kill-switch usable while an invite is
  // still pending; activation refreshes this index with the live record.
  await env.LICENSES_KV.put(`distributor_by_affiliate:${affiliate_id}`, JSON.stringify(record), {
    expirationTtl: ttlDays * 86400,
  });

  return json({ ok: true, invite_token: inviteToken, expires_at: record.expires_at });
}

const DISTRIBUTOR_ACTIVATE_ATTEMPT_LIMIT = 8; // failed guesses allowed per IP per rolling day

/**
 * The real secret here is the invite token's 192 bits of randomness, not the
 * page's URL — brute-forcing that is already computationally infeasible.
 * This limiter exists as a second, independent layer: it stops a script
 * from hammering the endpoint at all, catches reconnaissance early, and
 * costs a legitimate distributor nothing since it only counts *failures*.
 */
async function checkAndFlagActivateAttempt(env, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = `distributor_activate_fails:${ip}:${todayKey()}`;
  const used = parseInt((await env.LICENSES_KV.get(key)) || "0", 10);
  if (used >= DISTRIBUTOR_ACTIVATE_ATTEMPT_LIMIT) {
    return { blocked: true, key };
  }
  return { blocked: false, key };
}

async function recordActivateFailure(env, key) {
  const used = parseInt((await env.LICENSES_KV.get(key)) || "0", 10);
  await env.LICENSES_KV.put(key, String(used + 1), { expirationTtl: 60 * 60 * 26 });
}

async function handleDistributorActivate(request, env) {
  const attempt = await checkAndFlagActivateAttempt(env, request);
  if (attempt.blocked) {
    return json(
      { ok: false, error: "Too many invite attempts from this network. Try again tomorrow or contact Nanoware AI." },
      429
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { invite_token } = body;
  if (!invite_token) return badRequest("Missing invite_token");

  const raw = await env.LICENSES_KV.get(`distributor_invite:${invite_token}`);
  if (!raw) {
    await recordActivateFailure(env, attempt.key);
    return unauthorized("Invalid or expired invite token");
  }

  const invite = JSON.parse(raw);
  if (invite.status === "revoked") {
    await recordActivateFailure(env, attempt.key);
    return unauthorized("This invite has been revoked");
  }
  if (new Date(invite.expires_at) < new Date()) {
    await recordActivateFailure(env, attempt.key);
    return unauthorized("This invite has expired");
  }

  if (!invite.license_key) {
    const licenseKey = "DIST-" + randomToken(9).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    const licenseRecord = {
      status: "active",
      buyer_email: invite.contact_email,
      tier: "distributor_demo",
      bound_accounts: [],
      max_seats: TIER_SEAT_CAPS.distributor_demo,
      run_counts: {},
      ai_counts: {},
      created_at: new Date().toISOString(),
      affiliate_id: invite.affiliate_id,
    };
    await putLicense(env, licenseKey, licenseRecord);
    invite.license_key = licenseKey;
  }

  invite.status = "active";
  invite.activated_at = invite.activated_at || new Date().toISOString();
  await env.LICENSES_KV.put(`distributor_invite:${invite_token}`, JSON.stringify(invite));
  // Index by affiliate_id too, so /distributor/me and the QR tool can look
  // up a shop's own record from their session without needing the invite token again.
  await env.LICENSES_KV.put(`distributor_by_affiliate:${invite.affiliate_id}`, JSON.stringify(invite));

  const sessionToken = await createSessionToken(env, {
    aff: invite.affiliate_id,
    exp: Date.now() + 45 * 60 * 1000, // 45-minute session
  });

  return json({
    ok: true,
    session_token: sessionToken,
    affiliate_id: invite.affiliate_id,
    shop_name: invite.shop_name,
  });
}

async function requireDistributorSession(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return { ok: false, status: 401, error: "Missing session token" };

  const payload = await verifySessionToken(env, token);
  if (!payload || !payload.aff) return { ok: false, status: 401, error: "Invalid or expired session" };

  const raw = await env.LICENSES_KV.get(`distributor_by_affiliate:${payload.aff}`);
  if (!raw) return { ok: false, status: 401, error: "Distributor record not found" };

  const invite = JSON.parse(raw);
  if (invite.status === "revoked") {
    return { ok: false, status: 403, error: "This distributor's access has been revoked" };
  }
  return { ok: true, invite };
}

/**
 * Instant kill-switch: if an invite code or a whole distributor leaks,
 * call this once (by affiliate_id or invite_token) and every layer dies
 * immediately — any live 45-minute session stops passing requireDistributor
 * Session on its very next call, and the underlying Autopilot license stops
 * passing authorizeRun too, so even a cached config.json in the wild goes dead.
 */
async function handleAdminRevokeDistributor(request, env) {
  const secret = request.headers.get("X-Admin-Secret");
  if (!secret || secret !== env.ADMIN_SECRET) return unauthorized("Bad admin secret");

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { affiliate_id, invite_token } = body;
  if (!affiliate_id && !invite_token) return badRequest("Provide affiliate_id or invite_token");

  let raw = invite_token ? await env.LICENSES_KV.get(`distributor_invite:${invite_token}`) : null;
  if (!raw && affiliate_id) raw = await env.LICENSES_KV.get(`distributor_by_affiliate:${affiliate_id}`);
  if (!raw) return json({ ok: false, error: "Distributor record not found" }, 404);

  const dist = JSON.parse(raw);
  dist.status = "revoked";

  if (invite_token) await env.LICENSES_KV.put(`distributor_invite:${invite_token}`, JSON.stringify(dist));
  await env.LICENSES_KV.put(`distributor_by_affiliate:${dist.affiliate_id}`, JSON.stringify(dist));

  if (dist.license_key) {
    const licRaw = await env.LICENSES_KV.get(`license:${dist.license_key}`);
    if (licRaw) {
      const lic = JSON.parse(licRaw);
      lic.status = "revoked";
      await putLicense(env, dist.license_key, lic);
    }
  }

  return json({ ok: true, status: "revoked", affiliate_id: dist.affiliate_id });
}

async function handleDistributorMe(request, env) {
  const auth = await requireDistributorSession(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const { affiliate_id, shop_name, license_key, contact_email } = auth.invite;
  return json({ ok: true, affiliate_id, shop_name, license_key, contact_email });
}

async function handleDistributorBundle(request, env) {
  const auth = await requireDistributorSession(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  let body;
  if (env.BUNDLE_R2) {
    const obj = await env.BUNDLE_R2.get("Nanoware-Autopilot-Buyer-Bundle.zip");
    if (!obj) return json({ ok: false, error: "Bundle not found in storage." }, 404);
    body = obj.body;
  } else {
    // R2 is optional: the validated buyer kit is kept as base64 in the
    // existing private KV namespace when R2 is not enabled on the account.
    const encoded = await env.LICENSES_KV.get("distributor_bundle_base64");
    if (!encoded) return json({ ok: false, error: "Bundle storage is not configured on this worker yet." }, 500);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    body = bytes;
  }

  return new Response(body, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="Nanoware-Autopilot-Buyer-Bundle.zip"',
      "access-control-allow-origin": "*",
    },
  });
}

/* ---------------------------------------------------------------------- *
 * Gumroad Ping — real sale tracking & commission bookkeeping, and an
 * automatic reward: once a distributor_demo license's shop has driven
 * enough real, non-refunded, affiliate-attributed sales, their demo
 * license is lifted to a full standard (3-seat) license automatically.
 * This is optional bookkeeping on top of Gumroad's own payouts — Gumroad
 * still pays the affiliate directly; this just gives you (and later, the
 * distributor's own portal) visibility into it.
 *
 * Set this URL, with a secret ?token=... of your choosing, as the "Ping"
 * endpoint in Gumroad → Settings → Advanced. Gumroad POSTs
 * x-www-form-urlencoded fields including sale_id, price (cents),
 * affiliate (the affiliate's Gumroad account email), affiliate_credit_
 * amount_cents, refunded ("true"/"false"), and test ("true"/"false").
 * ---------------------------------------------------------------------- */

function parseCents(v) {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? 0 : n;
}

async function maybeAutoUpgrade(env, affiliateId, stats) {
  if (stats.upgraded || stats.sales_count < DISTRIBUTOR_SALES_FOR_AUTO_UPGRADE) return stats;

  const distRaw = await env.LICENSES_KV.get(`distributor_by_affiliate:${affiliateId}`);
  if (!distRaw) return stats;
  const dist = JSON.parse(distRaw);
  if (!dist.license_key) return stats;

  const licRaw = await env.LICENSES_KV.get(`license:${dist.license_key}`);
  if (!licRaw) return stats;
  const lic = JSON.parse(licRaw);

  if (lic.tier === "distributor_demo") {
    lic.tier = "standard";
    lic.max_seats = TIER_SEAT_CAPS.standard;
    await putLicense(env, dist.license_key, lic);
  }
  stats.upgraded = true;
  return stats;
}

async function handleGumroadPing(request, env) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!token || token !== env.GUMROAD_PING_TOKEN) return unauthorized("Bad ping token");

  let form;
  try {
    form = new URLSearchParams(await request.text());
  } catch {
    return badRequest("Could not parse ping payload");
  }

  const affiliateEmail = (form.get("affiliate") || "").toLowerCase();
  if (!affiliateEmail) return json({ ok: true, note: "No affiliate on this sale" });

  const affiliateId = await env.LICENSES_KV.get(`distributor_by_email:${affiliateEmail}`);
  if (!affiliateId) return json({ ok: true, note: "Affiliate email not linked to a tracked distributor" });

  const isTest = form.get("test") === "true";
  const isRefund = form.get("refunded") === "true";
  const saleId = form.get("sale_id") || "";
  const commissionCents = parseCents(form.get("affiliate_credit_amount_cents"));
  const priceCents = parseCents(form.get("price"));

  const statsKey = `distributor_stats:${affiliateId}`;
  const raw = await env.LICENSES_KV.get(statsKey);
  let stats = raw
    ? JSON.parse(raw)
    : {
        sales_count: 0,
        gross_cents: 0,
        commission_cents: 0,
        seen_sale_ids: [],
        test_pings: 0,
        upgraded: false,
        last_sale_at: null,
      };

  if (isTest) {
    stats.test_pings = (stats.test_pings || 0) + 1;
    await env.LICENSES_KV.put(statsKey, JSON.stringify(stats));
    return json({ ok: true, note: "Test ping recorded, not counted toward sales" });
  }

  const alreadySeen = stats.seen_sale_ids.includes(saleId);

  if (isRefund) {
    if (alreadySeen) {
      stats.sales_count = Math.max(0, stats.sales_count - 1);
      stats.gross_cents = Math.max(0, stats.gross_cents - priceCents);
      stats.commission_cents = Math.max(0, stats.commission_cents - commissionCents);
      stats.seen_sale_ids = stats.seen_sale_ids.filter((id) => id !== saleId);
    }
  } else if (!alreadySeen) {
    stats.sales_count += 1;
    stats.gross_cents += priceCents;
    stats.commission_cents += commissionCents;
    stats.last_sale_at = new Date().toISOString();
    stats.seen_sale_ids.push(saleId);
    stats.seen_sale_ids = stats.seen_sale_ids.slice(-500); // bound record size
  }

  stats = await maybeAutoUpgrade(env, affiliateId, stats);

  await env.LICENSES_KV.put(statsKey, JSON.stringify(stats));
  return json({ ok: true });
}

async function handleDistributorStats(request, env) {
  const auth = await requireDistributorSession(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const raw = await env.LICENSES_KV.get(`distributor_stats:${auth.invite.affiliate_id}`);
  const stats = raw
    ? JSON.parse(raw)
    : { sales_count: 0, gross_cents: 0, commission_cents: 0, upgraded: false, last_sale_at: null };

  return json({
    ok: true,
    sales_count: stats.sales_count,
    gross_usd: (stats.gross_cents / 100).toFixed(2),
    commission_usd: (stats.commission_cents / 100).toFixed(2),
    upgraded: !!stats.upgraded,
    last_sale_at: stats.last_sale_at,
    sales_to_next_upgrade: stats.upgraded ? 0 : Math.max(0, DISTRIBUTOR_SALES_FOR_AUTO_UPGRADE - stats.sales_count),
  });
}

/* ---------------------------------------------------------------------- *
 * Route handlers
 * ---------------------------------------------------------------------- */

async function handleRun(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { license_key, user_email, mode, input } = body;
  if (!mode) return badRequest("Missing mode");

  const auth = await authorizeRun(env, license_key, user_email);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const aiAllowed = await reserveAiBudgetIfNeeded(env, license_key, auth.record, mode, input || {});
  const result = await runMode(env, mode, input || {}, { aiAllowed });

  // Distributor demo keys are watermarked in the briefing itself so a demo
  // can't quietly be reused or resold as a full buyer license.
  if (mode === "morning_brief" && auth.record.tier === "distributor_demo" && result.data && result.data.html) {
    result.data.html = "<p><b>[NANOWARE AI — AUTHORIZED PARTNER DEMO]</b></p>" + result.data.html;
  }

  return json({ ok: true, mode, ...result });
}

async function handleWebhook(request, env) {
  const secret = request.headers.get("X-Webhook-Secret");
  if (!secret || secret !== env.WEBHOOK_SECRET) {
    return unauthorized("Bad webhook secret");
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { event, license_key, buyer_email, max_seats, tier } = body;
  if (!event || !license_key) return badRequest("Missing event or license_key");

  if (event === "purchase" || event === "activate") {
    const resolvedTier = tier && TIER_SEAT_CAPS[tier] ? tier : "standard";
    const existing = (await getLicense(env, license_key)) || {
      buyer_email,
      tier: resolvedTier,
      bound_accounts: [],
      max_seats: max_seats || TIER_SEAT_CAPS[resolvedTier],
      run_counts: {},
      created_at: new Date().toISOString(),
    };
    existing.status = "active";
    if (buyer_email) existing.buyer_email = buyer_email;
    if (tier && TIER_SEAT_CAPS[tier]) {
      existing.tier = tier;
      // Only shrink/grow max_seats automatically if the caller didn't pin an explicit value.
      if (!max_seats) existing.max_seats = TIER_SEAT_CAPS[tier];
    }
    await putLicense(env, license_key, existing);
    return json({ ok: true, status: "active", tier: existing.tier, max_seats: existing.max_seats });
  }

  if (event === "refund" || event === "chargeback" || event === "revoke") {
    const existing = await getLicense(env, license_key);
    if (!existing) return json({ ok: true, status: "already_absent" });
    existing.status = "revoked";
    await putLicense(env, license_key, existing);
    return json({ ok: true, status: "revoked" });
  }

  return badRequest(`Unknown event type: ${event}`);
}

async function handleResetSlots(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const { license_key, buyer_email } = body;
  if (!license_key || !buyer_email) return badRequest("Missing license_key or buyer_email");

  const record = await getLicense(env, license_key);
  if (!record) return unauthorized("Unknown license key");
  if (record.buyer_email !== buyer_email) {
    return unauthorized("buyer_email does not match this license");
  }

  record.bound_accounts = [];
  await putLicense(env, license_key, record);
  return json({ ok: true, message: "All device/account slots have been freed." });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return json({ ok: true });
    }
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({ ok: true, service: "autopilot-worker", time: new Date().toISOString() });
    }
    if (request.method === "POST" && url.pathname === "/run") {
      return handleRun(request, env);
    }
    if (request.method === "POST" && url.pathname === "/webhook") {
      return handleWebhook(request, env);
    }
    if (request.method === "POST" && url.pathname === "/reset-slots") {
      return handleResetSlots(request, env);
    }
    if (request.method === "POST" && url.pathname === "/audit") {
      return handleAudit(request, env);
    }
    if (request.method === "POST" && url.pathname === "/admin/distributors/invite") {
      return handleAdminInviteDistributor(request, env);
    }
    if (request.method === "POST" && url.pathname === "/admin/distributors/revoke") {
      return handleAdminRevokeDistributor(request, env);
    }
    if (request.method === "POST" && url.pathname === "/distributor/activate") {
      return handleDistributorActivate(request, env);
    }
    if (request.method === "GET" && url.pathname === "/distributor/me") {
      return handleDistributorMe(request, env);
    }
    if (request.method === "GET" && url.pathname === "/distributor/bundle") {
      return handleDistributorBundle(request, env);
    }
    if (request.method === "GET" && url.pathname === "/distributor/stats") {
      return handleDistributorStats(request, env);
    }
    if (request.method === "POST" && url.pathname === "/webhooks/gumroad-ping") {
      return handleGumroadPing(request, env);
    }
    return badRequest("Unknown route");
  },
};
