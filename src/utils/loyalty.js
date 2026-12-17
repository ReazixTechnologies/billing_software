// Loyalty points: the rules, with no screens and no files (see
// docs/LOYALTY_PLAN.md). The server (server.js) runs these on every bill save,
// delete and restore, so each bill's points come from one place; the screens
// use them for previews ("Try a bill amount", "Test with last month's bills").
//
// The ledger is the truth: a list of entries, never edited. A bill's points
// are the sum of its own entries; a customer's balance is worked out from all
// of their entries (oldest points used first, expired points left out).
//
// Pure: runs in Node for scripts/loyalty-test.mjs.

export const LOYALTY_VERSION = 1;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const num = (v, d = 0) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
const posInt = (v, d = 0) => Math.max(0, Math.floor(num(v, d)));
const optNum = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

// ---- Phone numbers ---------------------------------------------------------
// The phone number is the loyalty ID. "98765 43210", "+91-98765-43210" and
// "098765 43210" are one customer: +919876543210. Other countries keep their
// own code when typed with +. Too short to be a phone: ''.
export const cleanPhone = (v) => {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  const plus = raw.startsWith('+') || raw.startsWith('00');
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('00')) d = d.slice(2);
  if (!plus) {
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) return `+91${d}`;
    if (d.length === 12 && d.startsWith('91')) return `+${d}`;
    return '';
  }
  return d.length >= 8 && d.length <= 15 ? `+${d}` : '';
};

// ---- Settings ----------------------------------------------------------------
export const BILL_TYPES_EARNING = ['tax-invoice', 'bill-of-supply', 'composition'];

export const newSlab = (over = {}) => ({
  id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
  on: true,
  name: '',
  from: 0,
  upTo: null,
  give: { kind: 'random', min: 0, max: 0, points: 0, base: 0, percent: 0, every: 100, cap: null, shape: 'even' },
  round: { to: 1, mode: 'down' },
  lucky: { chance: 0, kind: 'multiply', value: 2 },
  billTypes: [...BILL_TYPES_EARNING],
  paymentModes: null,
  weekdays: null,
  hours: null,
  customers: { kind: 'all', minBills: null },
  note: '',
  ...over,
});

export const newSlabSet = (over = {}) => ({
  id: `set${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
  name: 'New set',
  default: false,
  on: true,
  from: null,
  to: null,
  weekdays: null,
  priority: 1,
  expiry: null,
  slabs: [],
  ...over,
});

const slab = (id, name, from, upTo, min, max, roundTo = 5) => newSlab({
  id, name, from, upTo, give: { ...newSlab().give, kind: 'random', min, max }, round: { to: roundTo, mode: 'down' },
});

export const DEFAULT_LOYALTY_SETTINGS = {
  enabled: false,
  version: LOYALTY_VERSION,
  startDate: null, // bills dated before this never earn (set when turned on)
  programName: 'Rewards',
  pointName: 'Points',
  slabSets: [
    newSlabSet({
      id: 'normal', name: 'Normal', default: true,
      slabs: [
        slab('s1', 'Small', 200, 999, 2, 10, 1),
        slab('s2', 'Regular', 1000, 4999, 100, 150),
        slab('s3', 'Big', 5000, 9999, 500, 550, 10),
      ],
    }),
  ],
  match: {
    amount: 'total', // 'total' | 'taxable' | 'beforeDiscount'
    excludeProductIds: [],
    excludeHsn: [],
    countRedeemed: false,
    rule: 'range', // 'range' | 'highest'
    multiple: 'higher', // 'higher' | 'first' | 'add'
    below: { kind: 'none', every: 100, points: 1 }, // 'none' | 'perAmount' | 'fixed'
    above: { kind: 'last', every: 100, points: 1 }, // 'last' | 'none' | 'perAmount'
    gap: { kind: 'none' }, // 'none' | 'below' | 'above'
  },
  special: {
    creditBills: 'at-once', // 'at-once' | 'on-paid' | 'in-parts'
    discountedBills: 'normal', // 'normal' | 'none-above'
    maxDiscountPercent: null,
    editSameSlab: 'keep', // 'keep' | 'redraw'
    editOtherSlab: 'redraw', // 'redraw' | 'scale'
    returns: 'proportional', // 'proportional' | 'all' | 'none'
    spentOnReturn: 'negative', // 'negative' | 'refund' | 'forgive'
  },
  limits: { perBill: null, perDay: null, perMonth: null, billsPerDay: null, minBill: 0, warnPercent: 5 },
  redeem: {
    pointValue: 0.1,
    min: 100,
    step: 10,
    maxBillPercent: 100,
    minBill: 0,
    excludeProductIds: [],
    // Who says yes to a redemption: 'otp' (a code on the customer's WhatsApp) |
    // 'otp-or-pin' (owner PIN only when the code cannot be sent) | 'pin' | 'confirm'
    redeemBy: 'otp',
    approval: 'pin', // changes by hand: 'pin' (owner PIN) | 'confirm' (a confirmation only)
    earnOnRedeemed: 'money-part', // 'no' | 'money-part' | 'whole'
  },
  expiry: { mode: 'never', days: 365, months: 12, date: '03-31', inactiveMonths: 12, order: 'oldest' },
  // How redeemed points sit on the bill. Step 1 builds 'payment' (GST on the
  // full value, points pay part or all of it); see LOYALTY_PLAN.md 5.3.
  gstTreatment: 'payment',
  bill: { showEarned: true, showSlab: false, showBalance: true, showValue: true },
  // The WhatsApp message after a bill. price: ₹ per message before GST;
  // monthlyLimit: ₹ for all WhatsApp messages (null = none). OTPs always go.
  messages: { earn: true, monthlyLimit: 300, price: 0.115 },
};

export const LOYALTY_PRESETS = {
  simple: {
    label: 'Simple',
    help: 'One set: small, regular and big bills. About 1% back.',
    apply: (s) => ({ ...s, slabSets: DEFAULT_LOYALTY_SETTINGS.slabSets.map((x) => JSON.parse(JSON.stringify(x))), redeem: { ...s.redeem, pointValue: 0.1, min: 100, step: 10 } }),
  },
  kirana: {
    label: 'Kirana / daily needs',
    help: 'Small frequent bills: points from ₹100, used in steps of 10, at most 10% of a bill.',
    apply: (s) => ({
      ...s,
      slabSets: [newSlabSet({
        id: 'normal', name: 'Normal', default: true,
        slabs: [slab('k1', 'Daily', 100, 499, 1, 5, 1), slab('k2', 'Weekly', 500, 1999, 5, 20, 1), slab('k3', 'Monthly', 2000, null, 20, 40, 5)],
      })],
      redeem: { ...s.redeem, pointValue: 1, min: 50, step: 10, maxBillPercent: 10 },
    }),
  },
  fashion: {
    label: 'Fashion / electronics',
    help: 'Bigger bills with a lucky bonus, and points only on paid bills (returns are common).',
    apply: (s) => ({
      ...s,
      slabSets: [newSlabSet({
        id: 'normal', name: 'Normal', default: true,
        slabs: [
          slab('f1', 'Regular', 1000, 4999, 100, 150),
          newSlab({ ...slab('f2', 'Big', 5000, 19999, 500, 550, 10), lucky: { chance: 0.05, kind: 'multiply', value: 2 } }),
          newSlab({ id: 'f3', name: 'Premium', from: 20000, upTo: null, give: { ...newSlab().give, kind: 'percent', percent: 1, cap: 1000 }, round: { to: 10, mode: 'down' } }),
        ],
      })],
      special: { ...s.special, creditBills: 'on-paid' },
      redeem: { ...s.redeem, pointValue: 0.1, min: 500, step: 50 },
    }),
  },
};

// Settings as stored -> settings with every field present and of the right
// kind. Unknown fields are kept (a later version may have written them).
export const normalizeLoyaltySettings = (raw) => {
  const d = DEFAULT_LOYALTY_SETTINGS;
  const s = raw && typeof raw === 'object' ? raw : {};
  const sets = Array.isArray(s.slabSets) ? s.slabSets : d.slabSets;
  const out = {
    ...d, ...s,
    version: LOYALTY_VERSION,
    enabled: !!s.enabled,
    match: { ...d.match, ...(s.match || {}), below: { ...d.match.below, ...(s.match?.below || {}) }, above: { ...d.match.above, ...(s.match?.above || {}) }, gap: { ...d.match.gap, ...(s.match?.gap || {}) } },
    special: { ...d.special, ...(s.special || {}) },
    limits: { ...d.limits, ...(s.limits || {}) },
    redeem: { ...d.redeem, ...(s.redeem || {}) },
    expiry: { ...d.expiry, ...(s.expiry || {}) },
    bill: { ...d.bill, ...(s.bill || {}) },
    messages: { ...d.messages, ...(s.messages || {}) },
    slabSets: sets.map((set) => ({
      ...newSlabSet(), ...set,
      slabs: (Array.isArray(set?.slabs) ? set.slabs : []).map((sl) => {
        const base = newSlab();
        return { ...base, ...sl, give: { ...base.give, ...(sl?.give || {}) }, round: { ...base.round, ...(sl?.round || {}) }, lucky: { ...base.lucky, ...(sl?.lucky || {}) }, customers: { ...base.customers, ...(sl?.customers || {}) } };
      }),
    })),
  };
  if (!out.slabSets.some((x) => x.default) && out.slabSets[0]) out.slabSets[0] = { ...out.slabSets[0], default: true };
  return out;
};

// ---- Dates -----------------------------------------------------------------------
const ymd = (d) => {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const parseYmd = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (s, n) => { const x = parseYmd(s); x.setDate(x.getDate() + n); return ymd(x); };
const addMonths = (s, n) => {
  const x = parseYmd(s); const day = x.getDate();
  x.setDate(1); x.setMonth(x.getMonth() + n);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return ymd(x);
};
const weekdayOf = (s) => parseYmd(s).getDay(); // 0 = Sunday

// The slab set for a bill's date: the highest priority set that is on, in
// its dates and on its weekdays; else the default set.
export const activeSlabSet = (settings, date) => {
  const sets = (settings?.slabSets || []).filter((x) => x.on !== false);
  const day = String(date || '').slice(0, 10);
  const fits = (x) => (!x.from || day >= x.from) && (!x.to || day <= x.to)
    && (!Array.isArray(x.weekdays) || !x.weekdays.length || x.weekdays.includes(weekdayOf(day)));
  const dated = sets.filter((x) => !x.default && (x.from || x.to || (Array.isArray(x.weekdays) && x.weekdays.length)) && fits(x))
    .sort((a, b) => num(b.priority) - num(a.priority));
  return dated[0] || sets.find((x) => x.default) || null;
};

// When points earned on `date` expire, or null.
export const expiryFor = (settings, date, set = null) => {
  const e = set?.expiry && set.expiry.mode ? set.expiry : settings?.expiry;
  if (!e || e.mode === 'never' || e.mode === 'inactive') return null;
  const day = String(date).slice(0, 10);
  if (e.mode === 'days') return addDays(day, Math.max(1, posInt(e.days, 365)));
  if (e.mode === 'months') return addMonths(day, Math.max(1, posInt(e.months, 12)));
  if (e.mode === 'on-date' && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date))) return e.date;
  if (e.mode === 'date') {
    const md = /^\d{2}-\d{2}$/.test(String(e.date)) ? e.date : '03-31';
    const thisYear = `${day.slice(0, 4)}-${md}`;
    return thisYear >= day ? thisYear : `${Number(day.slice(0, 4)) + 1}-${md}`;
  }
  return null;
};

// ---- The bill amount used for points ------------------------------------------
const loyaltyPaid = (bill) => r2((bill?.payments || []).filter((p) => p?.source === 'loyalty' || p?.mode === 'loyalty-points')
  .reduce((s, p) => s + (Number(p.amount) || 0), 0));

const lineValue = (line, kind) => {
  if (!line) return 0;
  if (kind === 'taxable') return num(line.taxable);
  if (kind === 'beforeDiscount') return num(line.gross);
  return num(line.taxable) + num(line.tax) + num(line.cess);
};

// The amount a bill's points are worked out on, after leaving out products
// that earn nothing and (unless the shop counts them) points used on it.
export const billPointsAmount = (bill, settings, products = []) => {
  const t = bill?.data?.totals || {};
  const kind = settings?.match?.amount || 'total';
  let amount = kind === 'taxable' ? num(t.taxableAmount) : kind === 'beforeDiscount' ? num(t.subtotal) : num(t.total ?? bill?.totalAmount);
  const exIds = new Set(settings?.match?.excludeProductIds || []);
  const exHsn = new Set((settings?.match?.excludeHsn || []).map((h) => String(h).trim()).filter(Boolean));
  const noPoints = new Set((products || []).filter((p) => p?.noPoints).map((p) => p.id));
  const items = bill?.data?.items || [];
  const lines = Array.isArray(t.lines) ? t.lines : [];
  let excluded = 0;
  items.forEach((it, i) => {
    if (it?.isCharge) return;
    const hsn = String(it?.hsn || '').trim();
    if ((it?.productId && (exIds.has(it.productId) || noPoints.has(it.productId))) || (hsn && exHsn.has(hsn))) {
      excluded += lineValue(lines[i], kind);
    }
  });
  amount -= excluded;
  if (!settings?.match?.countRedeemed) {
    const used = loyaltyPaid(bill);
    const total = num(t.total ?? bill?.totalAmount);
    if (used > 0 && total > 0) amount -= amount * Math.min(1, used / total);
  }
  return { amount: r2(Math.max(0, amount)), excluded: r2(excluded) };
};

// ---- Drawing points ----------------------------------------------------------------
// A number in [0, 1) shaped as the shop chose.
const shaped = (rng, shape) => {
  if (shape === 'low') { const a = rng(); return a * a; }
  if (shape === 'high') { const a = rng(); return 1 - (1 - a) * (1 - a); }
  if (shape === 'middle') return (rng() + rng() + rng()) / 3;
  return rng();
};
const randomBetween = (min, max, rng, shape) => {
  const lo = Math.min(min, max), hi = Math.max(min, max);
  return Math.min(hi, lo + Math.floor(shaped(rng, shape) * (hi - lo + 1)));
};
export const roundPoints = (points, round) => {
  const to = Math.max(1, posInt(round?.to, 1));
  const f = round?.mode === 'up' ? Math.ceil : round?.mode === 'nearest' ? Math.round : Math.floor;
  return Math.max(0, f(points / to) * to);
};

// Points for one slab on `amount`: { points, drawn, lucky }. `drawn` is the
// number before the lucky bonus (kept so an edit can give the same number).
export const drawSlab = (sl, amount, rng = Math.random, keepDrawn = null) => {
  const g = sl?.give || {};
  let drawn;
  if (keepDrawn !== null && keepDrawn !== undefined) drawn = keepDrawn;
  else if (g.kind === 'fixed') drawn = posInt(g.points);
  else if (g.kind === 'percent') drawn = (amount * num(g.percent)) / 100;
  else if (g.kind === 'perAmount') drawn = num(g.every) > 0 ? Math.floor(amount / num(g.every)) * num(g.points, 1) : 0;
  else if (g.kind === 'fixedRandom') drawn = posInt(g.base) + randomBetween(posInt(g.min), posInt(g.max), rng, g.shape);
  else drawn = randomBetween(posInt(g.min), posInt(g.max), rng, g.shape);
  if (keepDrawn === null || keepDrawn === undefined) {
    drawn = roundPoints(drawn, sl?.round);
    if ((g.kind === 'percent' || g.kind === 'perAmount') && optNum(g.cap) !== null) drawn = Math.min(drawn, posInt(g.cap));
  }
  let points = drawn;
  let lucky = false;
  const l = sl?.lucky || {};
  if (num(l.chance) > 0 && rng() < num(l.chance)) {
    lucky = true;
    points = l.kind === 'add' ? points + posInt(l.value) : Math.floor(points * Math.max(1, num(l.value, 2)));
  }
  return { points: posInt(points), drawn: posInt(drawn), lucky };
};

// ---- Which slab --------------------------------------------------------------------
const paidModes = (bill) => [...new Set((bill?.payments || [])
  .filter((p) => !(p?.source === 'loyalty' || p?.mode === 'loyalty-points') && num(p?.amount) > 0)
  .map((p) => p.mode || 'cash'))];

// Does this slab apply to this bill and customer (everything but the amount)?
export const slabApplies = (sl, ctx) => {
  if (sl?.on === false) return false;
  const type = ctx.billType || 'tax-invoice';
  if (Array.isArray(sl.billTypes) && !sl.billTypes.includes(type)) return false;
  if (Array.isArray(sl.paymentModes) && sl.paymentModes.length && ctx.modes?.length) {
    if (ctx.modes.some((m) => !sl.paymentModes.includes(m))) return false;
  }
  if (Array.isArray(sl.weekdays) && sl.weekdays.length && !sl.weekdays.includes(weekdayOf(ctx.date))) return false;
  if (sl.hours && sl.hours.from !== undefined && sl.hours.to !== undefined && ctx.hour !== undefined && ctx.hour !== null) {
    const { from, to } = sl.hours;
    const inside = from <= to ? ctx.hour >= from && ctx.hour < to : ctx.hour >= from || ctx.hour < to;
    if (!inside) return false;
  }
  const c = sl.customers || {};
  const bills = ctx.customerBills || 0;
  if (c.kind === 'new' && bills > 0) return false;
  if (c.kind === 'returning' && bills === 0) return false;
  if (c.kind === 'minBills' && bills < posInt(c.minBills)) return false;
  return true;
};

const upToOf = (sl) => (optNum(sl.upTo) === null ? Infinity : num(sl.upTo));

// The slabs for an amount, and how they were found: { slabs, via }.
// via: 'range' | 'highest' | 'below' | 'above' | 'gap' | 'none'
export const findSlabs = (settings, set, amount, ctx) => {
  const m = settings.match;
  const usable = (set?.slabs || []).filter((sl) => slabApplies(sl, ctx));
  if (!usable.length) return { slabs: [], via: 'none' };
  let hits;
  if (m.rule === 'highest') {
    const reached = usable.filter((sl) => num(sl.from) <= amount);
    const top = Math.max(...reached.map((sl) => num(sl.from)));
    hits = reached.filter((sl) => num(sl.from) === top);
  } else {
    hits = usable.filter((sl) => num(sl.from) <= amount && amount <= upToOf(sl));
  }
  if (hits.length) return { slabs: hits, via: m.rule === 'highest' ? 'highest' : 'range' };
  const lowest = Math.min(...usable.map((sl) => num(sl.from)));
  const highestUp = Math.max(...usable.map(upToOf));
  if (amount < lowest) return { slabs: [], via: 'below' };
  if (amount > highestUp) {
    if (m.above?.kind === 'last') {
      const last = usable.reduce((a, b) => (num(b.from) > num(a.from) ? b : a));
      return { slabs: [last], via: 'above' };
    }
    return { slabs: [], via: 'above' };
  }
  if (m.gap?.kind === 'below') {
    const under = usable.filter((sl) => upToOf(sl) < amount).reduce((a, b) => (!a || upToOf(b) > upToOf(a) ? b : a), null);
    return { slabs: under ? [under] : [], via: 'gap' };
  }
  if (m.gap?.kind === 'above') {
    const over = usable.filter((sl) => num(sl.from) > amount).reduce((a, b) => (!a || num(b.from) < num(a.from) ? b : a), null);
    return { slabs: over ? [over] : [], via: 'gap' };
  }
  return { slabs: [], via: 'gap' };
};

// Points outside every slab (below the first, above the last): the shop's
// "points per ₹X" or a fixed number, or none.
const outsidePoints = (rule, amount) => {
  if (rule?.kind === 'perAmount' && num(rule.every) > 0) return Math.floor(amount / num(rule.every)) * num(rule.points, 1);
  if (rule?.kind === 'fixed') return posInt(rule.points);
  return 0;
};

// ---- Points for one bill --------------------------------------------------------------
// ctx: { products, rng, hour, prior (this bill's last earn draw, or null),
//        customerBills (other bills that earned), earnedToday, earnedMonth,
//        billsToday (other bills that earned today) }
// Returns { points, amount, slabSet, slab, slabName, draw, reason }.
export const pointsForBill = (bill, settings, ctx = {}) => {
  const s = settings;
  const none = (reason, extra = {}) => ({ points: 0, amount: 0, slabSet: null, slab: null, slabName: '', draw: null, reason, ...extra });
  const type = bill?.invoiceType || bill?.data?.invoiceType || 'tax-invoice';
  if (!BILL_TYPES_EARNING.includes(type)) return none('bill-type');
  if (bill?.status === 'cancelled') return none('cancelled');
  const date = String(bill?.invoiceDate || bill?.data?.details?.invoiceDate || '').slice(0, 10);
  if (!date) return none('no-date');
  const { amount: fullAmount } = billPointsAmount(bill, s, ctx.products);
  let amount = fullAmount;
  const total = num(bill?.data?.totals?.total ?? bill?.totalAmount);

  // Unpaid bills: at once, only when paid, or in parts as payments come.
  const paid = r2((bill?.payments || []).reduce((t, p) => t + num(p?.amount), 0));
  const fullyPaid = bill?.status === 'paid' || (total > 0 && paid >= total - 0.01);
  if (s.special.creditBills === 'on-paid' && !fullyPaid) return none('unpaid', { amount });
  if (s.special.creditBills === 'in-parts' && !fullyPaid && total > 0) amount = r2(amount * Math.min(1, paid / total));

  // Heavily discounted bills.
  if (s.special.discountedBills === 'none-above' && optNum(s.special.maxDiscountPercent) !== null) {
    const t = bill?.data?.totals || {};
    const gross = num(t.subtotal);
    const disc = num(t.totalDiscount) + num(t.invoiceDiscountAmount);
    if (gross > 0 && (disc / gross) * 100 > num(s.special.maxDiscountPercent)) return none('discount', { amount });
  }
  if (amount < num(s.limits.minBill)) return none('min-bill', { amount });

  const set = activeSlabSet(s, date);
  if (!set) return none('no-set', { amount });
  const sctx = { billType: type, modes: paidModes(bill), date, hour: ctx.hour, customerBills: ctx.customerBills || 0 };
  const { slabs, via } = findSlabs(s, set, amount, sctx);
  const rng = ctx.rng || Math.random;

  let points = 0;
  let picked = null;
  let draw = null;
  if (slabs.length) {
    const draws = slabs.map((sl) => {
      const random = ['random', 'fixedRandom'].includes(sl.give?.kind);
      let keep = null;
      if (random && ctx.prior && ctx.prior.slabSet === set.id && ctx.prior.slab === sl.id && s.special.editSameSlab === 'keep') keep = ctx.prior.drawn;
      else if (random && ctx.prior && ctx.prior.slabSet && s.special.editOtherSlab === 'scale' && num(ctx.prior.amount) > 0) {
        keep = roundPoints((num(ctx.prior.drawn) * amount) / num(ctx.prior.amount), sl.round);
      }
      const d = drawSlab(sl, amount, rng, keep);
      if (keep !== null && ctx.prior?.lucky) {
        // The lucky bonus was won once; an edit keeps it.
        const l = sl.lucky || {};
        d.lucky = true;
        d.points = l.kind === 'add' ? d.drawn + posInt(l.value) : Math.floor(d.drawn * Math.max(1, num(l.value, 2)));
      }
      return { sl, d };
    });
    let chosen;
    if (s.match.multiple === 'add' && draws.length > 1) {
      points = draws.reduce((t, x) => t + x.d.points, 0);
      chosen = draws[0];
      draw = { kind: 'add', drawn: points, lucky: draws.some((x) => x.d.lucky), amount, parts: draws.map((x) => ({ slab: x.sl.id, drawn: x.d.drawn, lucky: x.d.lucky })) };
    } else {
      chosen = s.match.multiple === 'first' ? draws[0] : draws.reduce((a, b) => (b.d.points > a.d.points ? b : a));
      points = chosen.d.points;
      draw = { kind: chosen.sl.give?.kind || 'random', min: chosen.sl.give?.min, max: chosen.sl.give?.max, drawn: chosen.d.drawn, lucky: chosen.d.lucky, amount };
    }
    picked = chosen.sl;
  } else if (via === 'below') {
    points = outsidePoints(s.match.below, amount);
    draw = { kind: 'below', drawn: points, lucky: false, amount };
  } else if (via === 'above') {
    points = outsidePoints(s.match.above, amount);
    draw = { kind: 'above', drawn: points, lucky: false, amount };
  }
  if (!points) return none(via === 'none' ? 'no-slab' : `no-points-${via}`, { amount, slabSet: set.id });

  // Limits: per bill, per day, per month, bills per day.
  let reason = '';
  if (optNum(s.limits.billsPerDay) !== null && (ctx.billsToday || 0) >= posInt(s.limits.billsPerDay)) return none('bills-per-day', { amount, slabSet: set.id });
  if (optNum(s.limits.perBill) !== null && points > posInt(s.limits.perBill)) { points = posInt(s.limits.perBill); reason = 'capped-bill'; }
  if (optNum(s.limits.perDay) !== null) {
    const room = Math.max(0, posInt(s.limits.perDay) - (ctx.earnedToday || 0));
    if (points > room) { points = room; reason = 'capped-day'; }
  }
  if (optNum(s.limits.perMonth) !== null) {
    const room = Math.max(0, posInt(s.limits.perMonth) - (ctx.earnedMonth || 0));
    if (points > room) { points = room; reason = 'capped-month'; }
  }
  return { points, amount, slabSet: set.id, slab: picked?.id || null, slabName: picked?.name || '', draw, reason };
};

// ---- Balances ------------------------------------------------------------------------
// Entry types. Positive: earn, redeem-reverse, adjust (+). Negative:
// earn-reverse, redeem, adjust (-). Every entry has { phone, points, at,
// date, billId?, expiresOn? }.
const entryDate = (e) => String(e.date || e.at || '').slice(0, 10);

// Balance of one customer's entries on `today`: oldest points are used first
// (or soonest to expire, as the shop chose); points past their expiry date
// are not counted. Returns { balance, earned, used, expired, lots, lastVisit }.
export const balanceOf = (entries, today, settings = DEFAULT_LOYALTY_SETTINGS) => {
  const list = [...(entries || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const lots = [];
  let negative = 0; // points used that no lot covered (balance below zero)
  let earned = 0, used = 0, expired = 0;
  let lastVisit = null;
  const order = settings?.expiry?.order === 'soonest' ? 'soonest' : 'oldest';
  const inactive = settings?.expiry?.mode === 'inactive' ? Math.max(1, posInt(settings.expiry.inactiveMonths, 12)) : null;

  const expireUpTo = (day) => {
    for (const lot of lots) {
      if (lot.left > 0 && lot.expiresOn && lot.expiresOn < day) { expired += lot.left; lot.expired = (lot.expired || 0) + lot.left; lot.left = 0; }
    }
    if (inactive && lastVisit && addMonths(lastVisit, inactive) < day) {
      for (const lot of lots) if (lot.left > 0) { expired += lot.left; lot.expired = (lot.expired || 0) + lot.left; lot.left = 0; }
    }
  };
  const take = (points, preferBillId) => {
    let need = points;
    const pick = [...lots].filter((l) => l.left > 0).sort((a, b) => {
      if (preferBillId) {
        const pa = a.billId === preferBillId ? 0 : 1, pb = b.billId === preferBillId ? 0 : 1;
        if (pa !== pb) return pa - pb;
      }
      if (order === 'soonest') return String(a.expiresOn || '9999').localeCompare(String(b.expiresOn || '9999')) || String(a.at).localeCompare(String(b.at));
      return String(a.at).localeCompare(String(b.at));
    });
    for (const lot of pick) {
      if (need <= 0) break;
      const n = Math.min(lot.left, need);
      lot.left -= n; need -= n;
    }
    if (need > 0) negative += need;
  };

  for (const e of list) {
    const day = entryDate(e);
    expireUpTo(day);
    const p = num(e.points);
    if (p > 0) {
      // Points coming in first pay back a balance below zero.
      let add = p;
      if (negative > 0) { const n = Math.min(negative, add); negative -= n; add -= n; }
      lots.push({ id: e.id, billId: e.billId || null, at: e.at, expiresOn: e.expiresOn || null, points: p, left: add });
      if (e.type === 'earn') earned += p;
      // Points a changed or deleted bill gives back were not really used.
      if (e.type === 'redeem-reverse') used -= p;
      if (e.type === 'earn') lastVisit = !lastVisit || day > lastVisit ? day : lastVisit;
    } else if (p < 0) {
      take(-p, e.type === 'earn-reverse' ? e.billId : null);
      if (e.type === 'redeem') used += -p;
      if (e.type === 'earn-reverse') earned += p;
    }
  }
  expireUpTo(String(today).slice(0, 10));
  const balance = lots.reduce((t, l) => t + l.left, 0) - negative;
  const soonest = lots.filter((l) => l.left > 0 && l.expiresOn).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0];
  return { balance, earned, used, expired, lastVisit, nextExpiry: soonest ? { date: soonest.expiresOn, points: soonest.left } : null };
};

export const pointsValue = (points, settings) => r2(num(points) * num(settings?.redeem?.pointValue, 0.1));
export const pointsForValue = (value, settings) => {
  const pv = num(settings?.redeem?.pointValue, 0.1);
  return pv > 0 ? Math.round(num(value) / pv) : 0;
};

// Can `points` be redeemed now? { ok, error, max } — max is the most this
// customer can redeem on a bill of `billTotal` (or with no bill: balance).
export const redeemCheck = (settings, balance, points, billTotal = null) => {
  const r = settings.redeem;
  const step = Math.max(1, posInt(r.step, 1));
  const min = posInt(r.min);
  let max = Math.max(0, Math.floor(balance / step) * step);
  if (billTotal !== null) {
    const pv = num(r.pointValue, 0.1);
    const byPercent = pv > 0 ? Math.floor(((num(billTotal) * num(r.maxBillPercent, 100)) / 100) / pv) : 0;
    max = Math.min(max, Math.floor(byPercent / step) * step);
  }
  const p = posInt(points);
  if (balance < min) return { ok: false, error: `At least ${min} points are needed to redeem. Balance: ${balance}.`, max: 0 };
  if (billTotal !== null && num(billTotal) < num(r.minBill)) return { ok: false, error: `Points can be used on bills of ₹${num(r.minBill)} or more.`, max: 0 };
  if (!p) return { ok: false, error: 'Type how many points to redeem.', max };
  if (p < min) return { ok: false, error: `Redeem at least ${min} points.`, max };
  if (p % step) return { ok: false, error: `Redeem in steps of ${step} points.`, max };
  if (p > balance) return { ok: false, error: `Only ${balance} points available.`, max };
  if (p > max) return { ok: false, error: `At most ${max} points can be used${billTotal !== null ? ' on this bill' : ''}.`, max };
  return { ok: true, error: '', max };
};

// ---- Reconciling one bill with the ledger -----------------------------------------------
// What `ledger` already holds for this bill, per phone: { [phone]: { earn,
// redeem } } (redeem negative), plus the last earn draw.
export const billState = (ledger, billId) => {
  const byPhone = {};
  let prior = null;
  for (const e of ledger || []) {
    if (e.billId !== billId) continue;
    const s = byPhone[e.phone] || (byPhone[e.phone] = { earn: 0, redeem: 0, redeemValue: 0 });
    if (e.type === 'earn' || e.type === 'earn-reverse') s.earn += num(e.points);
    if (e.type === 'redeem' || e.type === 'redeem-reverse') {
      s.redeem += num(e.points);
      s.redeemValue += e.type === 'redeem' ? num(e.value) : -num(e.value);
    }
    if ((e.type === 'earn' || e.type === 'earn-reverse') && e.draw) prior ={ slabSet: e.slabSet, slab: e.slab, drawn: e.draw.drawn, lucky: !!e.draw.lucky, amount: e.draw.amount, at: e.at };
  }
  return { byPhone, prior };
};

// Points for the rupees a bill pays with points. What it already used keeps the
// point value of that day, so a bill can still be changed after the shop gives
// points another value; only what is added now goes at today's value.
const redeemPointsFor = (value, have, settings) => {
  const had = have && have.redeem < 0 && have.redeemValue > 0 ? have.redeemValue : 0;
  const kept = Math.min(value, had);
  return (kept > 0 ? Math.round((kept * -have.redeem) / had) : 0) + pointsForValue(r2(value - kept), settings);
};

// The customer's history that the limits and "new / returning" need, not
// counting this bill.
export const customerStats = (ledger, phone, billId, date) => {
  const earnBills = new Set();
  const today = new Set();
  let earnedToday = 0, earnedMonth = 0;
  for (const e of ledger || []) {
    if (e.phone !== phone || e.billId === billId) continue;
    const d = entryDate(e);
    if (e.type === 'earn' || e.type === 'earn-reverse') {
      if (e.billId) earnBills.add(e.billId);
      if (d === date) { earnedToday += num(e.points); if (e.billId) today.add(e.billId); }
      if (d.slice(0, 7) === String(date).slice(0, 7)) earnedMonth += num(e.points);
    }
  }
  return { customerBills: earnBills.size, billsToday: today.size, earnedToday: Math.max(0, earnedToday), earnedMonth: Math.max(0, earnedMonth) };
};

const newEntryId = () => `le_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// The entries that bring the ledger in line with this bill, and the record to
// keep on the bill. `removed`: the bill was deleted (points go back).
// opts: { ledger, products, rng, now (Date), hour, allBills (for credit notes),
//         ticket ({ phone, points } approved for this bill, or null), by,
//         trustRedeem (restored from Trash: no new approval needed) }
// Returns { entries, applied, error } — with an error nothing is written.
export const reconcileBill = (bill, settings, opts = {}) => {
  const s = settings;
  const ledger = opts.ledger || [];
  const now = opts.now || new Date();
  const at = now.toISOString();
  const billId = bill?.id;
  if (!billId) return { entries: [], applied: null, error: '' };
  const state = billState(ledger, billId);
  const hasHistory = Object.keys(state.byPhone).length > 0;
  const removed = !!opts.removed;
  const cancelled = bill?.status === 'cancelled';
  const date = String(bill?.invoiceDate || bill?.data?.details?.invoiceDate || ymd(now)).slice(0, 10);

  // Switched off: no new points. Deletes and cancels still give back what the
  // bill had, so balances stay true.
  if (!s.enabled && !removed && !cancelled) return { entries: [], applied: null, error: '' };
  if (!hasHistory && (removed || cancelled)) return { entries: [], applied: null, error: '' };
  if (!removed && !cancelled && s.startDate && date < s.startDate && !hasHistory) return { entries: [], applied: null, error: '' };

  const phone = cleanPhone(bill?.data?.client?.phone);
  const type = bill?.invoiceType || bill?.data?.invoiceType || 'tax-invoice';
  const want = {}; // phone -> { earn, redeem, meta }
  const wantFor = (p) => (want[p] || (want[p] = { earn: 0, redeem: 0 }));
  let earnInfo = null;
  let redeemValue = 0;
  let note = '';

  if (!removed && !cancelled) {
    if (type === 'credit-note') {
      // Points taken back for goods returned, from the original bill's customer.
      const ref = String(bill?.data?.details?.originalInvoiceRef || '').trim();
      const orig = ref ? (opts.allBills || []).find((b) => b.id === ref || b.invoiceNumber === ref) : null;
      if (orig && s.special.returns !== 'none') {
        const os = billState(ledger, orig.id);
        for (const [p, v] of Object.entries(os.byPhone)) {
          if (v.earn <= 0) continue;
          const origTotal = num(orig?.data?.totals?.total ?? orig.totalAmount);
          const cnTotal = num(bill?.data?.totals?.total ?? bill.totalAmount);
          const take = s.special.returns === 'all' || origTotal <= 0 ? v.earn : Math.floor((v.earn * Math.min(1, cnTotal / origTotal)));
          if (take > 0) wantFor(p).earn = -take;
        }
        note = `Goods returned on ${ref}`;
      }
    } else if (phone && BILL_TYPES_EARNING.includes(type)) {
      redeemValue = loyaltyPaid(bill);
      const redeemPoints = redeemPointsFor(redeemValue, state.byPhone[phone], s);
      const stats = customerStats(ledger, phone, billId, date);
      const res = pointsForBill(bill, s, { ...stats, products: opts.products, rng: opts.rng, hour: opts.hour ?? now.getHours(), prior: state.prior });
      let earn = res.points;
      if (redeemPoints > 0 && s.redeem.earnOnRedeemed === 'no') earn = 0;
      wantFor(phone).earn = earn;
      wantFor(phone).redeem = -redeemPoints;
      earnInfo = res;
    }
  }

  // The rupees paid with points on this bill now, for one customer.
  const redeemValueFor = (p) => (p === phone && want[p]?.redeem ? redeemValue : 0);
  const entries = [];
  const phones = new Set([...Object.keys(state.byPhone), ...Object.keys(want)]);
  let redeemNeeded = 0;
  for (const p of phones) {
    const have = state.byPhone[p] || { earn: 0, redeem: 0 };
    const w = want[p] || { earn: 0, redeem: 0 };
    const dEarn = w.earn - have.earn;
    const dRedeem = w.redeem - have.redeem; // negative: more points used now
    if (dRedeem < 0) redeemNeeded += -dRedeem;
    if (dEarn) {
      const base = { id: newEntryId(), at, date, phone: p, billId, invoiceNumber: bill.invoiceNumber || billId, by: opts.by || '' };
      if (dEarn > 0) {
        entries.push({
          ...base, type: 'earn', points: dEarn,
          slabSet: earnInfo?.slabSet || null, slab: earnInfo?.slab || null, slabName: earnInfo?.slabName || '',
          draw: earnInfo?.draw || null,
          expiresOn: expiryFor(s, date, (s.slabSets || []).find((x) => x.id === earnInfo?.slabSet)),
          note: note || (have.earn ? 'Bill changed' : ''),
        });
      } else {
        entries.push({
          ...base, type: 'earn-reverse', points: dEarn,
          note: note || (removed ? 'Bill deleted' : cancelled ? 'Bill cancelled' : 'Bill changed'),
          // A changed bill keeps its new draw on record, for the next edit.
          ...(earnInfo && p === phone && w.earn > 0 ? { slabSet: earnInfo.slabSet, slab: earnInfo.slab, draw: earnInfo.draw } : {}),
        });
      }
    } else if (earnInfo && p === phone && w.earn > 0 && earnInfo.draw && state.prior
      && (state.prior.slab !== earnInfo.slab || state.prior.drawn !== earnInfo.draw.drawn)) {
      // Same points, new draw (another slab giving the same number): keep it.
      entries.push({ id: newEntryId(), at, date, phone: p, billId, invoiceNumber: bill.invoiceNumber || billId, type: 'earn', points: 0, slabSet: earnInfo.slabSet, slab: earnInfo.slab, slabName: earnInfo.slabName, draw: earnInfo.draw, note: 'Bill changed', by: opts.by || '' });
    }
    if (dRedeem) {
      entries.push({
        id: newEntryId(), at, date, phone: p, billId, invoiceNumber: bill.invoiceNumber || billId, by: opts.by || '',
        type: dRedeem < 0 ? 'redeem' : 'redeem-reverse', points: dRedeem,
        value: r2(Math.abs(redeemValueFor(p) - (have.redeemValue || 0))),
        note: dRedeem < 0 ? '' : removed ? 'Bill deleted' : cancelled ? 'Bill cancelled' : 'Bill changed',
        ...(dRedeem < 0 ? { approvedBy: opts.ticket?.approvedBy || '' } : {}),
      });
    }
  }

  // More points used than before: needs an approved redemption for this
  // customer, and the points must still be there.
  // A bill restored from Trash: its points were approved when first saved.
  if (redeemNeeded > 0 && !opts.trustRedeem) {
    const t = opts.ticket;
    if (!t || t.phone !== phone || num(t.points) < redeemNeeded) {
      return { entries: [], applied: null, error: 'Points on this bill need approval first: use Redeem points, then save again.' };
    }
    const bal = balanceOf(ledger.filter((e) => e.phone === phone), date, s).balance;
    // This bill's own earlier entries are already in the balance.
    if (bal < redeemNeeded) return { entries: [], applied: null, error: `Only ${bal} points are left for this customer.` };
  }

  // Returns after the points were spent: the shop's choice.
  let refundDeduct = 0;
  if (type === 'credit-note' || removed || cancelled) {
    const mode = s.special.spentOnReturn;
    if (mode !== 'negative') {
      for (const e of entries) {
        if (e.type !== 'earn-reverse') continue;
        const bal = balanceOf(ledger.filter((x) => x.phone === e.phone), date, s).balance;
        const short = Math.max(0, -e.points - Math.max(0, bal));
        if (short > 0) {
          if (mode === 'refund') refundDeduct += pointsValue(short, s);
          e.points += short; // never below zero
          e.note = `${e.note}${e.note ? '; ' : ''}${short} already spent${mode === 'refund' ? `: take ₹${pointsValue(short, s)} from the refund` : ''}`;
        }
      }
    }
  }
  const kept = entries.filter((e) => e.points !== 0 || e.draw);

  const after = {};
  for (const p of phones) after[p] = { earn: (state.byPhone[p]?.earn || 0), redeem: (state.byPhone[p]?.redeem || 0) };
  for (const e of kept) {
    const a = after[e.phone];
    if (e.type === 'earn' || e.type === 'earn-reverse') a.earn += e.points;
    else a.redeem += e.points;
  }
  const mine = after[phone] || { earn: 0, redeem: 0 };
  const applied = (removed || (!phone && type !== 'credit-note')) && !kept.length ? null : {
    phone: phone || null,
    earned: mine.earn,
    redeemed: -mine.redeem,
    redeemValue: r2(redeemValue),
    slabSet: earnInfo?.slabSet || null,
    slab: earnInfo?.slab || null,
    slabName: earnInfo?.slabName || '',
    lucky: !!earnInfo?.draw?.lucky,
    reason: earnInfo?.reason || '',
    ...(type === 'credit-note' ? { reversed: kept.filter((e) => e.type === 'earn-reverse').reduce((t, e) => t - e.points, 0) } : {}),
    ...(refundDeduct ? { refundDeduct: r2(refundDeduct) } : {}),
  };
  return { entries: kept, applied, error: '' };
};

// ---- Checking the settings -------------------------------------------------------------
// { errors: [...], warnings: [...] } — errors stop a save; warnings are shown.
export const validateLoyaltySettings = (settings) => {
  const s = normalizeLoyaltySettings(settings);
  const errors = [], warnings = [];
  const pv = num(s.redeem.pointValue);
  if (!(pv > 0)) errors.push('The value of 1 point must be more than ₹0.');
  if (!s.slabSets.length) errors.push('Add at least one slab set.');
  if (s.slabSets.filter((x) => x.default).length > 1) errors.push('Only one slab set can be the default.');
  if (!s.slabSets.some((x) => x.default && x.on !== false)) warnings.push('The default slab set is switched off: bills outside a dated set get no points.');
  for (const set of s.slabSets) {
    const name = set.name || 'A slab set';
    if (set.from && set.to && set.from > set.to) errors.push(`${name}: the "from" date is after the "to" date.`);
    if (set.to && set.to < ymd(new Date()) && set.on !== false && !set.default) warnings.push(`${name}: its dates are over, so it is no longer used.`);
    const on = set.slabs.filter((x) => x.on !== false);
    if (!on.length && set.on !== false) warnings.push(`${name}: no slabs are switched on.`);
    for (const sl of set.slabs) {
      const label = `${name} › ${sl.name || `slab from ₹${num(sl.from)}`}`;
      if (num(sl.from) < 0) errors.push(`${label}: "Bill from" cannot be below ₹0.`);
      if (optNum(sl.upTo) !== null && num(sl.upTo) < num(sl.from)) errors.push(`${label}: "Bill up to" is below "Bill from".`);
      const g = sl.give;
      if (['random', 'fixedRandom'].includes(g.kind) && num(g.min) > num(g.max)) errors.push(`${label}: the smallest number of points is more than the largest.`);
      if (['random', 'fixedRandom'].includes(g.kind) && (num(g.min) < 0 || num(g.max) < 0)) errors.push(`${label}: points cannot be below 0.`);
      if (g.kind === 'percent' && !(num(g.percent) > 0)) errors.push(`${label}: the % must be more than 0.`);
      if (g.kind === 'perAmount' && !(num(g.every) > 0)) errors.push(`${label}: "points per ₹" needs an amount above 0.`);
      if (num(sl.lucky?.chance) < 0 || num(sl.lucky?.chance) > 1) errors.push(`${label}: the lucky chance must be 0 to 100%.`);
      if (sl.on === false) continue;
      // What it gives back, at the slab's own amounts.
      const lo = Math.max(1, num(sl.from));
      const hi = optNum(sl.upTo) === null ? lo : num(sl.upTo);
      const maxPts = g.kind === 'fixed' ? num(g.points) : g.kind === 'percent' ? (lo * num(g.percent)) / 100
        : g.kind === 'perAmount' ? (num(g.every) > 0 ? Math.floor(lo / num(g.every)) * num(g.points, 1) : 0)
          : num(g.max) + (g.kind === 'fixedRandom' ? num(g.base) : 0);
      const pct = ((maxPts * pv) / lo) * 100;
      if (pct > num(s.limits.warnPercent, 5)) warnings.push(`${label}: gives back up to ${pct.toFixed(1)}% of the bill (at ₹${lo}).`);
      void hi;
    }
    // Overlaps between slabs that are on.
    const sorted = [...on].sort((a, b) => num(a.from) - num(b.from));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1], cur = sorted[i];
      if (num(cur.from) <= upToOf(prev)) warnings.push(`${name}: "${prev.name || prev.from}" and "${cur.name || cur.from}" overlap. The ${s.match.multiple === 'add' ? 'two are added' : s.match.multiple === 'first' ? 'first in the list is used' : 'higher points win'}.`);
    }
  }
  if (posInt(s.redeem.step, 1) < 1) errors.push('"Redeem in steps of" must be 1 or more.');
  if (num(s.redeem.maxBillPercent) <= 0 || num(s.redeem.maxBillPercent) > 100) errors.push('"Most of a bill paid with points" must be 1 to 100%.');
  if (num(s.messages.price) < 0 || num(s.messages.monthlyLimit) < 0) errors.push('WhatsApp message price and monthly limit cannot be below 0.');
  if (s.expiry.mode === 'date' && !/^\d{2}-\d{2}$/.test(String(s.expiry.date))) errors.push('Expiry date must be day and month, like 03-31.');
  return { errors, warnings };
};

// ---- Previews ----------------------------------------------------------------------------
// "Try a bill amount": the slab and the smallest / largest points for it.
export const tryAmount = (settings, amount, date = ymd(new Date()), billType = 'tax-invoice') => {
  const s = normalizeLoyaltySettings(settings);
  const fake = { id: '_try', invoiceType: billType, invoiceDate: date, status: 'paid', data: { totals: { total: num(amount), taxableAmount: num(amount), subtotal: num(amount) }, items: [] }, payments: [] };
  const lo = pointsForBill(fake, s, { rng: () => 0, customerBills: 1 });
  const hi = pointsForBill(fake, s, { rng: () => 0.999999, customerBills: 1 });
  const set = activeSlabSet(s, date);
  const sl = set?.slabs.find((x) => x.id === lo.slab);
  // The lucky bonus never fires at rng 0.999999 unless its chance is 100%;
  // show it separately.
  const luckyMax = sl && num(sl.lucky?.chance) > 0 ? drawSlab({ ...sl, lucky: { ...sl.lucky, chance: 1 } }, num(amount), () => 0.999999).points : null;
  return {
    set: set?.name || '', slab: lo.slab ? (sl?.name || 'Slab') : '', min: lo.points, max: hi.points, luckyMax,
    minValue: pointsValue(lo.points, s), maxValue: pointsValue(hi.points, s),
    minPercent: num(amount) > 0 ? (pointsValue(lo.points, s) / num(amount)) * 100 : 0,
    maxPercent: num(amount) > 0 ? (pointsValue(hi.points, s) / num(amount)) * 100 : 0,
    reason: lo.reason,
  };
};

// "Test with last month's bills": what these bills would have earned.
export const simulateBills = (bills, settings, products = []) => {
  const s = normalizeLoyaltySettings({ ...settings, enabled: true });
  let count = 0, earning = 0, withPhone = 0, min = 0, max = 0, sales = 0;
  for (const b of bills || []) {
    const type = b?.invoiceType || 'tax-invoice';
    if (!BILL_TYPES_EARNING.includes(type) || b.status === 'cancelled') continue;
    count++;
    sales += num(b?.data?.totals?.total ?? b.totalAmount);
    if (cleanPhone(b?.data?.client?.phone)) withPhone++;
    const lo = pointsForBill(b, s, { products, rng: () => 0, customerBills: 1 });
    const hi = pointsForBill(b, s, { products, rng: () => 0.999999, customerBills: 1 });
    if (hi.points > 0) earning++;
    min += lo.points; max += hi.points;
  }
  return {
    bills: count, earning, withPhone, sales: r2(sales), pointsMin: min, pointsMax: max,
    valueMin: pointsValue(min, s), valueMax: pointsValue(max, s),
    percentMin: sales > 0 ? (pointsValue(min, s) / sales) * 100 : 0,
    percentMax: sales > 0 ? (pointsValue(max, s) / sales) * 100 : 0,
  };
};
