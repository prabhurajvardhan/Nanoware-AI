export type AuditResult = {
  ok: true;
  receipts_found: number;
  estimated_deductions: number;
  renewals_flagged: number;
};

export type ResetSlotsRequest = {
  license_key: string;
  buyer_email: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeWorkerBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.hostname === 'workers.dev' || url.username || url.password || url.search || url.hash) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function validateAuditSubjects(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 5 || value.length > 20) return null;
  if (!value.every((subject) => typeof subject === 'string' && subject.trim().length > 0 && subject.length <= 240)) return null;
  return value.map((subject: string) => subject.trim());
}

export function isAuditResult(value: unknown): value is AuditResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return result.ok === true &&
    ['receipts_found', 'estimated_deductions', 'renewals_flagged'].every((key) =>
      typeof result[key] === 'number' && Number.isFinite(result[key]) && (result[key] as number) >= 0
    );
}

export function validateResetSlotsRequest(value: unknown): ResetSlotsRequest | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  const licenseKey = typeof body.license_key === 'string' ? body.license_key.trim() : '';
  const buyerEmail = typeof body.buyer_email === 'string' ? body.buyer_email.trim().toLowerCase() : '';
  if (licenseKey.length < 6 || licenseKey.length > 512 || buyerEmail.length > 254 || !EMAIL_PATTERN.test(buyerEmail)) return null;
  return { license_key: licenseKey, buyer_email: buyerEmail };
}

export function buildCheckoutUrl(base: string, referral: string) {
  try {
    const url = new URL(base);
    if (referral) url.searchParams.set('affiliate_id', referral);
    return url.toString();
  } catch {
    return 'https://prabhuraj6.gumroad.com/';
  }
}
