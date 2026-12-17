// WhatsApp OTP for redeeming loyalty points. Used by server.js only (never the
// browser): the code is made, kept (as a hash, in memory) and checked there.
// Messages go straight from this PC to Meta's WhatsApp Cloud API, from the
// shop's own WhatsApp Business number.
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';

export const GRAPH_URL = 'https://graph.facebook.com/v25.0';
export const OTP_MINUTES = 10;
export const OTP_RULES = {
  validMs: OTP_MINUTES * 60 * 1000,
  resendMs: 45 * 1000, // wait between two codes to one customer
  maxSends: 4, // the first code and 3 more...
  windowMs: 30 * 60 * 1000, // ...in 30 minutes
  maxWrong: 3, // wrong tries, over all codes, then...
  lockMs: 30 * 60 * 1000, // ...no more for 30 minutes
};

export const maskPhone = (phone) => {
  const p = String(phone || '');
  return p.length < 7 ? p : `${p.slice(0, -5).replace(/\d(?=\d{0,2}$)/g, '•')}•••${p.slice(-2)}`;
};

const waitText = (ms) => {
  const s = Math.max(1, Math.ceil(ms / 1000));
  return s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`;
};

// One store per server. now: for the tests.
export function createOtpStore({ now = Date.now, rules = OTP_RULES, makeCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0') } = {}) {
  const key = crypto.randomBytes(32);
  const hash = (phone, code) => crypto.createHmac('sha256', key).update(`${phone}:${code}`).digest();
  const byPhone = new Map(); // phone -> { sends: [ms], wrong, lockedUntil, open: { hash, points, expires } | null }
  const rec = (phone) => {
    const t = now();
    // Forget customers with nothing left to remember.
    for (const [p, r] of byPhone) {
      r.sends = r.sends.filter((x) => t - x < rules.windowMs);
      if (r.lockedUntil && r.lockedUntil <= t) { r.lockedUntil = 0; r.wrong = 0; }
      if (r.open && r.open.expires <= t) r.open = null;
      if (!r.sends.length && !r.lockedUntil && !r.open) byPhone.delete(p);
    }
    if (!byPhone.has(phone)) byPhone.set(phone, { sends: [], wrong: 0, lockedUntil: 0, open: null });
    return byPhone.get(phone);
  };
  const lockedError = (r) => ({ error: 'locked', message: `Too many wrong codes. Try again in ${waitText(r.lockedUntil - now())}.` });
  return {
    // A new code for this customer and these points: { code, undo } or { error,
    // message }. It counts as sent at once, so two clicks cannot send two;
    // undo() takes it back when the message could not be sent.
    start(phone, points) {
      const r = rec(phone);
      const t = now();
      if (r.lockedUntil) return lockedError(r);
      const last = r.sends[r.sends.length - 1];
      if (last && t - last < rules.resendMs) return { error: 'wait', message: `A code was just sent. Send another in ${waitText(rules.resendMs - (t - last))}.` };
      if (r.sends.length >= rules.maxSends) return { error: 'too-many', message: `Too many codes for this customer. Try again in ${waitText(rules.windowMs - (t - r.sends[0]))}.` };
      const code = makeCode();
      const before = r.open;
      const open = { hash: hash(phone, code), points, expires: t + rules.validMs };
      r.sends.push(t);
      r.open = open;
      return {
        code,
        undo: () => {
          const i = r.sends.indexOf(t);
          if (i >= 0) r.sends.splice(i, 1);
          if (r.open === open) r.open = before;
        },
      };
    },
    // { ok, points } once for the right code, else { error, message }.
    verify(phone, code) {
      const r = rec(phone);
      if (r.lockedUntil) return lockedError(r);
      if (!r.open) return { error: 'expired', message: 'This code has expired. Send a new one.' };
      const typed = String(code ?? '').replace(/\s/g, '');
      if (!/^\d{6}$/.test(typed)) return { error: 'format', message: 'Type the 6-digit code from the customer\'s WhatsApp.' };
      if (!crypto.timingSafeEqual(hash(phone, typed), r.open.hash)) {
        r.wrong += 1;
        if (r.wrong >= rules.maxWrong) {
          r.open = null;
          r.lockedUntil = now() + rules.lockMs;
          return lockedError(r);
        }
        const left = rules.maxWrong - r.wrong;
        return { error: 'wrong-code', message: `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` };
      }
      const { points } = r.open;
      r.open = null;
      r.wrong = 0;
      return { ok: true, points };
    },
  };
}

// ---- Meta's WhatsApp Cloud API --------------------------------------------------
// Meta's own OTP format (an Authentication template with a copy-code button):
// the code goes in the text and again in the button.
export const otpMessage = (cfg, phone, code) => ({
  messaging_product: 'whatsapp',
  recipient_type: 'individual',
  to: String(phone).replace(/\D/g, ''),
  type: 'template',
  template: {
    name: cfg.templateName,
    language: { code: cfg.language },
    components: [
      { type: 'body', parameters: [{ type: 'text', text: code }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
    ],
  },
});

export const otpTemplate = (cfg) => ({
  name: cfg.templateName,
  language: cfg.language,
  category: 'authentication',
  components: [
    { type: 'body', add_security_recommendation: true },
    { type: 'footer', code_expiration_minutes: OTP_MINUTES },
    { type: 'buttons', buttons: [{ type: 'otp', otp_type: 'copy_code' }] },
  ],
});

// Meta's error, in words the shop can act on.
export const metaErrorText = (status, body) => {
  const e = body?.error || {};
  const code = Number(e.code) || 0;
  if (code === 190 || status === 401) return 'WhatsApp did not accept the access token (wrong or expired). Paste a new one in Loyalty points › WhatsApp.';
  if (code === 132001) return 'This message is not approved by Meta yet, or its name or language is different. Check it in Loyalty points › WhatsApp.';
  if (code === 132015 || code === 132016) return 'Meta has paused or switched off this message. Check it in WhatsApp Manager.';
  if (code === 131026) return 'The message could not reach this number. Check that the customer has WhatsApp on it.';
  if (code === 131030) return 'This is a Meta test number: add the customer\'s number to its allowed list first.';
  if (code === 131042) return 'WhatsApp needs a payment method on your WhatsApp Business account.';
  if (code === 131056 || code === 130429 || code === 80007 || status === 429) return 'WhatsApp is busy or the sending limit is reached. Wait a little and try again.';
  if (code === 10 || (code >= 200 && code < 300)) return 'The access token is not allowed to send WhatsApp messages. Make one with the WhatsApp permissions.';
  const said = String(e.error_user_msg || e.message || '').slice(0, 200);
  return said ? `WhatsApp said: ${said}` : `WhatsApp answered with an error (${status}).`;
};

// What a failure means for a queue: 'setup' stops every message until the shop
// fixes it, 'retry' may work later, 'final' is about this one message.
export const metaErrorKind = (status, body) => {
  const code = Number(body?.error?.code) || 0;
  if ([190, 10, 132001, 132015, 132016, 131042].includes(code) || (code >= 200 && code < 300) || status === 401) return 'setup';
  if (status >= 500 || status === 429 || [130429, 80007, 131056, 131000, 131016, 4, 2, 1].includes(code)) return 'retry';
  return 'final';
};
const metaError = (message, kind) => Object.assign(new Error(message), { kind });

// One call to Meta. Returns the answer, or throws an Error with a message to
// show and a kind ('network', or as in metaErrorKind).
export async function callMeta(pathAndQuery, { token, body, base = GRAPH_URL, timeoutMs = 15000 }) {
  let res;
  try {
    res = await fetch(`${base}/${pathAndQuery}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    // A timeout may still have been delivered, so it uses up a try.
    throw metaError('Could not reach WhatsApp. Check the internet connection and try again.', err?.name === 'TimeoutError' ? 'retry' : 'network');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error) throw metaError(metaErrorText(res.status, data), metaErrorKind(res.status, data));
  return data || {};
}

// ---- The saved token --------------------------------------------------------------
// Locked with a key kept outside the app's folder, so a copied data folder or
// backup does not give the token away.
export const lockText = (text, key) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const out = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
};
export const unlockText = (locked, key) => {
  try {
    const [iv, tag, data] = String(locked).split('.').map((x) => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch { return ''; }
};
