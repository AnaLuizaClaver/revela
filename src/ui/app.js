import { novo, ZERO, montar, autoAjuste, ESTILOS, CORES, GEOMETRIA } from './lib/ajustes.js';
import { selecionar } from './lib/selecao.js';
import { Motor } from './lib/motor.js';
import { iniciarRostos, acharRostos } from './lib/rostos.js';

const $ = (s) => document.querySelector(s), api = window.revela;
const el = (tag, p = {}, ...f) => { const e = Object.assign(document.createElement(tag), p); e.append(...f); return e; };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
let fotos = [], grupos = [], aba = 'sim', opcoes = { quantas: 'auto', estilo: 'natural', forca: 100 };
let mini, principal, rostosOk, ocupado = false;
const porId = new Map(), quadros = new Map();

function avisar(t, ms = 3500) { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove('on'), ms); }
function ir(tela) { document.body.dataset.tela = tela; }

// ---------- Sessão ----------
let tSalvar;
function salvar() { clearTimeout(tSalvar); tSalvar = setTimeout(salvarJa, 1200); }
function salvarJa() {
  clearTimeout(tSalvar);
  const prontas = fotos.filter((f) => f.an && f.edicao).map(({ id, arquivo, nome, mtime, w, h, exif, an, rostos, edicao, mexida, manual }) => ({ id, arquivo, nome, mtime, w, h, exif, an, rostos, edicao, mexida, manual }));
  return api.gravarSessao({ v: 1, opcoes, fotos: prontas });
}

// ---------- Entrada e análise ----------
async function receber(p) {
  if (ocupado) return avisar('Espere terminar a análise atual para adicionar mais fotos.');
  ocupado = true;
  try {
    const r = await p; if (!r) return;
    const novas = r.fotos.filter((f) => !porId.has(f.id));
    if (!novas.length) return avisar(r.fotos.length ? 'Essas fotos já estão aqui.' : 'Não encontrei nenhuma foto aí.');
    for (const f of novas) { porId.set(f.id, f); fotos.push(f); }
    aba = 'todas'; ir('folha'); desenharGrade();
    await analisarTodas(novas);
  } catch (e) { console.error(e); avisar('Não consegui abrir: ' + e.message, 7000); } finally { ocupado = false; botoes(); }
}

async function analisarTodas(novas) {
  botoes();
  let feitas = 0; const falhas = [], t0 = performance.now();
  const barra = $('#andamento'); barra.hidden = false;
  const andar = () => {
    barra.querySelector('i').style.width = `${feitas / novas.length * 100}%`;
    const resta = feitas > 8 ? (performance.now() - t0) / feitas * (novas.length - feitas) / 1000 : 0;
    barra.querySelector('span').textContent = `Analisando ${feitas} de ${novas.length}` + (resta > 5 ? `, faltam ${resta > 90 ? Math.round(resta / 60) + ' min' : Math.round(resta) + ' s'}` : '');
  };
  andar();
  await rostosOk;
  let vez = Promise.resolve(); // a placa de vídeo procura rostos em uma foto por vez
  await Promise.all(novas.map(async (f) => {
    try {
      Object.assign(f, await api.preparar(f.id));
      await (vez = vez.then(async () => {
        const img = await bitmap(f.id, 'p');
        try { f.rostos = await acharRostos(img); } catch (e) { console.error('rostos', f.nome, e); f.rostos = []; }
        img.close();
      }));
      f.edicao = montar(autoAjuste(f.an, f.rostos), opcoes.forca / 100, opcoes.estilo);
      const q = quadros.get(f.id); if (q) { medirQuadro(f); sujar(f); }
    } catch (e) { console.error(f.nome, e); falhas.push(f); f.an = null; }
    feitas++; andar(); if (feitas % 40 === 0) salvarJa();
  }));
  for (const f of falhas) { porId.delete(f.id); quadros.get(f.id)?.remove(); quadros.delete(f.id); }
  fotos = fotos.filter((f) => f.an);
  barra.hidden = true;
  if (!fotos.length) { ir('inicio'); return avisar('Não consegui ler nenhuma dessas fotos.', 6000); }
  aba = 'sim'; reescolher(); salvar();
  const n = fotos.filter((f) => f.escolhida).length;
  avisar(`${plural(n, 'foto escolhida e editada', 'fotos escolhidas e editadas')} de ${fotos.length}.` + (falhas.length ? ` ${plural(falhas.length, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos')}: ${falhas.slice(0, 3).map((f) => f.nome).join(', ')}${falhas.length > 3 ? '…' : ''}` : ''), falhas.length ? 9000 : 4500);
}
const bitmap = async (id, t) => createImageBitmap(await (await fetch(`/foto/${id}.${t}`)).blob(), { colorSpaceConversion: 'none' });

function reescolher() {
  grupos = selecionar(fotos, opcoes.quantas === 'auto' ? 'auto' : +opcoes.quantas);
  desenharGrade(); botoes();
}
function botoes() {
  const n = fotos.filter((f) => f.escolhida).length;
  const c = { sim: n, nao: fotos.length - n, todas: fotos.length };
  for (const b of document.querySelectorAll('#abas button')) { b.querySelector('b').textContent = ocupado && b.dataset.aba !== 'todas' ? '' : c[b.dataset.aba]; b.setAttribute('aria-current', b.dataset.aba === aba); b.disabled = ocupado; }
  $('#bExportar').disabled = ocupado || !n;
  for (const s of ['#bMais', '#bNovo', '#quantas', '#estilo', '#forca']) $(s).disabled = ocupado;
}

// ---------- Folha de contato ----------
const olho = new IntersectionObserver((es) => { for (const e of es) { const f = porId.get(e.target.dataset.id); if (!f) continue; f.visivel = e.isIntersecting; if (f.visivel && f.suja !== false) enfileirar(f); } }, { root: $('#grade'), rootMargin: '500px' });
const filaMini = new Set(); let pintando = false;
function enfileirar(f) { filaMini.add(f); if (!pintando) pintarFila(); }
function sujar(f) { f.suja = true; f.versao = (f.versao || 0) + 1; if (f.visivel || f.naTira) enfileirar(f); }
async function pintarFila() {
  pintando = true;
  while (filaMini.size) {
    const f = filaMini.values().next().value; filaMini.delete(f);
    if (!f.edicao) continue;
    try {
      const v = f.versao, img = await bitmap(f.id, 't');
      mini.carregar(img); img.close();
      let [w, h] = mini.tamanho(f.edicao); const e = Math.min(1, 480 / Math.max(w, h)); w = Math.max(1, Math.round(w * e)); h = Math.max(1, Math.round(h * e));
      mini.pintar(f.edicao, w, h);
      for (const c of [quadros.get(f.id)?.querySelector('canvas'), f.naTira]) if (c) { c.width = w; c.height = h; c.getContext('2d').drawImage(mini.canvas, 0, 0); }
      if (f.versao === v) f.suja = false; else filaMini.add(f);
    } catch (e) { console.error('miniatura', f.nome, e); }
  }
  pintando = false;
}
function razao(f) {
  if (!f.w) return 1.5;
  const e = f.edicao; if (!e) return f.w / f.h;
  const [W, H] = e.giro % 2 ? [f.h, f.w] : [f.w, f.h]; return Math.min(4, Math.max(.3, W * e.corte[2] / (H * e.corte[3])));
}
function medirQuadro(f) { quadros.get(f.id)?.style.setProperty('--r', razao(f).toFixed(3)); }
function quadro(f) {
  let q = quadros.get(f.id);
  if (!q) {
    q = el('article', { className: 'quadro' }); q.dataset.id = f.id;
    const abre = el('button', { className: 'img', onclick: () => f.edicao && !ocupado && abrirEditor(f) }, el('canvas'));
    // Risco de lápis de cera, como nas folhas de contato; cada um sai um pouco diferente.
    const r = (n) => (parseInt(f.id.slice(n, n + 2), 16) / 255 - .5) * 2.4;
    abre.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${6 + r(0)} ${2 + r(2)} C35 ${r(4)},70 ${1 + r(6)},${98 + r(8) * .5} ${2 + r(10)} C${99 + r(12) * .4} 35,${98 + r(1) * .5} 70,${98 + r(3) * .5} ${98 + r(5) * .5} C65 ${99 + r(7) * .5},30 ${98 + r(9) * .5},${2 + r(11)} ${98 + r(13) * .5} C${1 + r(2) * .5} 65,${2 + r(4) * .5} 30,${1.5 + r(6) * .4} ${-1 + r(8)}"/></svg>`);
    q.append(abre, el('div', { className: 'pe' }, el('span'), el('button', { onclick: () => alternar(f) })));
    quadros.set(f.id, q); olho.observe(q); medirQuadro(f);
  }
  q.className = 'quadro' + (f.edicao && !ocupado ? (f.escolhida ? ' dentro' : ' fora') : '');
  const [t, b] = q.querySelector('.pe').children, g = grupos[f.grupo]?.length || 1;
  t.textContent = f.escolhida || !f.motivo ? f.nome + (f.escolhida && g > 1 && f.posGrupo === 0 ? `, melhor de ${g}` : '') : f.motivo;
  t.title = f.nome; b.textContent = f.escolhida ? 'Tirar' : 'Escolher'; b.hidden = ocupado || f.nota == null;
  q.querySelector('.img').setAttribute('aria-label', `Editar ${f.nome}`);
  return q;
}
function daAba() {
  const l = aba === 'todas' ? [...fotos] : fotos.filter((f) => !!f.escolhida === (aba === 'sim'));
  return l.sort((a, b) => (a.exif?.data || a.mtime) - (b.exif?.data || b.mtime) || a.nome.localeCompare(b.nome, undefined, { numeric: true }));
}
function desenharGrade() {
  const l = daAba(); $('#grade').dataset.aba = aba; $('#grade').replaceChildren(...l.map(quadro));
  $('#vazio').hidden = l.length > 0; $('#vazio').textContent = aba === 'sim' ? 'Nenhuma foto escolhida ainda. Em “Fora” você pode escolher à mão.' : 'Nenhuma foto ficou de fora.';
  botoes();
}
function alternar(f) {
  f.manual = !f.escolhida; f.escolhida = f.manual; f.motivo = f.escolhida ? '' : 'Você tirou';
  if (document.body.dataset.tela === 'folha') { if (aba === 'todas') quadro(f); else quadros.get(f.id).remove(); }
  $('#vazio').hidden = daAba().length > 0; botoes(); salvar();
}
function reeditarTodas() {
  for (const f of fotos) if (!f.mexida) { const g = Object.fromEntries(GEOMETRIA.map((k) => [k, f.edicao[k]])); f.edicao = { ...montar(autoAjuste(f.an, f.rostos), opcoes.forca / 100, opcoes.estilo), ...g }; sujar(f); }
  salvar();
}

// ---------- Editor ----------
let at = null, lista = [], cortando = false, antes = false, proporcao = null, corSel = 0, area = null, copiado = null;
const visao = { z: 0, x: .5, y: .5 }; // z=0: encaixar na tela; senão pixels de tela por pixel da foto
const SECOES = [
  ['Luz', [['exposicao', 'Exposição', -4, 4, .05], ['contraste', 'Contraste'], ['realces', 'Realces'], ['sombras', 'Sombras'], ['brancos', 'Brancos'], ['pretos', 'Pretos']]],
  ['Cor', [['temperatura', 'Temperatura'], ['matiz', 'Matiz'], ['vibracao', 'Vibração'], ['saturacao', 'Saturação']]],
  ['Detalhe', [['claridade', 'Claridade'], ['nitidez', 'Nitidez', 0], ['ruido', 'Tirar ruído', 0]]],
  ['Efeito', [['vinheta', 'Vinheta'], ['desbotar', 'Desbotar', 0], ['grao', 'Grão', 0]]],
];
const controles = [];
function ajuste(rotulo, min, max, passo, ler, gravar) {
  const i = el('input', { type: 'range', min, max, step: passo }), o = el('output'), l = el('label', { className: 'ajuste', title: 'Clique duas vezes para zerar' }, rotulo, i, o);
  i.oninput = () => { marcar(); gravar(+i.value); mudou(); };
  i.onchange = () => fimGesto(); l.ondblclick = () => { marcar(); gravar(0); mudou(); fimGesto(); };
  controles.push(() => { const v = ler(); i.value = v; o.textContent = passo < 1 && v ? v.toFixed(passo < .1 ? 2 : 1) : Math.round(v); l.classList.toggle('mexido', v !== 0); });
  return l;
}
function montarPainel() {
  const p = $('#painel'), E = () => at.edicao;
  p.append(el('canvas', { id: 'hist', width: 284, height: 84 }), el('h3', { className: 'primeiro', textContent: 'Estilo' }));
  const es = el('div', { className: 'estilos' });
  for (const [k, s] of Object.entries(ESTILOS)) es.append(el('button', { textContent: s.nome, onclick: () => { marcar(); const g = Object.fromEntries(GEOMETRIA.map((q) => [q, E()[q]])); at.edicao = { ...montar(autoAjuste(at.an, at.rostos), 1, k), ...structuredClone(g) }; mudou(); fimGesto(); } }));
  es.append(el('button', { textContent: 'Original', title: 'Zera cor e luz', onclick: () => { marcar(); const g = Object.fromEntries(GEOMETRIA.map((q) => [q, E()[q]])); at.edicao = { ...novo(), ...g }; mudou(); fimGesto(); } }));
  p.append(es);
  for (const [t, itens] of SECOES) {
    p.append(el('h3', { textContent: t }));
    for (const [k, r, min = -100, max = 100, passo = 1] of itens) p.append(ajuste(r, min, max, passo, () => E()[k], (v) => { E()[k] = v; }));
    if (t === 'Cor') {
      const c = el('div', { className: 'cores' });
      CORES.forEach(([n, h], i) => { const b = el('button', { title: n, ariaLabel: n, onclick: () => { corSel = i; sincronizar(); } }); b.style.setProperty('--c', `hsl(${h} 72% 52%)`); c.append(b); });
      controles.push(() => [...c.children].forEach((b, i) => b.setAttribute('aria-pressed', i === corSel)));
      p.append(c);
      ['Tom', 'Intensidade', 'Brilho'].forEach((r, k) => p.append(ajuste(r, -100, 100, 1, () => E().hsl[corSel][k], (v) => { E().hsl[corSel][k] = v; })));
    }
  }
  p.append(el('h3', { textContent: 'Corte e giro' }));
  const bc = el('button', { textContent: 'Cortar', onclick: () => { cortando = !cortando; visao.z = 0; sincronizar(); pintar(); } });
  controles.push(() => { bc.textContent = cortando ? 'Concluir corte' : 'Cortar'; bc.setAttribute('aria-pressed', cortando); props.hidden = !cortando; });
  p.append(el('div', { className: 'linhaB' }, bc, el('button', { textContent: 'Girar', onclick: girar }), el('button', { textContent: 'Espelhar', onclick: espelhar })));
  const props = el('div', { className: 'linhaB' });
  for (const [n, r] of [['Livre', null], ['Original', 0], ['1:1', 1], ['4:5', 4 / 5], ['3:2', 3 / 2], ['16:9', 16 / 9], ['9:16', 9 / 16]]) {
    const b = el('button', { textContent: n, onclick: () => { proporcao = r; if (r != null) { marcar(); encaixar(r || moldura()[0] / moldura()[1]); mudou(); fimGesto(); } sincronizar(); } });
    controles.push(() => b.setAttribute('aria-pressed', proporcao === r)); props.append(b);
  }
  p.append(props, ajuste('Endireitar', -45, 45, .1, () => E().angulo, (v) => { E().angulo = v; }));
  p.append(el('h3', { textContent: 'Ajustes desta foto' }), el('div', { className: 'linhaB' },
    el('button', { textContent: 'Copiar', onclick: () => { copiado = soCor(E()); avisar('Ajustes copiados. Abra outra foto e clique em Colar.'); } }),
    el('button', { textContent: 'Colar', onclick: () => { if (!copiado) return avisar('Copie os ajustes de uma foto primeiro.'); marcar(); Object.assign(at.edicao, structuredClone(copiado)); mudou(); fimGesto(); } })),
    el('div', { className: 'linhaB' }, el('button', { textContent: 'Aplicar em todas as escolhidas', onclick: () => {
      const c = soCor(E()); let n = 0;
      for (const f of fotos) if (f.escolhida && f !== at) { (f.passado ||= []).push(structuredClone(f.edicao)); f.futuro = []; Object.assign(f.edicao, structuredClone(c)); f.mexida = true; sujar(f); n++; }
      salvar(); avisar(`Ajustes aplicados em ${plural(n, 'foto', 'fotos')}. Para voltar atrás, use Desfazer em cada uma.`);
    } })));
}
const soCor = (e) => structuredClone(Object.fromEntries(Object.entries(e).filter(([k]) => !GEOMETRIA.includes(k))));

// Um gesto inteiro (arrastar o controle) vira um só passo de desfazer.
let gesto = false, tGesto;
function marcar() { if (!gesto) { gesto = true; (at.passado ||= []).push(structuredClone(at.edicao)); if (at.passado.length > 60) at.passado.shift(); at.futuro = []; } clearTimeout(tGesto); tGesto = setTimeout(fimGesto, 1500); }
function fimGesto() { clearTimeout(tGesto); gesto = false; if (at) { sujar(at); medirQuadro(at); sincronizar(); } salvar(); }
function mudou() { at.mexida = true; sincronizar(); pintar(); }
function voltarPasso(de, para) { if (!at[de]?.length) return; gesto = false; (at[para] ||= []).push(at.edicao); at.edicao = at[de].pop(); at.mexida = true; sincronizar(); pintar(); fimGesto(); }

const moldura = () => (at.edicao.giro % 2 ? [at.h, at.w] : [at.w, at.h]);
function girar() { marcar(); const e = at.edicao, [x, y, w, h] = e.corte; e.giro = (e.giro + (e.espelho ? 3 : 1)) % 4; e.corte = [1 - y - h, x, h, w]; mudou(); fimGesto(); }
function espelhar() { marcar(); const e = at.edicao; e.espelho = e.espelho ? 0 : 1; e.angulo = -e.angulo || 0; e.corte[0] = 1 - e.corte[0] - e.corte[2]; mudou(); fimGesto(); }
function encaixar(r) {
  const [W, H] = moldura(), c = at.edicao.corte, rn = r * H / W, cx = c[0] + c[2] / 2, cy = c[1] + c[3] / 2;
  let w = Math.sqrt(c[2] * c[3] * rn), h = w / rn; const k = Math.min(1, 1 / w, 1 / h); w *= k; h *= k;
  at.edicao.corte = [Math.min(1 - w, Math.max(0, cx - w / 2)), Math.min(1 - h, Math.max(0, cy - h / 2)), w, h];
}

async function abrirEditor(f) {
  if (at) { if (gesto) fimGesto(); }
  if (document.body.dataset.tela !== 'editor') { lista = daAba(); ir('editor'); montarTira(); }
  at = f; cortando = false; antes = false; visao.z = 0; visao.x = visao.y = .5; proporcao = null; abertaEm = performance.now();
  montarTira();
  const x = f.exif || {}, t = x.tempo ? (x.tempo < 1 ? `1/${Math.round(1 / x.tempo)} s` : `${x.tempo} s`) : '';
  $('#nome').textContent = f.nome;
  $('#info').textContent = [`${f.w} × ${f.h}`, x.modelo, t, x.f && `f/${x.f}`, x.iso && `ISO ${x.iso}`].filter(Boolean).join('  ');
  sincronizar();
  const img = await bitmap(f.id, 'p'); if (at !== f) return img.close();
  principal.carregar(img); img.close(); f.cheia = false; carregada = f; pintar();
}
let carregada = null, abertaEm = 0;
function montarTira() {
  const t = $('#tira'), g = at && grupos[at.grupo]?.length > 1 ? grupos[at.grupo] : [];
  for (const f of fotos) f.naTira = null;
  const item = (f) => { const c = el('canvas', { width: 90, height: 60 }), b = el('button', { onclick: () => abrirEditor(f), title: f.nome, className: f.escolhida ? '' : 'fora' }, c); b.setAttribute('aria-current', f === at); f.naTira = c; sujar(f); return b; };
  // Vizinhas da lista, e as parecidas na frente para trocar a escolha rapidamente.
  const i = lista.indexOf(at), viz = lista.slice(Math.max(0, i - 12), i + 13).filter((f) => !g.includes(f) || f === at);
  t.replaceChildren(...(g.length ? [el('em', { textContent: 'Parecidas' }), ...g.map(item), el('em', { textContent: 'Outras' })] : []), ...viz.filter((f) => !g.includes(f)).map(item));
  t.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function andarFoto(d) { const i = lista.indexOf(at); let n; if (i < 0) n = lista.find((f) => f.grupo === at.grupo) || lista[0]; else n = lista[i + d]; if (n) abrirEditor(n); }
function fechar() { if (gesto) fimGesto(); cortando = false; const f = at; at = null; carregada = null; for (const q of fotos) q.naTira = null; ir('folha'); desenharGrade(); quadros.get(f.id)?.scrollIntoView({ block: 'nearest' }); }

function sincronizar() {
  if (!at) return; for (const c of controles) c();
  $('#bDesfazer').disabled = !at.passado?.length; $('#bRefazer').disabled = !at.futuro?.length;
  const b = $('#bEscolha'); b.textContent = at.escolhida ? 'Escolhida ✓' : 'Escolher foto'; b.classList.toggle('dentro', at.escolhida);
}
let pedido = 0;
function pintar() { if (!pedido) pedido = requestAnimationFrame(() => { pedido = 0; pintarJa(); }); }
function pintarJa() {
  if (!at || carregada !== at) return;
  const e = antes ? { ...novo(), ...Object.fromEntries(GEOMETRIA.map((k) => [k, at.edicao[k]])) } : at.edicao;
  const P = $('#palco').getBoundingClientRect(), d = devicePixelRatio, m = cortando ? 34 : 18;
  let [w, h] = principal.tamanho(e, cortando); const k = Math.max(at.w, at.h) / Math.max(principal.w, principal.h); w *= k; h *= k;
  const cabe = Math.min((P.width - 2 * m) * d / w, (P.height - 2 * m) * d / h), z = visao.z ? Math.max(cabe, visao.z) : Math.min(cabe, 2);
  const dw = w * z, dh = h * z, cw = Math.round(Math.min(dw, visao.z ? P.width * d : dw)), ch = Math.round(Math.min(dh, visao.z ? P.height * d : dh));
  const vw = Math.min(1, cw / dw), vh = Math.min(1, ch / dh);
  visao.x = Math.min(1 - vw / 2, Math.max(vw / 2, visao.x)); visao.y = Math.min(1 - vh / 2, Math.max(vh / 2, visao.y));
  visao.atual = z; visao.dw = dw / d; visao.dh = dh / d;
  principal.pintar(e, Math.max(1, cw), Math.max(1, ch), { vista: [visao.x - vw / 2, visao.y - vh / 2, vw, vh], semCorte: cortando });
  area = { x: (P.width - cw / d) / 2, y: (P.height - ch / d) / 2, w: cw / d, h: ch / d };
  Object.assign($('#tela').style, { left: area.x + 'px', top: area.y + 'px', width: area.w + 'px', height: area.h + 'px' });
  $('#zoom').textContent = `${Math.round(z * 100)}%`;
  const c = $('#corte'); c.hidden = !cortando;
  if (cortando) { const [x, y, a, b] = at.edicao.corte; Object.assign(c.style, { left: area.x + x * area.w + 'px', top: area.y + y * area.h + 'px', width: a * area.w + 'px', height: b * area.h + 'px' }); }
  desenharHist(e);
  if (z * k > 1.05 && !at.cheia) carregarCheia(at);
}
// Só busca a foto em resolução total quando a pessoa aproxima.
async function carregarCheia(f) {
  f.cheia = true;
  try {
    const r = await fetch(`/inteira/${f.id}?max=${principal.max}`); if (!r.ok) throw new Error(await r.text());
    const data = new Uint8Array(await r.arrayBuffer()); if (at !== f || carregada !== f) return;
    principal.carregar({ data, w: +r.headers.get('x-w'), h: +r.headers.get('x-h') }); pintar();
  } catch (e) { console.error(e); if (at === f) avisar('Não encontrei o arquivo original para ampliar.'); }
}
function desenharHist(e) {
  const c = $('#hist'), x = c.getContext('2d'), h = principal.histograma(e); let m = 1;
  for (const k of h) for (let i = 1; i < 63; i++) m = Math.max(m, k[i]);
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'lighter';
  ['#a33', '#383', '#35b'].forEach((cor, k) => { x.fillStyle = cor; x.beginPath(); x.moveTo(0, 84); for (let i = 0; i < 64; i++) x.lineTo(i / 63 * 284, 84 - Math.min(1, Math.sqrt(h[k][i] / m)) * 78); x.lineTo(284, 84); x.fill(); });
}

function ligarPalco() {
  const P = $('#palco');
  const zoomEm = (z, ev) => {
    const r = P.getBoundingClientRect(), dx = (ev.clientX - r.left - r.width / 2), dy = (ev.clientY - r.top - r.height / 2);
    const fx = visao.x + dx / visao.dw, fy = visao.y + dy / visao.dh, k = z / visao.atual;
    visao.z = z; visao.x = fx - dx / (visao.dw * k); visao.y = fy - dy / (visao.dh * k);
  };
  P.addEventListener('wheel', (ev) => {
    if (cortando || carregada !== at) return; ev.preventDefault();
    const [w, h] = principal.tamanho(at.edicao), k = Math.max(at.w, at.h) / Math.max(principal.w, principal.h), d = devicePixelRatio, r = P.getBoundingClientRect();
    const cabe = Math.min((r.width - 36) * d / (w * k), (r.height - 36) * d / (h * k)), z = Math.min(4, visao.atual * Math.exp(-ev.deltaY * .0016));
    if (z <= cabe) { visao.z = 0; visao.x = visao.y = .5; } else zoomEm(z, ev);
    pintar();
  }, { passive: false });
  // Quem abre a miniatura com dois cliques dá o segundo já dentro do editor: não é pedido de zoom nem de estilo.
  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick']) $('#editor').addEventListener(t, (ev) => { if ((ev.detail > 1 || t === 'pointerdown') && performance.now() - abertaEm < 500 && !ev.target.closest('#tira')) { ev.stopPropagation(); ev.preventDefault(); } }, true);
  P.addEventListener('dblclick', (ev) => { if (cortando || carregada !== at) return; if (visao.z) { visao.z = 0; visao.x = visao.y = .5; } else zoomEm(Math.max(1, visao.atual * 1.5), ev); pintar(); });
  P.addEventListener('pointerdown', (ev) => {
    if (ev.button || cortando || !visao.z) return; P.setPointerCapture(ev.pointerId); let ax = ev.clientX, ay = ev.clientY;
    const mv = (m) => { visao.x -= (m.clientX - ax) / visao.dw; visao.y -= (m.clientY - ay) / visao.dh; ax = m.clientX; ay = m.clientY; pintar(); };
    P.addEventListener('pointermove', mv); P.addEventListener('lostpointercapture', () => P.removeEventListener('pointermove', mv), { once: true });
  });
  const C = $('#corte');
  C.addEventListener('pointerdown', (ev) => {
    if (ev.button) return; ev.stopPropagation(); marcar(); C.setPointerCapture(ev.pointerId);
    const c = ev.target.dataset.c || '', ini = [...at.edicao.corte], sx = ev.clientX, sy = ev.clientY, [W, H] = moldura();
    const r = proporcao == null ? null : (proporcao || W / H) * H / W;
    const mv = (m) => {
      clearTimeout(tGesto);
      const dx = (m.clientX - sx) / area.w, dy = (m.clientY - sy) / area.h; let [x, y, w, h] = ini;
      if (!c) { x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - h, Math.max(0, y + dy)); }
      else {
        let x1 = x + w, y1 = y + h; const mn = .04;
        if (c.includes('w')) x = Math.min(x1 - mn, Math.max(0, x + dx)); if (c.includes('e')) x1 = Math.max(x + mn, Math.min(1, x1 + dx));
        if (c.includes('n')) y = Math.min(y1 - mn, Math.max(0, y + dy)); if (c.includes('s')) y1 = Math.max(y + mn, Math.min(1, y1 + dy));
        w = x1 - x; h = y1 - y;
        if (r) {
          // Mantém a proporção crescendo a partir do lado oposto ao que está sendo puxado.
          if (c === 'n' || c === 's') w = h * r; else if (c === 'e' || c === 'w') h = w / r; else if (w / h > r) w = h * r; else h = w / r;
          const ax = c.includes('w') ? ini[0] + ini[2] : ini[0], ay = c.includes('n') ? ini[1] + ini[3] : ini[1];
          const k = Math.min(1, (c.includes('w') ? ax : 1 - ax) / w, (c.includes('n') ? ay : 1 - ay) / h); w *= k; h *= k;
          x = c.includes('w') ? ax - w : ax; y = c.includes('n') ? ay - h : ay;
        }
      }
      at.edicao.corte = [x, y, w, h]; mudou();
    };
    C.addEventListener('pointermove', mv); C.addEventListener('lostpointercapture', () => { C.removeEventListener('pointermove', mv); fimGesto(); }, { once: true });
  });
  new ResizeObserver(pintar).observe(P);
  const b = $('#bAntes'), liga = (v) => () => { if (antes !== v) { antes = v; pintar(); } };
  b.onpointerdown = liga(true); b.onpointerup = b.onpointerleave = liga(false);
  addEventListener('keydown', (ev) => { if (ev.key === '\\' && at) liga(true)(); }); addEventListener('keyup', (ev) => { if (ev.key === '\\') liga(false)(); });
}

// ---------- Exportar ----------
let parar = false, exportando = false;
async function exportar() {
  const alvo = daAbaEscolhidas(), pasta = $('#xPasta').value, fmt = $('#xFormato').value, lado = +$('#xLado').value;
  const A = $('#xAnda'); A.hidden = false; $('#xIr').disabled = true; parar = false; exportando = true; const falhas = []; let n = 0;
  for (const f of alvo) {
    if (parar) break;
    A.querySelector('i').style.width = `${n / alvo.length * 100}%`; A.querySelector('span').textContent = `Salvando ${n + 1} de ${alvo.length}`;
    try {
      const r = await fetch(`/inteira/${f.id}?max=${mini.max}`); if (!r.ok) throw new Error(await r.text());
      const data = new Uint8Array(await r.arrayBuffer());
      mini.carregar({ data, w: +r.headers.get('x-w'), h: +r.headers.get('x-h') });
      const [w, h] = mini.tamanho(f.edicao); mini.pintar(f.edicao, w, h, { paraMemoria: true });
      const px = mini.ler(w, h);
      await api.gravar({ id: f.id, px, w, h, lado, pasta, formato: fmt === 'png' ? 'png' : 'jpg', qualidade: fmt === 'jpg85' ? 85 : 95, exif: f.exif });
      n++;
    } catch (e) { console.error(f.nome, e); falhas.push(f.nome); }
  }
  mini.soltarSaida(); exportando = false; A.hidden = true; $('#xIr').disabled = false; $('#dExportar').close();
  if (falhas.length) avisar(`${plural(n, 'foto salva', 'fotos salvas')}. Não consegui salvar ${falhas.length}: ${falhas.slice(0, 3).join(', ')}. Veja se o original ainda existe e se há espaço no disco.`, 12000);
  else avisar(parar ? `Parei. ${plural(n, 'foto já foi salva', 'fotos já foram salvas')}.` : `${plural(n, 'foto salva', 'fotos salvas')} em ${pasta}`, 6000);
  if (n && !parar) api.abrirPasta(pasta);
}
const daAbaEscolhidas = () => fotos.filter((f) => f.escolhida);

// ---------- Ligações ----------
function ligar() {
  for (const [k, s] of Object.entries(ESTILOS)) $('#estilo').append(el('option', { value: k, textContent: s.nome }));
  $('#bPasta').onclick = () => receber(api.escolher(true)); $('#bFotos').onclick = $('#bMais').onclick = () => receber(api.escolher(false));
  $('#abas').onclick = (e) => { const b = e.target.closest('button'); if (b) { aba = b.dataset.aba; desenharGrade(); $('#grade').scrollTop = 0; } };
  $('#quantas').onchange = (e) => { opcoes.quantas = e.target.value; reescolher(); salvar(); const n = daAbaEscolhidas().length; if (opcoes.quantas !== 'auto' && n < +opcoes.quantas) avisar(`Só ${plural(n, 'foto passou', 'fotos passaram')}; as outras têm algum problema. Você pode escolher à mão em “Fora”.`, 6000); };
  $('#estilo').onchange = (e) => { opcoes.estilo = e.target.value; reeditarTodas(); };
  $('#forca').oninput = (e) => { $('#forcaV').value = e.target.value + '%'; }; $('#forca').onchange = (e) => { opcoes.forca = +e.target.value; reeditarTodas(); };
  $('#bNovo').onclick = () => { const d = $('#dNovo'); d.returnValue = ''; d.onclose = () => { if (d.returnValue !== 'sim') return; fotos = []; grupos = []; porId.clear(); quadros.clear(); filaMini.clear(); olho.disconnect(); $('#grade').replaceChildren(); salvarJa(); ir('inicio'); }; d.showModal(); };
  $('#bVoltar').onclick = fechar; $('#bDesfazer').onclick = () => voltarPasso('passado', 'futuro'); $('#bRefazer').onclick = () => voltarPasso('futuro', 'passado');
  $('#bEscolha').onclick = () => { alternar(at); sincronizar(); montarTira(); };
  $('#bExportar').onclick = async () => { $('#xPasta').value ||= await api.pastaPadrao(); $('#xQtd').textContent = plural(daAbaEscolhidas().length, 'foto', 'fotos'); $('#dExportar').showModal(); };
  $('#xTrocar').onclick = async () => { const p = await api.escolherDestino($('#xPasta').value); if (p) $('#xPasta').value = p; };
  $('#xIr').onclick = exportar; $('#xCancelar').onclick = () => { if (exportando) parar = true; else $('#dExportar').close(); };
  $('#dExportar').oncancel = (e) => { if (exportando) { e.preventDefault(); parar = true; } };
  let dentro = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); dentro++; document.body.classList.add('solta'); });
  addEventListener('dragleave', () => { if (--dentro <= 0) { dentro = 0; document.body.classList.remove('solta'); } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); dentro = 0; document.body.classList.remove('solta'); if (document.body.dataset.tela === 'editor') return avisar('Volte para a folha para adicionar fotos.'); const fs = [...e.dataTransfer.files]; if (fs.length) receber(api.soltar(fs)); });
  addEventListener('keydown', (e) => {
    if (!at || document.querySelector('dialog[open]')) return;
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), campo = e.target.type === 'range';
    if (c && k === 'z') { e.preventDefault(); e.shiftKey ? voltarPasso('futuro', 'passado') : voltarPasso('passado', 'futuro'); }
    else if (c && k === 'y') voltarPasso('futuro', 'passado');
    else if (c || campo && k.startsWith('arrow')) return;
    else if (k === 'arrowright') andarFoto(1); else if (k === 'arrowleft') andarFoto(-1);
    else if (k === 'escape') { if (cortando) { cortando = false; sincronizar(); pintar(); } else fechar(); }
    else if (k === 'p') $('#bEscolha').click();
  });
  addEventListener('beforeunload', () => { if (fotos.length && !ocupado) salvarJa(); });
  ligarPalco();
}

async function comecar() {
  mini = new Motor(document.createElement('canvas')); principal = new Motor($('#tela'));
  for (const m of [mini, principal]) m.canvas.addEventListener('webglcontextlost', async (e) => { e.preventDefault(); if (!ocupado) await salvarJa(); location.reload(); });
  montarPainel(); ligar();
  rostosOk = iniciarRostos().catch((e) => { console.error('rostos', e); avisar('A detecção de rostos não abriu. A seleção vai usar só nitidez, luz e cor.', 7000); });
  const s = await api.lerSessao();
  if (s?.fotos?.length) {
    opcoes = { ...opcoes, ...s.opcoes }; fotos = s.fotos; for (const f of fotos) { porId.set(f.id, f); f.edicao = novo({ ...ZERO, ...f.edicao }); }
    $('#quantas').value = opcoes.quantas; $('#estilo').value = opcoes.estilo; $('#forca').value = opcoes.forca; $('#forcaV').value = opcoes.forca + '%';
    ir('folha'); reescolher(); if (s.sumiram) avisar(`${plural(s.sumiram, 'foto foi movida ou apagada', 'fotos foram movidas ou apagadas')} do computador e saiu da lista.`, 6000);
  }
  document.body.dataset.pronto = '1';
}
comecar().catch((e) => { console.error(e); document.body.textContent = 'O Revela não conseguiu abrir: ' + e.message; });
if (location.hash === '#teste') window.__revela = { get fotos() { return fotos; }, get at() { return at; }, get principal() { return principal; }, get mini() { return mini; }, novo };
