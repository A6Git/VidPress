/*
 * Xfiler desktop backend (Node). Pure Node so it can be unit-tested outside Electron.
 * AntonInnovaticA Labs · Tirunelveli, Tamil Nadu, India
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import * as X from '../src/core/xcrypt.js';
import { createZip, extractZip, listZip, gzipStream, gunzipStream } from '../src/core/archive.js';
import { catOf, uniqueName, extOf, CATS, fmtSize } from '../src/core/util.js';
import { classifier, sniff } from '../src/core/classify.js';

const IS_WIN = process.platform === 'win32';

/* ---------------- stream adapters ---------------- */
async function fileReader(p, start = 0) {
  const fh = await fsp.open(p, 'r');
  let pos = start;
  const read = async (n) => {
    const buf = Buffer.allocUnsafe(n);
    const { bytesRead } = await fh.read(buf, 0, n, pos);
    pos += bytesRead;
    return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
  };
  return { read, close: () => fh.close() };
}
async function fileWriter(p) {
  const fh = await fsp.open(p, 'wx');
  return { write: async (u8) => { await fh.write(u8); }, close: () => fh.close(), fh };
}

export function createBackend({ userData, emit = () => {}, kdf } = {}) {
  userData = userData || path.join(os.homedir(), '.xfiler');
  const storeDir = path.join(userData, 'store');          // vault (hidden) blobs
  const trashDir = path.join(userData, 'recycle');
  const settingsFile = path.join(userData, 'settings.json');
  fs.mkdirSync(storeDir, { recursive: true });
  fs.mkdirSync(trashDir, { recursive: true });
  if (IS_WIN) execFile('attrib', ['+h', '+s', storeDir], () => {});
  const internal = [path.resolve(userData)];
  const QH = '.xfq'; // quick-hide holding folder name
  const isInternal = (p) => internal.some((r) => path.resolve(p).toLowerCase().startsWith(r.toLowerCase())) || path.resolve(p).split(path.sep).includes(QH);

  const jobs = new Map(); // jobId -> AbortController
  const progress = (jobId, data) => jobId && emit('progress', { jobId, ...data });
  const newJob = (jobId) => { const c = new AbortController(); if (jobId) jobs.set(jobId, c); return c.signal; };
  const endJob = (jobId) => jobs.delete(jobId);
  const checkAbort = (signal) => { if (signal && signal.aborted) throw new Error('Cancelled'); };

  /* ---------------- settings ---------------- */
  const DEFAULTS = {
    showHidden: false, systemHidden: false, recycleBin: true, thumbnails: true, showFolderIcons: true,
    viewMode: 'grid', sortBy: 'name', sortDir: 'asc', theme: 'crystal', crystalViewer: true,
    homeDir: os.homedir(), downloadPath: path.join(os.homedir(), 'Downloads'),
    appLock: false, vaultAutoLockMin: 5, loggerNotify: true, cleanHistoryOnExit: false,
    zipLevel: 6, secureDelete: true, language: 'auto', confirmDelete: true,
  };
  let settings = { ...DEFAULTS };
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch {}
  const saveSettings = () => fsp.writeFile(settingsFile, JSON.stringify(settings, null, 2));

  /* ---------------- helpers ---------------- */
  const exists = async (p) => { try { await fsp.lstat(p); return true; } catch { return false; } };
  async function isHiddenWin(p) { return false; } // dot-files handled by name; Windows attrib optional
  async function entryOf(dir, name) {
    const p = path.join(dir, name);
    try {
      const st = await fsp.stat(p);
      return { name, path: p, isDir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs, hidden: name.startsWith('.'), cat: st.isDirectory() ? 'folder' : catOf(name) };
    } catch { return null; }
  }
  async function* walk(root, signal, depth = 0) {
    let ents;
    try { ents = await fsp.readdir(root, { withFileTypes: true }); } catch { return; }
    for (const d of ents) {
      checkAbort(signal);
      const p = path.join(root, d.name);
      if (isInternal(p) || d.name === QH) continue;
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory()) { yield { p, d, dir: true }; if (depth < 64) yield* walk(p, signal, depth + 1); }
      else if (d.isFile()) yield { p, d, dir: false };
    }
  }
  async function copyFileProgress(src, dst, onBytes, signal) {
    await new Promise((res, rej) => {
      const r = fs.createReadStream(src, { highWaterMark: 1 << 20 });
      const w = fs.createWriteStream(dst, { flags: 'wx' });
      r.on('data', (c) => { if (signal && signal.aborted) { r.destroy(new Error('Cancelled')); } onBytes(c.length); });
      r.on('error', rej); w.on('error', rej); w.on('finish', res);
      r.pipe(w);
    });
    const st = await fsp.stat(src);
    await fsp.utimes(dst, st.atime, st.mtime).catch(() => {});
  }
  async function sizeOf(p, signal) {
    const st = await fsp.stat(p);
    if (!st.isDirectory()) return { bytes: st.size, files: 1 };
    let bytes = 0, files = 0;
    for await (const e of walk(p, signal)) if (!e.dir) { try { bytes += (await fsp.stat(e.p)).size; files++; } catch {} }
    return { bytes, files };
  }
  async function copyTree(src, dst, ctx) {
    const st = await fsp.stat(src);
    if (st.isDirectory()) {
      if (path.resolve(dst).startsWith(path.resolve(src) + path.sep)) throw new Error('Cannot copy a folder into itself');
      await fsp.mkdir(dst, { recursive: true });
      for (const n of await fsp.readdir(src)) await copyTree(path.join(src, n), path.join(dst, n), ctx);
    } else {
      await copyFileProgress(src, dst, (b) => { ctx.done += b; ctx.tick(); }, ctx.signal);
    }
  }
  async function secureUnlink(p) {
    if (settings.secureDelete) {
      try {
        const st = await fsp.stat(p);
        const fh = await fsp.open(p, 'r+');
        const buf = crypto.randomBytes(Math.min(st.size, 1 << 20));
        for (let off = 0; off < st.size; off += buf.length) await fh.write(buf, 0, Math.min(buf.length, st.size - off), off);
        await fh.sync(); await fh.close();
      } catch {}
    }
    await fsp.rm(p, { force: true });
  }

  /* ---------------- recycle bin ---------------- */
  const trashIndexFile = path.join(trashDir, 'index.json');
  const readTrash = async () => { try { return JSON.parse(await fsp.readFile(trashIndexFile, 'utf8')); } catch { return []; } };
  const writeTrash = (l) => fsp.writeFile(trashIndexFile, JSON.stringify(l));
  async function moveAny(src, dst) {
    try { await fsp.rename(src, dst); }
    catch (e) {
      if (e.code !== 'EXDEV') throw e;
      await copyTree(src, dst, { done: 0, tick() {}, signal: null });
      await fsp.rm(src, { recursive: true, force: true });
    }
  }

  /* ---------------- vault ---------------- */
  // Vault slots: each password opens its own slot (main vault, optional decoy vault).
  // Slots look identical on disk, so nobody can tell how many vaults exist or which is the decoy.
  const slotsRoot = path.join(storeDir, 'slots');
  fs.mkdirSync(slotsRoot, { recursive: true });
  (function migrateV1() { // v1 kept one vault directly in store/
    const old = path.join(storeDir, 'vault.json');
    if (!fs.existsSync(old)) return;
    const dst = path.join(slotsRoot, crypto.randomBytes(8).toString('hex')); fs.mkdirSync(dst);
    for (const n of fs.readdirSync(storeDir)) if (n === 'vault.json' || n === 'index.xflr' || /^[0-9a-f]{2}$/.test(n)) fs.renameSync(path.join(storeDir, n), path.join(dst, n));
  })();
  const listSlots = () => fs.readdirSync(slotsRoot).map((n) => path.join(slotsRoot, n)).filter((d) => fs.existsSync(path.join(d, 'vault.json')));
  let slotDir = null;
  const vaultFileOf = (d) => path.join(d, 'vault.json');
  const blobOf = (id) => path.join(slotDir, id.slice(0, 2), id);
  let vaultKey = null, vaultIndex = null, lockTimer = null;
  const vkdf = kdf || X.DEFAULT_KDF;
  const touchVault = () => {
    clearTimeout(lockTimer);
    const min = settings.vaultAutoLockMin;
    if (min > 0) lockTimer = setTimeout(() => { api.vaultLock(); emit('vault', { locked: true }); }, min * 60000);
  };
  async function saveVaultIndex() {
    const blob = await X.encryptBytes(new TextEncoder().encode(JSON.stringify(vaultIndex)), { key: vaultKey, meta: { t: 'index' } });
    const idx = path.join(slotDir, 'index.xflr'); const tmp = idx + '.tmp';
    await fsp.writeFile(tmp, blob); await fsp.rename(tmp, idx);
  }
  const needVault = () => { if (!vaultKey) throw new Error('Vault is locked'); touchVault(); };

  /* ---------------- encryption options ---------------- */
  const kdfFor = (strength) => (strength && X.KDF_PRESETS[strength]) || vkdf;
  async function keyfileDigest(p) {
    if (!p) return null;
    const st = await fsp.stat(p); if (st.size === 0) throw new Error('Key file is empty');
    return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (c) => h.update(c)).on('end', () => res(new Uint8Array(h.digest()))).on('error', rej); });
  }
  async function expandFiles(paths, signal) { // folders → every file inside (keeps structure)
    const out = [];
    for (const p of paths) { const st = await fsp.stat(p); if (st.isDirectory()) { for await (const e of walk(p, signal)) if (!e.dir) out.push(e.p); } else out.push(p); }
    return out;
  }

  /* ---------------- quick hide (instant, not encrypted) ---------------- */
  const qhFile = path.join(userData, 'quickhide.json');
  const readQH = async () => { try { return JSON.parse(await fsp.readFile(qhFile, 'utf8')); } catch { return []; } };
  const writeQH = (l) => fsp.writeFile(qhFile, JSON.stringify(l));
  function qhHolder(p) { // same drive as the file → hiding is an instant rename
    const home = os.homedir();
    const base = path.resolve(p).toLowerCase().startsWith(home.toLowerCase() + path.sep) ? home : path.parse(path.resolve(p)).root;
    return path.join(base, QH);
  }

  /* ---------------- logger (new files) ---------------- */
  const logged = [];
  const watchers = [];
  function startLogger() {
    const roots = ['Downloads', 'Desktop', 'Documents', 'Pictures', 'Videos', 'Music'].map((d) => path.join(os.homedir(), d)).filter((d) => fs.existsSync(d));
    for (const r of roots) {
      try {
        const w = fs.watch(r, { recursive: true }, async (ev, f) => {
          if (!f || ev !== 'rename') return;
          const p = path.join(r, f);
          try {
            const st = await fsp.stat(p);
            if (!st.isFile() || Date.now() - st.birthtimeMs > 10000) return;
            if (logged.some((x) => x.path === p)) return;
            const item = { path: p, name: path.basename(p), size: st.size, time: Date.now(), cat: catOf(p) };
            logged.unshift(item); if (logged.length > 999) logged.pop();
            emit('logger', item);
          } catch {}
        });
        watchers.push(w);
      } catch {}
    }
  }

  /* ---------------- LAN share server ---------------- */
  let share = null;
  function lanIps() {
    const out = [];
    for (const [n, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push({ iface: n, ip: a.address });
    return out;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const api = {
    /* ---- info ---- */
    async info() {
      const drives = [];
      if (IS_WIN) {
        for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
          const root = `${L}:\\`;
          try { const s = await fsp.statfs(root); drives.push({ name: `${L}:`, path: root, total: s.blocks * s.bsize, free: s.bavail * s.bsize }); } catch {}
        }
      } else {
        try { const s = await fsp.statfs('/'); drives.push({ name: 'System', path: '/', total: s.blocks * s.bsize, free: s.bavail * s.bsize }); } catch {}
        try { const s = await fsp.statfs(os.homedir()); drives.push({ name: 'Home', path: os.homedir(), total: s.blocks * s.bsize, free: s.bavail * s.bsize }); } catch {}
      }
      const known = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Videos', 'Music'].map((n) => ({ name: n, path: path.join(os.homedir(), n) })).filter((k) => fs.existsSync(k.path));
      return { platform: 'desktop', os: process.platform, home: settings.homeDir, sep: path.sep, drives, known, userData };
    },
    getSettings: async () => settings,
    async setSettings(patch) { settings = { ...settings, ...patch }; await saveSettings(); if ('vaultAutoLockMin' in patch && vaultKey) touchVault(); return settings; },

    /* ---- browsing ---- */
    async list(dir) {
      const names = await fsp.readdir(dir);
      const out = [];
      for (const n of names) {
        if (!settings.showHidden && n.startsWith('.')) continue;
        if (isInternal(path.join(dir, n))) continue;
        if (!settings.systemHidden && IS_WIN && /^(\$recycle\.bin|system volume information|pagefile\.sys|hiberfil\.sys|swapfile\.sys|dumpstack\.log\.tmp)$/i.test(n)) continue;
        const e = await entryOf(dir, n); if (e) out.push(e);
      }
      return { dir, parent: path.dirname(dir) === dir ? null : path.dirname(dir), items: out };
    },
    async stat(p) {
      const st = await fsp.stat(p);
      return { path: p, name: path.basename(p), isDir: st.isDirectory(), size: st.size, mtime: st.mtimeMs, ctime: st.birthtimeMs, atime: st.atimeMs, mode: st.mode, cat: st.isDirectory() ? 'folder' : catOf(p) };
    },
    async folderSize(p, jobId) { const s = newJob(jobId); try { return await sizeOf(p, s); } finally { endJob(jobId); } },
    async hash(p, algo = 'sha256') {
      return new Promise((res, rej) => { const h = crypto.createHash(algo); fs.createReadStream(p).on('data', (c) => h.update(c)).on('end', () => res(h.digest('hex'))).on('error', rej); });
    },
    async mkdir(dir, name) {
      if (/[\\/:*?"<>|]/.test(name)) throw new Error('Invalid folder name');
      const p = path.join(dir, name); if (await exists(p)) throw new Error('Already exists'); await fsp.mkdir(p); return p;
    },
    async newFile(dir, name) {
      if (/[\\/:*?"<>|]/.test(name)) throw new Error('Invalid file name');
      const p = path.join(dir, name); await fsp.writeFile(p, '', { flag: 'wx' }); return p;
    },
    async rename(p, newName) {
      if (!newName || /[\\/:*?"<>|]/.test(newName)) throw new Error('Invalid name');
      const d = path.join(path.dirname(p), newName);
      if (d !== p && await exists(d)) throw new Error('A file with that name already exists');
      await fsp.rename(p, d); return d;
    },
    async transfer(srcs, destDir, { move = false } = {}, jobId) {
      const signal = newJob(jobId);
      try {
        let total = 0; for (const s of srcs) total += (await sizeOf(s, signal)).bytes;
        const ctx = { done: 0, signal, last: 0, tick() { const t = Date.now(); if (t - this.last > 120) { this.last = t; progress(jobId, { done: this.done, total, label: move ? 'Moving' : 'Copying' }); } } };
        const results = [];
        for (const s of srcs) {
          checkAbort(signal);
          if (move && path.dirname(path.resolve(s)) === path.resolve(destDir)) continue;
          const name = await uniqueName((n) => path.join(destDir, n), path.basename(s), exists);
          const d = path.join(destDir, name);
          if (move) {
            try { await fsp.rename(s, d); ctx.done += (await sizeOf(d)).bytes; ctx.tick(); }
            catch (e) { if (e.code !== 'EXDEV') throw e; await copyTree(s, d, ctx); await fsp.rm(s, { recursive: true, force: true }); }
          } else await copyTree(s, d, ctx);
          results.push(d);
        }
        progress(jobId, { done: total, total, finished: true });
        return results;
      } finally { endJob(jobId); }
    },
    async remove(paths, { permanent = false } = {}) {
      const toBin = settings.recycleBin && !permanent;
      const list = toBin ? await readTrash() : null;
      for (const p of paths) {
        if (isInternal(p)) throw new Error('Protected location');
        if (toBin) {
          const id = crypto.randomBytes(8).toString('hex');
          const st = await fsp.stat(p);
          await moveAny(p, path.join(trashDir, id));
          list.push({ id, name: path.basename(p), from: p, isDir: st.isDirectory(), size: st.isDirectory() ? (await sizeOf(path.join(trashDir, id))).bytes : st.size, deletedAt: Date.now() });
        } else await fsp.rm(p, { recursive: true, force: true });
      }
      if (toBin) await writeTrash(list);
      return true;
    },
    trashList: () => readTrash(),
    async trashRestore(ids) {
      const list = await readTrash(); const keep = [];
      for (const it of list) {
        if (!ids.includes(it.id)) { keep.push(it); continue; }
        const dir = path.dirname(it.from); await fsp.mkdir(dir, { recursive: true });
        const name = await uniqueName((n) => path.join(dir, n), it.name, exists);
        await moveAny(path.join(trashDir, it.id), path.join(dir, name));
      }
      await writeTrash(keep); return true;
    },
    async trashEmpty(ids) {
      const list = await readTrash(); const keep = [];
      for (const it of list) {
        if (ids && !ids.includes(it.id)) { keep.push(it); continue; }
        await fsp.rm(path.join(trashDir, it.id), { recursive: true, force: true });
      }
      await writeTrash(keep); return true;
    },

    /* ---- text ---- */
    async readText(p, max = 5 * 1024 * 1024) {
      const st = await fsp.stat(p); if (st.size > max) throw new Error(`File too large for the editor (${fmtSize(st.size)})`);
      return fsp.readFile(p, 'utf8');
    },
    async writeText(p, text) { await fsp.writeFile(p, text, 'utf8'); return true; },
    async readBytes(p, start = 0, len = 65536) { const r = await fileReader(p, start); try { return await r.read(len); } finally { await r.close(); } },

    /* ---- search / categories ---- */
    async search(root, query, jobId) {
      const signal = newJob(jobId); const q = query.toLowerCase(); const out = [];
      let seen = 0;
      try {
        for await (const e of walk(root, signal)) {
          seen++;
          if (seen % 500 === 0) progress(jobId, { label: 'Searching', scanned: seen, found: out.length });
          if (!settings.showHidden && path.basename(e.p).startsWith('.')) continue;
          if (path.basename(e.p).toLowerCase().includes(q)) { const en = await entryOf(path.dirname(e.p), path.basename(e.p)); if (en) out.push(en); if (out.length >= 2000) break; }
        }
      } catch (e) { if (e.message !== 'Cancelled') throw e; } finally { endJob(jobId); }
      return out;
    },
    async category(cat, jobId) {
      const signal = newJob(jobId); const out = [];
      const roots = (await api.info()).known.map((k) => k.path);
      try {
        for (const r of roots) for await (const e of walk(r, signal)) {
          if (!e.dir && catOf(e.p) === cat && (settings.showHidden || !e.p.includes(`${path.sep}.`))) { const en = await entryOf(path.dirname(e.p), path.basename(e.p)); if (en) out.push(en); if (out.length >= 5000) break; }
        }
      } catch (e) { if (e.message !== 'Cancelled') throw e; } finally { endJob(jobId); }
      return out.sort((a, b) => b.mtime - a.mtime);
    },
    async categoryCounts() {
      const counts = Object.fromEntries(Object.keys(CATS).map((k) => [k, 0]));
      const roots = (await api.info()).known.map((k) => k.path);
      for (const r of roots) for await (const e of walk(r)) if (!e.dir) { const c = catOf(e.p); if (c in counts) counts[c]++; }
      counts.recycle = (await readTrash()).length;
      counts.logger = logged.length;
      return counts;
    },

    /* ---- analyzer & cleaner ---- */
    async analyze(root, jobId) {
      const signal = newJob(jobId);
      const byCat = {}; const big = []; const folders = new Map(); let files = 0, bytes = 0, dirs = 0;
      try {
        for await (const e of walk(root, signal)) {
          if (e.dir) { dirs++; continue; }
          let st; try { st = await fsp.stat(e.p); } catch { continue; }
          files++; bytes += st.size;
          const c = catOf(e.p); byCat[c] = (byCat[c] || 0) + st.size;
          big.push({ path: e.p, name: path.basename(e.p), size: st.size, mtime: st.mtimeMs, cat: c });
          if (big.length > 400) { big.sort((a, b) => b.size - a.size); big.length = 100; }
          const rel = path.relative(root, e.p).split(path.sep);
          if (rel.length > 1) { const top = path.join(root, rel[0]); folders.set(top, (folders.get(top) || 0) + st.size); }
          if (files % 400 === 0) progress(jobId, { label: 'Analyzing', scanned: files, bytes });
        }
      } finally { endJob(jobId); }
      big.sort((a, b) => b.size - a.size);
      return { root, files, dirs, bytes, byCat, largest: big.slice(0, 100), folders: [...folders].map(([p, s]) => ({ path: p, name: path.basename(p), size: s })).sort((a, b) => b.size - a.size).slice(0, 30) };
    },
    async duplicates(root, jobId) {
      const signal = newJob(jobId); const bySize = new Map(); let n = 0;
      try {
        for await (const e of walk(root, signal)) {
          if (e.dir) continue; let st; try { st = await fsp.stat(e.p); } catch { continue; }
          if (st.size < 1024) continue;
          const l = bySize.get(st.size) || []; l.push(e.p); bySize.set(st.size, l);
          if (++n % 500 === 0) progress(jobId, { label: 'Indexing', scanned: n });
        }
        const groups = []; let checked = 0;
        for (const [size, l] of bySize) {
          if (l.length < 2) continue;
          const byHash = new Map();
          for (const p of l) { checkAbort(signal); const h = await api.hash(p, 'sha256').catch(() => null); if (!h) continue; const g = byHash.get(h) || []; g.push(p); byHash.set(h, g); checked++; if (checked % 20 === 0) progress(jobId, { label: 'Comparing', scanned: checked }); }
          for (const [h, g] of byHash) if (g.length > 1) groups.push({ hash: h, size, files: g.map((p) => ({ path: p, name: path.basename(p) })) });
        }
        groups.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1));
        return groups;
      } finally { endJob(jobId); }
    },
    async cleanerScan(jobId) {
      const signal = newJob(jobId); const groups = { temp: [], logs: [], empty: [], oldDownloads: [], thumbs: [] };
      const tmp = os.tmpdir();
      try {
        try { for (const n of await fsp.readdir(tmp)) { const p = path.join(tmp, n); try { const st = await fsp.stat(p); if (Date.now() - st.mtimeMs > 86400000) groups.temp.push({ path: p, name: n, size: st.isDirectory() ? (await sizeOf(p, signal)).bytes : st.size }); } catch {} } } catch {}
        const dl = settings.downloadPath;
        if (fs.existsSync(dl)) for (const n of await fsp.readdir(dl)) {
          const p = path.join(dl, n); try { const st = await fsp.stat(p); if (st.isFile() && Date.now() - st.mtimeMs > 90 * 86400000 && st.size > 5 * 1024 * 1024) groups.oldDownloads.push({ path: p, name: n, size: st.size }); } catch {}
        }
        for (const k of (await api.info()).known) for await (const e of walk(k.path, signal)) {
          if (e.dir) { try { if ((await fsp.readdir(e.p)).length === 0) groups.empty.push({ path: e.p, name: path.basename(e.p), size: 0 }); } catch {} }
          else if (/\.(log|tmp|temp|bak|old|dmp|crdownload|part)$/i.test(e.p) || /^thumbs\.db$|^\.ds_store$/i.test(path.basename(e.p))) {
            const st = await fsp.stat(e.p).catch(() => null); if (st) (/thumbs\.db|ds_store/i.test(e.p) ? groups.thumbs : groups.logs).push({ path: e.p, name: path.basename(e.p), size: st.size });
          }
        }
      } finally { endJob(jobId); }
      return groups;
    },
    async cleanerRun(paths) { let freed = 0; for (const p of paths) { try { freed += (await sizeOf(p)).bytes; await fsp.rm(p, { recursive: true, force: true }); } catch {} } return { freed }; },

    /* ---- encryption ---- */
    async encrypt(paths, password, { deleteOriginal = false, strength, keyfile } = {}, jobId) {
      const signal = newJob(jobId); const out = [];
      const kf = await keyfileDigest(keyfile); const kdf = kdfFor(strength);
      try {
        for (const p of await expandFiles(paths, signal)) {
          if (p.endsWith('.xflr')) continue;
          const st = await fsp.stat(p);
          const dir = path.dirname(p);
          const name = await uniqueName((n) => path.join(dir, n), path.basename(p) + '.xflr', exists);
          const dst = path.join(dir, name); const tmp = dst + '.part';
          const r = await fileReader(p); const w = await fileWriter(tmp);
          try {
            await X.encryptStream({ read: async (n) => { checkAbort(signal); return r.read(n); }, write: w.write, password, kdf, keyfile: kf, total: st.size, meta: { name: path.basename(p), size: st.size, mtime: st.mtimeMs }, onProgress: (d, t) => progress(jobId, { done: d, total: t, label: `Encrypting ${path.basename(p)}` }) });
            await w.fh.sync();
          } catch (e) { await w.close(); await r.close(); await fsp.rm(tmp, { force: true }); throw e; }
          await w.close(); await r.close();
          await fsp.rename(tmp, dst);
          if (deleteOriginal) await secureUnlink(p);
          out.push(dst);
        }
        return out;
      } finally { endJob(jobId); }
    },
    async decrypt(paths, password, { deleteEncrypted = false, keyfile } = {}, jobId) {
      const signal = newJob(jobId); const out = [];
      const kf = await keyfileDigest(keyfile);
      try {
        for (const p of (await expandFiles(paths, signal)).filter((x) => x.endsWith('.xflr'))) {
          const dir = path.dirname(p);
          const tmp = path.join(dir, `.xflr-${crypto.randomBytes(6).toString('hex')}.part`);
          const r = await fileReader(p); const w = await fileWriter(tmp);
          let meta;
          try {
            meta = await X.decryptStream({ read: async (n) => { checkAbort(signal); return r.read(n); }, write: w.write, password, keyfile: kf, onProgress: (d, t) => progress(jobId, { done: d, total: t, label: 'Decrypting' }) });
          } catch (e) { await w.close(); await r.close(); await fsp.rm(tmp, { force: true }); throw e; }
          await w.close(); await r.close();
          const safe = path.basename(meta.name || path.basename(p, '.xflr'));
          const name = await uniqueName((n) => path.join(dir, n), safe, exists);
          const dst = path.join(dir, name);
          await fsp.rename(tmp, dst);
          if (meta.mtime) await fsp.utimes(dst, new Date(), new Date(meta.mtime)).catch(() => {});
          if (deleteEncrypted) await fsp.rm(p);
          out.push(dst);
        }
        return out;
      } finally { endJob(jobId); }
    },
    async inspectEncrypted(p) { const r = await fileReader(p); try { const h = await X.readHeader(r.read); return { mode: { 1: 'password', 2: 'vault-key', 3: 'password + key file' }[h.mode], kdf: h.kdf, chunkSize: h.chunkSize, cipher: 'AES-256-GCM', kdfName: 'Argon2id' }; } finally { await r.close(); } },

    /* ---- archives ---- */
    async zip(paths, destZip, { level, password } = {}, jobId) {
      const signal = newJob(jobId);
      const entries = [];
      for (const p of paths) {
        const st = await fsp.stat(p); const base = path.basename(p);
        if (st.isDirectory()) {
          entries.push({ name: base + '/', isDir: true });
          for await (const e of walk(p, signal)) {
            const rel = base + '/' + path.relative(p, e.p).split(path.sep).join('/');
            if (e.dir) entries.push({ name: rel + '/', isDir: true });
            else { const s = await fsp.stat(e.p); entries.push({ name: rel, size: s.size, mtime: s.mtimeMs, src: e.p }); }
          }
        } else entries.push({ name: base, size: st.size, mtime: st.mtimeMs, src: p });
      }
      let current = null;
      for (const e of entries) if (e.src) { const src = e.src; e.read = async (n) => { if (!current || current.src !== src) { if (current) await current.r.close(); current = { src, r: await fileReader(src) }; } return current.r.read(n); }; }
      const dir = path.dirname(destZip);
      const finalName = await uniqueName((n) => path.join(dir, n), path.basename(destZip) + (password ? '.xflr' : ''), exists);
      const dst = path.join(dir, finalName); const tmp = dst + '.part';
      try {
        if (!password) {
          const w = await fileWriter(tmp);
          try { await createZip(entries, w.write, { level: level ?? settings.zipLevel, signal, onProgress: (d, t, n) => progress(jobId, { done: d, total: t, label: `Zipping ${n}` }) }); }
          finally { await w.close(); }
        } else {
          // zip into memory-bounded pipe → encrypt: stage zip to temp then encrypt (keeps memory flat)
          const zt = tmp + '.zip'; const w = await fileWriter(zt);
          try { await createZip(entries, w.write, { level: level ?? settings.zipLevel, signal, onProgress: (d, t, n) => progress(jobId, { done: d, total: t, label: `Zipping ${n}` }) }); } finally { await w.close(); }
          const r = await fileReader(zt); const w2 = await fileWriter(tmp);
          try { await X.encryptStream({ read: r.read, write: w2.write, password, kdf: vkdf, meta: { name: path.basename(destZip), size: (await fsp.stat(zt)).size, mtime: Date.now() }, onProgress: (d, t) => progress(jobId, { done: d, total: t, label: 'Encrypting archive' }) }); }
          finally { await r.close(); await w2.close(); await secureUnlink(zt); }
        }
        if (current) await current.r.close();
        await fsp.rename(tmp, dst);
        return dst;
      } catch (e) { if (current) await current.r.close().catch(() => {}); await fsp.rm(tmp, { force: true }); throw e; } finally { endJob(jobId); }
    },
    async listArchive(p) {
      const r = await fileReader(p);
      try { if (/\.gz$/i.test(p) && !/\.tar\.gz$/i.test(p)) return [{ name: path.basename(p, '.gz'), size: null }]; return await listZip(r.read); } finally { await r.close(); }
    },
    async extract(p, destDir, { only } = {}, jobId) {
      newJob(jobId);
      try {
        if (/\.gz$/i.test(p) && !/\.tar\.gz$/i.test(p)) {
          const name = await uniqueName((n) => path.join(destDir, n), path.basename(p, '.gz'), exists);
          const r = await fileReader(p); const w = await fileWriter(path.join(destDir, name));
          try { await gunzipStream(r.read, w.write); } finally { await r.close(); await w.close(); }
          return path.join(destDir, name);
        }
        const folder = await uniqueName((n) => path.join(destDir, n), path.basename(p).replace(/\.zip$/i, ''), exists);
        const root = path.join(destDir, folder); await fsp.mkdir(root, { recursive: true });
        const total = (await fsp.stat(p)).size; let readBytes = 0;
        const r = await fileReader(p);
        try {
          await extractZip(async (n) => { const b = await r.read(n); readBytes += b.length; progress(jobId, { done: readBytes, total, label: 'Extracting' }); return b; },
            async (name, isDir) => {
              const t = path.join(root, ...name.split('/'));
              if (!path.resolve(t).startsWith(path.resolve(root))) throw new Error('Unsafe archive path');
              if (isDir) { await fsp.mkdir(t, { recursive: true }); return null; }
              await fsp.mkdir(path.dirname(t), { recursive: true });
              const fh = await fsp.open(t, 'w');
              return { write: (u8) => fh.write(u8), close: () => fh.close() };
            }, { filter: only ? (n) => only.some((o) => n === o || n.startsWith(o.replace(/\/?$/, '/'))) : null });
        } finally { await r.close(); }
        return root;
      } finally { endJob(jobId); }
    },
    async gzip(p) {
      const dst = p + '.gz'; const r = await fileReader(p); const w = await fileWriter(dst);
      try { await gzipStream(r.read, w.write); } finally { await r.close(); await w.close(); } return dst;
    },

    /* ---- vault (hidden files) ---- */
    async vaultStatus() { return { exists: listSlots().length > 0, unlocked: !!vaultKey, count: vaultIndex ? vaultIndex.length : null }; },
    async vaultSetup(pw) {
      if (listSlots().length) throw new Error('Vault already exists');
      if (!pw || pw.length < 4) throw new Error('Use at least 4 characters (longer is stronger)');
      return api._newSlot(pw, true);
    },
    async _newSlot(pw, open) {
      const { record, key } = await X.createVault(pw, vkdf);
      const d = path.join(slotsRoot, crypto.randomBytes(8).toString('hex')); await fsp.mkdir(d);
      await fsp.writeFile(vaultFileOf(d), JSON.stringify(record));
      const prev = { slotDir, vaultKey, vaultIndex };
      slotDir = d; vaultKey = key; vaultIndex = []; await saveVaultIndex();
      if (!open) ({ slotDir, vaultKey, vaultIndex } = prev); else touchVault();
      return true;
    },
    /** Adds a second, independent vault opened by a different password (decoy). Needs the vault unlocked. */
    async vaultAddSecond(pw) {
      needVault();
      if (!pw || pw.length < 4) throw new Error('Use at least 4 characters');
      for (const d of listSlots()) { try { await X.unlockVault(JSON.parse(await fsp.readFile(vaultFileOf(d), 'utf8')), pw); throw new Error('That password already opens a vault'); } catch (e) { if (e.message.startsWith('That password')) throw e; } }
      if (listSlots().length >= 4) throw new Error('Maximum number of vaults reached');
      return api._newSlot(pw, false);
    },
    async vaultUnlock(pw) {
      for (const d of listSlots()) {
        let key;
        try { key = await X.unlockVault(JSON.parse(await fsp.readFile(vaultFileOf(d), 'utf8')), pw); } catch { continue; }
        slotDir = d; vaultKey = key;
        try { const { data } = await X.decryptBytes(await fsp.readFile(path.join(d, 'index.xflr')), { key }); vaultIndex = JSON.parse(new TextDecoder().decode(data)); }
        catch (e) { if (e.code === 'ENOENT') vaultIndex = []; else { vaultKey = null; throw new Error('Vault index damaged: ' + e.message); } }
        touchVault(); return true;
      }
      throw new Error('Wrong vault password');
    },
    async vaultLock() { vaultKey = null; vaultIndex = null; slotDir = null; clearTimeout(lockTimer); return true; },
    async vaultChangePassword(oldPw, newPw) {
      needVault();
      const f = vaultFileOf(slotDir);
      const nr = await X.rewrapVault(JSON.parse(await fsp.readFile(f, 'utf8')), oldPw, newPw);
      await fsp.writeFile(f + '.tmp', JSON.stringify(nr)); await fsp.rename(f + '.tmp', f); return true;
    },
    async vaultList() { needVault(); return vaultIndex.map(({ id, name, size, mtime, hiddenAt, from, cat }) => ({ id, name, size, mtime, hiddenAt, from, cat })); },
    async vaultHide(paths, jobId) {
      needVault(); newJob(jobId);
      try {
        for (const p of paths) {
          const st = await fsp.stat(p);
          if (st.isDirectory()) {
            const kids = []; for await (const e of walk(p)) if (!e.dir) kids.push(e.p);
            await api.vaultHide(kids, jobId); await fsp.rm(p, { recursive: true, force: true }); continue;
          }
          const id = crypto.randomBytes(16).toString('hex');
          const blob = blobOf(id); await fsp.mkdir(path.dirname(blob), { recursive: true });
          const r = await fileReader(p); const w = await fileWriter(blob);
          try { await X.encryptStream({ read: r.read, write: w.write, key: vaultKey, total: st.size, meta: { name: path.basename(p) }, onProgress: (d, t) => progress(jobId, { done: d, total: t, label: `Hiding ${path.basename(p)}` }) }); await w.fh.sync(); }
          catch (e) { await r.close(); await w.close(); await fsp.rm(blob, { force: true }); throw e; }
          await r.close(); await w.close();
          vaultIndex.push({ id, name: path.basename(p), from: p, size: st.size, mtime: st.mtimeMs, hiddenAt: Date.now(), cat: catOf(p) });
          await saveVaultIndex();
          await secureUnlink(p);
        }
        return true;
      } finally { endJob(jobId); }
    },
    async vaultRead(id) { // decrypt to memory (for viewing without restoring)
      needVault(); const it = vaultIndex.find((x) => x.id === id); if (!it) throw new Error('Not found');
      if (it.size > 512 * 1024 * 1024) throw new Error('Too large to preview — restore it instead');
      const r = await fileReader(blobOf(id)); const parts = [];
      try { await X.decryptStream({ read: r.read, write: async (b) => parts.push(Buffer.from(b)), key: vaultKey }); } finally { await r.close(); }
      return { name: it.name, data: Buffer.concat(parts) };
    },
    async vaultRestore(ids, destDir, jobId) {
      needVault(); newJob(jobId); const out = [];
      try {
        for (const id of ids) {
          const it = vaultIndex.find((x) => x.id === id); if (!it) continue;
          const dir = destDir || path.dirname(it.from); await fsp.mkdir(dir, { recursive: true });
          const name = await uniqueName((n) => path.join(dir, n), it.name, exists);
          const dst = path.join(dir, name); const blob = blobOf(id);
          const r = await fileReader(blob); const w = await fileWriter(dst + '.part');
          try { await X.decryptStream({ read: r.read, write: w.write, key: vaultKey, onProgress: (d, t) => progress(jobId, { done: d, total: t, label: `Restoring ${it.name}` }) }); }
          catch (e) { await r.close(); await w.close(); await fsp.rm(dst + '.part', { force: true }); throw e; }
          await r.close(); await w.close(); await fsp.rename(dst + '.part', dst);
          if (it.mtime) await fsp.utimes(dst, new Date(), new Date(it.mtime)).catch(() => {});
          vaultIndex = vaultIndex.filter((x) => x.id !== id); await saveVaultIndex(); await fsp.rm(blob, { force: true });
          out.push(dst);
        }
        return out;
      } finally { endJob(jobId); }
    },
    async vaultDelete(ids) { needVault(); for (const id of ids) { await secureUnlink(blobOf(id)); vaultIndex = vaultIndex.filter((x) => x.id !== id); } await saveVaultIndex(); return true; },

    /* ---- logger ---- */
    loggerList: async () => logged,
    loggerClear: async () => { logged.length = 0; return true; },

    /* ---- LAN share ("View on PC" / Network) ---- */
    async shareStart({ root, port = 8686, allowUpload = false } = {}) {
      if (share) return api.shareStatus();
      root = path.resolve(root || os.homedir());
      const pin = String(crypto.randomInt(100000, 999999));
      const token = crypto.randomBytes(16).toString('hex');
      const within = (p) => { const r = path.resolve(root, '.' + path.sep + p); if (r !== root && !r.startsWith(root + path.sep)) return null; return isInternal(r) ? null : r; };
      const server = http.createServer(async (req, res) => {
        try {
          const u = new URL(req.url, 'http://x');
          const cookie = (req.headers.cookie || '').includes(`xf=${token}`);
          if (u.pathname === '/login' && req.method === 'POST') {
            let body = ''; for await (const c of req) { body += c; if (body.length > 1000) break; }
            if (new URLSearchParams(body).get('pin') === pin) { res.writeHead(302, { 'Set-Cookie': `xf=${token}; HttpOnly; SameSite=Strict; Path=/`, Location: '/' }); return res.end(); }
            res.writeHead(401); return res.end('Wrong PIN');
          }
          if (!cookie) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Xfiler</title><body style="font-family:sans-serif;background:#0b1d3a;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><form method=post action=/login style="background:#ffffff14;padding:28px;border-radius:18px;text-align:center"><h2>Xfiler · View on PC</h2><p>Enter the PIN shown in the app</p><input name=pin inputmode=numeric autofocus style="font-size:24px;padding:8px;width:160px;text-align:center"><br><br><button style="padding:10px 26px">Open</button><p style="opacity:.6;font-size:12px">AntonInnovaticA Labs</p></form>`); }
          const rel = decodeURIComponent(u.pathname.slice(1));
          const target = within(rel);
          if (!target) { res.writeHead(403); return res.end('Forbidden'); }
          if (req.method === 'POST' && allowUpload) {
            const fname = path.basename(u.searchParams.get('name') || 'upload.bin');
            const dst = path.join(target, await uniqueName((n) => path.join(target, n), fname, exists));
            await new Promise((ok, ko) => { const w = fs.createWriteStream(dst, { flags: 'wx' }); req.pipe(w); w.on('finish', ok); w.on('error', ko); });
            res.writeHead(200); return res.end('ok');
          }
          const st = await fsp.stat(target);
          if (st.isDirectory()) {
            const list = (await api.list(target)).items.sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
            const relp = path.relative(root, target).split(path.sep).filter(Boolean);
            const href = (n) => '/' + [...relp, n].map(encodeURIComponent).join('/');
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Xfiler · ${esc(path.basename(target))}</title><style>body{font-family:system-ui;margin:0;background:#eef3fb}header{background:linear-gradient(90deg,#1565d8,#29a3f0);color:#fff;padding:14px 18px}a{color:#0d47a1;text-decoration:none}li{list-style:none;padding:10px 16px;border-bottom:1px solid #dde;display:flex;justify-content:space-between;background:#fff}ul{margin:0;padding:0}small{color:#789}</style><header><b>Xfiler</b> / ${relp.map(esc).join(' / ')}</header>${relp.length ? `<li><a href="/${relp.slice(0, -1).map(encodeURIComponent).join('/')}">⬆ Up</a></li>` : ''}<ul>${list.map((e) => `<li><a href="${href(e.name)}">${e.isDir ? '📁' : '📄'} ${esc(e.name)}</a><small>${e.isDir ? '' : fmtSize(e.size)}</small></li>`).join('')}</ul>${allowUpload ? `<p style="padding:16px"><input type=file id=f multiple><button onclick="(async()=>{for(const f of document.getElementById('f').files){await fetch(location.pathname+'?name='+encodeURIComponent(f.name),{method:'POST',body:f})}location.reload()})()">Upload here</button></p>` : ''}<p style="text-align:center;color:#789;font-size:12px">Served by Xfiler · AntonInnovaticA Labs</p>`);
          }
          const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
          const headers = { 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`, 'Accept-Ranges': 'bytes' };
          if (range) {
            const start = range[1] ? +range[1] : 0, end = range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
            res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
            fs.createReadStream(target, { start, end }).pipe(res);
          } else { res.writeHead(200, { ...headers, 'Content-Length': st.size }); fs.createReadStream(target).pipe(res); }
        } catch (e) { res.writeHead(500); res.end(String(e.message)); }
      });
      await new Promise((ok, ko) => { server.once('error', ko); server.listen(port, '0.0.0.0', ok); });
      share = { server, pin, root, port, allowUpload };
      return api.shareStatus();
    },
    async shareStatus() { return share ? { running: true, pin: share.pin, root: share.root, port: share.port, allowUpload: share.allowUpload, urls: lanIps().map((i) => `http://${i.ip}:${share.port}`) } : { running: false, ips: lanIps() }; },
    async shareStop() { if (share) { share.server.close(); share.server.closeAllConnections?.(); share = null; } return { running: false }; },

    async makeKeyfile(dir) {
      const name = await uniqueName((n) => path.join(dir, n), 'xfiler.key', exists);
      const p = path.join(dir, name); await fsp.writeFile(p, crypto.randomBytes(64), { flag: 'wx' }); return p;
    },

    /* ---- quick hide ---- */
    async quickHide(paths) {
      const list = await readQH();
      for (const p of paths) {
        if (isInternal(p)) continue;
        const st = await fsp.stat(p);
        let holder = qhHolder(p);
        try { await fsp.mkdir(holder, { recursive: true }); if (IS_WIN) execFile('attrib', ['+h', '+s', holder], () => {}); }
        catch { holder = path.join(userData, 'quick'); await fsp.mkdir(holder, { recursive: true }); }
        const id = crypto.randomBytes(8).toString('hex');
        await moveAny(p, path.join(holder, id));
        list.push({ id, holder, from: p, name: path.basename(p), isDir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, cat: st.isDirectory() ? 'folder' : catOf(p), at: Date.now() });
      }
      await writeQH(list); return true;
    },
    quickList: () => readQH(),
    async quickUnhide(ids) {
      const list = await readQH(); const keep = []; const out = [];
      for (const it of list) {
        if (!ids.includes(it.id)) { keep.push(it); continue; }
        const dir = path.dirname(it.from); await fsp.mkdir(dir, { recursive: true });
        const name = await uniqueName((n) => path.join(dir, n), it.name, exists);
        await moveAny(path.join(it.holder, it.id), path.join(dir, name)); out.push(path.join(dir, name));
      }
      await writeQH(keep); return out;
    },

    /* ---- smart classification ---- */
    async classify(root, jobId) {
      const signal = newJob(jobId); const c = classifier(300); let n = 0;
      try {
        for await (const e of walk(root || os.homedir(), signal)) {
          if (e.dir) continue; const name = path.basename(e.p);
          if (!settings.showHidden && name.startsWith('.')) continue;
          let st; try { st = await fsp.stat(e.p); } catch { continue; }
          c.add({ path: e.p, name, size: st.size, mtime: st.mtimeMs, ext: extOf(name), cat: catOf(name), isDir: false });
          if (++n % 500 === 0) progress(jobId, { label: 'Classifying', scanned: n });
        }
      } finally { endJob(jobId); }
      const r = c.result(); for (const v of Object.values(r.collections)) v.items = v.items.map((f) => ({ ...f, hidden: f.name.startsWith('.') }));
      return r;
    },
    async identify(p) { const r = await fileReader(p); try { return sniff(await r.read(64)); } finally { await r.close(); } },

    cancel: async (jobId) => { jobs.get(jobId)?.abort(); return true; },
  };
  startLogger();
  api._internal = { storeDir, trashDir, isInternal, exists };
  return api;
}
