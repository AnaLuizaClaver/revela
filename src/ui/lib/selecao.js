// Nota de cada foto, grupos de fotos parecidas e escolha final.
import { autoAjuste } from './ajustes.js';

const prende = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rampa = (v, a, b) => prende((v - a) / (b - a));

export function nitidezDe(an, rostos = []) {
  // Vale o ponto mais nítido: fundo desfocado de propósito não é defeito.
  // Mede na horizontal e na vertical e fica com a pior, porque tremida borra um lado só.
  const pior = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));
  const topo = (v) => {
    const u = v.filter((x) => x != null).sort((a, b) => b - a); if (u.length < 2) return null;
    const k = Math.max(2, u.length >> 3); return u.slice(0, k).reduce((a, b) => a + b, 0) / k;
  };
  const x = topo(an.nx), y = topo(an.ny), geral = pior(x, y), princ = principais(rostos);
  // Contornos nítidos em um sentido e moles no outro: a câmera mexeu.
  const eixos = x && y ? Math.min(x, y) / Math.max(x, y) : 1;
  if (!princ.length) return { geral, rosto: null, eixos };
  let s = 0;
  for (const f of princ) {
    const dentro = (v) => {
      const o = v.filter((x, i) => { const cx = (i % an.tx + .5) / an.tx, cy = (Math.floor(i / an.tx) + .5) / an.ty; return x != null && cx > f.x - .03 && cx < f.x + f.w + .03 && cy > f.y - .03 && cy < f.y + f.h + .03; });
      return o.length ? Math.max(...o) : null;
    };
    s += pior(dentro(an.nx), dentro(an.ny)) ?? geral ?? 0;
  }
  return { geral, rosto: s / princ.length, eixos };
}

// Rostos que importam: ignora desconhecidos pequenos lá no fundo.
export function principais(rostos) {
  const maior = Math.max(0, ...rostos.map((f) => f.h));
  return rostos.filter((f) => f.h > maior * 0.45);
}

export function avaliar(foto) {
  const { an, rostos = [] } = foto, p = an.p, defeitos = [];
  const n = nitidezDe(an, rostos), valor = n.rosto ?? n.geral ?? (p[95] - p[10] > 0.3 ? 0 : 0.5);
  const nitido = rampa(valor, 0.38, 0.78);
  if (valor < 0.42 || (n.eixos < 0.76 && valor < 0.68)) defeitos.push('Tremida ou sem foco');

  const escura = p[95] < 0.2, estourada = an.estouro > 0.35 || an.estouro2 > 0.3 || p[25] > 0.93;
  if (escura) defeitos.push('Escura demais');
  if (estourada) defeitos.push('Clara demais');
  const luz = 1 - prende(Math.abs(p[50] - 0.46) * 1.3) * 0.7 - prende(an.estouro * 4) * 0.35 - prende(an.breu * 1.5) * 0.3;
  const vida = 0.5 * rampa(p[95] - p[10], 0.2, 0.8) + 0.5 * rampa(an.sat, 0.05, 0.4);

  const pr = principais(rostos).filter((f) => f.olhos != null);
  let nota;
  if (pr.length) {
    const olhos = pr.reduce((s, f) => s + rampa(f.olhos, 0.1, 0.26), 0) / pr.length;
    const sorriso = pr.reduce((s, f) => s + (f.sorriso || 0), 0) / pr.length;
    const frente = pr.reduce((s, f) => s + (f.frente ?? 1), 0) / pr.length;
    // Só acusa olhos fechados com o rosto de frente; de perfil a medida engana.
    if (pr.some((f) => f.olhos < 0.1 && (f.frente ?? 1) > 0.6)) defeitos.push('Olhos fechados');
    nota = 0.36 * nitido + 0.18 * prende(luz) + 0.08 * vida + 0.22 * olhos + 0.09 * sorriso + 0.07 * frente;
  } else nota = 0.52 * nitido + 0.28 * prende(luz) + 0.2 * vida;
  // Entre duas iguais, prefere a de cor mais fiel.
  const cor = autoAjuste(an, rostos); nota -= 0.08 * prende((Math.abs(cor.temperatura || 0) + Math.abs(cor.matiz || 0)) / 50);
  if (defeitos.length) nota *= 0.45;
  return { nota: Math.round(prende(nota) * 100), defeitos, nitidez: valor };
}

export function distancia(a, b) {
  let h = 0; for (let i = 0; i < 256; i++) if (a.an.hash[i] !== b.an.hash[i]) h++;
  // Compara cor sem o brilho geral: a mesma cena mais clara ainda é a mesma cena.
  const norm = (c) => { const m = c.reduce((x, y) => x + y, 0) / c.length || 1; return c.map((v) => v / m); };
  const ca = norm(a.an.cor), cb = norm(b.an.cor);
  let d = 0; for (let i = 0; i < 48; i++) d += Math.abs(ca[i] - cb[i]);
  return { h: h / 256, c: d / 48 };
}

export function parecidas(a, b) {
  const { h, c } = distancia(a, b);
  const ta = a.exif?.data, tb = b.exif?.data;
  const seg = ta && tb ? Math.abs(ta - tb) / 1000 : null;
  if (h < 0.13 && c < 0.28) return true;
  if (seg != null && seg <= 8) return h < 0.36 && c < 0.42;
  if (seg != null && seg <= 60) return h < 0.26 && c < 0.32;
  return seg == null && h < 0.2 && c < 0.2;
}

export function agrupar(fotos) {
  const ordem = [...fotos].sort((a, b) => (a.exif?.data || a.mtime || 0) - (b.exif?.data || b.mtime || 0) || a.nome.localeCompare(b.nome, undefined, { numeric: true }));
  const grupos = [];
  for (const f of ordem) {
    // Compara com a primeira e as últimas do grupo: segue uma rajada sem juntar cenas diferentes.
    const g = grupos.find((gr) => parecidas(gr[0], f) || gr.slice(-2).some((x) => {
      const d = distancia(gr[0], f); return d.h < 0.42 && parecidas(x, f);
    }));
    if (g) g.push(f); else grupos.push([f]);
  }
  return grupos;
}

// quantas: 'auto' ou número. `manual` (true/false) da pessoa sempre vence.
export function selecionar(fotos, quantas = 'auto') {
  for (const f of fotos) Object.assign(f, avaliar(f));
  const grupos = agrupar(fotos), cand = [];
  grupos.forEach((g, i) => {
    g.sort((a, b) => b.nota - a.nota);
    g.forEach((f, k) => { f.grupo = i; f.posGrupo = k; f.escolhida = false; f.motivo = f.defeitos[0] || (k ? 'Parecida com outra melhor' : 'Nota mais baixa'); });
    cand.push(g[0]);
  });
  const boas = cand.filter((f) => !f.defeitos.length).sort((a, b) => b.nota - a.nota);
  let lista;
  if (quantas === 'auto') lista = boas.filter((f) => f.nota >= 45);
  else {
    // Pediu mais do que há de cenas diferentes: completa com as segundas melhores.
    const resto = fotos.filter((f) => !f.defeitos.length && !boas.includes(f)).sort((a, b) => a.posGrupo - b.posGrupo || b.nota - a.nota);
    const fixas = fotos.filter((f) => f.manual === true).length;
    lista = [...boas, ...resto].filter((f) => f.manual == null).slice(0, Math.max(0, quantas - fixas));
  }
  for (const f of lista) f.escolhida = true;
  for (const f of fotos) {
    if (f.manual != null) { f.escolhida = f.manual; f.motivo = 'Você tirou'; }
    if (f.escolhida) f.motivo = '';
  }
  return grupos;
}
