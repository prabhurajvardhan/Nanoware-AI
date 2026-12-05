import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildCheckoutUrl, isAuditResult, normalizeWorkerBaseUrl, validateAuditSubjects, validateResetSlotsRequest } from '../lib/autopilot/contracts.ts';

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
