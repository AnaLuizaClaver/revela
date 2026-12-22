// Ajustes de uma foto. Tudo em zero = imagem original.
export const CORES = [['Vermelho', 0], ['Laranja', 30], ['Amarelo', 60], ['Verde', 120], ['Ciano', 180], ['Azul', 230], ['Roxo', 275], ['Magenta', 320]];
export const ZERO = Object.freeze({
  exposicao: 0, contraste: 0, realces: 0, sombras: 0, brancos: 0, pretos: 0,
  temperatura: 0, matiz: 0, vibracao: 0, saturacao: 0,
  claridade: 0, nitidez: 0, ruido: 0, vinheta: 0, desbotar: 0, grao: 0, pb: 0,
  angulo: 0, giro: 0, espelho: 0,
});
export const novo = (p = {}) => ({ ...ZERO, hsl: Array.from({ length: 8 }, () => [0, 0, 0]), corte: [0, 0, 1, 1], ...structuredClone(p) });
export const GEOMETRIA = ['angulo', 'giro', 'espelho', 'corte'];

export const ESTILOS = {
  natural: { nome: 'Natural', d: {} },
  vivo: { nome: 'Vivo', d: { contraste: 12, vibracao: 28, claridade: 12, saturacao: 4 } },
  quente: { nome: 'Quente', d: { temperatura: 20, matiz: 4, vibracao: 8, sombras: 6 } },
  frio: { nome: 'Frio', d: { temperatura: -20, contraste: 6, saturacao: -6 } },
  suave: { nome: 'Suave', d: { contraste: -16, claridade: -14, sombras: 14, desbotar: 16, saturacao: -6 } },
  filme: { nome: 'Filme', d: { contraste: 14, desbotar: 34, saturacao: -14, temperatura: 9, grao: 24, vinheta: -14 } },
  pb: { nome: 'P&B', d: { pb: 1, contraste: 20, claridade: 14 } },
};

const LIM = { exposicao: 4 };
const prende = (v, a, b) => Math.min(b, Math.max(a, v));

// Resultado = correção automática (na força pedida) + estilo por cima.
export function montar(auto, forca = 1, estilo = 'natural') {
  const e = novo();
  for (const k in ZERO) if (!GEOMETRIA.includes(k)) {
    const v = (auto[k] || 0) * forca + (ESTILOS[estilo].d[k] || 0), l = LIM[k] || 100;
    e[k] = k === 'exposicao' ? +prende(v, -l, l).toFixed(2) : Math.round(prende(v, -l, l));
  }
  return e;
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
export const K_TEMP = 0.006, K_MATIZ = 0.005; // iguais aos do shader

// Decide o que cada foto precisa a partir das medidas dela.
export function autoAjuste(an, rostos = []) {
  const a = {}, p = an.p, pb = an.sat < 0.025;

  // Luz: leva o tom médio até uma faixa saudável, só parte do caminho,
  // para que uma foto noturna continue noturna.
  const m = Math.max(0.02, p[50]);
  let ev = 0;
  if (m < 0.4) ev = Math.log2(lin(0.4) / lin(m)) * (m < 0.12 ? 0.4 : 0.58);
  else if (m > 0.64) ev = Math.log2(lin(0.64) / lin(m)) * 0.55;
  // Rostos mandam mais que o fundo. A correção é parcial: clareia rosto na sombra
  // sem forçar toda pele para o mesmo tom.
  const luz = luzRostos(an, rostos);
  if (luz != null) {
    if (luz < 0.36) ev = Math.max(ev, Math.log2(lin(0.42) / lin(Math.max(0.04, luz))) * 0.5);
    else if (luz > 0.8) ev = Math.min(ev, -0.35);
    else ev *= 0.6;
  }
  if (ev > 0) ev = Math.min(ev, Math.max(0.12, Math.log2(0.97 / lin(Math.max(0.05, p[95]))) + (luz != null && luz < 0.36 ? 0.9 : 0.45)));
  a.exposicao = prende(ev, -1.2, 1.8);
  const dep = (v) => gam(Math.min(1, lin(v) * 2 ** a.exposicao));

  const p99 = dep(p[99]), p95 = dep(p[95]), p10 = dep(p[10]), p1 = dep(p[1]);
  a.realces = p95 > 0.86 || an.estouro > 0.004 ? -prende((p95 - 0.82) * 260 + an.estouro * 500, 12, 60) : 0;
  a.sombras = p10 < 0.13 ? prende((0.13 - p10) * 330 + an.breu * 60, 6, 42) : 0;
  a.brancos = p99 < 0.9 ? prende((0.93 - p99) * 170, 0, 35) : 0;
  a.pretos = p1 > 0.05 ? -prende((p1 - 0.03) * 380, 0, 45) : 0;
  const faixa = dep(p[90]) - p10;
  a.contraste = faixa < 0.55 ? prende((0.55 - faixa) * 85, 0, 26) : 4;

  if (!pb) {
    // Cor: tira parte da dominante. Luz de pôr do sol ou de vela não deve ficar branca.
    // Só mexe quando a luz dominante, as áreas claras e a média da cena concordam: um gato laranja
    // ou um campo verde não são "luz errada".
    const desvio = (c) => { const [r, g, b] = c.map((v) => Math.max(0.004, lin(v))); return [-Math.log2(r / b) / (2 * K_TEMP), Math.log2(g / Math.sqrt(r * b)) / K_MATIZ]; };
    const u = desvio(an.ilu), v = desvio(an.claro || an.ilu);
    const geral = desvio([0, 1, 2].map((k) => an.cor.filter((_, i) => i % 3 === k).reduce((a, b) => a + b, 0) / 16 / 255));
    const tira = (x, y, z, folga, max) => (x * y <= 0 || x * z <= 0 ? 0 : Math.sign(x) * prende((Math.min(Math.abs(x), Math.abs(y), Math.abs(z)) - folga) * 0.6, 0, max));
    a.temperatura = tira(u[0], v[0], geral[0], 18, 40); a.matiz = tira(u[1], v[1], geral[1], 10, 28);
    a.vibracao = an.sat < 0.34 ? prende((0.38 - an.sat) * 85, 0, 24) : an.sat > 0.62 ? -8 : 4;
  }
  a.ruido = an.ruido > 3 ? prende((an.ruido - 2.2) * 9, 0, 55) : 0;
  a.nitidez = prende(26 - a.ruido * 0.4, 6, 26);
  a.claridade = rostos.length ? 3 : 9;
  return a;
}

export function luzRostos(an, rostos) {
  let s = 0, k = 0;
  for (const f of rostos) {
    // Miolo do rosto, para não medir cabelo e fundo.
    const x0 = f.x + f.w * 0.2, x1 = f.x + f.w * 0.8, y0 = f.y + f.h * 0.25, y1 = f.y + f.h * 0.85;
    if (f.luz != null) { s += f.luz * f.w * f.h; k += f.w * f.h; continue; }
    for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) {
      const a = Math.max(0, Math.min(x1, (i + 1) / 16) - Math.max(x0, i / 16)) * Math.max(0, Math.min(y1, (j + 1) / 12) - Math.max(y0, j / 12));
      if (a > 0) { const o = (j * 16 + i) * 3; s += a * (0.2126 * an.grade[o] + 0.7152 * an.grade[o + 1] + 0.0722 * an.grade[o + 2]) / 255; k += a; }
    }
  }
  return k ? s / k : null;
}
