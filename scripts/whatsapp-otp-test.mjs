// WhatsApp OTP for redeeming: code rules, Meta's message format, token lock.
//
// Run: `node scripts/whatsapp-otp-test.mjs`
import crypto from 'node:crypto';
import { createOtpStore, otpMessage, otpTemplate, metaErrorText, lockText, unlockText, maskPhone, OTP_RULES } from '../src/utils/whatsappOtp.js';

let passed = 0, failed = 0;
const ok = (cond, label) => { if (cond) { passed++; console.log(`  ✓ ${label}`); } else { failed++; console.log(`  ✗ ${label}`); } };
const P = '+919876543210', Q = '+919876500000', MIN = 60 * 1000;
const setup = () => { const c = { t: 1e12, n: 111111 }; return [c, createOtpStore({ now: () => c.t, makeCode: () => String(c.n++) })]; };

console.log('\nCodes');
{
  const s = createOtpStore();
  ok(/^\d{6}$/.test(s.start(P, 100).code), 'a real code has 6 digits');
}
{
  const [, s] = setup();
  const { code } = s.start(P, 300);
  ok(s.verify(Q, code).error === 'expired', 'another customer cannot use it');
  const r = s.verify(P, code);
  ok(r.ok && r.points === 300, 'the right code gives the points it was sent for');
  ok(s.verify(P, code).error === 'expired', 'a code works once');
}
{
  const [c, s] = setup();
  const { code } = s.start(P, 100);
  c.t += 10 * MIN;
  ok(s.verify(P, code).error === 'expired', 'expired after 10 minutes');
}
{
  const [c, s] = setup();
  const { code } = s.start(P, 100);
  ok(s.start(P, 100).error === 'wait', 'a second code at once: refused');
  ok(s.start(Q, 100).code, 'another customer is not held up');
  ok(s.verify(P, 'abc').error === 'format' && s.verify(P, '').error === 'format', 'a half-typed code is not a wrong try');
  ok(s.verify(P, '000000').message.includes('2 tries'), 'wrong once: 2 tries left');
  c.t += OTP_RULES.resendMs;
  const again = s.start(P, 100).code;
  ok(s.verify(P, code).error === 'wrong-code', 'the older code stops working');
  ok(s.verify(P, '000000').error === 'locked', 'third wrong try, over two codes: locked');
  ok(s.verify(P, again).error === 'locked', 'locked: the right code is refused too');
  ok(s.start(P, 100).error === 'locked', 'locked: no new code');
  c.t += 30 * MIN;
  const { code: after } = s.start(P, 100);
  ok(s.verify(P, after).ok, 'works again after 30 minutes');
}
{
  const [c, s] = setup();
  for (let i = 0; i < 4; i++) { ok(s.start(P, 100).code, `code ${i + 1} of 4`); c.t += MIN; }
  ok(s.start(P, 100).error === 'too-many', 'a fifth in 30 minutes: refused');
}
{
  const [c, s] = setup();
  const first = s.start(P, 100);
  first.undo();
  ok(s.verify(P, first.code).error === 'expired', 'a code that was not sent does not work');
  const second = s.start(P, 100);
  ok(second.code, 'after a failed send, try again at once');
  c.t += MIN;
  s.start(P, 200).undo();
  ok(s.verify(P, second.code).points === 100, 'a failed resend leaves the earlier code working');
}

console.log('\nMessage to Meta');
const cfg = { templateName: 'reazix_redeem_otp', language: 'en' };
const m = otpMessage(cfg, P, '012345');
ok(m.to === '919876543210' && m.type === 'template' && m.template.language.code === 'en', 'number, template and language');
ok(m.template.components[0].parameters[0].text === '012345', 'code in the text, leading 0 kept');
ok(m.template.components[1].sub_type === 'url' && m.template.components[1].index === '0' && m.template.components[1].parameters[0].text === '012345', 'and in the copy button');
ok(otpTemplate(cfg).category === 'authentication' && otpTemplate(cfg).components[1].code_expiration_minutes === 10, 'the template says 10 minutes');
ok(/access token/.test(metaErrorText(401, { error: { code: 190 } })), 'a dead token is explained');
ok(metaErrorText(400, { error: { code: 9, message: 'Odd' } }) === 'WhatsApp said: Odd', 'an unknown error is passed on');
ok(!maskPhone(P).includes('98765') && maskPhone(P).endsWith('10'), 'the number is masked');

console.log('\nSaved token');
const key = crypto.randomBytes(32);
const locked = lockText('EAAG-secret', key);
ok(!locked.includes('secret') && unlockText(locked, key) === 'EAAG-secret', 'locked, and opened with its key');
ok(unlockText(locked, crypto.randomBytes(32)) === '' && unlockText('junk', key) === '', 'another key or damaged text gives nothing');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
