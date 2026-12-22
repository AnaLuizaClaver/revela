const { app, BrowserWindow, ipcMain, dialog, protocol, shell, Menu } = require('electron');
const { Worker } = require('node:worker_threads');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { suportado } = require('./decode');

if (process.env.REVELA_DADOS) app.setPath('userData', process.env.REVELA_DADOS);
if (!app.requestSingleInstanceLock()) app.quit();
app.commandLine.appendSwitch('force_high_performance_gpu');
// Sem placa de vídeo utilizável, processa pela CPU: mais lento, mas abre.
// O app só carrega código próprio, então o modo por software não expõe a páginas de fora.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

const UI = path.join(__dirname, '..', 'ui');
const CACHE = path.join(app.getPath('userData'), 'miniaturas');
const SESSAO = path.join(app.getPath('userData'), 'sessao.json');
const arquivos = new Map(); // id -> caminho. A tela só acessa fotos que a pessoa abriu.
let janela;

protocol.registerSchemesAsPrivileged([{ scheme: 'revela', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// ---------- Trabalhadores ----------
const fila = [], livres = [], espera = new Map();
let seq = 0;
function novoTrabalhador() {
  const w = new Worker(path.join(__dirname, 'worker.js'));
  w.on('message', ({ n, r, erro }) => {
    const p = espera.get(n); espera.delete(n); w.atual = null;
    livres.push(w); andar();
    if (p) erro ? p.nao(new Error(erro)) : p.sim(r);
  });
  w.on('error', (e) => {
    const p = espera.get(w.atual); espera.delete(w.atual);
    const i = livres.indexOf(w); if (i >= 0) livres.splice(i, 1);
    novoTrabalhador(); andar();
    if (p) p.nao(e);
  });
  livres.push(w);
}
function andar() {
  while (livres.length && fila.length) {
    const w = livres.pop(), t = fila.shift();
    w.atual = t.n; w.postMessage(t);
  }
}
function tarefa(tipo, dados, urgente) {
  return new Promise((sim, nao) => {
    const n = ++seq; espera.set(n, { sim, nao });
    fila[urgente ? 'unshift' : 'push']({ n, tipo, dados }); andar();
  });
}

// ---------- Protocolo interno ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
async function atender(req) {
  const u = new URL(req.url), p = decodeURIComponent(u.pathname);
  try {
    let m = p.match(/^\/foto\/([a-f0-9]{24})\.([pt])$/);
    if (m) return new Response(await fs.readFile(path.join(CACHE, `${m[1]}.${m[2]}.jpg`)), { headers: { 'content-type': 'image/jpeg' } });
    m = p.match(/^\/inteira\/([a-f0-9]{24})$/);
    if (m && arquivos.has(m[1])) {
      const r = await tarefa('inteira', { arquivo: arquivos.get(m[1]), max: Math.min(16384, +u.searchParams.get('max') || 8192) }, true);
      return new Response(r.data, { headers: { 'x-w': String(r.w), 'x-h': String(r.h) } });
    }
    const f = path.join(UI, path.normalize(p));
    if (!f.startsWith(UI + path.sep)) return new Response('', { status: 403 });
    return new Response(await fs.readFile(f), { headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } });
  } catch (e) { return new Response(String(e.message), { status: 404 }); }
}

// ---------- Arquivos ----------
async function expandir(caminhos) {
  const achados = [], ids = new Set();
  let ignorados = 0;
  const andarPasta = async (c, raiz) => {
    let st; try { st = await fs.stat(c); } catch { ignorados++; return; }
    if (st.isDirectory()) {
      let itens = []; try { itens = await fs.readdir(c, { withFileTypes: true }); } catch { return; }
      for (const i of itens) if (!i.name.startsWith('.') && !i.isSymbolicLink()) await andarPasta(path.join(c, i.name), false);
    } else if (suportado(c)) {
      const id = crypto.createHash('sha1').update(`${c}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 24);
      if (!ids.has(id)) { ids.add(id); achados.push({ id, arquivo: c, nome: path.basename(c), mtime: st.mtimeMs }); }
    } else if (raiz) ignorados++;
  };
  for (const c of caminhos) await andarPasta(c, true);
  // RAW + JPEG do mesmo clique contam como uma foto só (fica o JPEG).
  const chave = (a) => a.arquivo.slice(0, -path.extname(a.arquivo).length).toLowerCase();
  const comuns = new Set(achados.filter((a) => /\.jpe?g$/i.test(a.arquivo)).map(chave));
  const RAWS = /\.(cr2|cr3|nef|nrw|arw|dng|raf|orf|rw2|pef|srw)$/i;
  const final = achados.filter((a) => !(RAWS.test(a.arquivo) && comuns.has(chave(a))));
  for (const a of final) arquivos.set(a.id, a.arquivo);
  return { fotos: final, ignorados, pares: achados.length - final.length };
}

const FILTRO = [{ name: 'Fotos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'avif', 'heic', 'heif', 'cr2', 'cr3', 'nef', 'nrw', 'arw', 'dng', 'raf', 'orf', 'rw2', 'pef', 'srw'] }];
const rota = (nome, f) => ipcMain.handle(nome, (ev, ...a) => {
  if (!ev.senderFrame || !ev.senderFrame.url.startsWith('revela://app/')) throw new Error('origem recusada');
  return f(...a);
});

rota('expandir', expandir);
rota('escolher', async (pasta) => {
  const r = await dialog.showOpenDialog(janela, pasta ? { properties: ['openDirectory', 'multiSelections'] } : { properties: ['openFile', 'multiSelections'], filters: FILTRO });
  return r.canceled ? null : expandir(r.filePaths);
});
rota('preparar', (id) => tarefa('preparar', { id, arquivo: arquivos.get(id), cache: CACHE }));
rota('sessao-ler', async () => {
  let s; try { s = JSON.parse(await fs.readFile(SESSAO, 'utf8')); } catch { return null; }
  // Fotos apagadas ou movidas desde a última vez saem da lista.
  const ok = await Promise.all(s.fotos.map((f) => Promise.all([fs.access(f.arquivo), fs.access(path.join(CACHE, f.id + '.p.jpg'))]).then(() => true, () => false)));
  const antes = s.fotos.length;
  s.fotos = s.fotos.filter((_, i) => ok[i]);
  s.sumiram = antes - s.fotos.length;
  for (const f of s.fotos) arquivos.set(f.id, f.arquivo);
  return s;
});
let gravando = Promise.resolve();
rota('sessao-gravar', (s) => (gravando = gravando.catch(() => {}).then(async () => {
  await fs.writeFile(SESSAO + '.tmp', JSON.stringify(s)); await fs.rename(SESSAO + '.tmp', SESSAO);
})));
rota('pasta-padrao', () => path.join(app.getPath('pictures'), 'Revela'));
rota('escolher-destino', async (atual) => {
  const r = await dialog.showOpenDialog(janela, { defaultPath: atual, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
const reservados = new Set();
rota('gravar', async ({ id, px, w, h, lado, pasta, formato, qualidade, exif }) => {
  await fs.mkdir(pasta, { recursive: true });
  const orig = arquivos.get(id), nome = path.basename(orig, path.extname(orig)), e = formato === 'png' ? '.png' : '.jpg';
  // Nunca escreve por cima de nada, nem do original.
  let destino;
  for (let k = 1; ; k++) {
    destino = path.join(pasta, `${nome}-revela${k > 1 ? `-${k}` : ''}${e}`);
    if (reservados.has(destino)) continue;
    try { await fs.access(destino); } catch { break; }
  }
  reservados.add(destino);
  try { return await tarefa('gravar', { px, w, h, lado, destino, formato, qualidade, exif }); } finally { reservados.delete(destino); }
});
rota('abrir-pasta', (p) => shell.openPath(p));

async function limparCache() {
  let usados = new Set();
  try { usados = new Set(JSON.parse(await fs.readFile(SESSAO, 'utf8')).fotos.map((f) => f.id)); } catch { /* sem sessão */ }
  const limite = Date.now() - 30 * 864e5;
  for (const f of await fs.readdir(CACHE)) {
    if (usados.has(f.split('.')[0])) continue;
    const c = path.join(CACHE, f);
    try { if ((await fs.stat(c)).mtimeMs < limite) await fs.unlink(c); } catch { /* em uso */ }
  }
}

function abrirJanela() {
  janela = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 640, backgroundColor: '#1c1c1b', show: false, title: 'Revela',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  janela.once('ready-to-show', () => janela.show());
  // Se a tela cair (falta de memória, driver de vídeo), reabre com a sessão salva.
  const quedas = [];
  janela.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit' || janela.isDestroyed()) return;
    quedas.push(Date.now());
    if (quedas.filter((t) => Date.now() - t < 60000).length > 3) { dialog.showErrorBox('O Revela parou', 'Feche outros programas para liberar memória e abra o Revela de novo. Sua seleção está salva.'); return app.quit(); }
    janela.reload();
  });
  janela.webContents.on('will-navigate', (e) => e.preventDefault());
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  janela.loadURL('revela://app/index.html' + (process.env.REVELA_DADOS ? '#teste' : ''));
}

app.whenReady().then(async () => {
  await fs.mkdir(CACHE, { recursive: true });
  protocol.handle('revela', atender);
  const nt = Math.max(2, Math.min(6, os.cpus().length - 1));
  for (let i = 0; i < nt; i++) novoTrabalhador();
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  abrirJanela();
  limparCache().catch(() => {});
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) abrirJanela(); });
});
app.on('second-instance', () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
