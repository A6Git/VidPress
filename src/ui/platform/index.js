/* Xfiler platform bridge — picks Electron, Android (Capacitor) or in-browser demo. AntonInnovaticA Labs */
import { createWebCore } from './webcore.js';
import { memoryDriver, capacitorDriver } from './drivers.js';
import { App as CapApp } from '@capacitor/app';

const listeners = new Map();
const fire = (ch, d) => (listeners.get(ch) || []).forEach((f) => f(d));

export async function initPlatform() {
  // Desktop (Electron)
  if (window.xfNative) {
    const N = window.xfNative;
    N.on('progress', (d) => fire('progress', d)); N.on('logger', (d) => fire('logger', d)); N.on('vault', (d) => fire('vault', d));
    return {
      kind: 'desktop',
      call: (m, ...a) => N.call(m, ...a),
      on: (ch, f) => listeners.set(ch, [...(listeners.get(ch) || []), f]),
      fileUrl: (p) => 'xfile://f/?p=' + encodeURIComponent(p),
      vaultUrl: async (id) => 'xvault://v/?id=' + encodeURIComponent(id) + '&t=' + Date.now(),
      openExternal: (p) => N.call('openExternal', p),
      showInFolder: (p) => N.call('showInFolder', p),
      thumb: (p) => N.call('thumb', p),
    };
  }
  // Android (Capacitor)
  const Cap = window.Capacitor;
  let drv, kind, needsPermission = false;
  if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) {
    drv = capacitorDriver(Cap); await drv.init(); kind = 'android';
    // returned as a flag (not an event) so the UI can't miss it during start-up
    try { needsPermission = !(await drv.native.hasAllFilesAccess()).granted; } catch { needsPermission = true; }
  } else { drv = memoryDriver(); kind = 'demo'; }
  const core = createWebCore(drv, { emit: fire });
  let lastVaultUrl = null;
  return {
    kind, core, driver: drv, needsPermission,
    hasAllFiles: async () => (kind === 'android' ? (await drv.native.hasAllFilesAccess()).granted : true),
    call: async (m, ...a) => { const f = core[m]; if (!f) throw new Error(`Not available on ${kind}: ${m}`); return f(...a); },
    on: (ch, f) => listeners.set(ch, [...(listeners.get(ch) || []), f]),
    fileUrl: (p) => drv.url(p),
    vaultUrl: async (id) => { const { data, name } = await core.vaultRead(id); if (lastVaultUrl) URL.revokeObjectURL(lastVaultUrl); const ext = name.split('.').pop().toLowerCase(); const type = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', wav: 'audio/wav', mp3: 'audio/mpeg' }[ext] || ''; lastVaultUrl = URL.createObjectURL(new Blob([data], { type })); return lastVaultUrl; },
    openExternal: async (p) => { if (kind === 'android') return drv.native.openWith({ path: p }); window.open(drv.url(p), '_blank'); },
    showInFolder: async () => {},
    thumb: async (p) => (drv.thumb ? drv.thumb(p) : null),
    lazyThumbs: kind === 'android',
    requestAllFiles: () => drv.native.requestAllFilesAccess(),
    setSecure: (on) => (kind === 'android' ? drv.native.setSecure({ on }).catch(() => {}) : null),
    onBack: (fn) => { if (kind === 'android') CapApp.addListener('backButton', fn); },
    onResume: (fn) => { if (kind === 'android') CapApp.addListener('resume', fn); },
    minimize: () => (kind === 'android' ? CapApp.minimizeApp() : null),
  };
}
