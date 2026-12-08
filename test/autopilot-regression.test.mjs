import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildCheckoutUrl, isAuditResult, normalizeWorkerBaseUrl, validateAuditSubjects, validateResetSlotsRequest } from '../lib/autopilot/contracts.ts';
import { AI_AUDIT_LIMIT, AI_AUDIT_WINDOW_MS, decideAiAuditQuota, deterministicAudit, normalizeAiAudit } from '../workers/autopilot/src/audit-policy.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');

test('audit input accepts 5–20 non-empty subjects and trims whitespace', () => {
  assert.deepEqual(validateAuditSubjects(['  one ', 'two', 'three', 'four', 'five']), ['one', 'two', 'three', 'four', 'five']);
  assert.equal(validateAuditSubjects(['one', 'two', 'three', 'four']), null);
  assert.equal(validateAuditSubjects(Array.from({ length: 21 }, (_, index) => `subject ${index}`)), null);
  assert.equal(validateAuditSubjects(['one', 'two', 'three', 'four', ' ']), null);
});

test('audit result accepts only non-negative finite numeric contract fields', () => {
  assert.equal(isAuditResult({ ok: true, receipts_found: 2, estimated_deductions: 300, renewals_flagged: 1 }), true);
  assert.equal(isAuditResult({ ok: true, receipts_found: -1, estimated_deductions: 300, renewals_flagged: 1 }), false);
  assert.equal(isAuditResult({ ok: true, receipts_found: 2, estimated_deductions: '300', renewals_flagged: 1 }), false);
});

test('Worker base URL requires HTTPS and rejects the generic redirecting workers.dev host', () => {
  assert.equal(normalizeWorkerBaseUrl('https://api.nanowareai.in/worker/'), 'https://api.nanowareai.in/worker');
  assert.equal(normalizeWorkerBaseUrl('https://workers.dev'), null);
  assert.equal(normalizeWorkerBaseUrl('http://api.nanowareai.in'), null);
  assert.equal(normalizeWorkerBaseUrl(''), null);
});

test('slot reset request normalizes buyer email and rejects malformed credentials', () => {
  assert.deepEqual(validateResetSlotsRequest({ license_key: ' ABCDEF-123 ', buyer_email: ' BUYER@EXAMPLE.COM ' }), {
    license_key: 'ABCDEF-123', buyer_email: 'buyer@example.com',
  });
  assert.equal(validateResetSlotsRequest({ license_key: 'short', buyer_email: 'not-an-email' }), null);
});

test('checkout links preserve existing query values and encode the shop affiliate ID', () => {
  const result = new URL(buildCheckoutUrl('https://prabhuraj6.gumroad.com/?offer_code=SPRING', 'JOE & CO'));
  assert.equal(result.searchParams.get('offer_code'), 'SPRING');
  assert.equal(result.searchParams.get('affiliate_id'), 'JOE & CO');
  assert.equal(buildCheckoutUrl('not-a-url', ''), 'https://prabhuraj6.gumroad.com/');
  assert.equal(new URL(buildCheckoutUrl('https://prabhuraj6.gumroad.com/', '')).searchParams.has('affiliate_id'), false);
});

test('audit proxy detects redirected or non-JSON Worker responses explicitly', () => {
  const source = read('app/api/autopilot/audit/route.ts');
  assert.match(source, /redirect:\s*'manual'/);
  assert.match(source, /AUTOPILOT_WORKER_BASE_URL with the actual Worker origin/);
  assert.match(source, /normalizeWorkerBaseUrl\(WORKER_BASE_URL\)/);
  assert.match(source, /application\/json/);
  assert.match(source, /const proxyBody = JSON\.stringify\(\{ subjects \}\)/);
  assert.match(source, /update\(`\$\{timestamp\}\\n\$\{forwardedFor\}\\n\$\{proxyBody\}`\)/);
  assert.match(source, /body: proxyBody/);
});

test('at most three AI audit reservations are granted in the rolling 48-hour window', () => {
  const now = 2_000_000_000;
  const timestamps = [now - 20_000, now - 10_000];
  const third = decideAiAuditQuota(timestamps, now);
  assert.deepEqual(third, { allowed: true, remaining: 0, retry_after_seconds: 0 });
  const fourth = decideAiAuditQuota([...timestamps, now], now);
  assert.equal(fourth.allowed, false);
  assert.equal(fourth.remaining, 0);
  assert.equal(fourth.retry_after_seconds, Math.ceil((timestamps[0] + AI_AUDIT_WINDOW_MS - now) / 1000));
  assert.equal(AI_AUDIT_LIMIT, 3);
});

test('AI audit quota expires each reservation exactly after 48 hours', () => {
  const now = 3_000_000_000;
  const timestamps = [now - AI_AUDIT_WINDOW_MS, now - 10_000, now - 5_000];
  assert.deepEqual(decideAiAuditQuota(timestamps, now), { allowed: true, remaining: 0, retry_after_seconds: 0 });
});

test('invalid audit subjects are rejected before the Worker reserves an AI audit', () => {
  const source = read('workers/autopilot/src/index.js');
  assert.equal(validateAuditSubjects(['one', 'two', 'three', 'four']), null);
  assert.equal(validateAuditSubjects(['one', 'two', 'three', 'four', ' ']), null);
  const validation = source.indexOf('if (!subjects) return json(');
  const reservation = source.indexOf('env.AUDIT_QUOTA.idFromName(ipDigest)');
  assert.ok(validation >= 0 && reservation > validation);
});

test('deterministic audit returns the existing receipt and renewal score contract', () => {
  assert.deepEqual(deterministicAudit([
    'Payment receipt #1',
    'Annual subscription renews soon',
    'Proposal follow-up',
    'Hotel invoice',
    'Billing price change',
  ]), { ok: true, receipts_found: 2, estimated_deductions: 270, renewals_flagged: 2 });
});

test('AI audit parsing rejects malformed output and accepts only complete boolean results', () => {
  assert.equal(normalizeAiAudit('not JSON', 2), null);
  assert.equal(normalizeAiAudit('{"results":[{"receipt":true,"renewal":false}]}', 2), null);
  assert.equal(normalizeAiAudit(['not an object'], 1), null);
  assert.deepEqual(normalizeAiAudit('{"results":[{"receipt":true,"renewal":false},{"receipt":false,"renewal":true}]}', 2), {
    ok: true, receipts_found: 1, estimated_deductions: 135, renewals_flagged: 1,
  });
  assert.deepEqual(normalizeAiAudit({ results: [{ receipt: true, renewal: false }, { receipt: false, renewal: true }] }, 2), {
    ok: true, receipts_found: 1, estimated_deductions: 135, renewals_flagged: 1,
  });
  const worker = read('workers/autopilot/src/index.js');
  assert.match(worker, /env\.AI\.run\('@cf\/meta\/llama-3\.3-70b-instruct-fp8-fast'/);
  assert.match(worker, /response_format:\s*\{\s*type:\s*'json_schema'/);
  assert.match(worker, /minItems:\s*subjects\.length[\s\S]*maxItems:\s*subjects\.length/);
});

test('UI discloses deterministic fallback when the AI quota is exhausted or AI is unavailable', () => {
  const source = read('app/autopilot/AutopilotExperience.tsx');
  assert.match(source, /audit_mode\?: 'ai' \| 'deterministic'/);
  assert.match(source, /This audit used deterministic rules because the AI allowance was reached or AI was unavailable\./);
});

test('QR generator uses H-level correction, image dot masking, and 1024 px output', () => {
  const source = read('app/autopilot/qr-admin/QrAdminExperience.tsx');
  assert.match(source, /errorCorrectionLevel:\s*'H'/);
  assert.match(source, /hideBackgroundDots:\s*true/);
  assert.match(source, /saveAsBlob:\s*true/);
  assert.match(source, /width:\s*1024/);
  assert.match(source, /height:\s*1024/);
  assert.match(source, /download\('png'\)/);
  assert.match(source, /download\('svg'\)/);
});
