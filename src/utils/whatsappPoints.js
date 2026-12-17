// The automatic "points earned" WhatsApp message: its text, when it goes, and
// what it costs. Used by server.js only; the sending itself is there.
import { num, pointsValue } from './loyalty.js';

const MIN = 60 * 1000;
// A saved bill is often corrected at once (edits auto-save), so its message
// waits until the bill has been left alone this long.
export const SETTLE_MS = MIN;
// Thanks for a purchase days ago only confuses: not sent after this.
export const MAX_AGE_MS = 48 * 60 * MIN;
export const RETRY_MS = [MIN, 5 * MIN, 30 * MIN, 120 * MIN];
export const OTP_PRICE = 0.115; // ₹ before GST, India
const GST = 1.18;

// Only about the bill and the points: an offer in the text makes Meta charge
// it as Marketing. The word for points is inside the values, so renaming
// "Points" needs no new approval.
// 1 name, 2 shop, 3 points earned, 4 bill number, 5 bill amount, 6 balance, 7 its value
const TEXT = {
  en: 'Hi {{1}}, thank you for shopping at {{2}}. You earned {{3}} on bill {{4}} for {{5}}. Your balance is now {{6}}, worth {{7}} in total.',
  hi: 'नमस्ते {{1}}, {{2}} से खरीदारी के लिए धन्यवाद। आपको {{3}} मिले हैं, बिल नंबर {{4}}, रकम {{5}}। अब आपका कुल बैलेंस {{6}} है, जिसकी कीमत {{7}} है।',
};
const SAMPLE = ['Priya', 'Sharma General Store', '132 points', 'INV-0412', '₹1,240', '640 points', '₹64'];

// null: no ready text in this language; the shop makes its own in Meta.
export const pointsTemplate = (cfg) => {
  const text = TEXT[String(cfg.language || '').split('_')[0]];
  return text ? {
    name: cfg.pointsTemplateName, language: cfg.language, category: 'utility',
    components: [{ type: 'body', text, example: { body_text: [SAMPLE] } }],
  } : null;
};

// Meta refuses new lines, tabs and long runs of spaces inside a value, and empty ones.
const clean = (v, fallback) => (String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || fallback);
const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const pointsValues = ({ bill, shop, earned, balance, settings }) => {
  const word = clean(settings.pointName, 'points').toLowerCase();
  const left = Math.max(0, num(balance));
  return [
    clean(bill?.data?.client?.name || bill?.clientName, 'Customer'), clean(shop, 'our shop'), `${earned} ${word}`,
    clean(bill?.invoiceNumber || bill?.id, '-'), rupees(bill?.data?.totals?.total ?? bill?.totalAmount),
    `${left} ${word}`, rupees(pointsValue(left, settings)),
  ];
};

export const pointsMessage = (cfg, phone, values = SAMPLE) => ({
  messaging_product: 'whatsapp', recipient_type: 'individual', to: String(phone).replace(/\D/g, ''), type: 'template',
  template: {
    name: cfg.pointsTemplateName, language: { code: cfg.language },
    components: [{ type: 'body', parameters: values.map((text) => ({ type: 'text', text })) }],
  },
});

// Should this save put a message in the queue? newEarn: this save gave the
// bill its first points. New bills dated in the past are imports, not sales at
// the counter; an old bill can still earn when it is paid.
export const shouldQueue = ({ settings, ready, optedOut, newEarn, isNewBill, billDate, yesterday, item, phone }) =>
  !!(settings.messages.earn && ready && !optedOut && newEarn && phone
    && (!isNewBill || String(billDate || '').slice(0, 10) >= yesterday)
    && !(item && item.phone === phone && (item.status === 'sent' || item.status === 'sending')));

// After a failed send. kind: 'network' (no internet) and 'setup' (token,
// template, payment) hold the whole queue and use up no tries; 'retry' is
// tried again later; 'final' is about this message only.
export const afterFailure = (item, kind, error, now) => {
  if (kind === 'network') return { ...item, status: 'waiting', error, sendAfter: now + MIN };
  if (kind === 'setup') return { ...item, status: 'waiting', error, sendAfter: now + 10 * MIN };
  const tries = (item.tries || 0) + 1;
  if (kind === 'final' || tries > RETRY_MS.length) return { ...item, status: 'failed', tries, error };
  return { ...item, status: 'waiting', tries, error, sendAfter: now + RETRY_MS[tries - 1] };
};

// This month's estimate, GST included.
export const monthSpend = (usage, settings) => Math.round((num(usage?.points) * num(settings.messages.price) + num(usage?.otp) * OTP_PRICE) * GST * 100) / 100;
export const overLimit = (usage, settings) => {
  const cap = settings.messages.monthlyLimit;
  return cap !== null && cap !== undefined && cap !== '' && monthSpend({ ...usage, points: num(usage?.points) + 1 }, settings) > num(cap);
};
