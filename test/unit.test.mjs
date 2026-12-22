import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { selecionar, avaliar } from '../src/ui/lib/selecao.js'; import { autoAjuste, montar, novo } from '../src/ui/lib/ajustes.js';
const { jpegEmbutido, p3ParaSrgb } = createRequire(import.meta.url)('../src/main/decode.js');
const an = (o = {}) => ({ p: { 1: .03, 10: .15, 25: .3, 50: .46, 75: .65, 90: .8, 95: .85, 99: .95 }, estouro: 0, breu: 0, sat: .35, ilu: [.5, .5, .5], claro: [.8, .8, .8], ruido: 1, nx: Array(192).fill(.85), ny: Array(192).fill(.85), tx: 16, ty: 12, hash: '01'.repeat(128), cor: Array(48).fill(120), grade: Array(576).fill(120), ...o });
const foto = (id, o, x = {}) => ({ id, nome: id, an: an(o), rostos: [], exif: {}, mtime: 1, ...x });
const hash = (n) => Array.from({ length: 256 }, (_, i) => ((i * 7919 * (n + 3)) >> 3) & 1).join('');
const rosto = (o) => ({ x: .4, y: .3, w: .2, h: .3, olhos: .32, sorriso: .5, frente: 1, luz: .5, ...o });
test('de fotos iguais fica só a melhor', () => { const f = [foto('a', { nx: Array(192).fill(.6) }), foto('b')]; selecionar(f); assert.deepEqual(f.map((x) => x.escolhida), [false, true]); });
test('borrada, tremida, escura e estourada ficam fora', () => {
  assert.match(avaliar(foto('a', { nx: Array(192).fill(.35), ny: Array(192).fill(.35) })).defeitos[0], /foco/);
  assert.match(avaliar(foto('a', { nx: Array(192).fill(.5) })).defeitos[0], /Tremida/);
  assert.match(avaliar(foto('a', { p: { ...an().p, 95: .1 } })).defeitos[0], /Escura/);
  assert.match(avaliar(foto('a', { estouro: .5 })).defeitos[0], /Clara/);
});
test('fundo desfocado com o assunto nítido passa', () => { const n = Array(192).fill(.35); for (let i = 80; i < 110; i++) n[i] = .9; assert.equal(avaliar(foto('a', { nx: n, ny: n })).defeitos.length, 0); });
test('olhos fechados perdem para olhos abertos, menos de perfil', () => {
  const f = [foto('a', {}, { rostos: [rosto({ olhos: .05 })] }), foto('b', {}, { rostos: [rosto()] })]; selecionar(f); assert.deepEqual(f.map((x) => x.escolhida), [false, true]); assert.equal(f[0].motivo, 'Olhos fechados');
  assert.equal(avaliar(foto('c', {}, { rostos: [rosto({ olhos: .05, frente: .2 })] })).defeitos.length, 0);
});
test('respeita a quantidade pedida e a decisão da pessoa', () => {
  const f = Array.from({ length: 12 }, (_, i) => foto('f' + i, { hash: hash(i), cor: Array.from({ length: 48 }, (_, k) => 40 + ((k * (i + 2) * 37) % 180)) }));
  f[0].manual = false; f[1].manual = true; selecionar(f, 5); assert.equal(f.filter((x) => x.escolhida).length, 5); assert.equal(f[0].escolhida, false); assert.equal(f[1].escolhida, true);
});
test('edição automática vai na direção certa', () => {
  assert.ok(autoAjuste(an({ p: { ...an().p, 50: .15, 95: .5, 99: .6 } })).exposicao > .5); assert.ok(autoAjuste(an({ p: { ...an().p, 50: .85 } })).exposicao < -.2);
  assert.ok(Math.abs(autoAjuste(an()).exposicao) < .1);
  const am = [.7, .6, .4]; assert.ok(autoAjuste(an({ ilu: am, claro: am, cor: Array.from({ length: 48 }, (_, i) => am[i % 3] * 255) })).temperatura < -15);
  assert.equal(Math.abs(autoAjuste(an({ ilu: am })).temperatura), 0, 'assunto laranja com branco neutro não é luz errada');
});
test('força zero devolve a foto original', () => assert.deepEqual(montar(autoAjuste(an()), 0), novo()));
test('RAW: usa o maior JPEG embutido', () => {
  const j = (w, h) => { const b = Buffer.alloc(40); b.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255]); return b; };
  const b = Buffer.concat([Buffer.alloc(99), j(640, 480), Buffer.alloc(50), j(6000, 4000), Buffer.alloc(9), j(1600, 1200)]); assert.equal(jpegEmbutido(b).readUInt16BE(9), 6000); assert.equal(jpegEmbutido(Buffer.alloc(500)), null);
});
test('Display P3: cinza não muda e vermelho satura', () => { const d = Uint8Array.from([128, 128, 128, 255, 200, 80, 60, 255]); p3ParaSrgb(d); assert.deepEqual([...d.slice(0, 3)], [128, 128, 128]); assert.ok(d[4] > 205 && d[5] < 80); });
