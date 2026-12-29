const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('kopru', {
  cagir: (ad, ...a) => ipcRenderer.invoke('komut', ad, ...a),
  durum: f => ipcRenderer.on('durum', (_, d) => f(d)),
  olay: f => ipcRenderer.on('olay', (_, ad, v) => f(ad, v))
});
