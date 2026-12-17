// Loyalty points: slabs, draws, limits, balances, returns, redeeming.
//
// Run: `node scripts/loyalty-test.mjs`

import {
  cleanPhone, normalizeLoyaltySettings, DEFAULT_LOYALTY_SETTINGS, LOYALTY_PRESETS, newSlab, newSlabSet,
  activeSlabSet, expiryFor, billPointsAmount, drawSlab, roundPoints, findSlabs, pointsForBill,
  balanceOf, redeemCheck, reconcileBill, validateLoyaltySettings, tryAmount, simulateBills, pointsValue,
} from '../src/utils/loyalty.js';

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}\n     expected: ${b}\n     actual:   ${a}`); }
}
const ok = (cond, label) => eq(!!cond, true, label);

// A seeded random number source, so runs repeat.
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const S = (over = {}) => normalizeLoyaltySettings({ ...DEFAULT_LOYALTY_SETTINGS, enabled: true, ...over });
const rangeSlab = (id, from, upTo, min, max, extra = {}) => newSlab({ id, name: id, from, upTo, give: { ...newSlab().give, kind: 'random', min, max }, round: { to: 1, mode: 'down' }, ...extra });
const oneSet = (slabs, extra = {}) => [newSlabSet({ id: 'normal', name: 'Normal', default: true, slabs, ...extra })];
const owner = S({ slabSets: oneSet([rangeSlab('A', 1000, 4999, 100, 150), rangeSlab('B', 5000, null, 500, 550)]) });

let n = 0;
const bill = (total, over = {}) => ({
  id: over.id || `INV-${++n}`, invoiceNumber: over.id || `INV-${n}`, invoiceType: 'tax-invoice', invoiceDate: '2026-12-17', status: 'paid',
  totalAmount: total, payments: [{ mode: 'cash', amount: total }],
  ...over,
  data: { client: { name: 'Priya', phone: '98765 43210' }, totals: { total, taxableAmount: total, subtotal: total, lines: [] }, items: [], details: {}, ...(over.data || {}) },
});

console.log('\nPhone numbers');
eq(cleanPhone('98765 43210'), '+919876543210', '10 digits get +91');
eq(cleanPhone('+91-98765-43210'), '+919876543210', 'dashes and +91 kept as one');
eq(cleanPhone('098765 43210'), '+919876543210', 'leading 0 dropped');
eq(cleanPhone('919876543210'), '+919876543210', '91 without +');
eq(cleanPhone('+44 7700 900123'), '+447700900123', 'another country with +');
eq(cleanPhone('12345'), '', 'too short is not a phone');
eq(cleanPhone(''), '', 'empty');

console.log('\nYour example: ₹1,000 → 100–150, ₹5,000 → 500–550');
const rng = seeded(7);
let lo = Infinity, hi = -Infinity, all = true;
for (let i = 0; i < 5000; i++) {
  const r = pointsForBill(bill(1000), owner, { rng });
  lo = Math.min(lo, r.points); hi = Math.max(hi, r.points);
  if (r.points < 100 || r.points > 150 || r.points % 1) all = false;
}
ok(all, 'every ₹1,000 bill gets a whole number from 100 to 150');
eq([lo, hi], [100, 150], 'both ends of the range come up');
const big = pointsForBill(bill(5000), owner, { rng: seeded(3) });
ok(big.points >= 500 && big.points <= 550 && big.slab === 'B', '₹5,000 uses the 500–550 slab');
eq(pointsForBill(bill(3200), owner, { rng: () => 0 }).slab, 'A', '₹3,200 is in the ₹1,000 slab');
eq(pointsForBill(bill(999), owner, { rng: () => 0 }).points, 0, 'below the first slab: no points');

console.log('\nEvery way of giving points');
const sl = (give, extra = {}) => newSlab({ give: { ...newSlab().give, ...give }, round: { to: 1, mode: 'down' }, ...extra });
eq(drawSlab(sl({ kind: 'fixed', points: 75 }), 2000).points, 75, 'fixed');
eq(drawSlab(sl({ kind: 'percent', percent: 2 }), 2500).points, 50, '% of the bill');
eq(drawSlab(sl({ kind: 'percent', percent: 10, cap: 300 }), 5000).points, 300, '% with a cap');
eq(drawSlab(sl({ kind: 'perAmount', every: 100, points: 3 }), 1250).points, 36, 'points per ₹100');
const fr = drawSlab(sl({ kind: 'fixedRandom', base: 100, min: 0, max: 50 }), 1000, () => 0.5);
ok(fr.points >= 100 && fr.points <= 150, 'fixed + random');
eq([roundPoints(137, { to: 5, mode: 'down' }), roundPoints(137, { to: 5, mode: 'nearest' }), roundPoints(137, { to: 10, mode: 'up' })], [135, 135, 140], 'round down / nearest / up');
const shapes = {};
for (const shape of ['even', 'low', 'high', 'middle']) {
  const r = seeded(11); let sum = 0, inRange = true;
  for (let i = 0; i < 10000; i++) { const p = drawSlab(sl({ kind: 'random', min: 0, max: 100, shape }), 1000, r).points; sum += p; if (p < 0 || p > 100) inRange = false; }
  shapes[shape] = sum / 10000;
  ok(inRange, `shape "${shape}" stays in range`);
}
ok(shapes.low < 40 && shapes.high > 60 && Math.abs(shapes.even - 50) < 3 && Math.abs(shapes.middle - 50) < 3, `shapes lean the right way (low ${shapes.low.toFixed(0)}, even ${shapes.even.toFixed(0)}, middle ${shapes.middle.toFixed(0)}, high ${shapes.high.toFixed(0)})`);
let luckyCount = 0; const lr = seeded(5);
for (let i = 0; i < 20000; i++) if (drawSlab(sl({ kind: 'fixed', points: 10 }, { lucky: { chance: 0.05, kind: 'multiply', value: 2 } }), 1000, lr).lucky) luckyCount++;
ok(Math.abs(luckyCount / 20000 - 0.05) < 0.01, `lucky bonus comes up about 5% of the time (${(luckyCount / 200).toFixed(1)}%)`);
eq(drawSlab(sl({ kind: 'fixed', points: 10 }, { lucky: { chance: 1, kind: 'multiply', value: 3 } }), 1000).points, 30, 'lucky ×3');
eq(drawSlab(sl({ kind: 'fixed', points: 10 }, { lucky: { chance: 1, kind: 'add', value: 25 } }), 1000).points, 35, 'lucky +25');

console.log('\nFinding the slab');
const ctx = { billType: 'tax-invoice', modes: ['cash'], date: '2026-12-17', customerBills: 1 };
const gapSet = { slabs: [rangeSlab('L', 100, 499, 1, 1), rangeSlab('H', 1000, 1999, 9, 9)] };
eq(findSlabs(S(), gapSet, 700, ctx), { slabs: [], via: 'gap' }, 'a gap gives nothing by default');
eq(findSlabs(S({ match: { gap: { kind: 'below' } } }), gapSet, 700, ctx).slabs[0].id, 'L', 'gap: use the slab below');
eq(findSlabs(S({ match: { gap: { kind: 'above' } } }), gapSet, 700, ctx).slabs[0].id, 'H', 'gap: use the slab above');
eq(findSlabs(S(), gapSet, 5000, ctx).slabs[0].id, 'H', 'above the last: the last slab (default)');
eq(findSlabs(S({ match: { above: { kind: 'none' } } }), gapSet, 5000, ctx).via, 'above', 'above the last: none');
eq(findSlabs(S({ match: { rule: 'highest' } }), gapSet, 700, ctx).slabs[0].id, 'L', '"highest reached" ignores "up to"');
const below = S({ match: { below: { kind: 'perAmount', every: 10, points: 1 } }, slabSets: oneSet([rangeSlab('A', 1000, null, 100, 100)]) });
eq(pointsForBill(bill(250), below, { rng: () => 0 }).points, 25, 'below the first slab: 1 point per ₹10');
const overlap = oneSet([rangeSlab('X', 1000, 3000, 10, 10), rangeSlab('Y', 2000, 4000, 30, 30)]);
eq(pointsForBill(bill(2500), S({ slabSets: overlap }), {}).points, 30, 'overlap: higher wins');
eq(pointsForBill(bill(2500), S({ slabSets: overlap, match: { multiple: 'first' } }), {}).points, 10, 'overlap: first in the list');
eq(pointsForBill(bill(2500), S({ slabSets: overlap, match: { multiple: 'add' } }), {}).points, 40, 'overlap: added');

console.log('\nSlab conditions');
const cond = (extra) => S({ slabSets: oneSet([rangeSlab('C', 0, null, 10, 10, extra)]) });
eq(pointsForBill(bill(500), cond({ on: false }), {}).points, 0, 'a switched-off slab gives nothing');
eq(pointsForBill(bill(500, { invoiceType: 'bill-of-supply' }), cond({ billTypes: ['tax-invoice'] }), {}).points, 0, 'bill type not ticked');
eq(pointsForBill(bill(500), cond({ paymentModes: ['upi'] }), {}).points, 0, 'paid by cash, slab is UPI only');
eq(pointsForBill(bill(500, { payments: [{ mode: 'upi', amount: 500 }] }), cond({ paymentModes: ['upi'] }), {}).points, 10, 'paid by UPI');
eq(pointsForBill(bill(500), cond({ weekdays: [4] }), {}).points, 10, 'Thursday slab on a Thursday (17 Dec 2026)');
eq(pointsForBill(bill(500), cond({ weekdays: [0] }), {}).points, 0, 'Sunday slab on a Thursday');
eq(pointsForBill(bill(500), cond({ hours: { from: 14, to: 17 } }), { hour: 15 }).points, 10, 'quiet hours: inside');
eq(pointsForBill(bill(500), cond({ hours: { from: 14, to: 17 } }), { hour: 18 }).points, 0, 'quiet hours: outside');
eq(pointsForBill(bill(500), cond({ customers: { kind: 'new' } }), { customerBills: 0 }).points, 10, 'new customers: first bill');
eq(pointsForBill(bill(500), cond({ customers: { kind: 'new' } }), { customerBills: 2 }).points, 0, 'new customers: not on a later bill');
eq(pointsForBill(bill(500), cond({ customers: { kind: 'minBills', minBills: 5 } }), { customerBills: 4 }).points, 0, 'at least 5 bills: not yet');

console.log('\nSlab sets by date');
const sets = S({ slabSets: [
  newSlabSet({ id: 'normal', name: 'Normal', default: true, slabs: [rangeSlab('n', 0, null, 10, 10)] }),
  newSlabSet({ id: 'diwali', name: 'Diwali', from: '2026-10-25', to: '2026-11-05', priority: 2, slabs: [rangeSlab('d', 0, null, 30, 30)] }),
  newSlabSet({ id: 'sun', name: 'Sunday', weekdays: [0], priority: 1, slabs: [rangeSlab('s', 0, null, 20, 20)] }),
] });
eq(activeSlabSet(sets, '2026-12-17').id, 'normal', 'an ordinary day: the default set');
eq(activeSlabSet(sets, '2026-11-01').id, 'diwali', 'in Diwali dates: Diwali (even on a Sunday, higher priority)');
eq(activeSlabSet(sets, '2026-12-20').id, 'sun', 'a Sunday: the Sunday set');
eq(activeSlabSet(S({ slabSets: sets.slabSets.map((x) => (x.id === 'diwali' ? { ...x, on: false } : x)) }), '2026-10-30').id, 'normal', 'a switched-off set is skipped');

console.log('\nThe amount used');
const withLines = bill(1180, { data: { items: [{ productId: 'cig', hsn: '2402' }, { productId: 'rice', hsn: '1006' }], totals: { total: 1180, taxableAmount: 1000, subtotal: 1100, lines: [{ taxable: 400, tax: 72, cess: 0, gross: 400 }, { taxable: 600, tax: 108, cess: 0, gross: 700 }] } } });
eq(billPointsAmount(withLines, S()).amount, 1180, 'total with GST');
eq(billPointsAmount(withLines, S({ match: { amount: 'taxable' } })).amount, 1000, 'before GST');
eq(billPointsAmount(withLines, S({ match: { amount: 'beforeDiscount' } })).amount, 1100, 'before any discount');
eq(billPointsAmount(withLines, S({ match: { excludeProductIds: ['cig'] } })).amount, 708, 'a product left out');
eq(billPointsAmount(withLines, S({ match: { excludeHsn: ['2402'] } })).amount, 708, 'an HSN left out');
eq(billPointsAmount(withLines, S(), [{ id: 'cig', noPoints: true }]).amount, 708, 'a product marked "no points"');
const paidWithPoints = bill(1000, { payments: [{ mode: 'loyalty-points', source: 'loyalty', amount: 200 }, { mode: 'cash', amount: 800 }] });
eq(billPointsAmount(paidWithPoints, S()).amount, 800, 'points used are not counted');
eq(billPointsAmount(paidWithPoints, S({ match: { countRedeemed: true } })).amount, 1000, '...unless the shop counts them');

console.log('\nSpecial bills and limits');
const flat = S({ slabSets: oneSet([rangeSlab('F', 0, null, 100, 100)]) });
const unpaid = bill(1000, { status: 'unpaid', payments: [] });
eq(pointsForBill(unpaid, flat, {}).points, 100, 'unpaid bill: points at once (default)');
eq(pointsForBill(unpaid, S({ ...flat, special: { creditBills: 'on-paid' } }), {}).points, 0, 'unpaid bill: only when paid');
eq(pointsForBill(bill(1000, { status: 'partial', payments: [{ mode: 'cash', amount: 400 }] }), S({ ...flat, slabSets: oneSet([newSlab({ id: 'p', from: 0, give: { ...newSlab().give, kind: 'perAmount', every: 10, points: 1 }, round: { to: 1 } })]), special: { creditBills: 'in-parts' } }), {}).points, 40, 'unpaid bill: in parts (40% paid)');
const disc = bill(800, { data: { totals: { total: 800, subtotal: 1000, totalDiscount: 200, taxableAmount: 800, lines: [] } } });
eq(pointsForBill(disc, S({ ...flat, special: { discountedBills: 'none-above', maxDiscountPercent: 15 } }), {}).points, 0, 'more than 15% discount: no points');
eq(pointsForBill(bill(1000), S({ ...flat, limits: { perBill: 60 } }), {}).points, 60, 'most per bill');
eq(pointsForBill(bill(1000), S({ ...flat, limits: { perDay: 150 } }), { earnedToday: 120 }).points, 30, 'most per day');
eq(pointsForBill(bill(1000), S({ ...flat, limits: { perMonth: 500 } }), { earnedMonth: 500 }).points, 0, 'most per month reached');
eq(pointsForBill(bill(1000), S({ ...flat, limits: { billsPerDay: 2 } }), { billsToday: 2 }).points, 0, 'bills per day reached');
eq(pointsForBill(bill(100), S({ ...flat, limits: { minBill: 200 } }), {}).points, 0, 'smallest bill that earns');
eq(pointsForBill(bill(1000, { invoiceType: 'quotation' }), flat, {}).points, 0, 'quotations never earn');
eq(pointsForBill(bill(1000, { status: 'cancelled' }), flat, {}).points, 0, 'cancelled bills never earn');

console.log('\nExpiry dates');
eq(expiryFor(S(), '2026-12-17'), null, 'never (default)');
eq(expiryFor(S({ expiry: { mode: 'months', months: 12 } }), '2026-12-17'), '2027-12-17', '12 months');
eq(expiryFor(S({ expiry: { mode: 'months', months: 1 } }), '2026-01-31'), '2026-02-28', 'month end handled');
eq(expiryFor(S({ expiry: { mode: 'days', days: 90 } }), '2026-12-17'), '2027-03-17', '90 days');
eq(expiryFor(S({ expiry: { mode: 'date', date: '03-31' } }), '2026-12-17'), '2027-03-31', 'every year on 31 March');
eq(expiryFor(S({ expiry: { mode: 'date', date: '03-31' } }), '2026-02-01'), '2026-03-31', '...the next 31 March');
eq(expiryFor(S(), '2026-10-30', { expiry: { mode: 'on-date', date: '2027-01-31' } }), '2027-01-31', 'a slab set with its own expiry');

console.log('\nBalances');
const P = '+919876543210';
const E = (type, points, date, extra = {}) => ({ id: `${type}${date}${points}`, type, points, phone: P, at: `${date}T10:00:00Z`, date, ...extra });
eq(balanceOf([E('earn', 100, '2026-01-01'), E('earn', 50, '2026-02-01'), E('redeem', -120, '2026-03-01')], '2026-03-02').balance, 30, 'earned less used');
{
  const b = balanceOf([E('earn', 500, '2026-01-01'), E('redeem', -400, '2026-02-01'), E('redeem-reverse', 300, '2026-02-01'), E('redeem', -100, '2026-02-02')], '2026-03-01');
  eq([b.balance, b.used], [300, 200], 'points given back are not counted as used');
}
const exp = S({ expiry: { mode: 'months', months: 6 } });
const withExpiry = [E('earn', 100, '2026-01-01', { expiresOn: '2026-07-01' }), E('earn', 50, '2026-05-01', { expiresOn: '2026-11-01' })];
eq(balanceOf(withExpiry, '2026-06-30', exp).balance, 150, 'before expiry: all there');
const after = balanceOf(withExpiry, '2026-07-02', exp);
eq([after.balance, after.expired], [50, 100], 'after the first expiry: the old 100 are gone');
eq(balanceOf([...withExpiry, E('redeem', -80, '2026-06-01')], '2026-07-02', exp).balance, 50, 'oldest used first, so the expiring ones went first (20 of them expire)');
eq(balanceOf([...withExpiry, E('redeem', -80, '2026-06-01')], '2026-11-02', exp).balance, 0, '...and the rest expire later');
eq(balanceOf([E('earn', 50, '2026-01-01'), E('earn-reverse', -80, '2026-01-02'), E('earn', 100, '2026-01-03')], '2026-01-04').balance, 70, 'below zero, paid back by the next points');
eq(balanceOf([E('earn', 100, '2025-01-01')], '2026-02-01', S({ expiry: { mode: 'inactive', inactiveMonths: 12 } })).balance, 0, 'no visit for 12 months: points expire');
eq(balanceOf([E('earn', 100, '2025-06-01', { billId: 'x' })], '2026-02-01', S({ expiry: { mode: 'inactive', inactiveMonths: 12 } })).balance, 100, 'visited within 12 months: kept');

console.log('\nRedeeming rules');
const rs = S({ redeem: { pointValue: 0.1, min: 100, step: 10, maxBillPercent: 50 } });
eq(redeemCheck(rs, 640, 500).ok, true, '500 of 640 points');
eq(redeemCheck(rs, 640, 505).ok, false, 'not in steps of 10');
eq(redeemCheck(rs, 640, 50).ok, false, 'below the minimum');
eq(redeemCheck(rs, 640, 700).ok, false, 'more than the balance');
eq(redeemCheck(rs, 80, 80).ok, false, 'balance below the minimum');
eq(redeemCheck(rs, 640, 500, 60).max, 300, 'at most 50% of a ₹60 bill = ₹30 = 300 points');
eq(pointsValue(640, rs), 64, '640 points = ₹64');

console.log('\nSaving bills (the ledger)');
let ledger = [];
const apply = (b, opts = {}) => {
  const r = reconcileBill(b, opts.settings || flatOwner, { ledger, rng: opts.rng || seeded(9), now: new Date('2026-12-17T10:00:00Z'), allBills: opts.allBills || [], ticket: opts.ticket || null, removed: !!opts.removed });
  if (!r.error) ledger = ledger.concat(r.entries);
  return r;
};
const flatOwner = owner;
const bal = () => balanceOf(ledger.filter((e) => e.phone === P), '2026-12-17', flatOwner).balance;
const b1 = bill(1240, { id: 'B1' });
const r1 = apply(b1);
const first = r1.applied.earned;
ok(first >= 100 && first <= 150 && r1.entries.length === 1, `bill saved: ${first} points`);
eq(apply(b1).entries.length, 0, 'saved again unchanged: nothing new');
eq(apply({ ...b1, payments: [{ mode: 'upi', amount: 1240 }] }).entries.length, 0, 'payment changed on the Dashboard: same points');
eq(apply(b1, { rng: () => 0.99 }).applied.earned, first, 'saved again: same random number kept');
const b1big = bill(6000, { id: 'B1' });
const r1big = apply(b1big);
ok(r1big.applied.earned >= 500 && r1big.applied.earned <= 550 && bal() === r1big.applied.earned, 'edited into the ₹5,000 slab: new number, difference added');
apply({ ...b1big, status: 'cancelled' });
eq(bal(), 0, 'cancelled: points taken back');
apply(b1big);
ok(bal() >= 500, 'un-cancelled (edited back): points again');
apply(b1big, { removed: true });
eq(bal(), 0, 'deleted: points taken back');
apply(b1big);
ok(bal() >= 500, 'restored from Trash: points again, once');
const before = bal();
const moved = bill(6000, { id: 'B1', data: { client: { name: 'Priya', phone: '9123456789' }, totals: { total: 6000, taxableAmount: 6000, subtotal: 6000, lines: [] }, items: [], details: {} } });
apply(moved);
eq([bal(), balanceOf(ledger.filter((e) => e.phone === '+919123456789'), '2026-12-17').balance], [0, before], 'phone number changed on the bill: points move to the new number');
apply(b1big);
eq(bal(), before, '...and back');
const noPhone = bill(2000, { id: 'B2', data: { client: { name: 'Walk-in', phone: '' }, totals: { total: 2000, taxableAmount: 2000, subtotal: 2000, lines: [] }, items: [], details: {} } });
eq(apply(noPhone).entries.length, 0, 'no phone: no points, nothing written');
const off = reconcileBill(bill(2000, { id: 'B3' }), { ...flatOwner, enabled: false }, { ledger });
eq(off.entries.length, 0, 'loyalty switched off: no new points');
const offCancel = reconcileBill({ ...b1big, status: 'cancelled' }, { ...flatOwner, enabled: false }, { ledger });
ok(offCancel.entries.some((e) => e.type === 'earn-reverse'), 'switched off, a bill cancelled: its points still go back');
eq(reconcileBill(bill(2000, { id: 'OLD', invoiceDate: '2026-01-01' }), { ...flatOwner, startDate: '2026-12-01' }, { ledger }).entries.length, 0, 'bills dated before the program started never earn');

console.log('\nReturns (credit notes)');
ledger = [];
const orig = bill(1000, { id: 'R1' });
const fixedOwner = S({ slabSets: oneSet([rangeSlab('F', 0, null, 100, 100)]) });
apply(orig, { settings: fixedOwner });
const cn = bill(500, { id: 'CN1', invoiceType: 'credit-note', data: { client: { name: 'Priya', phone: '98765 43210' }, totals: { total: 500 }, items: [], details: { originalInvoiceRef: 'R1' } } });
const rc = apply(cn, { settings: fixedOwner, allBills: [orig] });
eq([rc.applied.reversed, bal()], [50, 50], 'half the goods returned: half the points back');
eq(apply(cn, { settings: fixedOwner, allBills: [orig] }).entries.length, 0, 'credit note saved again: not taken twice');
apply(cn, { settings: fixedOwner, allBills: [orig], removed: true });
eq(bal(), 100, 'credit note deleted: points restored');
ledger = [];
apply(orig, { settings: fixedOwner });
ledger.push(E('redeem', -100, '2026-12-17'));
apply(cn, { settings: fixedOwner, allBills: [orig] });
eq(bal(), -50, 'points already spent: balance below zero (default)');
ledger = [];
apply(orig, { settings: fixedOwner });
ledger.push(E('redeem', -100, '2026-12-17'));
const forgive = apply(cn, { settings: S({ ...fixedOwner, special: { spentOnReturn: 'refund' } }), allBills: [orig] });
eq([bal(), forgive.applied.refundDeduct], [0, 5], 'points already spent, "take from the refund": ₹5 to take off');

console.log('\nRedeeming on a bill');
ledger = [E('earn', 640, '2026-12-01')];
const pay = (value, id = 'P1') => bill(1000, { id, payments: [{ mode: 'loyalty-points', source: 'loyalty', amount: value }, { mode: 'cash', amount: 1000 - value }] });
const noTicket = apply(pay(50), { settings: fixedOwner });
ok(noTicket.error && !ledger.some((e) => e.billId === 'P1'), 'points on a bill without approval: refused, nothing written');
const wrongPhone = apply(pay(50), { settings: fixedOwner, ticket: { phone: '+910000000000', points: 500 } });
ok(wrongPhone.error, 'approval for another customer: refused');
const good = apply(pay(50), { settings: fixedOwner, ticket: { phone: P, points: 500, approvedBy: 'pin' } });
eq([good.error, good.applied.redeemed, good.applied.redeemValue], ['', 500, 50], 'approved: 500 points = ₹50 used');
ok(ledger.some((e) => e.type === 'redeem' && e.approvedBy === 'pin'), 'the approval is recorded');
eq(apply(pay(50), { settings: fixedOwner }).entries.length, 0, 'saved again: no approval needed, nothing new');
const less = apply(pay(30), { settings: fixedOwner });
eq([less.error, less.applied.redeemed], ['', 300], 'edited to use less: 200 points go back, no approval needed');
const more = apply(pay(60), { settings: fixedOwner });
ok(more.error, 'edited to use more: needs approval again');
const tooMuch = apply(pay(90, 'P2'), { settings: fixedOwner, ticket: { phone: P, points: 900 } });
ok(tooMuch.error, 'more than the balance: refused even with approval');
const cancelRedeem = apply({ ...pay(30), status: 'cancelled' }, { settings: fixedOwner });
ok(!cancelRedeem.error && cancelRedeem.entries.some((e) => e.type === 'redeem-reverse'), 'bill with points cancelled: points go back');

console.log('\nThe shop changes what a point is worth');
ledger = [E('earn', 640, '2026-12-01')];
apply(pay(50), { settings: fixedOwner, ticket: { phone: P, points: 500, approvedBy: 'otp' } });
const worth = (pointValue) => S({ ...fixedOwner, redeem: { ...fixedOwner.redeem, pointValue } });
for (const v of [0.05, 1]) {
  const r = apply(pay(50), { settings: worth(v) });
  eq([r.error, r.entries.length], ['', 0], `an old bill saved again when 1 point = ₹${v}: same points, no approval`);
}
const lessNow = apply(pay(30), { settings: worth(1) });
eq([lessNow.error, lessNow.applied.redeemed], ['', 300], '...and changed to use less: points go back at the old value');
eq(apply({ ...pay(30), status: 'cancelled' }, { settings: worth(1) }).entries.filter((e) => e.type === 'redeem-reverse').map((e) => [e.points, e.value]), [[300, 30]], '...and cancelled: the rest go back, worth what they paid');

console.log('\nChecking settings');
eq(validateLoyaltySettings(owner).errors, [], 'your example is fine');
ok(validateLoyaltySettings(S({ slabSets: oneSet([rangeSlab('bad', 0, null, 50, 10)]) })).errors.length, 'min above max: error');
ok(validateLoyaltySettings(S({ slabSets: oneSet([rangeSlab('bad', 500, 100, 1, 2)]) })).errors.length, '"up to" below "from": error');
ok(validateLoyaltySettings(S({ redeem: { pointValue: 0 } })).errors.length, 'point value 0: error');
ok(validateLoyaltySettings(S({ slabSets: overlap })).warnings.some((w) => w.includes('overlap')), 'overlapping slabs: warning');
ok(validateLoyaltySettings(S({ redeem: { pointValue: 1 } })).warnings.some((w) => w.includes('gives back')), '1 point = ₹1 with 100–150 on ₹1,000: warns about 15% back');

console.log('\nPreviews');
const t = tryAmount(owner, 3200);
eq([t.slab, t.min, t.max, t.minValue, t.maxValue], ['A', 100, 150, 10, 15], 'try ₹3,200: slab A, 100–150 points, ₹10–₹15');
const sim = simulateBills([bill(1000), bill(5000), bill(300), bill(2000, { invoiceType: 'quotation' })], owner);
eq([sim.bills, sim.earning, sim.pointsMin, sim.pointsMax], [3, 2, 600, 700], 'last month: 3 bills, 2 earn, 600–700 points');

console.log('\nPresets and stored settings');
for (const [id, p] of Object.entries(LOYALTY_PRESETS)) eq(validateLoyaltySettings(p.apply(S())).errors, [], `preset "${p.label}" is valid`);
const n2 = normalizeLoyaltySettings({ enabled: true, slabSets: [{ name: 'Old', slabs: [{ from: 10 }] }], futureField: 1 });
eq([n2.slabSets[0].default, n2.slabSets[0].slabs[0].give.kind, n2.futureField, n2.match.rule], [true, 'random', 1, 'range'], 'missing fields filled, unknown ones kept');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
