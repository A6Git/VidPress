/*
 * Xfiler — XFLR encrypted container format (v1)
 * AntonInnovaticA Labs · Tirunelveli, Tamil Nadu, India
 *
 * One implementation, used by both the desktop (Node/Electron main) and the
 * Android WebView. Relies only on WebCrypto (globalThis.crypto.subtle) and
 * hash-wasm (Argon2id in WASM).
 *
 * Layout
 *   HEADER_FIXED
 *     magic "XFLR" (4) | version u8 | mode u8 (1=password, 2=raw key)
 *     [mode 1] kdfId u8 (1=argon2id) | memKiB u32 | iterations u32 | parallelism u8 | salt[16]
 *     wrapIv[12] | wrappedDek[48]            (DEK sealed by KEK with AES-256-GCM)
 *     noncePrefix[8] | chunkSize u32 | metaLen u32
 *   META   (metaLen bytes, AES-GCM, nonce = prefix||FFFFFFFF, AAD = H)
 *   CHUNKS repeated: ctLen u32 | ciphertext(+16 tag)
 *          nonce = prefix||u32 index, AAD = H || u32 index || u8 final
 *   H = SHA-256(HEADER_FIXED)
 *
 * Properties: per-file random 256-bit data key; the password never touches
 * data directly (KEK wraps DEK, so password change = rewrap only); every chunk
 * is authenticated and bound to its position and to the header; a "final" flag
 * makes truncation or chunk reordering detectable; the original file name and
 * timestamps are encrypted too.
 */
import { argon2id } from 'hash-wasm';

const subtle = globalThis.crypto.subtle;
const rnd = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const MAGIC = [0x58, 0x46, 0x4c, 0x52]; // XFLR
export const VERSION = 1;
export const DEFAULT_CHUNK = 1024 * 1024;
export const DEFAULT_KDF = { memKiB: 65536, iterations: 3, parallelism: 1 }; // 64 MiB Argon2id
const te = new TextEncoder();
const td = new TextDecoder();

export class XfError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

function concat(...parts) {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
const readU32 = (b, o) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(o);

/** Strength presets (Argon2id). Higher = slower guessing, slower unlock. */
export const KDF_PRESETS = {
  standard: { memKiB: 65536, iterations: 3, parallelism: 1 },   // ~0.3–0.8 s on a PC
  strong: { memKiB: 131072, iterations: 4, parallelism: 1 },    // ~1–2 s
  paranoid: { memKiB: 262144, iterations: 6, parallelism: 1 },  // ~3–6 s, needs 256 MiB free RAM
};
/** Key file → 32-byte digest mixed into the password (2-factor: something you know + something you have). */
export async function keyfileDigest(bytes) { return new Uint8Array(await subtle.digest('SHA-256', bytes)); }

export async function deriveKek(password, salt, kdf = DEFAULT_KDF, keyfile = null) {
  if (!password || password.length < 1) throw new XfError('EPASS', 'Password required');
  let pw = te.encode(password.normalize('NFKC'));
  if (keyfile) pw = concat(pw, new Uint8Array([0]), keyfile);
  const raw = await argon2id({
    password: pw, salt,
    parallelism: kdf.parallelism, iterations: kdf.iterations, memorySize: kdf.memKiB,
    hashLength: 32, outputType: 'binary',
  });
  return importAes(raw);
}
export const importAes = (raw) => subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
export const exportRaw = async (key) => new Uint8Array(await subtle.exportKey('raw', key));
export const randomKeyBytes = () => rnd(32);

async function seal(key, iv, data, aad) {
  return new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, data));
}
async function open(key, iv, data, aad) {
  try {
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, data));
  } catch { throw new XfError('EAUTH', 'Wrong password or file has been tampered with'); }
}
const sha256 = async (b) => new Uint8Array(await subtle.digest('SHA-256', b));
const chunkNonce = (prefix, idx) => concat(prefix, u32(idx));
const chunkAad = (H, idx, final) => concat(H, u32(idx), new Uint8Array([final ? 1 : 0]));

/**
 * Encrypt a stream.
 * @param {object} o
 *  read(n)  -> Promise<Uint8Array> (empty array at EOF)
 *  write(u8)-> Promise<void>
 *  password | key (CryptoKey AES-GCM used as KEK in raw-key mode)
 *  meta     -> plain object (name, mtime, size...)
 *  total    -> bytes expected (for progress), onProgress(done,total)
 */
export async function encryptStream(o) {
  const chunkSize = o.chunkSize || DEFAULT_CHUNK;
  let kek, kdfPart, mode;
  if (o.password != null) {
    mode = o.keyfile ? 3 : 1;
    const kdf = o.kdf || DEFAULT_KDF;
    const salt = rnd(16);
    kek = await deriveKek(o.password, salt, kdf, o.keyfile || null);
    kdfPart = concat(new Uint8Array([1]), u32(kdf.memKiB), u32(kdf.iterations), new Uint8Array([kdf.parallelism]), salt);
  } else if (o.key) { mode = 2; kek = o.key; kdfPart = new Uint8Array(0); }
  else throw new XfError('EARG', 'password or key required');

  const dekRaw = rnd(32);
  const dek = await importAes(dekRaw);
  const wrapIv = rnd(12);
  const prefix = rnd(8);
  const metaPlain = te.encode(JSON.stringify(o.meta || {}));
  const metaLen = metaPlain.length + 16;
  const pre = concat(new Uint8Array([...MAGIC, VERSION, mode]), kdfPart);
  // wrappedDek AAD = pre (binds the KDF params & mode)
  const wrapped = await seal(kek, wrapIv, dekRaw, pre);
  dekRaw.fill(0);
  const fixed = concat(pre, wrapIv, wrapped, prefix, u32(chunkSize), u32(metaLen));
  const H = await sha256(fixed);
  const encMeta = await seal(dek, chunkNonce(prefix, 0xffffffff), metaPlain, H);
  await o.write(fixed);
  await o.write(encMeta);

  let idx = 0, done = 0;
  let cur = await readFull(o.read, chunkSize);
  for (;;) {
    const next = cur.length === chunkSize ? await readFull(o.read, chunkSize) : new Uint8Array(0);
    const final = next.length === 0;
    const ct = await seal(dek, chunkNonce(prefix, idx), cur, chunkAad(H, idx, final));
    await o.write(concat(u32(ct.length), ct));
    done += cur.length;
    o.onProgress && o.onProgress(done, o.total || done);
    idx++;
    if (final) break;
    if (idx >= 0xfffffffe) throw new XfError('ETOOBIG', 'File too large');
    cur = next;
  }
  return { chunks: idx, bytes: done };
}

async function readFull(read, n) {
  const parts = []; let got = 0;
  while (got < n) {
    const b = await read(n - got);
    if (!b || b.length === 0) break;
    parts.push(b); got += b.length;
  }
  return parts.length === 1 ? parts[0] : concat(...parts);
}
async function readExact(read, n, what) {
  const b = await readFull(read, n);
  if (b.length !== n) throw new XfError('ETRUNC', `File is truncated (${what})`);
  return b;
}

/** Parse header only (no password needed) */
export async function readHeader(read) {
  const head = await readExact(read, 6, 'header');
  if (MAGIC.some((m, i) => head[i] !== m)) throw new XfError('EFORMAT', 'Not an Xfiler encrypted file');
  if (head[4] !== VERSION) throw new XfError('EVERSION', `Unsupported version ${head[4]}`);
  const mode = head[5];
  let kdfPart = new Uint8Array(0), kdf = null, salt = null;
  if (mode === 1 || mode === 3) {
    kdfPart = await readExact(read, 1 + 4 + 4 + 1 + 16, 'kdf');
    if (kdfPart[0] !== 1) throw new XfError('EFORMAT', 'Unknown KDF');
    kdf = { memKiB: readU32(kdfPart, 1), iterations: readU32(kdfPart, 5), parallelism: kdfPart[9] };
    if (kdf.memKiB > 1024 * 1024 || kdf.iterations > 64) throw new XfError('EFORMAT', 'KDF parameters out of range');
    salt = kdfPart.slice(10, 26);
  } else if (mode !== 2) throw new XfError('EFORMAT', 'Unknown mode');
  // mode 3 = password + key file
  const rest = await readExact(read, 12 + 48 + 8 + 4 + 4, 'keys');
  const pre = concat(head, kdfPart);
  return {
    mode, kdf, salt, pre,
    wrapIv: rest.slice(0, 12), wrapped: rest.slice(12, 60), prefix: rest.slice(60, 68),
    chunkSize: readU32(rest, 68), metaLen: readU32(rest, 72), fixed: concat(pre, rest),
  };
}

/** Decrypt a stream. Returns meta. Calls onMeta(meta) before writing data. */
export async function decryptStream(o) {
  const h = await readHeader(o.read);
  if (h.chunkSize > 64 * 1024 * 1024 || h.metaLen > 1024 * 1024) throw new XfError('EFORMAT', 'Header out of range');
  if (h.mode === 3 && !o.keyfile) throw new XfError('EKEYFILE', 'This file also needs its key file');
  const kek = h.mode === 2 ? o.key : await deriveKek(o.password, h.salt, h.kdf, h.mode === 3 ? o.keyfile : null);
  if (!kek) throw new XfError('EARG', h.mode === 2 ? 'Vault key required' : 'Password required');
  const dekRaw = await open(kek, h.wrapIv, h.wrapped, h.pre);
  const dek = await importAes(dekRaw); dekRaw.fill(0);
  const H = await sha256(h.fixed);
  const meta = JSON.parse(td.decode(await open(dek, chunkNonce(h.prefix, 0xffffffff), await readExact(o.read, h.metaLen, 'meta'), H)));
  if (o.onMeta) await o.onMeta(meta);
  let idx = 0, done = 0;
  for (;;) {
    const lenB = await readFull(o.read, 4);
    if (lenB.length === 0) throw new XfError('ETRUNC', 'File is truncated (missing final chunk)');
    if (lenB.length < 4) throw new XfError('ETRUNC', 'File is truncated');
    const len = readU32(lenB, 0);
    if (len < 16 || len > h.chunkSize + 16) throw new XfError('EFORMAT', 'Corrupt chunk length');
    const ct = await readExact(o.read, len, 'chunk');
    // a chunk is final iff it authenticates with final=1
    let pt, final = len - 16 < h.chunkSize;
    try { pt = await open(dek, chunkNonce(h.prefix, idx), ct, chunkAad(H, idx, final)); }
    catch (e) {
      if (final) throw e;
      final = true; // full-size last chunk
      pt = await open(dek, chunkNonce(h.prefix, idx), ct, chunkAad(H, idx, true));
    }
    await o.write(pt);
    done += pt.length; idx++;
    o.onProgress && o.onProgress(done, meta.size || done);
    if (final) {
      const extra = await o.read(1);
      if (extra && extra.length) throw new XfError('EFORMAT', 'Trailing data after final chunk');
      break;
    }
  }
  return meta;
}

/* ---------- in-memory helpers (vault index, small blobs) ---------- */
export function memReader(u8) {
  let off = 0;
  return async (n) => { const b = u8.subarray(off, Math.min(off + n, u8.length)); off += b.length; return b; };
}
export function memWriter() {
  const parts = [];
  return { write: async (b) => { parts.push(b.slice()); }, result: () => concat(...parts) };
}
export async function encryptBytes(data, { password, key, meta, kdf, keyfile }) {
  const w = memWriter();
  await encryptStream({ read: memReader(data), write: w.write, password, key, meta, kdf, keyfile });
  return w.result();
}
export async function decryptBytes(blob, { password, key, keyfile }) {
  const w = memWriter();
  const meta = await decryptStream({ read: memReader(blob), write: w.write, password, key, keyfile });
  return { data: w.result(), meta };
}

/* ---------- vault key management ---------- */
/**
 * vault.json holds no secrets in clear: { v, kdf, salt, wrapIv, wrapped } (base64)
 * master key (random 256-bit) is sealed by Argon2id(PIN/password).
 */
const b64 = (u8) => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const VAULT_AAD = te.encode('XFLR-VAULT-v1');

export async function createVault(password, kdf = DEFAULT_KDF) {
  const salt = rnd(16), wrapIv = rnd(12), master = rnd(32);
  const kek = await deriveKek(password, salt, kdf);
  const wrapped = await seal(kek, wrapIv, master, VAULT_AAD);
  const key = await importAes(master); master.fill(0);
  return { record: { v: 1, kdf, salt: b64(salt), wrapIv: b64(wrapIv), wrapped: b64(wrapped) }, key };
}
export async function unlockVault(record, password) {
  const kek = await deriveKek(password, unb64(record.salt), record.kdf);
  let raw;
  try { raw = await open(kek, unb64(record.wrapIv), unb64(record.wrapped), VAULT_AAD); }
  catch { throw new XfError('EAUTH', 'Wrong vault password'); }
  const key = await importAes(raw); raw.fill(0);
  return key;
}
export async function rewrapVault(record, oldPw, newPw) {
  const key = await unlockVault(record, oldPw);
  const master = await exportRaw(key);
  const salt = rnd(16), wrapIv = rnd(12);
  const kek = await deriveKek(newPw, salt, record.kdf);
  const wrapped = await seal(kek, wrapIv, master, VAULT_AAD); master.fill(0);
  return { ...record, salt: b64(salt), wrapIv: b64(wrapIv), wrapped: b64(wrapped) };
}
export { b64, unb64 };
