const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('harness', {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  version: () => ipcRenderer.invoke('app:version'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg) => ipcRenderer.invoke('config:set', cfg),
  openFile: () => ipcRenderer.invoke('file:open'),
  openImage: () => ipcRenderer.invoke('file:open-image'),
  saveFile: (payload) => ipcRenderer.invoke('file:save', payload),
  generateVideo: (payload) => ipcRenderer.invoke('video:generate', payload),
  downloadVideo: (payload) => ipcRenderer.invoke('video:download', payload),
  onVideoProgress: (cb) => {
    ipcRenderer.removeAllListeners('video:progress');
    ipcRenderer.on('video:progress', (_event, data) => cb(data));
  },
  localCheck: (p) => ipcRenderer.invoke('local:check', p),
  chooseDir: () => ipcRenderer.invoke('local:choose-dir'),
  chooseModelFile: () => ipcRenderer.invoke('local:choose-file'),
  deployLocal: (p) => ipcRenderer.invoke('local:deploy', p),
  uninstallLocal: (p) => ipcRenderer.invoke('local:uninstall', p),
  installDeps: (p) => ipcRenderer.invoke('local:install-deps', p),
  onLocalProgress: (cb) => {
    ipcRenderer.removeAllListeners('local:progress');
    ipcRenderer.on('local:progress', (_event, data) => cb(data));
  },
  runPython: (code) => ipcRenderer.invoke('python:run', code),
  listModels: (payload) => ipcRenderer.invoke('models:list', payload),
  stopPython: () => ipcRenderer.invoke('python:stop'),
  chat: (payload) => ipcRenderer.invoke('ai:chat', payload),
  onChunk: (cb) => {
    ipcRenderer.removeAllListeners('ai:chunk');
    ipcRenderer.on('ai:chunk', (_event, text) => cb(text));
  },
  onDone: (cb) => {
    ipcRenderer.removeAllListeners('ai:done');
    ipcRenderer.on('ai:done', () => cb());
  },
  onError: (cb) => {
    ipcRenderer.removeAllListeners('ai:error');
    ipcRenderer.on('ai:error', (_event, message) => cb(message));
  }
});
