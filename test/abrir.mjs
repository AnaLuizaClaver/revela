// Abre o app de verdade com dados separados e devolve ferramentas para os testes.
import { _electron } from 'playwright-core';
import fs from 'node:fs'; import path from 'node:path'; import electron from 'electron';
export async function abrirApp(dados, exe) {
  const env = { ...process.env, REVELA_DADOS: dados }; delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({ executablePath: exe || electron, args: exe ? [] : ['.'], env });
  app.process().stderr.on('data', (d) => { const s = String(d); if (/GPU|crash|memory|fatal|gone/i.test(s)) console.log('     [app]', s.trim().slice(0, 300)); });
  await app.evaluate(({ app }) => app.on('render-process-gone', (e, w, d) => console.error('render gone ' + JSON.stringify(d))));
  const pg = await app.firstWindow(), fator = +process.env.LENTO || 1, espera = pg.waitForTimeout.bind(pg); pg.waitForTimeout = (t) => espera(t * fator);
  pg.setDefaultTimeout(30000 * fator); const erros = [];
  pg.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); }); pg.on('pageerror', (e) => erros.push(String(e)));
  await pg.waitForFunction(() => document.body.dataset.pronto, null, { timeout: 40000 * fator });
  return { app, pg, erros };
}
// Solta arquivos de verdade na janela (mesmo caminho de um arrastar e soltar).
export async function soltar(pg, arquivos) {
  await pg.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'tst'; i.style.display = 'none'; document.body.append(i); });
  await pg.setInputFiles('#tst', arquivos);
  await pg.evaluate(() => { const i = document.querySelector('#tst'), d = new DataTransfer(); for (const f of i.files) d.items.add(f); window.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); i.remove(); });
}
export const pronto = (pg, ms = 280000) => pg.waitForFunction(() => window.__revela.fotos.length && document.querySelector('#andamento').hidden && window.__revela.fotos.every((f) => f.nota != null), null, { timeout: ms });
export const lista = (d, n = 1e9) => fs.readdirSync(d).filter((f) => !f.endsWith('.json')).slice(0, n).map((f) => path.join(d, f));
