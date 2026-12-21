/*
 * Xfiler — API implementation for non-Node hosts (Android WebView, web demo).
 * Same method names/semantics as electron/backend.js, built on a small storage driver.
 * AntonInnovaticA Labs
 *
 * driver: { name, homeDir, privateDir, readdir(dir)->[{name,isDir,size,mtime}], stat(p), mkdir(p),
 *           read(p, off, len)->Uint8Array, writer(p)->{write,close}, rm(p,{recursive}), rename(a,b),
 *           copyFile(a,b), statfs()->{total,free}, url(p), knownDirs()->[{name,path}] }
 */
import * as X from '../../core/xcrypt.js';
import { createZip, extractZip, listZip, gzipStream, gunzipStream } from '../../core/archive.js';
import { catOf, uniqueName, CATS } from '../../core/util.js';
const EXT_MAP = Object.fromEntries(Object.entries(CATS).flatMap(([c, l]) => l.map((e) => [e, c])));
import { createSHA256 } from 'hash-wasm';
import { classifier, sniff, RULES_FOR_NATIVE } from '../../core/classify.js';

const join = (a, b) => (a.endsWith('/') ? a + b : a + '/' + b);
const dirname = (p) => { const i = p.replace(/\/$/, '').lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
const basename = (p) => p.replace(/\/$/, '').split('/').pop();
const rid = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function createWebCore(drv, { emit = () => {}, kdf } = {}) {
  const store = join(drv.privateDir, 'store');
  const trash = join(drv.privateDir, 'recycle');
  const QH = '.xfq';
  const isInternal = (p) => p.startsWith(drv.privateDir) || p.split('/').includes(QH);
  const vkdf = kdf || { memKiB: 32768, iterations: 3, parallelism: 1 }; // phones: 32 MiB Argon2id
  const exists = async (p) => { try { await drv.stat(p); return true; } catch { return false; } };
  const jobs = new Map();
  const newJob = (id) => { const c = { aborted: false }; if (id) jobs.set(id, c); return c; };
  const endJob = (id) => jobs.delete(id);
  const chk = (s) => { if (s && s.aborted) throw new Error('Cancelled'); };
  const progress = (id, d) => id && emit('progress', { jobId: id, ...d });

  const DEFAULTS = { showHidden: false, systemHidden: false, recycleBin: true, thumbnails: true, showFolderIcons: true, viewMode: 'grid', sortBy: 'name', sortDir: 'asc', theme: 'crystal', crystalViewer: true, homeDir: drv.homeDir, downloadPath: join(drv.homeDir, 'Download'), appLock: false, vaultAutoLockMin: 5, loggerNotify: true, cleanHistoryOnExit: false, zipLevel: 6, secureDelete: true, language: 'auto', confirmDelete: true };
  let settings = { ...DEFAULTS };
  try { settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('xf.settings') || '{}') }; } catch {}
  const save = () => { try { localStorage.setItem('xf.settings', JSON.stringify(settings)); } catch {} };

  const reader = (p, start = 0) => { let pos = start; return async (n) => { const b = await drv.read(p, pos, n); pos += b.length; return b; }; };
  async function* walk(root, sig, depth = 0) {
    let ents; try { ents = await drv.readdir(root); } catch { return; }
    for (const e of ents) {
      chk(sig); const p = join(root, e.name);
      if (isInternal(p)) continue;
      if (e.isDir) { yield { p, dir: true, size: 0, mtime: e.mtime }; if (depth < 48) yield* walk(p, sig, depth + 1); }
      else yield { p, dir: false, size: e.size, mtime: e.mtime };
    }
  }
  const entry = (dir, e) => ({ name: e.name, path: join(dir, e.name), isDir: e.isDir, size: e.isDir ? 0 : e.size, mtime: e.mtime, hidden: e.name.startsWith('.'), cat: e.isDir ? 'folder' : catOf(e.name) });
  async function sizeOf(p, sig) { const st = await drv.stat(p); if (!st.isDir) return { bytes: st.size, files: 1 }; let bytes = 0, files = 0; for await (const e of walk(p, sig)) if (!e.dir) { bytes += e.size; files++; } return { bytes, files }; }
  async function copyTree(src, dst, ctx) {
    const st = await drv.stat(src);
    if (st.isDir) {
      if (dst.startsWith(src + '/')) throw new Error('Cannot copy a folder into itself');
      await drv.mkdir(dst); for (const e of await drv.readdir(src)) await copyTree(join(src, e.name), join(dst, e.name), ctx);
    } else if (drv.copyFile && st.size > 8 * 1024 * 1024) { await drv.copyFile(src, dst); ctx.done += st.size; ctx.tick(); }
    else {
      const w = await drv.writer(dst); const r = reader(src);
      try { for (;;) { chk(ctx.sig); const b = await r(1 << 20); if (!b.length) break; await w.write(b); ctx.done += b.length; ctx.tick(); } } finally { await w.close(); }
    }
  }
  async function moveAny(a, b) { try { await drv.rename(a, b); } catch { await copyTree(a, b, { done: 0, tick() {}, sig: null }); await drv.rm(a, { recursive: true }); } }
  async function secureUnlink(p) {
    if (settings.secureDelete && drv.overwrite) { try { await drv.overwrite(p); } catch {} }
    await drv.rm(p, { recursive: true });
  }
  async function readJSON(p, d) { try { const st = await drv.stat(p); return JSON.parse(new TextDecoder().decode(await drv.read(p, 0, st.size))); } catch { return d; } }
  async function writeBytes(p, u8) { const tmp = p + '.tmp'; if (await exists(tmp)) await drv.rm(tmp, {}); const w = await drv.writer(tmp); await w.write(u8); await w.close(); if (await exists(p)) await drv.rm(p, {}); await drv.rename(tmp, p); }
  const writeJSON = (p, v) => writeBytes(p, new TextEncoder().encode(JSON.stringify(v)));
  const tIndex = join(trash, 'index.json');

  // vault
  // vault slots (main + optional decoy), indistinguishable on disk
  const slotsRoot = join(store, 'slots');
  let slot = null; // active slot dir
  const vFileOf = (d) => join(d, 'vault.json');
  async function listSlots() {
    await drv.mkdir(slotsRoot);
    if (await exists(join(store, 'vault.json'))) { // migrate v1 single vault
      const d = join(slotsRoot, rid(8)); await drv.mkdir(d);
      for (const e of await drv.readdir(store)) if (e.name === 'vault.json' || e.name === 'index.xflr' || /^[0-9a-f]{2}$/.test(e.name)) await drv.rename(join(store, e.name), join(d, e.name));
    }
    const out = []; for (const e of await drv.readdir(slotsRoot)) if (e.isDir && await exists(vFileOf(join(slotsRoot, e.name)))) out.push(join(slotsRoot, e.name));
    return out;
  }
  let vKey = null, vList = null, lockT = null;
  const touch = () => { clearTimeout(lockT); if (settings.vaultAutoLockMin > 0) lockT = setTimeout(() => { vKey = null; vList = null; emit('vault', { locked: true }); }, settings.vaultAutoLockMin * 60000); };
  const needV = () => { if (!vKey) throw new Error('Vault is locked'); touch(); };
  const saveV = async () => writeBytes(join(slot, 'index.xflr'), await X.encryptBytes(new TextEncoder().encode(JSON.stringify(vList)), { key: vKey, meta: { t: 'index' } }));
  const blobPath = (id) => join(join(slot, id.slice(0, 2)), id);

  // phone-safe presets: half the desktop memory, more passes; a WebView can't reliably get 256 MiB
  const PHONE_KDF = { standard: { memKiB: 32768, iterations: 3, parallelism: 1 }, strong: { memKiB: 65536, iterations: 5, parallelism: 1 }, paranoid: { memKiB: 131072, iterations: 6, parallelism: 1 } };
  const kdfFor = (strength) => (strength && PHONE_KDF[strength]) || vkdf;
  async function kfDigest(p) { if (!p) return null; const h = await createSHA256(); h.init(); const r = reader(p); let n = 0; for (;;) { const b = await r(1 << 20); if (!b.length) break; n += b.length; h.update(b); } if (!n) throw new Error('Key file is empty'); return h.digest('binary'); }
  async function expandFiles(paths, sig) { const out = []; for (const p of paths) { const st = await drv.stat(p); if (st.isDir) { for await (const e of walk(p, sig)) if (!e.dir) out.push(e.p); } else out.push(p); } return out; }
  const qhFile = join(drv.privateDir, 'quickhide.json');
  const logged = [];
  const NATIVE = typeof drv.scan === 'function';
  if (NATIVE && drv.onScanProgress) drv.onScanProgress((d) => d.id && emit('progress', { jobId: d.id, label: 'Scanning', scanned: d.scanned, bytes: d.bytes }));
  const nscan = (root, mode, id, extra = {}) => drv.scan({ root, mode, id: id || '', extMap: EXT_MAP, showHidden: !!settings.showHidden, skipPrefix: drv.privateDir, downloadDir: settings.downloadPath, ...extra });
  const nEntry = (e) => ({ name: e.name, path: e.path, isDir: e.isDir, size: e.size, mtime: e.mtime, hidden: e.name.startsWith('.'), cat: e.isDir ? 'folder' : catOf(e.name) });
  let countsCache = null; // { at, value }
  const dirty = () => { countsCache = null; };
  let shareClient = null;

  const api0 = {
    async info() {
      await drv.mkdir(store); await drv.mkdir(trash);
      const fs = await drv.statfs().catch(() => null);
      return { platform: drv.name, os: drv.name, home: settings.homeDir, sep: '/', drives: [{ name: 'Internal Storage', path: drv.homeDir, total: fs?.total, free: fs?.free }], known: await drv.knownDirs(), userData: drv.privateDir };
    },
    getSettings: async () => settings,
    async setSettings(patch) { settings = { ...settings, ...patch }; save(); return settings; },
    async list(dir) {
      const items = [];
      for (const e of await drv.readdir(dir)) {
        if (!settings.showHidden && e.name.startsWith('.')) continue;
        if (isInternal(join(dir, e.name))) continue;
        items.push(entry(dir, e));
      }
      return { dir, parent: dir === '/' ? null : dirname(dir), items };
    },
    async stat(p) { const s = await drv.stat(p); return { path: p, name: basename(p), isDir: s.isDir, size: s.size, mtime: s.mtime, ctime: s.ctime || s.mtime, cat: s.isDir ? 'folder' : catOf(p) }; },
    async folderSize(p, id) { const s = newJob(id); try { return await sizeOf(p, s); } finally { endJob(id); } },
    async hash(p) { if (drv.hashNative) return drv.hashNative(p); const h = await createSHA256(); h.init(); const r = reader(p); for (;;) { const b = await r(1 << 20); if (!b.length) break; h.update(b); } return h.digest('hex'); },
    async mkdir(dir, name) { if (/[\\/:*?"<>|]/.test(name)) throw new Error('Invalid folder name'); const p = join(dir, name); if (await exists(p)) throw new Error('Already exists'); await drv.mkdir(p); return p; },
    async newFile(dir, name) { if (/[\\/:*?"<>|]/.test(name)) throw new Error('Invalid file name'); const p = join(dir, name); if (await exists(p)) throw new Error('Already exists'); const w = await drv.writer(p); await w.close(); return p; },
    async rename(p, n) { if (!n || /[\\/:*?"<>|]/.test(n)) throw new Error('Invalid name'); const d = join(dirname(p), n); if (d !== p && await exists(d)) throw new Error('A file with that name already exists'); await drv.rename(p, d); return d; },
    async transfer(srcs, destDir, { move = false } = {}, id) {
      const sig = newJob(id);
      try {
        let total = 0; for (const s of srcs) total += (await sizeOf(s, sig)).bytes;
        const ctx = { done: 0, sig, last: 0, tick() { const t = Date.now(); if (t - this.last > 150) { this.last = t; progress(id, { done: this.done, total, label: move ? 'Moving' : 'Copying' }); } } };
        const out = [];
        for (const s of srcs) {
          if (move && dirname(s) === destDir) continue;
          const name = await uniqueName((n) => join(destDir, n), basename(s), exists); const d = join(destDir, name);
          if (move) { try { await drv.rename(s, d); } catch { await copyTree(s, d, ctx); await drv.rm(s, { recursive: true }); } }
          else await copyTree(s, d, ctx);
          out.push(d);
        }
        progress(id, { done: total, total, finished: true }); return out;
      } finally { endJob(id); }
    },
    async remove(paths, { permanent = false } = {}) {
      const bin = settings.recycleBin && !permanent; const list = bin ? await readJSON(tIndex, []) : null;
      for (const p of paths) {
        if (isInternal(p)) throw new Error('Protected location');
        if (bin) { const id = rid(8); const st = await drv.stat(p); const size = (await sizeOf(p)).bytes; await moveAny(p, join(trash, id)); list.push({ id, name: basename(p), from: p, isDir: st.isDir, size, deletedAt: Date.now() }); }
        else await drv.rm(p, { recursive: true });
      }
      if (bin) await writeJSON(tIndex, list); return true;
    },
    trashList: () => readJSON(tIndex, []),
    async trashRestore(ids) { const l = await readJSON(tIndex, []); const keep = []; for (const it of l) { if (!ids.includes(it.id)) { keep.push(it); continue; } const dir = dirname(it.from); await drv.mkdir(dir); const n = await uniqueName((x) => join(dir, x), it.name, exists); await moveAny(join(trash, it.id), join(dir, n)); } await writeJSON(tIndex, keep); return true; },
    async trashEmpty(ids) { const l = await readJSON(tIndex, []); const keep = []; for (const it of l) { if (ids && !ids.includes(it.id)) { keep.push(it); continue; } await drv.rm(join(trash, it.id), { recursive: true }).catch(() => {}); } await writeJSON(tIndex, keep); return true; },
    async readText(p, max = 5 * 1024 * 1024) { const s = await drv.stat(p); if (s.size > max) throw new Error('File too large for the editor'); return new TextDecoder().decode(await drv.read(p, 0, s.size)); },
    async writeText(p, t) { await writeBytes(p, new TextEncoder().encode(t)); return true; },
    async readBytes(p, start = 0, len = 65536) { return drv.read(p, start, len); },
    async search(root, q, id) {
      if (NATIVE) { newJob(id); try { return (await nscan(root, 'search', id, { query: q, limit: 2000 })).items.map(nEntry); } finally { endJob(id); } } const sig = newJob(id); q = q.toLowerCase(); const out = []; try { for await (const e of walk(root, sig)) { const n = basename(e.p); if (!settings.showHidden && n.startsWith('.')) continue; if (n.toLowerCase().includes(q)) { out.push(entry(dirname(e.p), { name: n, isDir: e.dir, size: e.size, mtime: e.mtime })); if (out.length >= 2000) break; } } } catch (e) { if (e.message !== 'Cancelled') throw e; } finally { endJob(id); } return out; },
    async category(cat, id) {
      if (NATIVE) { newJob(id); try { return (await nscan(drv.homeDir, 'category', id, { cat, limit: 5000 })).items.map(nEntry).sort((a, b) => b.mtime - a.mtime); } finally { endJob(id); } }
      const sig = newJob(id); const out = [];
      try { for await (const e of walk(drv.homeDir, sig)) { if (e.dir) continue; const n = basename(e.p); if (catOf(n) !== cat) continue; if (!settings.showHidden && e.p.includes('/.')) continue; out.push(entry(dirname(e.p), { name: n, isDir: false, size: e.size, mtime: e.mtime })); if (out.length >= 5000) break; } } catch (e) { if (e.message !== 'Cancelled') throw e; } finally { endJob(id); }
      return out.sort((a, b) => b.mtime - a.mtime);
    },
    async categoryCounts() {
      if (NATIVE) {
        if (countsCache && Date.now() - countsCache.at < 120000) return { ...countsCache.value, recycle: (await readJSON(tIndex, [])).length, logger: logged.length };
        const r = await nscan(drv.homeDir, 'counts', '');
        const c = Object.fromEntries(Object.keys(CATS).map((k) => [k, r.byCat[k]?.count || 0]));
        countsCache = { at: Date.now(), value: c };
        return { ...c, recycle: (await readJSON(tIndex, [])).length, logger: logged.length };
      } const c = Object.fromEntries(Object.keys(CATS).map((k) => [k, 0])); for await (const e of walk(drv.homeDir)) if (!e.dir && !e.p.includes('/.')) { const k = catOf(e.p); if (k in c) c[k]++; } c.recycle = (await readJSON(tIndex, [])).length; c.logger = logged.length; return c; },
    async analyze(root, id) {
      if (NATIVE) {
        newJob(id);
        try {
          const r = await nscan(root, 'analyze', id);
          const byCat = Object.fromEntries(Object.entries(r.byCat).map(([k, v]) => [k, v.bytes]));
          return { root, files: r.files, dirs: r.dirs, bytes: r.bytes, byCat, largest: r.largest.map((e) => ({ ...nEntry(e) })), folders: r.folders };
        } finally { endJob(id); }
      }
      const sig = newJob(id); const byCat = {}; const big = []; const folders = new Map(); let files = 0, bytes = 0, dirs = 0;
      try { for await (const e of walk(root, sig)) { if (e.dir) { dirs++; continue; } files++; bytes += e.size; const c = catOf(e.p); byCat[c] = (byCat[c] || 0) + e.size; big.push({ path: e.p, name: basename(e.p), size: e.size, mtime: e.mtime, cat: c }); if (big.length > 400) { big.sort((a, b) => b.size - a.size); big.length = 100; } const rel = e.p.slice(root.length).split('/').filter(Boolean); if (rel.length > 1) { const t = join(root, rel[0]); folders.set(t, (folders.get(t) || 0) + e.size); } if (files % 300 === 0) progress(id, { label: 'Analyzing', scanned: files, bytes }); } } finally { endJob(id); }
      big.sort((a, b) => b.size - a.size);
      return { root, files, dirs, bytes, byCat, largest: big.slice(0, 100), folders: [...folders].map(([p, s]) => ({ path: p, name: basename(p), size: s })).sort((a, b) => b.size - a.size).slice(0, 30) };
    },
    async duplicates(root, id) {
      if (NATIVE) {
        const sig = newJob(id);
        try {
          const { groups: sg } = await nscan(root, 'sizes', id);
          const groups = []; let n = 0;
          for (const g of sg) {
            const m = new Map();
            for (const p of g.paths) { chk(sig); const hsh = await drv.hashNative(p).catch(() => null); if (!hsh) continue; (m.get(hsh) || m.set(hsh, []).get(hsh)).push(p); if (++n % 10 === 0) progress(id, { label: 'Comparing', scanned: n }); }
            for (const [hsh, l] of m) if (l.length > 1) groups.push({ hash: hsh, size: g.size, files: l.map((p) => ({ path: p, name: basename(p) })) });
          }
          return groups.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1));
        } finally { endJob(id); }
      }
      const sig = newJob(id); const bySize = new Map();
      try {
        for await (const e of walk(root, sig)) if (!e.dir && e.size >= 1024) { const l = bySize.get(e.size) || []; l.push(e.p); bySize.set(e.size, l); }
        const groups = []; let n = 0;
        for (const [size, l] of bySize) { if (l.length < 2) continue; const m = new Map(); for (const p of l) { chk(sig); const h = await api0.hash(p).catch(() => null); if (!h) continue; (m.get(h) || m.set(h, []).get(h)).push(p); if (++n % 10 === 0) progress(id, { label: 'Comparing', scanned: n }); } for (const [h, g] of m) if (g.length > 1) groups.push({ hash: h, size, files: g.map((p) => ({ path: p, name: basename(p) })) }); }
        return groups.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1));
      } finally { endJob(id); }
    },
    async cleanerScan(id) {
      if (NATIVE) { newJob(id); try { return (await nscan(drv.homeDir, 'cleaner', id)).cleaner; } finally { endJob(id); } }
      const sig = newJob(id); const g = { temp: [], logs: [], empty: [], oldDownloads: [], thumbs: [] };
      try {
        for await (const e of walk(drv.homeDir, sig)) {
          const n = basename(e.p);
          if (e.dir) { if (/^\.thumbnails$/i.test(n)) g.thumbs.push({ path: e.p, name: n, size: (await sizeOf(e.p)).bytes }); else { try { if ((await drv.readdir(e.p)).length === 0) g.empty.push({ path: e.p, name: n, size: 0 }); } catch {} } continue; }
          if (/\.(log|tmp|temp|bak|old|part|crdownload)$/i.test(n)) g.logs.push({ path: e.p, name: n, size: e.size });
          else if (/\/(cache|\.cache|temp|tmp)\//i.test(e.p) && !e.p.includes('/Android/')) g.temp.push({ path: e.p, name: n, size: e.size });
          else if (e.p.startsWith(settings.downloadPath) && Date.now() - e.mtime > 90 * 864e5 && e.size > 5 * 1024 * 1024) g.oldDownloads.push({ path: e.p, name: n, size: e.size });
        }
      } finally { endJob(id); }
      return g;
    },
    async cleanerRun(paths) { let freed = 0; for (const p of paths) { try { freed += (await sizeOf(p)).bytes; await drv.rm(p, { recursive: true }); } catch {} } return { freed }; },

    async encrypt(paths, password, { deleteOriginal = false, strength, keyfile } = {}, id) {
      const sig = newJob(id); const out = [];
      const kf = await kfDigest(keyfile); const kdf = kdfFor(strength);
      try {
        for (const p of await expandFiles(paths, sig)) {
          if (p.endsWith('.xflr')) continue;
          const st = await drv.stat(p);
          const dir = dirname(p); const n = await uniqueName((x) => join(dir, x), basename(p) + '.xflr', exists); const dst = join(dir, n); const tmp = dst + '.part';
          const w = await drv.writer(tmp); const r = reader(p);
          try { await X.encryptStream({ read: async (k) => { chk(sig); return r(k); }, write: w.write, password, kdf, keyfile: kf, total: st.size, meta: { name: basename(p), size: st.size, mtime: st.mtime }, onProgress: (d, t) => progress(id, { done: d, total: t, label: `Encrypting ${basename(p)}` }) }); await w.close(); }
          catch (e) { await w.close(); await drv.rm(tmp, {}); throw e; }
          await drv.rename(tmp, dst); if (deleteOriginal) await secureUnlink(p); out.push(dst);
        }
        return out;
      } finally { endJob(id); }
    },
    async decrypt(paths, password, { deleteEncrypted = false, keyfile } = {}, id) {
      const sig = newJob(id); const out = [];
      const kf = await kfDigest(keyfile);
      try {
        for (const p of (await expandFiles(paths, sig)).filter((x) => x.endsWith('.xflr'))) {
          const dir = dirname(p); const tmp = join(dir, `.xflr-${rid(6)}.part`); const w = await drv.writer(tmp); const r = reader(p); let meta;
          try { meta = await X.decryptStream({ read: async (k) => { chk(sig); return r(k); }, write: w.write, password, keyfile: kf, onProgress: (d, t) => progress(id, { done: d, total: t, label: 'Decrypting' }) }); await w.close(); }
          catch (e) { await w.close(); await drv.rm(tmp, {}); throw e; }
          const n = await uniqueName((x) => join(dir, x), basename(meta.name || basename(p).replace(/\.xflr$/, '')), exists); await drv.rename(tmp, join(dir, n));
          if (deleteEncrypted) await drv.rm(p, {}); out.push(join(dir, n));
        }
        return out;
      } finally { endJob(id); }
    },
    async inspectEncrypted(p) { const h = await X.readHeader(reader(p)); return { mode: { 1: 'password', 2: 'vault-key', 3: 'password + key file' }[h.mode], kdf: h.kdf, chunkSize: h.chunkSize, cipher: 'AES-256-GCM', kdfName: 'Argon2id' }; },

    async zip(paths, destZip, { level, password } = {}, id) {
      const sig = newJob(id); const entries = [];
      try {
        for (const p of paths) {
          const st = await drv.stat(p); const base = basename(p);
          if (st.isDir) { entries.push({ name: base + '/', isDir: true }); for await (const e of walk(p, sig)) { const rel = base + e.p.slice(p.length); if (e.dir) entries.push({ name: rel + '/', isDir: true }); else entries.push({ name: rel, size: e.size, mtime: e.mtime, read: reader(e.p) }); } }
          else entries.push({ name: base, size: st.size, mtime: st.mtime, read: reader(p) });
        }
        const dir = dirname(destZip); const n = await uniqueName((x) => join(dir, x), basename(destZip) + (password ? '.xflr' : ''), exists); const dst = join(dir, n);
        const zt = password ? join(drv.privateDir, `z-${rid(6)}.zip`) : dst + '.part';
        const w = await drv.writer(zt);
        try { await createZip(entries, w.write, { level: level ?? settings.zipLevel, signal: sig, onProgress: (d, t, nm) => progress(id, { done: d, total: t, label: `Zipping ${nm}` }) }); } finally { await w.close(); }
        if (password) { const w2 = await drv.writer(dst + '.part'); const zs = await drv.stat(zt); try { await X.encryptStream({ read: reader(zt), write: w2.write, password, kdf: vkdf, meta: { name: basename(destZip), size: zs.size, mtime: Date.now() }, onProgress: (d, t) => progress(id, { done: d, total: t, label: 'Encrypting archive' }) }); } finally { await w2.close(); await secureUnlink(zt); } }
        await drv.rename(dst + '.part', dst); return dst;
      } finally { endJob(id); }
    },
    async listArchive(p) { if (/\.gz$/i.test(p) && !/\.tar\.gz$/i.test(p)) return [{ name: basename(p).replace(/\.gz$/i, ''), size: null }]; return listZip(reader(p)); },
    async extract(p, destDir, { only } = {}, id) {
      newJob(id);
      try {
        if (/\.gz$/i.test(p) && !/\.tar\.gz$/i.test(p)) { const n = await uniqueName((x) => join(destDir, x), basename(p).replace(/\.gz$/i, ''), exists); const w = await drv.writer(join(destDir, n)); try { await gunzipStream(reader(p), w.write); } finally { await w.close(); } return join(destDir, n); }
        const folder = await uniqueName((x) => join(destDir, x), basename(p).replace(/\.zip$/i, ''), exists); const root = join(destDir, folder); await drv.mkdir(root);
        const total = (await drv.stat(p)).size; let got = 0; const r = reader(p);
        await extractZip(async (n) => { const b = await r(n); got += b.length; progress(id, { done: got, total, label: 'Extracting' }); return b; }, async (name, isDir) => {
          const t = root + '/' + name; if (isDir) { await drv.mkdir(t); return null; } await drv.mkdir(dirname(t)); return drv.writer(t);
        }, { filter: only ? (n) => only.some((o) => n === o || n.startsWith(o.replace(/\/?$/, '/'))) : null });
        return root;
      } finally { endJob(id); }
    },
    async gzip(p) { const w = await drv.writer(p + '.gz'); try { await gzipStream(reader(p), w.write); } finally { await w.close(); } return p + '.gz'; },

    async vaultStatus() { return { exists: (await listSlots()).length > 0, unlocked: !!vKey, count: vList ? vList.length : null }; },
    async _newSlot(pw, open) {
      const { record, key } = await X.createVault(pw, vkdf); const d = join(slotsRoot, rid(8)); await drv.mkdir(d); await writeJSON(vFileOf(d), record);
      const prev = [slot, vKey, vList]; slot = d; vKey = key; vList = []; await saveV();
      if (!open) [slot, vKey, vList] = prev; else touch(); return true;
    },
    async vaultSetup(pw) { if ((await listSlots()).length) throw new Error('Vault already exists'); if (!pw || pw.length < 4) throw new Error('Use at least 4 characters'); return api0._newSlot(pw, true); },
    async vaultAddSecond(pw) {
      needV(); if (!pw || pw.length < 4) throw new Error('Use at least 4 characters');
      const slots = await listSlots();
      for (const d of slots) { let ok = false; try { await X.unlockVault(await readJSON(vFileOf(d), null), pw); ok = true; } catch {} if (ok) throw new Error('That password already opens a vault'); }
      if (slots.length >= 4) throw new Error('Maximum number of vaults reached');
      return api0._newSlot(pw, false);
    },
    async vaultUnlock(pw) {
      for (const d of await listSlots()) {
        let key; try { key = await X.unlockVault(await readJSON(vFileOf(d), null), pw); } catch { continue; }
        slot = d; vKey = key;
        try { const ix = join(d, 'index.xflr'); const st = await drv.stat(ix); vList = JSON.parse(new TextDecoder().decode((await X.decryptBytes(await drv.read(ix, 0, st.size), { key })).data)); } catch { vList = []; }
        touch(); return true;
      }
      throw new Error('Wrong vault password');
    },
    async vaultLock() { vKey = null; vList = null; slot = null; clearTimeout(lockT); return true; },
    async vaultChangePassword(o, n) { needV(); await writeJSON(vFileOf(slot), await X.rewrapVault(await readJSON(vFileOf(slot), null), o, n)); return true; },
    async vaultList() { needV(); return vList.slice(); },
    async vaultHide(paths, id) {
      needV(); newJob(id);
      try {
        for (const p of paths) {
          const st = await drv.stat(p);
          if (st.isDir) { const kids = []; for await (const e of walk(p)) if (!e.dir) kids.push(e.p); await api0.vaultHide(kids, id); await drv.rm(p, { recursive: true }); continue; }
          const vid = rid(16); await drv.mkdir(join(slot, vid.slice(0, 2))); const w = await drv.writer(blobPath(vid));
          try { await X.encryptStream({ read: reader(p), write: w.write, key: vKey, total: st.size, meta: { name: basename(p) }, onProgress: (d, t) => progress(id, { done: d, total: t, label: `Hiding ${basename(p)}` }) }); await w.close(); }
          catch (e) { await w.close(); await drv.rm(blobPath(vid), {}); throw e; }
          vList.push({ id: vid, name: basename(p), from: p, size: st.size, mtime: st.mtime, hiddenAt: Date.now(), cat: catOf(p) }); await saveV(); await secureUnlink(p);
        }
        return true;
      } finally { endJob(id); }
    },
    async vaultRead(vid) { needV(); const it = vList.find((x) => x.id === vid); if (!it) throw new Error('Not found'); if (it.size > 256 * 1024 * 1024) throw new Error('Too large to preview — restore it instead'); const parts = []; await X.decryptStream({ read: reader(blobPath(vid)), write: async (b) => parts.push(b.slice()), key: vKey }); return { name: it.name, data: new Blob(parts) }; },
    async vaultRestore(ids, destDir, id) {
      needV(); newJob(id); const out = [];
      try {
        for (const vid of ids) {
          const it = vList.find((x) => x.id === vid); if (!it) continue; const dir = destDir || dirname(it.from); await drv.mkdir(dir);
          const n = await uniqueName((x) => join(dir, x), it.name, exists); const dst = join(dir, n); const w = await drv.writer(dst + '.part');
          try { await X.decryptStream({ read: reader(blobPath(vid)), write: w.write, key: vKey, onProgress: (d, t) => progress(id, { done: d, total: t, label: `Restoring ${it.name}` }) }); await w.close(); }
          catch (e) { await w.close(); await drv.rm(dst + '.part', {}); throw e; }
          await drv.rename(dst + '.part', dst); vList = vList.filter((x) => x.id !== vid); await saveV(); await drv.rm(blobPath(vid), {}); out.push(dst);
        }
        return out;
      } finally { endJob(id); }
    },
    async vaultDelete(ids) { needV(); for (const vid of ids) { await secureUnlink(blobPath(vid)).catch(() => {}); vList = vList.filter((x) => x.id !== vid); } await saveV(); return true; },

    loggerList: async () => logged,
    loggerClear: async () => { logged.length = 0; return true; },
    _logNew(item) { logged.unshift(item); emit('logger', item); },

    // Phones connect to a desktop Xfiler share (client side)
    async shareStatus() { return { running: false, client: true, connected: shareClient }; },
    async shareStart() { throw new Error('Sharing server runs on the desktop app. On the phone, use "Connect to PC".'); },
    async shareStop() { return { running: false }; },
    async shareConnect(url) { shareClient = url; return true; },

    async makeKeyfile(dir) { const n = await uniqueName((x) => join(dir, x), 'xfiler.key', exists); const w = await drv.writer(join(dir, n)); await w.write(crypto.getRandomValues(new Uint8Array(64))); await w.close(); return join(dir, n); },
    async quickHide(paths) {
      const list = await readJSON(qhFile, []); const holder = join(drv.homeDir, QH);
      await drv.mkdir(holder); if (!(await exists(join(holder, '.nomedia')))) { const w = await drv.writer(join(holder, '.nomedia')); await w.close(); }
      for (const p of paths) { if (isInternal(p)) continue; const st = await drv.stat(p); const qid = rid(8); await moveAny(p, join(holder, qid)); list.push({ id: qid, holder, from: p, name: basename(p), isDir: st.isDir, size: st.isDir ? 0 : st.size, cat: st.isDir ? 'folder' : catOf(p), at: Date.now() }); }
      await writeJSON(qhFile, list); return true;
    },
    quickList: () => readJSON(qhFile, []),
    async quickUnhide(ids) {
      const list = await readJSON(qhFile, []); const keep = []; const out = [];
      for (const it of list) { if (!ids.includes(it.id)) { keep.push(it); continue; } const dir = dirname(it.from); await drv.mkdir(dir); const n = await uniqueName((x) => join(dir, x), it.name, exists); await moveAny(join(it.holder, it.id), join(dir, n)); out.push(join(dir, n)); }
      await writeJSON(qhFile, keep); return out;
    },
    async classify(root, id) {
      root = root || drv.homeDir;
      if (NATIVE) {
        newJob(id);
        try {
          const r = await nscan(root, 'classify', id, { rules: RULES_FOR_NATIVE, keep: 300 });
          for (const v of Object.values(r.collections)) v.items = v.items.map(nEntry);
          return { files: r.files, collections: r.collections };
        } finally { endJob(id); }
      }
      const sig = newJob(id); const c = classifier(300); let n = 0;
      try { for await (const e of walk(root, sig)) { if (e.dir) continue; const name = basename(e.p); if (!settings.showHidden && e.p.includes('/.')) continue; c.add({ path: e.p, name, size: e.size, mtime: e.mtime, ext: name.includes('.') ? name.split('.').pop().toLowerCase() : '', cat: catOf(name), isDir: false, hidden: name.startsWith('.') }); if (++n % 300 === 0) progress(id, { label: 'Classifying', scanned: n }); } } finally { endJob(id); }
      return c.result();
    },
    async identify(p) { return sniff(await drv.read(p, 0, 64)); },
    cancel: async (id) => { const j = jobs.get(id); if (j) j.aborted = true; if (drv.cancelScan) drv.cancelScan(id).catch(() => {}); return true; },
  };
  // any mutation makes the cached library counts stale
  for (const k of ['transfer', 'remove', 'encrypt', 'decrypt', 'vaultHide', 'vaultRestore', 'cleanerRun', 'trashRestore', 'trashEmpty', 'extract', 'zip', 'rename', 'newFile', 'quickHide', 'quickUnhide']) {
    const f = api0[k]; api0[k] = async (...a) => { try { return await f(...a); } finally { dirty(); } };
  }
  return api0;
}
