/* Xfiler shared helpers — AntonInnovaticA Labs */
export const CATS = {
  images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'heic', 'heif', 'avif', 'ico', 'tif', 'tiff'],
  videos: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', '3gp', 'wmv', 'flv', 'ts'],
  music: ['mp3', 'aac', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'wma', 'amr', 'mid'],
  docs: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'rtf', 'odt', 'csv', 'json', 'xml', 'html', 'htm', 'epub', 'log', 'ini', 'yaml', 'yml'],
  apps: ['apk', 'xapk', 'apks', 'exe', 'msi', 'appx', 'msix', 'dmg', 'deb', 'rpm', 'appimage'],
  archives: ['zip', '7z', 'rar', 'gz', 'tgz', 'tar', 'xz', 'bz2'],
  encrypted: ['xflr'],
};
const EXT2CAT = {};
for (const [c, list] of Object.entries(CATS)) for (const e of list) EXT2CAT[e] = c;
export const extOf = (name) => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
export const catOf = (name) => EXT2CAT[extOf(name)] || 'other';
export const TEXT_EXT = new Set(['txt', 'md', 'log', 'json', 'xml', 'csv', 'ini', 'yaml', 'yml', 'js', 'ts', 'py', 'java', 'kt', 'c', 'cpp', 'h', 'cs', 'go', 'rs', 'sh', 'bat', 'ps1', 'html', 'htm', 'css', 'tf', 'hcl', 'conf', 'properties', 'sql', 'env', 'gitignore', 'toml']);
export const isText = (name) => TEXT_EXT.has(extOf(name));
export function fmtSize(n) {
  if (n == null || isNaN(n)) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v < 10 && i ? v.toFixed(2) : v < 100 && i ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}
export function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
/** "name.ext" -> "name (2).ext" until exists() is false */
export async function uniqueName(dirJoin, name, exists) {
  if (!(await exists(dirJoin(name)))) return name;
  const i = name.lastIndexOf('.');
  const base = i > 0 ? name.slice(0, i) : name, ext = i > 0 ? name.slice(i) : '';
  for (let n = 1; n < 10000; n++) { const c = `${base} (${n})${ext}`; if (!(await exists(dirJoin(c)))) return c; }
  throw new Error('Too many name conflicts');
}
export const COMPANY = 'AntonInnovaticA Labs';
export const COMPANY_PLACE = 'Tirunelveli, Tamil Nadu, India';
