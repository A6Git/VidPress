/* Xfiler preload — exposes a narrow bridge. AntonInnovaticA Labs */
const { contextBridge, ipcRenderer } = require('electron');
const listeners = new Map();
ipcRenderer.on('evt', (_e, ch, data) => { (listeners.get(ch) || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); });
contextBridge.exposeInMainWorld('xfNative', {
  call: (method, ...args) => ipcRenderer.invoke('call', method, args),
  on: (ch, fn) => { const l = listeners.get(ch) || []; l.push(fn); listeners.set(ch, l); },
});
