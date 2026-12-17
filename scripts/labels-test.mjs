// Shop barcodes (made for products with none) and barcode label printing.
//
// Run: `node scripts/labels-test.mjs`

import { jsPDF } from 'jspdf';
import { eanCheckDigit, hasValidCheckDigit, nextStoreBarcodes, withMissingBarcodes, findByBarcode } from '../src/utils/products.js';
import { barcodeFormat, encodeBars, labelQueue, labelSlot, layoutFor, pageSize, priceText, buildLabelsPdf, labelSvg, LABEL_LAYOUTS, DEFAULT_LABEL_SETTINGS } from '../src/utils/labels.js';

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}\n     expected: ${b}\n     actual:   ${a}`); }
}

console.log('\nCheck digits');
eq(eanCheckDigit('890123456789'), '0', 'EAN-13 check digit (worked example)');
eq(eanCheckDigit('400638133393'), '1', 'EAN-13 check digit of a real product code');
eq(eanCheckDigit('03600029145'), '2', 'UPC-A check digit');
eq(eanCheckDigit('9638507'), '4', 'EAN-8 check digit');
eq(hasValidCheckDigit('4006381333931'), true, 'a real EAN-13 is valid');
eq(hasValidCheckDigit('4006381333932'), false, 'a wrong last digit is caught');
eq(hasValidCheckDigit('INK-77'), false, 'letters are not an EAN');

console.log('\nNew shop barcodes');
eq(nextStoreBarcodes([], 2), ['2000000000015', '2000000000022'], 'numbering starts at 200 000000001');
eq(nextStoreBarcodes([], 3).every(hasValidCheckDigit), true, 'every new code has a right check digit');
const shop = [{ id: 'a', barcode: '2000000000053' }, { id: 'b', barcodes: ['2000000000015'] }, { id: 'c', barcode: '8901234567896' }];
eq(nextStoreBarcodes(shop, 1), ['2000000000060'], 'carries on after the highest one given, more barcodes counted');
eq(nextStoreBarcodes([{ id: 'x', barcode: '2000000000061' }], 1), ['2000000000015'], 'a 200 code with a wrong check digit is not counted');
const taken = [{ id: 'x', barcode: '2000000000022' }];
eq(nextStoreBarcodes(taken, 1), ['2000000000039'], 'never a code another product already has');
eq(nextStoreBarcodes([], 0), [], 'asking for none gives none');

console.log('\nGiving barcodes to products that have none');
const list = [
  { id: 'p1', name: 'Rice 1kg' },
  { id: 'p2', name: 'Pen', barcode: '8901234567896' },
  { id: 'p3', name: 'Repair', kind: 'service' },
  { id: 'p4', name: 'Shirt', barcodes: ['MARG-1'] },
  { id: 'p5', name: 'Dal', barcode: '  ' },
];
const given = withMissingBarcodes(list);
eq(given.map((p) => p.id), ['p1', 'p5'], 'only goods with no code at all; services and MARG tags left alone');
eq(given.map((p) => p.barcode), ['2000000000015', '2000000000022'], 'each gets its own code');
eq(given[0].name, 'Rice 1kg', 'the rest of the product is kept');
const after = list.map((p) => given.find((g) => g.id === p.id) || p);
eq(findByBarcode(after, '2000000000022')?.name, 'Dal', 'a scan of the new code finds the product');
eq(withMissingBarcodes(after), [], 'running it again changes nothing');

console.log('\nWhich barcode a code prints as');
eq(barcodeFormat('8901234567890'), 'EAN13', 'EAN-13');
eq(barcodeFormat('96385074'), 'EAN8', 'EAN-8');
eq(barcodeFormat('036000291452'), 'UPC', 'UPC-A');
eq(barcodeFormat('8901234567896'), 'CODE128', '13 digits with a wrong check digit print as Code 128 (still scans as typed)');
eq(barcodeFormat('INK-77'), 'CODE128', 'letters and signs: Code 128');
eq(barcodeFormat('0042'), 'CODE128', 'short number keeps its leading zeros');
eq(barcodeFormat('चावल'), null, 'text no barcode can carry');
eq(barcodeFormat(''), null, 'empty');

console.log('\nBars');
const e13 = encodeBars('2000000000015');
eq([e13.format, e13.modules], ['EAN13', 95], 'EAN-13 is 95 narrow bars wide');
eq(e13.bars[0][0], 0, 'bars start at the left edge');
eq(e13.bars.filter((b) => b[2]).length, 6, 'six longer guard bars (left, centre, right)');
const c128 = encodeBars('INK-77');
eq([c128.format, c128.bars.some((b) => b[2])], ['CODE128', false], 'Code 128 has no guard bars');
eq(encodeBars('8901234567890').modules, 95, 'a real EAN-13 encodes');

console.log('\nWhat gets printed');
const pen = { name: 'Pen' }, ink = { name: 'Ink' };
eq(labelQueue([{ product: pen, qty: 2 }, { product: ink, qty: '1' }]).map((p) => p.name), ['Pen', 'Pen', 'Ink'], 'each product as many times as asked, in order');
eq(labelQueue([{ product: pen, qty: 0 }, { product: ink, qty: -3 }, { product: pen, qty: 'x' }]).length, 0, 'zero, negative or not a number: none');
eq(labelQueue([{ product: pen, qty: 2.7 }]).length, 2, 'part of a label is not printed');
eq(labelQueue([{ product: pen, qty: 999999 }]).length, 1000, 'a typo cannot print a million labels');
eq(priceText(1250, 'INR', 'MRP'), 'MRP Rs. 1,250.00', 'Indian price with MRP');
eq(priceText(4.5, 'USD', ''), '$ 4.50', 'another currency, no word');

console.log('\nLayouts');
for (const l of LABEL_LAYOUTS.filter((x) => x.kind === 'sheet')) {
  const right = l.marginLeft + l.cols * l.labelW + (l.cols - 1) * l.gapX;
  const lowest = l.marginTop + l.rows * l.labelH + (l.rows - 1) * l.gapY;
  eq(right <= 210.01 && lowest <= 297.01, true, `${l.name} fits on A4`);
}
const a65 = layoutFor({ layout: 'a4-65' });
eq(labelSlot(a65, 0), { page: 0, x: 4.65, y: 10.7 }, 'first label of a sheet');
eq(labelSlot(a65, 5).y, 10.7 + 21.2, 'sixth label starts the second row');
eq(labelSlot(a65, 65).page, 1, 'label 66 goes on the next sheet');
const two = layoutFor({ layout: 'roll-2up-38x25' });
eq([labelSlot(two, 0), labelSlot(two, 1), labelSlot(two, 2).page], [{ page: 0, x: 1, y: 0 }, { page: 0, x: 41, y: 0 }, 1], '2 across: two labels per page row');
eq(pageSize(two), [80, 25], '2 across page is the 80 mm roll');
eq(pageSize(layoutFor({ layout: 'roll-38x25' })), [38, 25], 'a single roll page is one label');
eq(pageSize(layoutFor({ layout: 'roll-custom', customW: 60, customH: 40 })), [60, 40], 'my own size');
eq(pageSize(layoutFor({ layout: 'roll-custom', customW: 'x', customH: 5 })), [50, 12], 'a bad own size falls back to something printable');
eq(layoutFor({ layout: 'gone' }).id, LABEL_LAYOUTS[0].id, 'an unknown saved layout falls back to the first');

console.log('\nThe PDF');
const many = labelQueue([{ product: { name: 'Basmati Rice Premium Long Grain 5kg Bag', barcode: '2000000000015', sellingPrice: 650 }, qty: 70 }]);
let pdf = buildLabelsPdf(jsPDF, many, { ...DEFAULT_LABEL_SETTINGS, layout: 'a4-65' }, { name: 'Sharma General Store', currency: 'INR' });
eq(pdf.getNumberOfPages(), 2, '70 labels on 65-label sheets: 2 pages');
pdf = buildLabelsPdf(jsPDF, many.slice(0, 5), { ...DEFAULT_LABEL_SETTINGS, layout: 'a4-65', skip: 62 }, {});
eq(pdf.getNumberOfPages(), 2, 'skipping 62 used labels: 3 fit on the first sheet, 2 go on the next');
pdf = buildLabelsPdf(jsPDF, many.slice(0, 5), { ...DEFAULT_LABEL_SETTINGS, layout: 'roll-50x25' }, {});
eq(pdf.getNumberOfPages(), 5, 'roll: one page per label');
const sz = pdf.internal.pageSize;
eq([Math.round(sz.getWidth()), Math.round(sz.getHeight())], [50, 25], 'roll page is the label size');
pdf = buildLabelsPdf(jsPDF, many.slice(0, 5), { ...DEFAULT_LABEL_SETTINGS, layout: 'roll-2up-38x25' }, {});
eq(pdf.getNumberOfPages(), 3, '2 across: 5 labels take 3 rows');
pdf = buildLabelsPdf(jsPDF, [{ name: 'No code' }, { name: 'Odd', barcode: 'चावल' }], DEFAULT_LABEL_SETTINGS, {});
eq(pdf.getNumberOfPages(), 2, 'a product without a printable code still gets its label, saying so');
const raw = buildLabelsPdf(jsPDF, many.slice(0, 1), DEFAULT_LABEL_SETTINGS, { name: 'Shop' }).output();
eq(raw.includes('MRP Rs. 650.00') && raw.includes('2000000000015'), true, 'price and code digits are on the label');

console.log('\nPreview picture');
const svg = labelSvg(jsPDF, { name: 'Tea & Biscuits <Big>', barcode: '2000000000015', sellingPrice: 40 }, DEFAULT_LABEL_SETTINGS, { name: 'Shop' });
eq(svg.startsWith('<svg') && svg.includes('viewBox="0 0 50 25"'), true, 'an SVG the size of the label');
eq(svg.includes('Tea &amp; Biscuits &lt;Big&gt;') && !svg.includes('<Big>'), true, 'product names are escaped');
eq((svg.match(/<rect /g) || []).length - 1, encodeBars('2000000000015').bars.length, 'the same bars as the PDF');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
