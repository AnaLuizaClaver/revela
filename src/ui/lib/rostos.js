import { Human } from '../vendor/human.esm.js';

let human;
export async function iniciarRostos() {
  human = new Human({
    backend: 'webgl', modelBasePath: '/vendor/models/', cacheSensitivity: 0, debug: false, async: true, softwareKernels: true,
    filter: { enabled: false }, gesture: { enabled: false }, body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, segmentation: { enabled: false },
    face: {
      enabled: true, detector: { modelPath: 'blazeface.json', maxDetected: 12, minConfidence: 0.35, iouThreshold: 0.2, rotation: false, skipFrames: 0, skipTime: 0 },
      mesh: { enabled: true, keepInvalid: false }, iris: { enabled: true, skipFrames: 0, skipTime: 0 }, attention: { enabled: false },
      emotion: { enabled: true, minConfidence: 0.05, skipFrames: 0, skipTime: 0 }, description: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false },
    },
  });
  await human.load();
}

const tela = new OffscreenCanvas(1, 1), ctx = tela.getContext('2d', { willReadFrequently: true });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

async function detectar(img, rx, ry, rw, rh, lado = 1024) {
  const W = img.width, H = img.height, e = Math.min(1, lado / Math.max(rw * W, rh * H));
  tela.width = Math.round(rw * W * e); tela.height = Math.round(rh * H * e);
  ctx.drawImage(img, rx * W, ry * H, rw * W, rh * H, 0, 0, tela.width, tela.height);
  const dados = ctx.getImageData(0, 0, tela.width, tela.height);
  const r = await human.detect(dados);
  return (r.face || []).filter((f) => f.mesh?.length > 400 && Math.min(f.boxScore ?? 1, f.faceScore ?? 1) > 0.4).map((f) => {
    const m = f.mesh, xs = m.slice(0, 468).map((p) => p[0]), ys = m.slice(0, 468).map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // Abertura do olho: altura das pálpebras sobre a largura do olho.
    const olho = (a, b, pares) => pares.reduce((s, [c, d]) => s + dist(m[c], m[d]), 0) / pares.length / (dist(m[a], m[b]) || 1);
    const od = olho(33, 133, [[159, 145], [158, 153], [160, 144]]), oe = olho(362, 263, [[386, 374], [385, 380], [387, 373]]);
    const nariz = m[1][0], esq = Math.abs(nariz - m[234][0]), dir = Math.abs(m[454][0] - nariz);
    const s = medir(dados, x0, y0, x1, y1);
    return {
      x: rx + x0 / tela.width * rw, y: ry + y0 / tela.height * rh, w: (x1 - x0) / tela.width * rw, h: (y1 - y0) / tela.height * rh,
      olhos: +((od + oe) / 2).toFixed(3), frente: +(Math.min(esq, dir) / Math.max(esq, dir, 1) > 0.35 ? 1 : Math.min(esq, dir) / Math.max(esq, dir, 1) / 0.35).toFixed(2),
      sorriso: +(f.emotion?.find((q) => q.emotion === 'happy')?.score || 0).toFixed(2), conf: +(f.score || 0).toFixed(2), luz: s,
    };
  });
}

function medir({ data, width, height }, x0, y0, x1, y1) {
  const w = x1 - x0, h = y1 - y0; let s = 0, n = 0;
  for (let y = Math.max(0, y0 + h * .25 | 0); y < Math.min(height, y0 + h * .85); y += 2) for (let x = Math.max(0, x0 + w * .2 | 0); x < Math.min(width, x0 + w * .8); x += 2) { const i = (y * width + x) * 4; s += .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]; n++; }
  return n ? +(s / n / 255).toFixed(3) : null;
}

export async function acharRostos(img) {
  if (!human) return [];
  let r = await detectar(img, 0, 0, 1, 1);
  // O detector enxerga mal rosto pequeno: sem rosto grande, olha de novo em 4 pedaços ampliados.
  if (!r.length || Math.max(...r.map((f) => f.h)) < 0.13) {
    for (const [x, y] of [[0, 0], [.42, 0], [0, .42], [.42, .42]]) r.push(...await detectar(img, x, y, .58, .58, 640));
    const unicos = [];
    for (const f of r.sort((a, b) => b.w * b.h - a.w * a.h)) if (!unicos.some((g) => { const ix = Math.min(f.x + f.w, g.x + g.w) - Math.max(f.x, g.x), iy = Math.min(f.y + f.h, g.y + g.h) - Math.max(f.y, g.y); return ix > 0 && iy > 0 && ix * iy > .3 * f.w * f.h; })) unicos.push(f);
    r = unicos;
  }
  return r;
}
