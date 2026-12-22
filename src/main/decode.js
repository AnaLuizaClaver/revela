// Abre qualquer formato suportado e devolve pixels já na orientação certa e em sRGB.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const exifr = require('exifr');

const RAW = new Set(['.cr2', '.cr3', '.nef', '.nrw', '.arw', '.dng', '.raf', '.orf', '.rw2', '.pef', '.srw']);
const HEIC = new Set(['.heic', '.heif']);
const COMUM = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.avif']);
const ext = (p) => path.extname(p).toLowerCase();
const suportado = (p) => RAW.has(ext(p)) || HEIC.has(ext(p)) || COMUM.has(ext(p));

// Lê as dimensões de um JPEG que começa em `i`; null se não for um JPEG comum.
function dimsJpeg(b, i) {
  let p = i + 2;
  for (let n = 0; n < 60 && p + 9 < b.length; n++) {
    if (b[p] !== 0xff) return null;
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) return { h: b.readUInt16BE(p + 5), w: b.readUInt16BE(p + 7) };
    if (m === 0xc3 || m === 0xd9 || m === 0xda) return null; // c3 = dados RAW sem perda
    p += 2 + b.readUInt16BE(p + 2);
  }
  return null;
}

// Câmeras guardam um JPEG pronto dentro do RAW; usamos o maior deles.
function jpegEmbutido(b) {
  const sinal = Buffer.from([0xff, 0xd8, 0xff]);
  let melhor = null;
  for (let i = b.indexOf(sinal); i !== -1; i = b.indexOf(sinal, i + 3)) {
    const d = dimsJpeg(b, i);
    if (d && d.w > 300 && (!melhor || d.w * d.h > melhor.w * melhor.h)) melhor = { i, ...d };
  }
  return melhor && b.subarray(melhor.i);
}

// Fotos HEIC do iPhone vêm em Display P3; sem converter, as cores ficam apagadas.
const paraLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const paraGama = Uint8Array.from({ length: 4097 }, (_, i) => {
  const c = i / 4096;
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
});
const g = (v) => paraGama[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
function p3ParaSrgb(d) {
  for (let i = 0; i < d.length; i += 4) {
    const r = paraLinear[d[i]], gr = paraLinear[d[i + 1]], b = paraLinear[d[i + 2]];
    d[i] = g(1.22494 * r - 0.22494 * gr);
    d[i + 1] = g(-0.042057 * r + 1.042057 * gr);
    d[i + 2] = g(-0.019638 * r - 0.078636 * gr + 1.098274 * b);
  }
}

async function abrir(arquivo) {
  const e = ext(arquivo);
  if (HEIC.has(e)) {
    const buffer = await fs.readFile(arquivo);
    const img = await require('heic-decode')({ buffer });
    const data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    const topo = buffer.subarray(0, 200000);
    if (topo.includes('Display P3') || topo.includes(Buffer.from('Display P3', 'utf16le').swap16())) p3ParaSrgb(data);
    return { img: sharp(data, { raw: { width: img.width, height: img.height, channels: 4 } }), w: img.width, h: img.height };
  }
  let entrada = arquivo, orientacao = 0;
  if (RAW.has(e)) {
    const bruto = await fs.readFile(arquivo);
    entrada = jpegEmbutido(bruto);
    if (!entrada) throw new Error('RAW sem imagem embutida');
    const m = await sharp(entrada, { failOn: 'none' }).metadata();
    if (!m.orientation) orientacao = await exifr.orientation(bruto).catch(() => 0) || 0;
  }
  const opc = { failOn: 'none', limitInputPixels: 5e8 };
  if (orientacao > 1) {
    const giro = { 3: 180, 6: 90, 8: 270 }[orientacao] || 0;
    const m = await sharp(entrada, opc).metadata();
    const v = giro % 180 !== 0;
    return { img: sharp(entrada, opc).rotate(giro), w: v ? m.height : m.width, h: v ? m.width : m.height };
  }
  const m = await sharp(entrada, opc).metadata();
  const d = m.autoOrient || m;
  return { img: sharp(entrada, opc).autoOrient(), w: d.width, h: d.height };
}

async function lerExif(arquivo) {
  try {
    const x = await exifr.parse(arquivo, ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'LensModel', 'ISO', 'FNumber', 'ExposureTime', 'FocalLength']);
    if (!x) return {};
    const d = x.DateTimeOriginal || x.CreateDate;
    return {
      data: d instanceof Date && !isNaN(d) ? d.getTime() : null,
      marca: x.Make, modelo: x.Model, lente: x.LensModel, iso: x.ISO,
      f: x.FNumber, tempo: x.ExposureTime, focal: x.FocalLength,
    };
  } catch { return {}; }
}

module.exports = { abrir, lerExif, suportado, jpegEmbutido, p3ParaSrgb };
