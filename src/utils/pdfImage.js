// Puts a drawn page into a PDF quickly, without losing anything.
//
// jsPDF decodes a PNG pixel by pixel in JavaScript: about 8 seconds for one
// HD A4 page, most of the time a print took. Here the canvas pixels are
// compressed by the browser itself (CompressionStream, the same zlib format a
// PDF stores) and handed to jsPDF ready-made: well under a second, and every
// pixel is the same. A browser without CompressionStream keeps the PNG way.
import { jsPDF } from 'jspdf';

const FORMAT = 'RZXFLATE';
const sizes = new WeakMap(); // compressed bytes -> { width, height }

const toBinaryString = (bytes) => {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 0x8000) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
  return parts.join('');
};

// jsPDF calls process<FORMAT> for an image of that format.
jsPDF.API[`process${FORMAT}`] = function processReadyPage(data, index, alias) {
  const { width, height } = sizes.get(data);
  return {
    alias, index, width, height, data: toBinaryString(data),
    filter: 'FlateDecode', colorSpace: 'DeviceRGB', bitsPerComponent: 8,
  };
};

async function compressPixels(canvas) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const stream = new CompressionStream('deflate');
  const out = new Response(stream.readable).arrayBuffer();
  const writer = stream.writable.getWriter();
  // In bands, so a tall page never needs a second full copy in memory.
  const BAND = 512;
  for (let y = 0; y < height; y += BAND) {
    const h = Math.min(BAND, height - y);
    const rgba = ctx.getImageData(0, y, width, h).data;
    const rgb = new Uint8Array(width * h * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4) {
      rgb[j++] = rgba[i]; rgb[j++] = rgba[i + 1]; rgb[j++] = rgba[i + 2];
    }
    await writer.write(rgb);
  }
  await writer.close();
  const bytes = new Uint8Array(await out);
  sizes.set(bytes, { width, height });
  return bytes;
}

// { img, format } for pdf.addImage. `canvas` must be opaque (white behind).
export async function canvasToPdfImage(canvas, format, quality) {
  if (format === 'PNG' && typeof CompressionStream !== 'undefined') {
    try { return { img: await compressPixels(canvas), format: FORMAT }; }
    catch (err) { console.warn('Fast PDF image failed, using PNG:', err); }
  }
  return { img: canvas.toDataURL(format === 'PNG' ? 'image/png' : 'image/jpeg', quality), format };
}
