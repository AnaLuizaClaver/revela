// Medidas objetivas de uma foto (RGB de 8 bits, sem alfa).
const TX = 16, TY = 12;

function analisar(rgb, w, h) {
  const n = w * h;
  const L = new Float32Array(n);
  const hist = new Uint32Array(256);
  let estouro = 0, estouro2 = 0, breu = 0, sat = 0, nSat = 0;
  // Iluminante: média de Minkowski (p=5) que ignora pixels estourados e muito escuros.
  const ilu = [0, 0, 0]; let nIlu = 0;
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const r = rgb[j], g = rgb[j + 1], b = rgb[j + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    L[i] = y; hist[y | 0]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mn >= 252) estouro++;
    if ((r >= 252) + (g >= 252) + (b >= 252) >= 2) estouro2++;
    if (mx <= 6) breu++;
    if (mx > 20) { sat += (mx - mn) / mx; nSat++; }
    if (mx < 245 && mx > 30 && (i & 3) === 0) {
      // Cores muito vivas dizem pouco sobre a luz; pesam menos.
      const p = 1 - (mx - mn) / mx, k = p * p;
      ilu[0] += k * (r / 255) ** 5; ilu[1] += k * (g / 255) ** 5; ilu[2] += k * (b / 255) ** 5; nIlu += k;
    }
  }
  const pct = (q) => { let a = 0; const alvo = q * n; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= alvo) return i / 255; } return 1; };

  // Segunda opinião sobre a cor da luz: as áreas claras (parede, camisa, nuvem).
  const yA = pct(0.93) * 255, yB = Math.min(248, pct(0.998) * 255), claro = [0, 0, 0]; let nClaro = 0;
  for (let i = 0; i < n; i += 3) if (L[i] >= yA && L[i] <= yB) {
    const j = i * 3; if (Math.max(rgb[j], rgb[j + 1], rgb[j + 2]) > 251) continue;
    claro[0] += rgb[j]; claro[1] += rgb[j + 1]; claro[2] += rgb[j + 2]; nClaro++;
  }

  // Nitidez por bloco: em cada contorno forte, que parte do salto de luz acontece em 2 pixels?
  // Contorno nítido salta de uma vez; borrado sobe devagar. Só contornos bem acima do ruído
  // contam, para granulado não passar por detalhe. O pior dos dois eixos acusa tremida.
  const planos = [], cx = [], cy = [], bw = w / TX, bh = h / TY, J = 8;
  for (let i = 0; i < TX * TY; i++) { cx.push([]); cy.push([]); }
  const somaR = new Float64Array(TX * TY), nR = new Uint32Array(TX * TY);
  for (let y = 1; y < h - 1; y += 3) for (let x = 1; x < w - 1; x += 3) {
    const i = y * w + x, b = Math.floor(y / bh) * TX + Math.floor(x / bw);
    somaR[b] += Math.abs(L[i - w - 1] - 2 * L[i - w] + L[i - w + 1] - 2 * L[i - 1] + 4 * L[i] - 2 * L[i + 1] + L[i + w - 1] - 2 * L[i + w] + L[i + w + 1]); nR[b]++;
  }
  for (let b = 0; b < TX * TY; b++) planos.push(nR[b] ? somaR[b] / nR[b] * Math.sqrt(Math.PI / 2) / 6 : 0);
  planos.sort((a, b) => a - b);
  const sigma = planos[Math.floor(planos.length * 0.1)], piso = Math.max(16, sigma * 9);
  const varrer = (passo, i) => {
    let mn = 255, mx = 0, sobe = 0;
    for (let k = -J; k <= J; k++) { const v = L[i + k * passo]; if (v < mn) mn = v; if (v > mx) mx = v; }
    if (mx - mn < piso) return 0;
    for (let k = 1 - J; k < J; k++) { const d = Math.abs(L[i + (k + 1) * passo] - L[i + (k - 1) * passo]); if (d > sobe) sobe = d; }
    return sobe / (mx - mn);
  };
  for (let y = J; y < h - J; y += 5) for (let x = J; x < w - J; x += 5) {
    const i = y * w + x, b = Math.floor(y / bh) * TX + Math.floor(x / bw), a = varrer(1, i), c = varrer(w, i);
    if (a) cx[b].push(a); if (c) cy[b].push(c);
  }
  const alto = (v) => { if (v.length < 8) return null; v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.8)]; };
  const curto = (v) => (v == null ? null : +v.toFixed(3)), nx = cx.map((v) => curto(alto(v))), ny = cy.map((v) => curto(alto(v)));

  // Assinatura para achar fotos parecidas: gradiente 16x16 + cor média 4x4.
  const media = (gw, gh) => {
    const o = [];
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      let r = 0, g = 0, b = 0, c = 0;
      const ya = Math.floor(gy * h / gh), yb = Math.floor((gy + 1) * h / gh), xa = Math.floor(gx * w / gw), xb = Math.floor((gx + 1) * w / gw);
      for (let y = ya; y < yb; y += 2) for (let x = xa; x < xb; x += 2) { const j = (y * w + x) * 3; r += rgb[j]; g += rgb[j + 1]; b += rgb[j + 2]; c++; }
      o.push(Math.round(r / c), Math.round(g / c), Math.round(b / c));
    }
    return o;
  };
  const m = media(17, 16);
  let hash = '';
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const a = (y * 17 + x) * 3, s = m[a] + 2 * m[a + 1] + m[a + 2], t = m[a + 3] + 2 * m[a + 4] + m[a + 5];
    hash += s > t ? '1' : '0';
  }
  return {
    p: Object.fromEntries([[1, .01], [10, .1], [25, .25], [50, .5], [75, .75], [90, .9], [95, .95], [99, .99]].map(([k, q]) => [k, +pct(q).toFixed(3)])),
    estouro: estouro / n, estouro2: estouro2 / n, breu: breu / n, sat: nSat ? sat / nSat : 0,
    ilu: ilu.map((v) => (nIlu ? (v / nIlu) ** 0.2 : 0.5)),
    claro: nClaro > 50 ? claro.map((v) => v / nClaro / 255) : null,
    ruido: sigma,
    nx, ny, tx: TX, ty: TY, hash, cor: media(4, 4), grade: media(16, 12),
  };
}
module.exports = { analisar };
