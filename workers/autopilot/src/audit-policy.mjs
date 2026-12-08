export const AI_AUDIT_LIMIT = 3;
export const AI_AUDIT_WINDOW_MS = 48 * 60 * 60 * 1000;

export function validateAuditSubjects(value) {
  if (!Array.isArray(value) || value.length < 5 || value.length > 20) return null;
  if (!value.every((subject) => typeof subject === 'string' && subject.trim().length > 0 && subject.length <= 240)) return null;
  return value.map((subject) => subject.trim());
}

export function deterministicAudit(subjects) {
  let receipts = 0;
  let renewals = 0;
  for (const subject of subjects) {
    if (/receipt|invoice|order|payment|statement/i.test(subject)) receipts++;
    if (/renew|subscription|trial|billing|price/i.test(subject)) renewals++;
  }
  return {
    ok: true,
    receipts_found: receipts,
    estimated_deductions: receipts * 135,
    renewals_flagged: renewals,
  };
}

export function normalizeAiAudit(value, expectedCount) {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      const text = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      parsed = JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.results) || parsed.results.length !== expectedCount) return null;
  if (!parsed.results.every((item) => item && typeof item.receipt === 'boolean' && typeof item.renewal === 'boolean')) return null;
  const receipts = parsed.results.filter((item) => item.receipt).length;
  const renewals = parsed.results.filter((item) => item.renewal).length;
  return {
    ok: true,
    receipts_found: receipts,
    estimated_deductions: receipts * 135,
    renewals_flagged: renewals,
  };
}

export function decideAiAuditQuota(timestamps, now, limit = AI_AUDIT_LIMIT, windowMs = AI_AUDIT_WINDOW_MS) {
  const active = timestamps.filter((timestamp) => Number.isFinite(timestamp) && timestamp > now - windowMs).sort((a, b) => a - b);
  if (active.length >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retry_after_seconds: Math.max(1, Math.ceil((active[0] + windowMs - now) / 1000)),
    };
  }
  return { allowed: true, remaining: limit - active.length - 1, retry_after_seconds: 0 };
}
