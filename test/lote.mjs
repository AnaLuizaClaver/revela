// Mede a seleção contra o gabarito. uso: node test/lote.mjs <pasta> <saida> [quantas]
import fs from 'node:fs'; import path from 'node:path';
import { abrirApp, soltar, pronto, lista } from './abrir.mjs';
const [pasta, saida, n] = process.argv.slice(2); fs.mkdirSync(saida, { recursive: true });
const { app, pg, erros } = await abrirApp(fs.mkdtempSync(path.join(saida, 'dados-')));
try {
  await pg.screenshot({ path: path.join(saida, '1-inicio.png') });
  const arqs = lista(pasta, +n || undefined), t = Date.now(); await soltar(pg, arqs); await pronto(pg);
  console.log(`${arqs.length} fotos em ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await pg.waitForTimeout(2500); await pg.screenshot({ path: path.join(saida, '2-escolhidas.png') });
  await pg.click('[data-aba=todas]'); await pg.waitForTimeout(2500); await pg.screenshot({ path: path.join(saida, '3-todas.png') });
  const r = await pg.evaluate(() => window.__revela.fotos.map((f) => ({ nome: f.nome, grupo: f.grupo, nota: f.nota, nit: f.nitidez, sim: f.escolhida, motivo: f.motivo, r: f.rostos.map((q) => [q.olhos, q.sorriso, q.frente, +q.h.toFixed(2)]), ed: f.edicao, w: f.w, h: f.h })));
  const gab = JSON.parse(fs.readFileSync(path.join(pasta, '..', 'gabarito.json'))), tab = {};
  for (const f of r) { const g = gab[f.nome]; const q = tab[g.tipo] ||= { n: 0, escolhidas: 0, tremida: 0, escura: 0, clara: 0, nit: [], nota: [] }; q.n++; q.escolhidas += f.sim; q.tremida += /Tremida/.test(f.motivo); q.escura += /Escura/.test(f.motivo); q.clara += /Clara/.test(f.motivo); q.nit.push(f.nit); q.nota.push(f.nota); }
  for (const q of Object.values(tab)) { for (const k of ['nit', 'nota']) q[k] = `${Math.min(...q[k]).toFixed(2)}..${Math.max(...q[k]).toFixed(2)}`; }
  console.table(tab);
  const cenas = {}; for (const f of r) if (f.sim) (cenas[gab[f.nome].cena] ||= []).push(f.nome);
  const total = new Set(r.map((f) => gab[f.nome].cena)).size;
  console.log('cenas', total, 'com escolhida', Object.keys(cenas).length, 'grupos', new Set(r.map((f) => f.grupo)).size, 'escolhidas', r.filter((f) => f.sim).length);
  const mistos = {}; for (const f of r) (mistos[f.grupo] ||= new Set()).add(gab[f.nome].cena); console.log('grupos que misturam cenas', Object.values(mistos).filter((s) => s.size > 1).length);
  fs.writeFileSync(path.join(saida, 'resultado.json'), JSON.stringify(r));
} finally { console.log('erros:', erros.slice(0, 8)); await app.close(); }
