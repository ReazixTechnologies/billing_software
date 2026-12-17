// v1.10.77 (#85) - product helpers for bulk edit and the stock report.
import { appliedStock, isCancelledBill, isServiceProduct } from '../utils.js';

const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(v));

// Barcodes are text: leading zeros count. Matching ignores case and outer
// spaces, because scanners and hand typing differ on both.
export const cleanBarcode = (v) => String(v ?? '').trim();
const barcodeKey = (v) => cleanBarcode(v).toLowerCase();

// Every code that finds this product: its barcode, then `barcodes`, the
// further codes it may carry. A shop moving from MARG has one barcode per
// purchase lot (the tag on a shirt bought in October differs from one bought
// in February), and any of them must bill the same product.
export const productBarcodes = (p) => {
  const out = [];
  for (const b of [p?.barcode, ...(Array.isArray(p?.barcodes) ? p.barcodes : [])]) {
    const c = cleanBarcode(b);
    if (c && !out.some((o) => o.toLowerCase() === c.toLowerCase())) out.push(c);
  }
  return out;
};

export const findByBarcode = (products, code) => {
  const key = barcodeKey(code);
  if (!key) return null;
  return (products || []).find((p) => productBarcodes(p).some((b) => b.toLowerCase() === key)) || null;
};

// The first barcode used by two products, or null. One code must mean one
// product, or a scan would silently bill whichever came first.
export const duplicateBarcode = (products) => {
  const seen = new Set();
  for (const p of products || []) {
    for (const b of productBarcodes(p)) {
      const key = b.toLowerCase();
      if (seen.has(key)) return b;
      seen.add(key);
    }
  }
  return null;
};

// ---- Barcodes the shop makes for itself ------------------------------------
// A product with no printed barcode (loose goods, own brand, a supplier who
// tags nothing) gets an EAN-13 from the range GS1 keeps for use inside one
// shop: 200 + a 9-digit running number + check digit. No manufacturer is
// ever given a 200 code, so these never clash with a real product's code.
// (Weighing scales use 21-29, so 200 stays clear of those too.)
export const STORE_PREFIX = '200';

// The EAN / UPC check digit of a string of digits (without its check digit).
export const eanCheckDigit = (digits) => {
  let sum = 0;
  const s = String(digits);
  for (let i = 0; i < s.length; i++) {
    // Weights 3,1,3,1... counted from the right-most digit.
    sum += Number(s[s.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
};

// True for an 8, 12 or 13 digit code whose last digit is the right check digit.
export const hasValidCheckDigit = (code) => {
  const c = cleanBarcode(code);
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(c)) return false;
  return eanCheckDigit(c.slice(0, -1)) === c.slice(-1);
};

const isStoreCode = (c) => c.length === 13 && c.startsWith(STORE_PREFIX) && hasValidCheckDigit(c);

// `count` new shop barcodes not used by any product. Numbering carries on from
// the highest one already given, so a deleted product's code is not reused
// (an old label still stuck on a shelf must not bill something else).
export const nextStoreBarcodes = (products, count = 1) => {
  const used = new Set();
  let high = 0;
  for (const p of products || []) {
    for (const b of productBarcodes(p)) {
      used.add(b.toLowerCase());
      if (isStoreCode(b)) high = Math.max(high, Number(b.slice(3, 12)));
    }
  }
  const out = [];
  for (let n = high + 1; out.length < count && n <= 999999999; n++) {
    const body = STORE_PREFIX + String(n).padStart(9, '0');
    const code = body + eanCheckDigit(body);
    if (!used.has(code)) out.push(code);
  }
  return out;
};

// Goods with no barcode at all, each given a new shop barcode. Services are
// left out: nothing is stuck on a service. Returns the products to save.
export const withMissingBarcodes = (products) => {
  const missing = (products || []).filter((p) => !isServiceProduct(p) && productBarcodes(p).length === 0);
  const codes = nextStoreBarcodes(products, missing.length);
  return missing.map((p, i) => ({ ...p, barcode: codes[i] }));
};

// Invoice lines after a scan. A product already on the invoice gets one more;
// otherwise it fills `rowId` (the row the code was typed into), else the first
// blank row, else a new row. Never leaves a blank row behind, because blank
// rows are kept on the invoice.
// A row nothing has been put in yet: the empty line kept ready under the
// items. Never printed or saved.
export const isBlankLine = (i) => !!i && !i.isCharge && !i.productId
  && !String(i.name || '').trim() && !(Number(i.rate) > 0) && !String(i.description || '').trim();

export const addScannedLine = (items, line, newId, rowId = null) => {
  const same = items.find((i) => i.productId === line.productId && i.id !== rowId && !i.isCharge);
  if (same) {
    return items
      .filter((i) => i.id !== rowId)
      .map((i) => (i.id === same.id ? { ...i, quantity: (Number(i.quantity) || 0) + 1 } : i));
  }
  const blank = rowId ?? items.find((i) => !String(i.name || '').trim() && !i.productId && !i.isCharge)?.id;
  if (blank != null) return items.map((i) => (i.id === blank ? { ...i, ...line, quantity: 1, isCharge: false } : i));
  return [...items, { id: newId, quantity: 1, discount: 0, cessPercent: 0, ...line }];
};

// Invoice lines after a product is picked from the suggestions in row `rowId`.
// A product already on another line is not added twice: that line gets this
// row's quantity (1 if none) added to it and this row goes. Otherwise the
// row becomes the product.
export const pickProductLine = (items, rowId, line) => {
  const row = items.find((i) => i.id === rowId);
  const same = items.find((i) => i.id !== rowId && !i.isCharge && line.productId && i.productId === line.productId);
  if (same) {
    const add = Number(row?.quantity) || 1;
    return items
      .filter((i) => i.id !== rowId)
      .map((i) => (i.id === same.id ? { ...i, quantity: (Number(i.quantity) || 0) + add } : i));
  }
  return items.map((i) => (i.id === rowId ? { ...i, ...line, unit: line.unit || i.unit || 'Nos', isCharge: false } : i));
};

// One edited row of the bulk-edit grid -> the product to save, or { error }.
// Same rules as the single product form: a name is required, GST % 0-100,
// and the selling price is mirrored to `rate` for older readers.
export const bulkRowToProduct = (product, edits) => {
  const merged = { ...product, ...edits };
  const name = String(merged.name ?? '').trim();
  if (!name) return { error: 'a product needs a name' };
  const gst = num(merged.taxPercent);
  if (!Number.isFinite(gst) || gst < 0 || gst > 100) return { error: `${name}: GST % must be 0 to 100` };
  for (const k of ['purchasePrice', 'sellingPrice', 'stock']) {
    if (!Number.isFinite(num(merged[k]))) return { error: `${name}: ${k === 'stock' ? 'stock' : 'price'} must be a number` };
  }
  const sellingPrice = num(edits.sellingPrice ?? product.sellingPrice ?? product.rate);
  // #121 - a service keeps no stock; a blank stock stays "not tracked" (it
  // used to become 0, so editing a price made it "Out of Stock").
  const blank = merged.stock === '' || merged.stock === null || merged.stock === undefined;
  return {
    product: {
      ...product,
      name,
      hsn: String(merged.hsn ?? '').trim(),
      barcode: cleanBarcode(merged.barcode),
      purchasePrice: num(merged.purchasePrice),
      sellingPrice,
      rate: sellingPrice,
      taxPercent: gst,
      unit: merged.unit || 'Nos',
      stock: isServiceProduct(merged) || blank ? undefined : num(merged.stock),
    },
  };
};

// Closing stock of each product at the end of a day (YYYY-MM-DD), worked
// back from today's stock: take off what purchases dated after it brought in,
// and add back what invoices dated after it took out (each invoice's own
// stock record, see appliedStock). Stock typed in by hand on the Products
// screen has no date, so it counts as if it happened today.
// v1.10.83 (#115) - production entries dated after it are undone the same
// way, from each entry's own stock record (raw materials back, made goods out).
// v1.10.83 (#121) - services have no stock and are left out.
// Returns Map(productId -> quantity).
export const closingStock = (products, bills, purchases, asOf, productions = []) => {
  const qty = new Map((products || []).filter((p) => !isServiceProduct(p)).map((p) => [p.id, Number(p.stock) || 0]));
  const byName = new Map((products || []).map((p) => [String(p.name || '').trim().toLowerCase(), p.id]));
  for (const pur of purchases || []) {
    if (!pur?.date || pur.date <= asOf) continue;
    for (const it of pur.items || []) {
      const id = it.productId || byName.get(String(it.name || '').trim().toLowerCase());
      if (id && qty.has(id)) qty.set(id, qty.get(id) - (Number(it.quantity) || 0));
    }
  }
  for (const b of bills || []) {
    if (!b?.invoiceDate || b.invoiceDate <= asOf || isCancelledBill(b)) continue;
    for (const [id, change] of Object.entries(appliedStock(b))) {
      if (qty.has(id)) qty.set(id, qty.get(id) - change);
    }
  }
  for (const pr of productions || []) {
    if (!pr?.date || pr.date <= asOf) continue;
    for (const [id, change] of Object.entries(pr.stockApplied || {})) {
      if (qty.has(id)) qty.set(id, qty.get(id) - (Number(change) || 0));
    }
  }
  for (const [id, q] of qty) qty.set(id, Math.round(q * 1000) / 1000);
  return qty;
};

// Value of a quantity at the product's purchase price (cost), or at its
// selling price when no purchase price is known.
export const stockValueOf = (product, quantity) => {
  const cost = Number(product?.purchasePrice) || 0;
  const price = cost > 0 ? cost : (Number(product?.sellingPrice) || Number(product?.rate) || 0);
  return { price, value: Math.round(price * (Number(quantity) || 0) * 100) / 100, atCost: cost > 0 };
};
