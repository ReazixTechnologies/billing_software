// The fast way a page goes into a PDF (src/utils/pdfImage.js): same pixels,
// right size, and a second copy of the page does not store the image twice.
//
// Run: `node scripts/pdfimage-test.mjs`
import { inflateSync } from 'zlib';
import { jsPDF } from 'jspdf';
import { canvasToPdfImage } from '../src/utils/pdfImage.js';

let passed = 0, failed = 0;
const ok = (cond, label) => { if (cond) { passed++; console.log(`  ✓ ${label}`); } else { failed++; console.log(`  ✗ ${label}`); } };

const W = 37, H = 1100; // taller than two bands
const px = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : (i * 7919 + (i >> 5)) % 256;
const canvas = { width: W, height: H, getContext: () => ({ getImageData: (x, y, w, h) => ({ data: px.slice(y * w * 4, (y + h) * w * 4) }) }) };

const { img, format } = await canvasToPdfImage(canvas, 'PNG', 1);
const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
pdf.addImage(img, format, 0, 0, 210, 297, undefined, 'MEDIUM');
pdf.addPage();
pdf.addImage(img, format, 0, 0, 210, 297, undefined, 'MEDIUM');
const bytes = Buffer.from(pdf.output('arraybuffer'));
const text = bytes.toString('latin1');
const images = text.split('/Subtype /Image').length - 1;
ok(images === 1, 'one image stored for two copies of the page');
ok(text.includes(`/Width ${W}`) && text.includes(`/Height ${H}`), 'the size is right');
const at = text.indexOf('/Subtype /Image');
const head = text.slice(at, text.indexOf('stream', at));
ok((head.match(/FlateDecode/g) || []).length === 1, 'compressed once, marked once');
const start = text.indexOf('stream\n', at) + 7;
const len = Number(/\/Length (\d+)/.exec(head)[1]);
const raw = inflateSync(bytes.subarray(start, start + len));
let same = raw.length === W * H * 3;
for (let p = 0; same && p < W * H; p++) for (let c = 0; c < 3; c++) if (raw[p * 3 + c] !== px[p * 4 + c]) same = false;
ok(same, 'every pixel is the same');

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
