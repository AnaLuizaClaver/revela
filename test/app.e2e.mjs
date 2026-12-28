// Usa o app como uma pessoa usaria: solta, edita, corta, desfaz, exporta, fecha e reabre.
// uso: node test/app.e2e.mjs <fotos/lote> <fotos/formatos> <saida> [exe]
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import sharp from 'sharp'; import exifr from 'exifr'; import { abrirApp, soltar, pronto, lista } from './abrir.mjs';
const [lote, formatos, saida, exe] = process.argv.slice(2); fs.mkdirSync(saida, { recursive: true });
const dados = fs.mkdtempSync(path.join(saida, 'dados-')), destino = path.join(dados, 'exportadas');
const sha = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
let ok = 0, ruins = 0; const passo = async (n, f) => { try { await f(); ok++; console.log('ok  ', n); } catch (e) { ruins++; console.log('ERRO', n, '\n    ', String(e.message).split('\n').slice(0, 6).join('\n     ')); } };
let { app, pg, erros } = await abrirApp(dados, exe); const foto = (n) => path.join(saida, n + '.png');
const arqs = lista(lote, 16), antes = arqs.map(sha);
const at = () => pg.evaluate(() => { const { edicao, escolhida, nome, w, h, cheia } = window.__revela.at; return { edicao, escolhida, nome, w, h, cheia }; });
const range = async (rot, v) => { await pg.locator('.ajuste', { hasText: rot }).first().locator('input').evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); }, v); await pg.waitForTimeout(80); await quadroPronto(); };
const quadroPronto = () => pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const brilho = () => pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(document.querySelector('#tela'), 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / 3072; });

await passo('zero ajustes = pixels idênticos ao original', async () => {
  const dif = await pg.evaluate(async () => {
    const w = 96, h = 64, data = new Uint8Array(w * h * 4); for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : (i * 73) % 256;
    const m = window.__revela.mini; m.carregar({ data, w, h }); m.pintar(window.__revela.novo(), w, h, { paraMemoria: true }); const o = m.ler(w, h); let d = 0; for (let i = 0; i < o.length; i++) d = Math.max(d, Math.abs(o[i] - data[i])); return d;
  }); assert.ok(dif <= 1, 'diferença ' + dif);
});
await passo('soltar 16 fotos', async () => { await soltar(pg, arqs); await pronto(pg, 60000 * (+process.env.LENTO || 1)); assert.equal(await pg.evaluate(() => window.__revela.fotos.length), 16); });
await passo('mover foto entre Escolhidas e Fora', async () => {
  const n = () => pg.evaluate(() => window.__revela.fotos.filter((f) => f.escolhida).length), a = await n(); await pg.click('[data-aba=nao]');
  const q = pg.locator('.quadro').first(); await q.hover(); await q.getByRole('button', { name: 'Escolher', exact: true }).click(); assert.equal(await n(), a + 1);
});
await passo('dois cliques na miniatura abrem a foto inteira, não uma tela lisa', async () => {
  await pg.click('[data-aba=sim]'); await pg.locator('.quadro .img').first().dblclick(); await pg.waitForTimeout(900);
  const variedade = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(document.querySelector('#tela'), 0, 0, 16, 16); return new Set(x.getImageData(0, 0, 16, 16).data).size; });
  assert.ok(variedade > 20, 'tons diferentes: ' + variedade); assert.ok(parseInt(await pg.textContent('#zoom')) < 100, 'abriu com zoom'); await pg.click('#bVoltar');
  // Na direita, o segundo clique cai em cima do painel e não pode mexer na edição.
  await pg.click('[data-aba=todas]');
  for (const i of [2, 3, 6, 7]) { await pg.locator('.quadro .img').nth(i).dblclick(); await pg.waitForTimeout(600); assert.ok(await pg.isDisabled('#bDesfazer'), 'o segundo clique editou a foto ' + i); await pg.click('#bVoltar'); }
});
await passo('abrir editor', async () => { await pg.click('[data-aba=sim]'); await pg.locator('.quadro .img').first().click(); await pg.waitForTimeout(900); await pg.screenshot({ path: foto('editor') }); assert.ok(await brilho() > 10); });
await passo('exposição, desfazer e refazer', async () => {
  const a = await brilho(), e0 = (await at()).edicao.exposicao; await range('Exposição', 1.5); const b = await brilho(); assert.ok(b > a + 10, `${a} -> ${b}`);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(80); assert.equal((await at()).edicao.exposicao, e0); assert.ok(Math.abs(await brilho() - a) < 1);
  await pg.click('#bRefazer'); assert.equal((await at()).edicao.exposicao, 1.5); await pg.click('#bDesfazer');
});
await passo('todos os controles mudam a imagem', async () => {
  const mortos = [];
  for (const r of ['Contraste', 'Realces', 'Sombras', 'Brancos', 'Pretos', 'Temperatura', 'Matiz', 'Vibração', 'Saturação', 'Claridade', 'Nitidez', 'Tirar ruído', 'Vinheta', 'Desbotar', 'Grão', 'Endireitar', 'Tom', 'Intensidade', 'Brilho']) {
    const px = () => pg.evaluate(() => { const c = document.querySelector('#tela'), x = new OffscreenCanvas(c.width, c.height).getContext('2d'); x.drawImage(c, 0, 0); return Array.from(x.getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 997 === 0)); });
    if (r === 'Tom') await pg.locator('.cores button').nth(1).click();
    const a = await px(); await range(r, r === 'Endireitar' ? 8 : 90); const b = await px(); if (!a.some((v, i) => Math.abs(v - b[i]) > 1) && a.length === b.length) mortos.push(r); await pg.click('#bDesfazer'); await quadroPronto();
  } assert.deepEqual(mortos, []);
});
await passo('cortar arrastando, com proporção 1:1', async () => {
  await pg.getByRole('button', { name: 'Cortar', exact: true }).click(); await pg.getByRole('button', { name: '1:1' }).click(); await pg.waitForTimeout(150);
  const b = await pg.locator('#corte [data-c=se]').boundingBox(); await pg.mouse.move(b.x + 11, b.y + 11); await pg.mouse.down(); await pg.mouse.move(b.x - 90, b.y - 90, { steps: 5 }); await pg.mouse.up(); await pg.waitForTimeout(150); await pg.screenshot({ path: foto('corte') });
  const e = await at(), [, , w, h] = e.edicao.corte, [W, H] = e.edicao.giro % 2 ? [e.h, e.w] : [e.w, e.h]; assert.ok(Math.abs(w * W / (h * H) - 1) < .01, `${w * W} x ${h * H}`); assert.ok(h < .95); await pg.getByRole('button', { name: 'Concluir corte' }).click();
});
await passo('girar 4 vezes e espelhar 2 volta ao mesmo lugar', async () => { const a = (await at()).edicao; for (let i = 0; i < 4; i++) await pg.getByRole('button', { name: 'Girar' }).click(); for (let i = 0; i < 2; i++) await pg.getByRole('button', { name: 'Espelhar' }).click(); const b = (await at()).edicao; assert.equal(b.giro, a.giro); b.corte.forEach((v, i) => assert.ok(Math.abs(v - a.corte[i]) < 1e-9)); });
await passo('estilo P&B fica sem cor', async () => { await pg.locator('.estilos').getByRole('button', { name: 'P&B' }).click(); await pg.waitForTimeout(150); assert.ok(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(document.querySelector('#tela'), 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; return d.every((v, i) => i % 4 === 3 || Math.abs(v - d[i - i % 4]) <= 2); })); });
await passo('aproximar carrega a resolução total', async () => { await pg.mouse.move(400, 400); for (let i = 0; i < 6; i++) await pg.mouse.wheel(0, -400); await pg.waitForTimeout(1200); await pg.screenshot({ path: foto('zoom') }); assert.ok(parseInt(await pg.textContent('#zoom')) >= 100); });
const nomeB = (await at()).nome;
await passo('setas trocam de foto e Esc volta', async () => { await pg.locator('#palco').click(); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(300); assert.notEqual((await at()).nome, nomeB); await pg.keyboard.press('Escape'); assert.equal(await pg.evaluate(() => document.body.dataset.tela), 'folha'); });
await passo('exportar: tamanho, dados da câmera, mesma imagem da tela', async () => {
  const esp = await pg.evaluate(() => window.__revela.fotos.filter((f) => f.escolhida).map((f) => ({ nome: f.nome, w: f.w, h: f.h, e: f.edicao, data: f.exif.data })));
  await pg.click('#bExportar'); await pg.waitForTimeout(200); await pg.evaluate((d) => { document.querySelector('#xPasta').value = d; }, destino); await app.evaluate(({ shell }) => { shell.openPath = async () => ''; }); await pg.screenshot({ path: foto('exportar') }); await pg.click('#xIr'); await pg.waitForFunction(() => !document.querySelector('#dExportar').open, null, { timeout: 60000 * (+process.env.LENTO || 1) });
  const s = fs.readdirSync(destino); assert.equal(s.length, esp.length); assert.ok(!s.some((n) => n.includes('parcial')));
  for (const f of esp) {
    const c = path.join(destino, f.nome.replace(/\.\w+$/, '-revela.jpg')), m = await sharp(c).metadata(), v = f.e.giro % 2; assert.ok(Math.abs(m.width - (v ? f.h : f.w) * f.e.corte[2]) <= 2, `${f.nome} ${m.width}`);
    const x = await exifr.parse(c); assert.equal(x.Model, 'Camera X'); assert.equal(x.DateTimeOriginal.getTime(), f.data);
  }
  const alvo = esp.find((f) => f.nome === nomeB), ex = await sharp(path.join(destino, alvo.nome.replace(/\.\w+$/, '-revela.jpg'))).resize(24, 24, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  await pg.locator(`.quadro .img[aria-label="Editar ${nomeB}"]`).click(); await pg.waitForTimeout(700); const tela = await pg.evaluate(() => document.querySelector('#tela').toDataURL('image/png')); const t = await sharp(Buffer.from(tela.split(',')[1], 'base64')).resize(24, 24, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
  let d = 0; for (let i = 0; i < ex.length; i++) d += Math.abs(ex[i] - t[i]); d /= ex.length; console.log('     diferença média tela x arquivo:', d.toFixed(2), 'de 255'); assert.ok(d < 3); await pg.keyboard.press('Escape');
});
await passo('originais intactos', () => assert.deepEqual(arqs.map(sha), antes));
await passo('formatos: HEIC, PNG, WebP, TIFF, P&B, RAW; quebrado é avisado', async () => {
  await soltar(pg, lista(formatos)); await pg.waitForFunction(() => document.querySelector('#andamento').hidden && window.__revela.fotos.length > 20, null, { timeout: 60000 * (+process.env.LENTO || 1) }); await pg.waitForTimeout(300);
  const r = await pg.evaluate(() => Object.fromEntries(window.__revela.fotos.map((f) => [f.nome, { w: f.w, h: f.h, p: f.an.p[50], m: f.an.cor.slice(0, 3), r: f.rostos.length }]))); const aviso = await pg.textContent('#aviso'); assert.match(aviso, /h_quebrada/);
  for (const n of ['a.heic', 'b.png', 'c.webp', 'd.tif', 'e_pb.jpg', 'f_alfa.png', 'g_raw.nef', 'i_par.jpg']) assert.ok(r[n], 'faltou ' + n); assert.ok(!r['i_par.nef'], 'RAW+JPG deveria contar uma vez'); assert.ok(!r['h_quebrada.jpg']);
  assert.ok(r['a.heic'].m.every((v, i) => Math.abs(v - r['b.png'].m[i]) < 6), 'cor do HEIC ' + r['a.heic'].m + ' x ' + r['b.png'].m); assert.equal(r['g_raw.nef'].w, 1500); await pg.click('[data-aba=todas]'); await pg.waitForTimeout(1200); await pg.screenshot({ path: foto('formatos') });
});
const e0 = await pg.evaluate(() => { const f = window.__revela.fotos; return { n: f.length, s: f.filter((x) => x.escolhida).map((x) => x.nome).sort(), ed: JSON.stringify(f.map((x) => x.edicao)) }; });
await pg.waitForTimeout(1500); erros = erros.filter((e) => !/h_quebrada/.test(e)); const e1 = [...erros]; await app.close(); ({ app, pg, erros } = await abrirApp(dados, exe));
await passo('reabrir mantém fotos, escolhas e edições', async () => { const e = await pg.evaluate(() => { const f = window.__revela.fotos; return { n: f.length, s: f.filter((x) => x.escolhida).map((x) => x.nome).sort(), ed: JSON.stringify(f.map((x) => x.edicao)) }; }); assert.deepEqual(e, e0); });
await passo('se a janela cair, volta sozinha com tudo', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()); await new Promise((r) => setTimeout(r, 5000 * (+process.env.LENTO || 1)));
  const n = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('window.__revela.fotos.length')); assert.equal(n, e0.n);
  await app.close(); ({ app, pg, erros } = await abrirApp(dados, exe));
});
await passo('começar de novo', async () => { await pg.click('#bNovo'); await pg.click('#dNovo .principal'); await pg.waitForTimeout(300); assert.equal(await pg.evaluate(() => document.body.dataset.tela), 'inicio'); });
await app.close(); console.log(`\n${ok} ok, ${ruins} com erro. Erros no console:`, [...e1, ...erros]); process.exitCode = ruins ? 1 : 0;
