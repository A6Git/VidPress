/*
 * Xfiler smart classification — one rule table for desktop, Android (native) and the web demo.
 * A file joins every collection whose conditions all match.
 * AntonInnovaticA Labs
 */
const MB = 1024 * 1024;
export const COLLECTIONS = [
  { id: 'camera', label: 'Camera', icon: 'images', color: '#2a8fb0', path: '/dcim/', cats: ['images', 'videos'] },
  { id: 'screenshots', label: 'Screenshots', icon: 'pc', color: '#3b78c2', path: 'screenshot', cats: ['images', 'videos'] },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'share', color: '#2f9e5b', path: 'whatsapp' },
  { id: 'telegram', label: 'Telegram', icon: 'share', color: '#2a8fc9', path: 'telegram' },
  { id: 'downloads', label: 'Downloads', icon: 'download', color: '#2f6f9f', path: '/downloads?/' },
  { id: 'recordings', label: 'Voice & recordings', icon: 'music', color: '#c2507a', path: 'record|voice|call|/sounds?/', cats: ['music'] },
  { id: 'pdf', label: 'PDFs', icon: 'docs', color: '#c0392b', ext: ['pdf'] },
  { id: 'office', label: 'Office documents', icon: 'docs', color: '#3c7d4f', ext: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'csv', 'rtf'] },
  { id: 'ebooks', label: 'E-books', icon: 'docs', color: '#8a6a4a', ext: ['epub', 'mobi', 'azw', 'azw3', 'fb2'] },
  { id: 'code', label: 'Code & config', icon: 'note', color: '#5a6fa8', ext: ['js', 'ts', 'py', 'java', 'kt', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'sh', 'ps1', 'json', 'yaml', 'yml', 'tf', 'hcl', 'xml', 'sql', 'toml', 'ini'] },
  { id: 'installers', label: 'App installers', icon: 'apps', color: '#b8862a', cats: ['apps'] },
  { id: 'archives', label: 'Archives', icon: 'archives', color: '#8a6a4a', cats: ['archives'] },
  { id: 'encrypted', label: 'Encrypted (.xflr)', icon: 'encrypted', color: '#4b5b6e', cats: ['encrypted'] },
  { id: 'large', label: 'Large files (100 MB+)', icon: 'analyzer', color: '#a8744a', minSize: 100 * MB },
  { id: 'recent', label: 'Changed this week', icon: 'logger', color: '#6d5aa8', newerDays: 7 },
  { id: 'old', label: 'Untouched for a year', icon: 'logger', color: '#6c7a88', olderDays: 365, minSize: 1 * MB },
  { id: 'unknown', label: 'Unknown type', icon: 'file', color: '#96a6b2', cats: ['other'] },
];
const compiled = COLLECTIONS.map((r) => ({ ...r, re: r.path ? new RegExp(r.path) : null, extSet: r.ext ? new Set(r.ext) : null, catSet: r.cats ? new Set(r.cats) : null }));

/** Rules in a plain form for the native (Java) evaluator. */
export const RULES_FOR_NATIVE = COLLECTIONS.map((r) => ({ id: r.id, path: r.path || '', ext: r.ext || [], cats: r.cats || [], minSize: r.minSize || 0, olderDays: r.olderDays || 0, newerDays: r.newerDays || 0 }));

export function matches(rule, f, now = Date.now()) {
  const lp = f.path.toLowerCase().replace(/\\/g, '/');
  if (rule.re && !rule.re.test(lp)) return false;
  if (rule.extSet && !rule.extSet.has(f.ext)) return false;
  if (rule.catSet && !rule.catSet.has(f.cat)) return false;
  if (rule.minSize && f.size < rule.minSize) return false;
  if (rule.olderDays && now - f.mtime < rule.olderDays * 864e5) return false;
  if (rule.newerDays && now - f.mtime > rule.newerDays * 864e5) return false;
  return true;
}
/** Streaming classifier: feed files, then result(). Keeps the newest `keep` items per collection. */
export function classifier(keep = 300) {
  const now = Date.now();
  const acc = Object.fromEntries(COLLECTIONS.map((r) => [r.id, { count: 0, bytes: 0, items: [] }]));
  let files = 0;
  return {
    add(f) {
      files++;
      for (const r of compiled) {
        if (!matches(r, f, now)) continue;
        const a = acc[r.id]; a.count++; a.bytes += f.size;
        a.items.push(f);
        if (a.items.length > keep * 2) { a.items.sort((x, y) => y.mtime - x.mtime); a.items.length = keep; }
      }
    },
    result() { for (const a of Object.values(acc)) { a.items.sort((x, y) => y.mtime - x.mtime); a.items.length = Math.min(a.items.length, keep); } return { files, collections: acc }; },
  };
}

/* ---------- content sniffing: real type from the first bytes ---------- */
const SIGS = [
  ['png', 'PNG image', [0x89, 0x50, 0x4e, 0x47]], ['jpg', 'JPEG image', [0xff, 0xd8, 0xff]], ['gif', 'GIF image', [0x47, 0x49, 0x46, 0x38]],
  ['pdf', 'PDF document', [0x25, 0x50, 0x44, 0x46]], ['xflr', 'Xfiler encrypted file', [0x58, 0x46, 0x4c, 0x52]],
  ['zip', 'ZIP container (zip, apk, docx, xlsx, epub…)', [0x50, 0x4b, 0x03, 0x04]], ['gz', 'GZIP archive', [0x1f, 0x8b]],
  ['7z', '7-Zip archive', [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]], ['rar', 'RAR archive', [0x52, 0x61, 0x72, 0x21]],
  ['mp3', 'MP3 audio', [0x49, 0x44, 0x33]], ['ogg', 'Ogg audio/video', [0x4f, 0x67, 0x67, 0x53]], ['flac', 'FLAC audio', [0x66, 0x4c, 0x61, 0x43]],
  ['mkv', 'Matroska/WebM video', [0x1a, 0x45, 0xdf, 0xa3]], ['exe', 'Windows program (PE)', [0x4d, 0x5a]], ['elf', 'Linux/Android binary (ELF)', [0x7f, 0x45, 0x4c, 0x46]],
  ['sqlite', 'SQLite database', [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65]], ['bmp', 'BMP image', [0x42, 0x4d]],
];
export function sniff(b) {
  if (!b || !b.length) return { ext: '', label: 'Empty file' };
  const at = (o, a) => a.every((x, i) => b[o + i] === x);
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && b.length >= 12) {
    const t = String.fromCharCode(...b.slice(8, 12));
    if (t === 'WEBP') return { ext: 'webp', label: 'WebP image', cat: 'images' };
    if (t === 'WAVE') return { ext: 'wav', label: 'WAV audio', cat: 'music' };
    if (t === 'AVI ') return { ext: 'avi', label: 'AVI video', cat: 'videos' };
  }
  if (b.length >= 12 && at(4, [0x66, 0x74, 0x79, 0x70])) {
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (/heic|heix|mif1/.test(brand)) return { ext: 'heic', label: 'HEIC image', cat: 'images' };
    if (/M4A/.test(brand)) return { ext: 'm4a', label: 'M4A audio', cat: 'music' };
    return { ext: 'mp4', label: `MP4/MOV video (${brand.trim()})`, cat: 'videos' };
  }
  for (const [ext, label, sig] of SIGS) if (at(0, sig)) return { ext, label, cat: { png: 'images', jpg: 'images', gif: 'images', bmp: 'images', pdf: 'docs', xflr: 'encrypted', zip: 'archives', gz: 'archives', '7z': 'archives', rar: 'archives', mp3: 'music', ogg: 'music', flac: 'music', mkv: 'videos', exe: 'apps' }[ext] };
  let text = true; for (let i = 0; i < Math.min(b.length, 512); i++) { const c = b[i]; if (c === 0 || (c < 9) || (c > 13 && c < 32 && c !== 27)) { text = false; break; } }
  return text ? { ext: 'txt', label: 'Plain text', cat: 'docs' } : { ext: '', label: 'Unknown binary data' };
}
