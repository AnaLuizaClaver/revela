const { parentPort } = require('node:worker_threads');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { abrir, lerExif } = require('./decode');
const { analisar } = require('./analyze');
sharp.concurrency(1);
sharp.cache(false);

const tarefas = {
  async preparar({ id, arquivo, cache }) {
    const guardado = path.join(cache, id + '.json');
    try {
      const j = JSON.parse(await fs.readFile(guardado, 'utf8'));
      await Promise.all([fs.access(path.join(cache, id + '.p.jpg')), fs.access(path.join(cache, id + '.t.jpg'))]);
      return j;
    } catch { /* ainda não analisada */ }
    const [{ img, w, h }, exif] = await Promise.all([abrir(arquivo), lerExif(arquivo)]);
    const { data, info } = await img.resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const raw = { width: info.width, height: info.height, channels: info.channels };
    const base = () => sharp(data, { raw });
    const [, , menor] = await Promise.all([
      base().jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(path.join(cache, id + '.p.jpg')),
      base().resize(480, 480, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toFile(path.join(cache, id + '.t.jpg')),
      base().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }),
    ]);
    let px = menor.data;
    if (menor.info.channels === 1) { px = Buffer.alloc(menor.data.length * 3); menor.data.forEach((v, i) => px.fill(v, i * 3, i * 3 + 3)); }
    const r = { w, h, exif, an: analisar(px, menor.info.width, menor.info.height) };
    await fs.writeFile(guardado, JSON.stringify(r));
    return r;
  },
  async inteira({ arquivo, max }) {
    const { img } = await abrir(arquivo);
    const { data, info } = await img.resize(max, max, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
  },
  async gravar({ px, w, h, destino, lado, formato, qualidade, exif = {} }) {
    let s = sharp(Buffer.from(px.buffer, px.byteOffset, px.byteLength), { raw: { width: w, height: h, channels: 4 } }).removeAlpha();
    if (lado) s = s.resize(lado, lado, { fit: 'inside', withoutEnlargement: true });
    const z = (v) => String(v).padStart(2, '0');
    const IFD0 = { Software: 'Revela' }, IFD2 = {};
    if (exif.marca) IFD0.Make = String(exif.marca);
    if (exif.modelo) IFD0.Model = String(exif.modelo);
    if (exif.lente) IFD2.LensModel = String(exif.lente);
    if (exif.data) {
      const d = new Date(exif.data);
      IFD2.DateTimeOriginal = `${d.getFullYear()}:${z(d.getMonth() + 1)}:${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
    }
    s = s.withExif({ IFD0, IFD2 }).withIccProfile('srgb');
    s = formato === 'png' ? s.png() : s.jpeg({ quality: qualidade, chromaSubsampling: qualidade >= 90 ? '4:4:4' : '4:2:0', mozjpeg: false });
    // Grava com outro nome e só depois renomeia: queda de energia não deixa foto pela metade.
    const tmp = destino + '.parcial';
    await s.toFile(tmp);
    await fs.rename(tmp, destino);
    return destino;
  },
};

parentPort.on('message', async ({ n, tipo, dados }) => {
  try {
    const r = await tarefas[tipo](dados);
    const buf = r && r.data;
    if (buf) {
      const ab = buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength ? buf.buffer : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      parentPort.postMessage({ n, r: { ...r, data: ab } }, [ab]);
    } else parentPort.postMessage({ n, r });
  } catch (e) { parentPort.postMessage({ n, erro: String(e && e.message || e) }); }
});
