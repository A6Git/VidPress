/* Xfiler storage drivers — AntonInnovaticA Labs */
import { registerPlugin, Capacitor as CapCore } from '@capacitor/core';
import { Filesystem as CapFilesystem } from '@capacitor/filesystem';
const XfilerNative = registerPlugin('XfilerNative');

const dirname = (p) => { const i = p.replace(/\/$/, '').lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
const b64e = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

/* ---------------- In-memory driver: browser demo / preview ---------------- */
export function memoryDriver() {
  const fs = new Map(); // path -> {isDir, data, mtime}
  const now = Date.now();
  const mk = (p, t = now) => { if (!fs.has(p)) fs.set(p, { isDir: true, mtime: t }); };
  const put = (p, data, t = now) => { mkdirp(dirname(p)); fs.set(p, { isDir: false, data, mtime: t }); };
  const mkdirp = (p) => { const parts = p.split('/').filter(Boolean); let c = ''; for (const x of parts) { c += '/' + x; mk(c); } };
  const urls = new Map();
  const drv = {
    name: 'demo', homeDir: '/storage/emulated/0', privateDir: '/data/xfiler',
    async readdir(d) {
      const st = fs.get(d); if (!st || !st.isDir) throw new Error('Not a folder');
      const pre = d === '/' ? '/' : d + '/'; const out = [];
      for (const [p, v] of fs) if (p.startsWith(pre) && p !== d && !p.slice(pre.length).includes('/')) out.push({ name: p.slice(pre.length), isDir: v.isDir, size: v.isDir ? 0 : v.data.length, mtime: v.mtime });
      return out;
    },
    async stat(p) { const v = fs.get(p); if (!v) throw Object.assign(new Error('Not found: ' + p), { code: 'ENOENT' }); return { isDir: v.isDir, size: v.isDir ? 0 : v.data.length, mtime: v.mtime }; },
    async mkdir(p) { mkdirp(p); },
    async read(p, off, len) { const v = fs.get(p); if (!v || v.isDir) throw new Error('Not a file'); return v.data.slice(off, off + len); },
    async writer(p) {
      if (!fs.has(dirname(p))) throw new Error('Folder missing'); const parts = []; put(p, new Uint8Array(0));
      return { write: async (u8) => { parts.push(u8.slice()); }, close: async () => { const len = parts.reduce((a, b) => a + b.length, 0); const d = new Uint8Array(len); let o = 0; for (const x of parts) { d.set(x, o); o += x.length; } const v = fs.get(p); if (v) { v.data = d; v.mtime = Date.now(); } } };
    },
    async rm(p, { recursive } = {}) { if (!fs.has(p)) return; for (const k of [...fs.keys()]) if (k === p || (recursive && k.startsWith(p + '/'))) fs.delete(k); },
    async rename(a, b) { if (!fs.has(a)) throw new Error('Not found'); if (fs.has(b)) throw new Error('Exists'); mkdirp(dirname(b)); for (const [k, v] of [...fs]) if (k === a || k.startsWith(a + '/')) { fs.delete(k); fs.set(b + k.slice(a.length), v); } },
    async statfs() { let used = 0; for (const v of fs.values()) if (!v.isDir) used += v.data.length; return { total: 128 * 1024 ** 3, free: 128 * 1024 ** 3 - 21.4 * 1024 ** 3 - used }; },
    async knownDirs() { return ['DCIM', 'Download', 'Documents', 'Pictures', 'Music', 'Movies'].map((n) => ({ name: n, path: drv.homeDir + '/' + n })); },
    url(p) {
      const v = fs.get(p); if (!v) return '';
      const key = p + ':' + v.mtime + ':' + v.data.length; if (urls.has(key)) return urls.get(key);
      const ext = p.split('.').pop().toLowerCase();
      const type = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', wav: 'audio/wav' }[ext] || '';
      const u = URL.createObjectURL(new Blob([v.data], { type })); urls.set(key, u); return u;
    },
    overwrite: async (p) => { const v = fs.get(p); if (v && !v.isDir) crypto.getRandomValues(v.data.subarray(0, Math.min(v.data.length, 65536))); },
    _put: put, _mkdirp: mkdirp,
  };
  seedDemo(drv);
  return drv;
}

function svgPhoto(seed, w = 1600, h = 1067) {
  const hues = [[205, 260], [12, 42], [150, 190], [280, 330], [45, 95], [185, 220]][seed % 6];
  const mtn = Array.from({ length: 6 }, (_, i) => `${(i / 5) * w},${h * (0.55 + ((seed * 7 + i * 13) % 20) / 100)}`).join(' ');
  return new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hues[0]},70%,62%)"/><stop offset="1" stop-color="hsl(${hues[1]},65%,82%)"/></linearGradient><radialGradient id="g" cx=".72" cy=".28" r=".25"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#s)"/><circle cx="${w * 0.72}" cy="${h * 0.28}" r="${h * 0.25}" fill="url(#g)"/><polygon points="0,${h} ${mtn} ${w},${h}" fill="hsl(${hues[0]},35%,28%)" opacity=".85"/><polygon points="0,${h} ${w * 0.3},${h * 0.7} ${w * 0.6},${h * 0.82} ${w},${h * 0.66} ${w},${h}" fill="hsl(${hues[1]},40%,18%)"/></svg>`);
}
function seedDemo(d) {
  const H = d.homeDir; const day = 864e5; const t = Date.now();
  ['DCIM/Camera', 'Download', 'Documents/Invoices', 'Pictures/Screenshots', 'Pictures/Trips', 'Music', 'Movies', 'Alarms', 'Ringtones', 'Notifications', 'Podcasts', 'Recordings', '.thumbnails', 'Android/data'].forEach((p) => d._mkdirp(H + '/' + p));
  d._mkdirp(d.privateDir);
  const names = ['Kanyakumari sunrise', 'Courtallam falls', 'Nellaiappar gopuram', 'Marina evening', 'Ooty tea estate', 'Rameswaram shore', 'Kodaikanal lake', 'Thamirabarani'];
  names.forEach((n, i) => d._put(`${H}/DCIM/Camera/IMG_2026${String(1101 + i)}_${n.replace(/ /g, '_')}.svg`, svgPhoto(i), t - i * day));
  for (let i = 0; i < 4; i++) d._put(`${H}/Pictures/Trips/Trip_${i + 1}.svg`, svgPhoto(i + 3, 1200, 1600), t - (i + 9) * day);
  d._put(`${H}/Download/Xfiler-Manual.txt`, new TextEncoder().encode('Xfiler — AntonInnovaticA Labs\n\nThis is the in-browser demo. Everything you do here stays in memory.\n'), t - 2 * day);
  d._put(`${H}/Download/old-installer.apk`, crypto.getRandomValues(new Uint8Array(60000)), t - 120 * day);
  d._put(`${H}/Download/report-copy.pdf`, new Uint8Array(42000).fill(3), t - 4 * day);
  d._put(`${H}/Documents/report.pdf`, new Uint8Array(42000).fill(3), t - 30 * day);
  d._put(`${H}/Documents/Invoices/INV-0042.csv`, new TextEncoder().encode('item,qty,price\nRice,2,120\nOil,1,180\n'), t - 6 * day);
  d._put(`${H}/Documents/notes.md`, new TextEncoder().encode('# Ideas\n- Xfiler crystal viewer\n- Vault with Argon2id\n'), t - day);
  d._put(`${H}/Documents/debug.log`, new TextEncoder().encode('log line\n'.repeat(400)), t - 40 * day);
  d._put(`${H}/Music/Nadhaswaram.wav`, wavTone(440), t - 9 * day);
  d._put(`${H}/Music/Veena loop.wav`, wavTone(523), t - 11 * day);
  d._put(`${H}/.thumbnails/cache_01.bin`, new Uint8Array(30000), t - 5 * day);
  // performance testing: ?bench=N adds N photos to DCIM/Bench
  try { const n = +(new URLSearchParams(globalThis.location?.search || '').get('bench') || 0); for (let i = 0; i < Math.min(n, 20000); i++) d._put(`${H}/DCIM/Bench/IMG_${String(i).padStart(5, '0')}.svg`, svgPhoto(i, 800, 600), t - i * 60000); } catch {}
}
function wavTone(f, secs = 2, rate = 22050) {
  const n = secs * rate; const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * f * i) / rate) * 9000 * Math.min(1, (n - i) / 2000), true);
  return new Uint8Array(buf);
}

/* ---------------- Capacitor driver (Android) ---------------- */
export function capacitorDriver(Cap) {
  const Filesystem = CapFilesystem;
  const N = XfilerNative;
  Cap = Cap || CapCore;
  const uri = (p) => 'file://' + p.split('/').map(encodeURIComponent).join('/');
  let priv = '/data/user/0/com.antoninnovatica.xfiler/files/xfiler';
  const drv = {
    name: 'android', native: N, homeDir: '/storage/emulated/0', get privateDir() { return priv; },
    async init() { try { const r = await N.paths(); priv = r.files + '/xfiler'; drv.homeDir = r.external || drv.homeDir; } catch {} await drv.mkdir(priv); },
    async readdir(d) {
      try { return (await N.listDir({ path: d })).items; } // native one-shot listing
      catch { const r = await Filesystem.readdir({ path: uri(d) }); return r.files.map((f) => ({ name: f.name, isDir: f.type === 'directory', size: f.size || 0, mtime: f.mtime || 0 })); }
    },
    // Native background tree walk — one bridge call per scan instead of one per folder
    scan: (opts) => N.scan(opts),
    cancelScan: (id) => N.cancelScan({ id }),
    onScanProgress: (fn) => N.addListener('scanProgress', fn),
    hashNative: async (p) => (await N.hash({ path: p })).hash,
    thumb: async (p, size = 256) => Cap.convertFileSrc('file://' + (await N.thumb({ path: p, size })).path),
    async stat(p) { const s = await Filesystem.stat({ path: uri(p) }); return { isDir: s.type === 'directory', size: s.size || 0, mtime: s.mtime || 0, ctime: s.ctime }; },
    async mkdir(p) { try { await Filesystem.mkdir({ path: uri(p), recursive: true }); } catch (e) { if (!/exist/i.test(e.message)) throw e; } },
    async read(p, off, len) { const r = await N.readRange({ path: p, offset: off, length: len }); return r.data ? b64d(r.data) : new Uint8Array(0); },
    async writer(p) {
      await N.writeChunk({ path: p, data: '', truncate: true });
      let q = Promise.resolve();
      return { write: (u8) => (q = q.then(() => N.writeChunk({ path: p, data: b64e(u8), truncate: false }))), close: () => q };
    },
    async rm(p, { recursive } = {}) { try { const s = await drv.stat(p); if (s.isDir) await Filesystem.rmdir({ path: uri(p), recursive: !!recursive }); else await Filesystem.deleteFile({ path: uri(p) }); } catch (e) { if (!/not exist|does not|no such/i.test(e.message)) throw e; } },
    async rename(a, b) { await Filesystem.rename({ from: uri(a), to: uri(b) }); },
    async copyFile(a, b) { await Filesystem.copy({ from: uri(a), to: uri(b) }); },
    async statfs() { return N.statfs({ path: drv.homeDir }); },
    async knownDirs() { return ['DCIM', 'Download', 'Documents', 'Pictures', 'Music', 'Movies'].map((n) => ({ name: n, path: drv.homeDir + '/' + n })); },
    url: (p) => Cap.convertFileSrc(uri(p)),
    overwrite: (p) => N.overwrite({ path: p }),
  };
  return drv;
}
