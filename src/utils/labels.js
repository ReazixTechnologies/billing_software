// Barcode labels: sticker sizes, which barcode type a code prints as, and the
// PDF of a run of labels. Bars are drawn as filled rectangles (vector), so
// they stay sharp on a laser printer and on a 203 dpi thermal label printer.
//
// Pure apart from jsPDF and JsBarcode, so it runs in Node for the tests.
import JsBarcode from 'jsbarcode';
import { cleanBarcode, hasValidCheckDigit } from './products.js';

// All sizes in mm. A sheet layout is labels in a grid on A4; a roll layout is
// one page per row of labels, the page being the roll's width × one label.
export const LABEL_LAYOUTS = [
  { id: 'roll-50x25', name: 'Roll: 50 × 25 mm', kind: 'roll', labelW: 50, labelH: 25, cols: 1, gapX: 0, marginLeft: 0 },
  { id: 'roll-38x25', name: 'Roll: 38 × 25 mm', kind: 'roll', labelW: 38, labelH: 25, cols: 1, gapX: 0, marginLeft: 0 },
  { id: 'roll-2up-38x25', name: 'Roll, 2 across: 38 × 25 mm (80 mm roll)', kind: 'roll', labelW: 38, labelH: 25, cols: 2, gapX: 2, marginLeft: 1, pageW: 80 },
  { id: 'roll-custom', name: 'Roll: my own size', kind: 'roll', labelW: 50, labelH: 25, cols: 1, gapX: 0, marginLeft: 0, custom: true },
  { id: 'a4-65', name: 'A4 sheet: 65 labels (38.1 × 21.2 mm)', kind: 'sheet', labelW: 38.1, labelH: 21.2, cols: 5, rows: 13, gapX: 2.5, gapY: 0, marginLeft: 4.65, marginTop: 10.7 },
  { id: 'a4-48', name: 'A4 sheet: 48 labels (45.7 × 21.2 mm)', kind: 'sheet', labelW: 45.7, labelH: 21.2, cols: 4, rows: 12, gapX: 2.5, gapY: 0, marginLeft: 9.85, marginTop: 21.3 },
  { id: 'a4-40', name: 'A4 sheet: 40 labels (52.5 × 29.7 mm)', kind: 'sheet', labelW: 52.5, labelH: 29.7, cols: 4, rows: 10, gapX: 0, gapY: 0, marginLeft: 0, marginTop: 0 },
  { id: 'a4-24', name: 'A4 sheet: 24 labels (70 × 37 mm)', kind: 'sheet', labelW: 70, labelH: 37, cols: 3, rows: 8, gapX: 0, gapY: 0, marginLeft: 0, marginTop: 0.5 },
];

export const DEFAULT_LABEL_SETTINGS = {
  layout: 'roll-50x25',
  customW: 50,
  customH: 25,
  showShop: true,
  showName: true,
  showPrice: true,
  priceWord: 'MRP', // 'MRP' | 'Price' | '' (amount alone)
  showCode: true,
  skip: 0, // sheets only: labels already used at the start of the sheet
  printer: '', // '' = the browser's print window
};

const KEY = 'reazix_labelSettings';
// Kept per computer, like the print settings: the label printer is this
// computer's.
export const getLabelSettings = () => {
  try { return { ...DEFAULT_LABEL_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULT_LABEL_SETTINGS }; }
};
export const saveLabelSettings = (s) => {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ }
};

// The layout for the settings, with a custom roll's own size filled in.
export const layoutFor = (settings) => {
  const base = LABEL_LAYOUTS.find((l) => l.id === settings?.layout) || LABEL_LAYOUTS[0];
  if (!base.custom) return base;
  const clamp = (v, lo, hi, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(hi, Math.max(lo, Number(v))) : d);
  return { ...base, labelW: clamp(settings.customW, 20, 120, 50), labelH: clamp(settings.customH, 12, 100, 25) };
};

// What a code prints as. EAN-13 / EAN-8 / UPC-A when it is one (right length
// and check digit), else Code 128, which takes any letters, digits and signs
// on a keyboard. Returns null for a code no barcode can carry.
export const barcodeFormat = (code) => {
  const c = cleanBarcode(code);
  if (!c) return null;
  if (hasValidCheckDigit(c)) return c.length === 13 ? 'EAN13' : c.length === 8 ? 'EAN8' : 'UPC';
  if (/^[\x20-\x7e]+$/.test(c) && c.length <= 40) return 'CODE128';
  return null;
};

// The bars of a code: { modules: total width in narrow bars, bars: [[start,
// width, guard]] } where guard marks EAN / UPC guard bars.
export const encodeBars = (code) => {
  const c = cleanBarcode(code);
  const format = barcodeFormat(c);
  if (!format) return null;
  const target = {};
  let ok = true;
  try { JsBarcode(target, c, { format, valid: (v) => { ok = v; } }); } catch { return null; }
  if (!ok || !target.encodings) return null;
  const bars = [];
  let x = 0;
  for (const enc of target.encodings) {
    const guard = enc.text === '' && format !== 'CODE128';
    for (let i = 0; i < enc.data.length; i++) {
      if (enc.data[i] === '1') {
        const last = bars[bars.length - 1];
        if (last && last[0] + last[1] === x && last[2] === guard) last[1] += 1;
        else bars.push([x, 1, guard]);
      }
      x += 1;
    }
  }
  // The EAN-13 leading digit's slot is blank space on the left: trim it so
  // the bars centre on the label.
  const first = bars.length ? bars[0][0] : 0;
  for (const b of bars) b[0] -= first;
  const last = bars[bars.length - 1];
  return { format, modules: last ? last[0] + last[1] : 0, bars };
};

// The labels to print, in order: each product as many times as asked.
// `picks` is [{ product, qty }].
export const labelQueue = (picks) => {
  const out = [];
  for (const { product, qty } of picks || []) {
    const n = Math.max(0, Math.min(1000, Math.floor(Number(qty) || 0)));
    for (let i = 0; i < n; i++) out.push(product);
  }
  return out;
};

// "Rs. 120.00" (jsPDF's built-in fonts have no ₹ sign), or "$ 4.50".
const ASCII_SYMBOL = { INR: 'Rs.', USD: '$', AUD: 'A$', CAD: 'C$', SGD: 'S$', NZD: 'NZ$', HKD: 'HK$' };
export const priceText = (amount, currency = 'INR', word = 'MRP') => {
  const n = Number(amount) || 0;
  const num = n.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sym = ASCII_SYMBOL[currency] || currency || 'Rs.';
  return `${word ? `${word} ` : ''}${sym} ${num}`;
};

// Where label number `i` (0-based, after skipped ones) goes: page and x / y.
export const labelSlot = (layout, i) => {
  const perRow = layout.cols;
  if (layout.kind === 'roll') {
    return { page: Math.floor(i / perRow), x: layout.marginLeft + (i % perRow) * (layout.labelW + layout.gapX), y: 0 };
  }
  const perPage = layout.cols * layout.rows;
  const k = i % perPage;
  return {
    page: Math.floor(i / perPage),
    x: layout.marginLeft + (k % perRow) * (layout.labelW + layout.gapX),
    y: layout.marginTop + Math.floor(k / perRow) * (layout.labelH + layout.gapY),
  };
};

export const pageSize = (layout) => (layout.kind === 'roll'
  ? [layout.pageW || layout.marginLeft * 2 + layout.cols * layout.labelW + (layout.cols - 1) * layout.gapX, layout.labelH]
  : [210, 297]);

// Text cut to fit `w` mm on at most `maxLines` lines, the last line ending in
// ".." when something was cut off.
const fitLines = (pdf, text, w, maxLines) => {
  const lines = pdf.splitTextToSize(String(text || ''), w);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let lastLine = kept[maxLines - 1];
  while (lastLine.length > 1 && pdf.getTextWidth(`${lastLine}..`) > w) lastLine = lastLine.slice(0, -1);
  kept[maxLines - 1] = `${lastLine.trimEnd()}..`;
  return kept;
};

const PT = 0.3528; // mm per point

// One label at (x, y). Text sizes follow the label's height so a 21 mm sticker
// and a 37 mm one both look right.
export const drawLabel = (pdf, product, x, y, layout, opts) => {
  const { labelW: w, labelH: h } = layout;
  const pad = Math.min(1.5, w * 0.04);
  const innerW = w - pad * 2;
  const scale = Math.min(1.4, Math.max(0.8, h / 25));
  let top = y + pad;
  const bottom = y + h - pad;

  const text = (str, sizePt, bold, cy) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(sizePt);
    pdf.text(str, x + w / 2, cy, { align: 'center', baseline: 'top' });
  };

  if (opts.showShop && opts.shopName) {
    const size = 5.5 * scale;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(size);
    text(fitLines(pdf, opts.shopName, innerW, 1)[0], size, true, top);
    top += size * PT * 1.15;
  }
  if (opts.showName && product?.name) {
    const size = 7 * scale;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size);
    const lines = fitLines(pdf, product.name, innerW, h >= 30 ? 2 : 1);
    for (const line of lines) { text(line, size, false, top); top += size * PT * 1.15; }
  }

  // From the bottom up: price, then the digits under the bars, then the bars.
  let floor = bottom;
  if (opts.showPrice) {
    const size = 8 * scale;
    floor -= size * PT;
    text(priceText(product?.sellingPrice ?? product?.rate, opts.currency, opts.priceWord), size, true, floor);
    floor -= 0.4;
  }
  const code = cleanBarcode(product?.barcode);
  const enc = encodeBars(code);
  if (!enc) {
    text(code ? 'Barcode cannot be printed' : 'No barcode', 6, false, top + 0.5);
    return false;
  }
  let digitsTop = floor;
  if (opts.showCode) {
    const size = 6.5 * scale;
    digitsTop = floor - size * PT;
    pdf.setFont('courier', 'normal'); pdf.setFontSize(size);
    pdf.text(code, x + w / 2, digitsTop, { align: 'center', baseline: 'top' });
  }
  // Quiet zone of 10 narrow bars each side (scanners need it). On a thermal
  // printer a bar must be whole dots: snap to the 203 dpi dot (0.125 mm) when
  // that still leaves bars at least 2 dots wide.
  let mod = innerW / (enc.modules + 20);
  const snapped = Math.floor(mod / 0.125) * 0.125;
  if (snapped >= 0.25) mod = snapped;
  const barsW = enc.modules * mod;
  const left = x + (w - barsW) / 2;
  const barTop = top + 0.4;
  const barH = Math.max(3, digitsTop - 0.3 - barTop);
  pdf.setFillColor(0, 0, 0);
  for (const [start, width] of enc.bars) {
    pdf.rect(left + start * mod, barTop, width * mod, barH, 'F');
  }
  return true;
};

// The whole run as a PDF. `JsPDF` is the jsPDF class (passed in so this file
// loads it only where it is used). Returns the document.
export const buildLabelsPdf = (JsPDF, queue, settings, shop = {}) => {
  const layout = layoutFor(settings);
  const [pw, ph] = pageSize(layout);
  const pdf = new JsPDF({ unit: 'mm', format: [pw, ph], orientation: pw > ph ? 'landscape' : 'portrait' });
  const skip = layout.kind === 'sheet' ? Math.max(0, Math.min(layout.cols * layout.rows - 1, Math.floor(Number(settings.skip) || 0))) : 0;
  const opts = { ...settings, shopName: shop.name || '', currency: shop.currency || 'INR' };
  let page = 0;
  queue.forEach((product, n) => {
    const slot = labelSlot(layout, n + skip);
    while (slot.page > page) { pdf.addPage([pw, ph], pw > ph ? 'landscape' : 'portrait'); page++; }
    drawLabel(pdf, product, slot.x, slot.y, layout, opts);
  });
  pdf.setProperties({ title: 'Barcode labels' });
  return pdf;
};

// ---- Preview -----------------------------------------------------------------
// One label as SVG markup, drawn by the same drawLabel as the PDF: a stand-in
// for jsPDF records the text and bars, and a real jsPDF only measures text.
// (A PDF in an iframe does not show in every browser.)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const labelSvg = (JsPDF, product, settings, shop = {}) => {
  const layout = layoutFor(settings);
  const measure = new JsPDF({ unit: 'mm', format: [layout.labelW, layout.labelH] });
  const parts = [];
  let font = 'helvetica', style = 'normal', size = 10;
  const painter = {
    setFont: (f, s) => { font = f; style = s || 'normal'; measure.setFont(f, s); },
    setFontSize: (n) => { size = n; measure.setFontSize(n); },
    setFillColor: () => {},
    splitTextToSize: (t, w) => measure.splitTextToSize(t, w),
    getTextWidth: (t) => measure.getTextWidth(t),
    rect: (x, y, w, h) => parts.push(`<rect x="${x.toFixed(3)}" y="${y.toFixed(3)}" width="${w.toFixed(3)}" height="${h.toFixed(3)}"/>`),
    text: (t, x, y) => {
      const family = font === 'courier' ? "'Courier New',Courier,monospace" : 'Helvetica,Arial,sans-serif';
      parts.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-family="${family}" font-weight="${style === 'bold' ? 700 : 400}" font-size="${(size * PT).toFixed(3)}" text-anchor="middle" dominant-baseline="hanging">${esc(t)}</text>`);
    },
  };
  drawLabel(painter, product, 0, 0, layout, { ...settings, shopName: shop.name || '', currency: shop.currency || 'INR' });
  const { labelW: w, labelH: h } = layout;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm" role="img"><rect width="${w}" height="${h}" fill="#fff"/><g fill="#000">${parts.join('')}</g></svg>`;
};
