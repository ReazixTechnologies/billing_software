// The automatic WhatsApp points message: text, when it is queued, failures, cost.
//
// Run: `node scripts/whatsapp-points-test.mjs`
import { pointsTemplate, pointsValues, pointsMessage, shouldQueue, afterFailure, monthSpend, overLimit, RETRY_MS } from '../src/utils/whatsappPoints.js';
import { metaErrorKind } from '../src/utils/whatsappOtp.js';
import { normalizeLoyaltySettings, validateLoyaltySettings } from '../src/utils/loyalty.js';

let passed = 0, failed = 0;
const ok = (cond, label) => { if (cond) { passed++; console.log(`  ✓ ${label}`); } else { failed++; console.log(`  ✗ ${label}`); } };
const settings = normalizeLoyaltySettings({ enabled: true });
const cfg = { pointsTemplateName: 'reazix_points_earned', language: 'en' };

console.log('\nText');
for (const language of ['en', 'en_US', 'hi']) {
  const body = pointsTemplate({ ...cfg, language }).components[0];
  const used = [...body.text.matchAll(/\{\{(\d)\}\}/g)].map((m) => Number(m[1])).sort();
  ok(JSON.stringify(used) === '[1,2,3,4,5,6,7]' && body.example.body_text[0].length === 7, `${language}: 7 values, each with a sample`);
  ok(!/^\{\{|\}\}$/.test(body.text), `${language}: does not start or end with a value (Meta refuses that)`);
}
ok(pointsTemplate({ ...cfg, language: 'mr' }) === null, 'no ready text in another language');
const bill = { id: 'INV/1', invoiceNumber: 'INV/1', totalAmount: 1240, data: { client: { name: ' Priya\n  S ' }, totals: { total: 1240 } } };
const v = pointsValues({ bill, shop: 'Sharma Store', earned: 132, balance: 640, settings });
ok(JSON.stringify(v) === JSON.stringify(['Priya S', 'Sharma Store', '132 points', 'INV/1', '₹1,240', '640 points', '₹64']), 'values from the bill, spaces cleaned');
const none = pointsValues({ bill: { id: 'X', data: {} }, shop: '', earned: 5, balance: -20, settings });
ok(none.every(Boolean) && none[5] === '0 points', 'nothing empty, a balance below zero shows 0');
ok(pointsMessage(cfg, '+919876543210', v).template.components[0].parameters.length === 7, 'all values go to Meta');

console.log('\nWhich saves queue a message');
const P = '+919876543210';
const base = { settings, ready: true, optedOut: false, newEarn: true, isNewBill: true, billDate: '2026-12-17', yesterday: '2026-12-16', item: null, phone: P };
ok(shouldQueue(base), 'a new bill with points');
ok(!shouldQueue({ ...base, newEarn: false }), 'saved again: no');
ok(!shouldQueue({ ...base, optedOut: true }), 'customer asked for none');
ok(!shouldQueue({ ...base, ready: false }), 'WhatsApp not connected: nothing piles up');
ok(!shouldQueue({ ...base, billDate: '2026-12-01' }), 'an old bill imported today: no');
ok(shouldQueue({ ...base, isNewBill: false, billDate: '2026-12-01' }), 'an old credit bill that earns when paid: yes');
ok(!shouldQueue({ ...base, item: { phone: P, status: 'sent' } }), 'already sent (cancel undone): no');
ok(shouldQueue({ ...base, item: { phone: '+911111111111', status: 'sent' } }), 'the bill moved to another customer: yes');
ok(!shouldQueue({ ...base, settings: normalizeLoyaltySettings({ enabled: true, messages: { earn: false } }) }), 'switched off');

console.log('\nFailures');
let m = { status: 'waiting', tries: 0 };
ok(afterFailure(m, 'network', 'x', 0).tries === 0 && afterFailure(m, 'setup', 'x', 0).status === 'waiting', 'no internet or bad setup uses up no tries');
ok(afterFailure(m, 'final', 'x', 0).status === 'failed', 'a number without WhatsApp fails at once');
for (const ms of RETRY_MS) { m = afterFailure(m, 'retry', 'busy', 1000); ok(m.status === 'waiting' && m.sendAfter === 1000 + ms, `tried again after ${ms / 60000} min`); }
ok(afterFailure(m, 'retry', 'busy', 0).status === 'failed', 'then not sent');
const kind = (code, status = 400) => metaErrorKind(status, { error: { code } });
ok(kind(190) === 'setup' && kind(132001) === 'setup' && kind(131026) === 'final' && kind(130429) === 'retry' && kind(0, 503) === 'retry', 'Meta errors sorted');

console.log('\nCost');
ok(monthSpend({ points: 1000, otp: 100 }, settings) === 149.27, '1,000 messages and 100 OTPs: ₹149.27 with GST');
ok(!overLimit({ points: 2209, otp: 0 }, settings) && overLimit({ points: 2210, otp: 0 }, settings), 'stops before passing ₹300');
ok(!overLimit({ points: 1e6 }, normalizeLoyaltySettings({ messages: { monthlyLimit: null } })), 'no limit');
ok(validateLoyaltySettings({ ...settings, messages: { earn: true, price: -1, monthlyLimit: 5 } }).errors.length > 0, 'a price below 0 is refused');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
