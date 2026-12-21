// Exercises the Android native fast paths with a JS stand-in for XfilerNative.scan (same output shape as the Java code)
globalThis.localStorage = { getItem: () => null, setItem() {} };
import { createWebCore } from '../src/ui/platform/webcore.js';
import { memoryDriver } from '../src/ui/platform/drivers.js';
import assert from 'node:assert';
const d = memoryDriver();
const all = async (root) => { const out = []; const st = [root]; while (st.length) { const dir = st.pop(); for (const e of await d.readdir(dir)) { const p = dir + '/' + e.name; if (p.startsWith(d.privateDir)) continue; if (e.isDir) st.push(p); out.push({ ...e, path: p }); } } return out; };
d.scan = async (o) => {
  const ents = (await all(o.root)).filter((e) => o.showHidden || !e.path.split('/').some((x) => x.startsWith('.')));
  const files = ents.filter((e) => !e.isDir); const cat = (n) => o.extMap[n.split('.').pop().toLowerCase()] || 'other';
  const byCat = {}; for (const f of files) { const c = cat(f.name); byCat[c] ??= { count: 0, bytes: 0 }; byCat[c].count++; byCat[c].bytes += f.size; }
  const bySize = {}; files.filter((f) => f.size >= 1024).forEach((f) => (bySize[f.size] ??= []).push(f.path));
  return { files: files.length, dirs: ents.length - files.length, bytes: files.reduce((a, f) => a + f.size, 0), byCat,
    items: o.mode === 'search' ? ents.filter((e) => e.name.toLowerCase().includes(o.query.toLowerCase())) : o.mode === 'category' ? files.filter((f) => cat(f.name) === o.cat) : [],
    largest: [...files].sort((a, b) => b.size - a.size).slice(0, 100), folders: [], groups: Object.entries(bySize).filter(([, l]) => l.length > 1).map(([s, paths]) => ({ size: +s, paths })),
    cleaner: { temp: [], logs: files.filter((f) => /\.log$/.test(f.name)), empty: [], oldDownloads: [], thumbs: [] } };
};
d.hashNative = async (p) => { const st = await d.stat(p); const b = await d.read(p, 0, st.size); return Buffer.from(await crypto.subtle.digest('SHA-256', b)).toString('hex'); };
const c = createWebCore(d, { kdf: { memKiB: 8192, iterations: 2, parallelism: 1 } }); await c.info();
const counts = await c.categoryCounts(); assert(counts.images >= 8, 'images counted');
const imgs = await c.category('images'); assert.equal(imgs.length, counts.images);
assert((await c.search(d.homeDir, 'notes')).length === 1);
const an = await c.analyze(d.homeDir); assert(an.byCat.images > 0 && an.largest.length > 0);
assert((await c.duplicates(d.homeDir)).length >= 1);
assert((await c.cleanerScan()).logs.length >= 1);
await c.remove([imgs[0].path]); const after = await c.categoryCounts(); assert.equal(after.images, counts.images - 1, 'cache invalidated after delete');
console.log('NATIVE PATH TESTS PASS', counts);
