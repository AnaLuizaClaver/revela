const { contextBridge, ipcRenderer, webUtils } = require('electron');
const c = (nome) => (...a) => ipcRenderer.invoke(nome, ...a);
contextBridge.exposeInMainWorld('revela', {
  soltar: (files) => ipcRenderer.invoke('expandir', files.map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  escolher: c('escolher'), preparar: c('preparar'), lerSessao: c('sessao-ler'), gravarSessao: c('sessao-gravar'),
  pastaPadrao: c('pasta-padrao'), escolherDestino: c('escolher-destino'), gravar: c('gravar'), abrirPasta: c('abrir-pasta'),
});
