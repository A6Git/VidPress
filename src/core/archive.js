/*
 * Xfiler — streaming ZIP / GZIP (shared by desktop + Android)
 * AntonInnovaticA Labs
 */
import { Zip, ZipDeflate, ZipPassThrough, Unzip, UnzipInflate, Gunzip, Gzip } from 'fflate';

const STORE_EXT = /\.(jpe?g|png|gif|webp|mp4|mkv|mov|avi|mp3|aac|m4a|ogg|opus|zip|7z|rar|gz|xz|bz2|apk|xflr|heic|webm)$/i;

/**
 * Create a zip.
 * entries: [{ name: 'dir/file.txt', size, isDir, read: async(n)=>Uint8Array }]
 * write: async(u8)
 */
export async function createZip(entries, write, { level = 6, onProgress, signal } = {}) {
  const queue = [];
  let err = null;
  const zip = new Zip((e, data) => { if (e) err = e; else if (data.length) queue.push(data); });
  const flush = async () => { while (queue.length) await write(queue.shift()); if (err) throw err; };
  const total = entries.reduce((a, e) => a + (e.size || 0), 0);
  let done = 0;
  for (const ent of entries) {
    if (signal && signal.aborted) throw new Error('Cancelled');
    if (ent.isDir) {
      const d = new ZipPassThrough(ent.name.replace(/\/?$/, '/'));
      zip.add(d); d.push(new Uint8Array(0), true); await flush(); continue;
    }
    const f = (level === 0 || STORE_EXT.test(ent.name)) ? new ZipPassThrough(ent.name) : new ZipDeflate(ent.name, { level });
    if (ent.mtime) f.mtime = new Date(ent.mtime);
    zip.add(f);
    for (;;) {
      const b = await ent.read(1 << 20);
      const last = !b || b.length === 0;
      f.push(last ? new Uint8Array(0) : b, last);
      await flush();
      if (last) break;
      done += b.length;
      onProgress && onProgress(done, total, ent.name);
      if (signal && signal.aborted) throw new Error('Cancelled');
    }
  }
  zip.end();
  await flush();
}

/** Safe-join: block "zip-slip" (../ and absolute paths) */
export function safeEntryName(name) {
  const parts = name.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..') || /^[a-zA-Z]:/.test(parts[0] || '')) throw new Error(`Unsafe path in archive: ${name}`);
  return parts.join('/');
}

/**
 * Extract a zip stream.
 * read: async(n) ; open: async(name,isDir,size) => { write: async(u8), close: async() } | null (skip)
 */
export async function extractZip(read, open, { onProgress, filter } = {}) {
  const unz = new Unzip();
  unz.register(UnzipInflate);
  const pending = []; // ordered ops
  let error = null;
  unz.onfile = (file) => {
    let name;
    try { name = safeEntryName(file.name); } catch (e) { error = e; return; }
    const isDir = file.name.endsWith('/');
    if (filter && !filter(name)) return;
    const st = { name, isDir, size: file.originalSize, chunks: [], ended: false };
    pending.push({ type: 'open', st });
    if (isDir) return;
    file.ondata = (e, data, final) => {
      if (e) { error = e; return; }
      pending.push({ type: 'data', st, data, final });
    };
    file.start();
  };
  let processed = 0;
  const handles = new Map();
  const drain = async () => {
    while (pending.length) {
      const op = pending.shift();
      if (op.type === 'open') {
        const h = await open(op.st.name, op.st.isDir, op.st.size);
        handles.set(op.st, h);
      } else {
        const h = handles.get(op.st);
        if (h && op.data.length) await h.write(op.data);
        processed += op.data.length;
        if (op.final) { if (h) await h.close(); handles.delete(op.st); }
      }
    }
    if (error) throw error;
  };
  for (;;) {
    const b = await read(1 << 20);
    const last = !b || b.length === 0;
    unz.push(last ? new Uint8Array(0) : b, last);
    await drain();
    onProgress && onProgress(processed);
    if (last) break;
  }
}

/** List entries quickly (reads whole stream, discards data). */
export async function listZip(read) {
  const out = [];
  const unz = new Unzip();
  unz.onfile = (f) => { out.push({ name: f.name, size: f.originalSize, compressed: f.size, isDir: f.name.endsWith('/') }); };
  for (;;) {
    const b = await read(1 << 20);
    const last = !b || b.length === 0;
    unz.push(last ? new Uint8Array(0) : b, last);
    if (last) break;
  }
  return out;
}

export async function gzipStream(read, write) {
  const q = []; const g = new Gzip({ level: 6 }, (d) => q.push(d));
  for (;;) { const b = await read(1 << 20); const last = !b || !b.length; g.push(last ? new Uint8Array(0) : b, last); while (q.length) await write(q.shift()); if (last) break; }
}
export async function gunzipStream(read, write) {
  const q = []; const g = new Gunzip((d) => q.push(d));
  for (;;) { const b = await read(1 << 20); const last = !b || !b.length; g.push(last ? new Uint8Array(0) : b, last); while (q.length) await write(q.shift()); if (last) break; }
}
