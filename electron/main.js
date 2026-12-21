/* Xfiler — Electron main process · AntonInnovaticA Labs */
import { app, BrowserWindow, ipcMain, protocol, net, shell, dialog, Menu, nativeImage, clipboard } from 'electron';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createBackend } from './backend.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.setAppUserModelId('com.antoninnovatica.xfiler');
protocol.registerSchemesAsPrivileged([
  { scheme: 'xfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } },
  { scheme: 'xvault', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let win, backend;
const vaultCache = new Map(); // id -> {name,data} (memory only)

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 600,
    title: 'Xfiler', backgroundColor: '#0e3d8f', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

app.whenReady().then(() => {
  backend = createBackend({ userData: app.getPath('userData'), emit: (ch, d) => win && !win.isDestroyed() && win.webContents.send('evt', ch, d) });
  protocol.handle('xfile', (req) => {
    const u = new URL(req.url);
    const p = decodeURIComponent(u.searchParams.get('p') || '');
    if (!p || backend._internal.isInternal(p)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(p).toString(), { headers: req.headers });
  });
  protocol.handle('xvault', async (req) => {
    const id = new URL(req.url).searchParams.get('id');
    let item = vaultCache.get(id);
    if (!item) { item = await backend.vaultRead(id); vaultCache.clear(); vaultCache.set(id, item); }
    const ext = path.extname(item.name).slice(1).toLowerCase();
    const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
    return new Response(item.data, { headers: { 'Content-Type': mime, 'Cache-Control': 'no-store' } });
  });

  ipcMain.handle('call', async (_e, method, args) => {
    if (method.startsWith('_')) throw new Error('bad method');
    switch (method) {
      case 'openExternal': return shell.openPath(args[0]);
      case 'showInFolder': return shell.showItemInFolder(args[0]);
      case 'pickFolder': { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; }
      case 'pickFile': { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: 'Choose key file' }); return r.canceled ? null : r.filePaths[0]; }
      case 'copyText': clipboard.writeText(String(args[0])); return true;
      case 'vaultLock': vaultCache.clear(); return backend.vaultLock();
      case 'appVersion': return app.getVersion();
      case 'launchFile': { const f = process.argv.slice(1).find((a) => /\.xflr$/i.test(a)); return f || null; }
      case 'thumb': {
        try { const img = await nativeImage.createThumbnailFromPath(args[0], { width: 256, height: 256 }); return img.isEmpty() ? null : img.toDataURL(); } catch { return null; }
      }
    }
    const fn = backend[method];
    if (typeof fn !== 'function') throw new Error(`Unknown method ${method}`);
    return fn(...(args || []));
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', async () => { try { await backend.shareStop(); await backend.vaultLock(); } catch {} app.quit(); });
