/*
 * Xfiler — shared UI (desktop + Android + browser demo)
 * AntonInnovaticA Labs · Tirunelveli, Tamil Nadu, India
 */
import { initPlatform } from './platform/index.js';
import { icon } from './icons.js';
import { $, $$, h, esc, toast, errToast, modal, confirmBox, promptBox, passwordBox, ctxMenu, runJob, onProgress } from './lib.js';
import { fmtSize, fmtDate, catOf, extOf, isText, COMPANY, COMPANY_PLACE } from '../core/util.js';
import { openViewer } from './viewer.js';
import * as pages from './pages.js';
import { COLLECTIONS } from '../core/classify.js';
const COLL_LABEL = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c.label]));

export const S = {
  P: null, info: null, settings: null, counts: {},
  tabs: [], active: 0, sel: new Set(), clip: null, items: [], favorites: [], lastClick: null,
};
const CAT_META = {
  images: { label: 'Images', color: 'var(--c-images)', icon: 'images' },
  videos: { label: 'Videos', color: 'var(--c-videos)', icon: 'videos' },
  music: { label: 'Music', color: 'var(--c-music)', icon: 'music' },
  docs: { label: 'Documents', color: 'var(--c-docs)', icon: 'docs' },
  apps: { label: 'Apps & installers', color: 'var(--c-apps)', icon: 'apps' },
  archives: { label: 'Archives', color: 'var(--c-archives)', icon: 'archives' },
  encrypted: { label: 'Encrypted', color: 'var(--c-encrypted)', icon: 'encrypted' },
  other: { label: 'Other', color: 'var(--c-other)', icon: 'file' },
  folder: { label: 'Folder', color: 'var(--c-folder)', icon: 'folder' },
};
export { CAT_META };
const tab = () => S.tabs[S.active];
const call = (m, ...a) => S.P.call(m, ...a);
const sep = () => S.info?.sep || '/';
const joinP = (d, n) => (d.endsWith(sep()) ? d + n : d + sep() + n);
const baseName = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const parentOf = (p) => { const s = sep(); const t = p.replace(/[\\/]+$/, ''); const i = t.lastIndexOf(s); if (i < 0) return null; const r = t.slice(0, i); return r === '' ? s : /^[A-Za-z]:$/.test(r) ? r + s : r; };

/* ---------------- boot ---------------- */
function installGuards() {
  // Errors show on screen and are kept for Settings → Diagnostics, instead of a silent blank screen
  const log = (m) => { try { const l = JSON.parse(localStorage.getItem('xf.errors') || '[]'); l.unshift({ t: Date.now(), m: String(m).slice(0, 500) }); localStorage.setItem('xf.errors', JSON.stringify(l.slice(0, 30))); } catch {} };
  addEventListener('error', (e) => { log(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); toast('Something went wrong: ' + e.message, true); });
  addEventListener('unhandledrejection', (e) => { const m = e.reason?.message || String(e.reason); if (/Cancelled/.test(m)) return; log(m); toast(m, true); });
  if (isTouch) {
    document.documentElement.classList.add('touch'); document.body.classList.add('touch');
    document.addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
  }
}
async function boot() {
  installGuards();
  S.P = await initPlatform();
  S.P.on('progress', onProgress);
  S.P.on('logger', (it) => { S.counts.logger = (S.counts.logger || 0) + 1; if (S.settings?.loggerNotify) toast(`New file: ${it.name}`); });
  S.P.on('vault', () => { toast('Vault locked'); if (tab()?.page === 'vault') render(); });
  S.needPerm = !!S.P.needsPermission;
  S.info = await call('info');
  S.settings = await call('getSettings');
  try { S.favorites = JSON.parse(localStorage.getItem('xf.fav') || 'null') || S.info.known.slice(0, 4).map((k) => k.path); } catch { S.favorites = []; }
  try { const saved = JSON.parse(localStorage.getItem('xf.tabs') || 'null'); if (saved && saved.length && !S.settings.cleanHistoryOnExit) S.tabs = saved.map((t) => ({ ...t, back: [], fwd: [] })); } catch {}
  if (!S.tabs.length) S.tabs = [newTab({ page: 'home' })];
  S.active = Math.min(S.active, S.tabs.length - 1);
  applyTheme();
  buildShell();
  if (S.settings.appLock && S.settings.lockHash) await lockScreen();
  render();
  setTimeout(refreshCounts, 1200);
  bindKeys(); bindRipple(); bindSwipe();
  S.P.onBack?.(androidBack);
  S.P.onResume?.(async () => { if (S.needPerm) { try { const r = await S.P.driver.native.hasAllFilesAccess(); if (r.granted) { S.needPerm = false; S.info = await call('info'); S.classified = null; render(); refreshCounts(); } } catch {} } });
  if (S.P.kind === 'desktop') { const f = await call('launchFile').catch(() => null); if (f) { openDir(parentOf(f)); decryptPaths([f]); } }
}
function androidBack() {
  const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  if ($('.ctx')) return $$('.ctx').forEach((c) => c.remove());
  if ($('.modal-wrap') || $('.viewer')) return esc();
  if ($('.rail.open')) return closeRail();
  if (S.sel.size) { S.sel.clear(); return paintSel(); }
  const t = tab();
  if (t.back.length || (t.loc.dir && parentOf(t.loc.dir) && parentOf(t.loc.dir) !== t.loc.dir && t.loc.dir !== S.info.home)) return goBack();
  if (t.loc.page !== 'home') return go({ page: 'home' }, { replace: true });
  if (S.tabs.length > 1) { S.tabs.splice(S.active, 1); S.active = Math.max(0, S.active - 1); saveTabs(); return render(); }
  S.P.minimize();
}
function newTab(loc) { return { loc, back: [], fwd: [] }; }
function saveTabs() { try { localStorage.setItem('xf.tabs', JSON.stringify(S.tabs.map((t) => ({ loc: t.loc })))); } catch {} }
export function applyTheme() { document.documentElement.dataset.theme = S.settings.theme || 'ocean'; }
async function refreshCounts() { S.classified = null; try { S.counts = await call('categoryCounts'); renderRail(); if (tab().loc.page === 'home') renderHome(); } catch {} }

/* ---------------- navigation (fluid view transitions) ---------------- */
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function transition(dir, update) {
  document.documentElement.dataset.nav = dir;
  if (!document.startViewTransition || reduceMotion.matches) { update(); return; }
  // let fast screens finish inside the transition; slow scans continue after it
  document.startViewTransition(() => Promise.race([update(), new Promise((r) => setTimeout(r, 160))])).finished.catch(() => {});
}
let animateItems = false;
export function go(loc, { newTabFlag = false, replace = false } = {}) {
  S.sel.clear();
  if (newTabFlag) { S.tabs.push(newTab(loc)); S.active = S.tabs.length - 1; }
  else { const t = tab(); if (!replace) { t.back.push(t.loc); t.fwd = []; } t.loc = loc; }
  closeRail(); saveTabs(); animateItems = true; transition('fwd', render);
}
export const openDir = (path, opts) => go({ dir: path }, opts);
function goBack() { const t = tab(); if (!t.back.length) { if (t.loc.dir) { const p = parentOf(t.loc.dir); if (p && p !== t.loc.dir) return go({ dir: p }, { replace: true }); } return; } t.fwd.push(t.loc); t.loc = t.back.pop(); S.sel.clear(); saveTabs(); animateItems = true; transition('back', render); }
function goFwd() { const t = tab(); if (!t.fwd.length) return; t.back.push(t.loc); t.loc = t.fwd.pop(); S.sel.clear(); saveTabs(); animateItems = true; transition('fwd', render); }
function goUp() { const d = tab().loc.dir; if (!d) return; const p = parentOf(d); if (p && p !== d) openDir(p); }
const locTitle = (l) => l.collection ? (COLL_LABEL[l.collection] || 'Collection') : l.page ? ({ collections: 'Smart collections', home: 'Home', analyzer: 'Space analyzer', cleaner: 'Cleaner', vault: 'Vault', recycle: 'Recycle bin', network: 'Network', logger: 'Logger', settings: 'Settings', about: 'About', help: 'User manual', editor: 'Note editor', archive: 'Archive', duplicates: 'Duplicates' }[l.page] || l.page) : l.cat ? CAT_META[l.cat]?.label : l.search ? `“${l.search}”` : (baseName(l.dir) || l.dir);

/* ---------------- shell ---------------- */
function buildShell() {
  document.body.innerHTML = '';
  document.body.append(h(`<div class="app">
    <nav class="rail" aria-label="Places"></nav>
    <header class="topbar">
      <button class="ibtn menu-btn" aria-label="Open menu">${icon('menu')}</button>
      <div class="tabs" role="tablist"></div>
      <button class="ibtn" data-a="search" aria-label="Search">${icon('search')}</button>
      <button class="ibtn" data-a="more" aria-label="More">${icon('more')}</button>
    </header>
    <main class="main"><div class="view" tabindex="-1"></div></main>
    <nav class="bnav" aria-label="Main">
      <button data-b='{"page":"home"}'>${icon('home')}<span>Home</span></button>
      <button data-b='{"files":1}'>${icon('folder')}<span>Files</span></button>
      <button data-b='{"page":"collections"}'>${icon('crystal')}<span>Sorted</span></button>
      <button data-b='{"page":"vault"}'>${icon('vault')}<span>Vault</span></button>
      <button data-b='{"tools":1}'>${icon('menu')}<span>More</span></button>
    </nav>
    <button class="fab" aria-label="New folder or file">${icon('plus')}</button>
    <div class="scrim"></div></div>`));
  $$('.bnav [data-b]').forEach((b) => { b.onclick = () => { const v = JSON.parse(b.dataset.b); if (v.tools) { $('.rail').classList.add('open'); $('.scrim').classList.add('on'); return; } if (v.files) return go({ dir: S.info.home }); go(v); }; });
  $('.fab').onclick = (e) => browserAction('new', { currentTarget: { getBoundingClientRect: () => ({ left: innerWidth - 150, bottom: innerHeight - 240 }) } });
  $('.menu-btn').onclick = () => { $('.rail').classList.add('open'); $('.scrim').classList.add('on'); };
  $('.scrim').onclick = closeRail;
  $('[data-a=search]').onclick = searchPrompt;
  $('[data-a=more]').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); topMenu(r.right - 230, r.bottom + 4); };
}
function closeRail() { $('.rail')?.classList.remove('open'); $('.scrim')?.classList.remove('on'); }

function renderRail() {
  const rail = $('.rail'); if (!rail) return;
  const l = tab().loc; const c = S.counts || {};
  const a = (key, label, ic, on, badge = '') => `<a href="#" data-go='${esc(JSON.stringify(key))}' class="${on ? 'on' : ''}">${icon(ic)}<span>${esc(label)}</span>${badge !== '' && badge != null ? `<span class="badge">${badge}</span>` : ''}</a>`;
  const sw = (k, label) => `<label class="row"><span>${esc(label)}</span><span class="sw"><input type="checkbox" data-set="${k}" ${S.settings[k] ? 'checked' : ''}><i></i></span></label>`;
  rail.innerHTML = `<div class="brand"><img src="icon.png" alt=""><b>Xfiler</b></div>
    ${a({ page: 'home' }, 'Home', 'home', l.page === 'home')}
    <h4>Places</h4>
    ${S.info.drives.map((d) => a({ dir: d.path }, d.name, 'pc', l.dir === d.path)).join('')}
    ${S.favorites.map((f) => a({ dir: f }, baseName(f), 'star', l.dir === f)).join('')}
    <h4>Library</h4>
    ${a({ page: 'collections' }, 'Smart collections', 'crystal', l.page === 'collections' || !!l.collection)}
    ${['images', 'videos', 'music', 'docs', 'apps', 'archives'].map((k) => a({ cat: k }, CAT_META[k].label, CAT_META[k].icon, l.cat === k, c[k] ?? '')).join('')}
    <h4>Protect</h4>
    ${a({ page: 'vault' }, 'Vault (hidden files)', 'vault', l.page === 'vault')}
    ${a({ cat: 'encrypted' }, 'Encrypted files', 'encrypted', l.cat === 'encrypted', c.encrypted ?? '')}
    ${a({ page: 'recycle' }, 'Recycle bin', 'trash', l.page === 'recycle', c.recycle || '')}
    <h4>Tools</h4>
    ${a({ page: 'analyzer' }, 'Space analyzer', 'analyzer', l.page === 'analyzer')}
    ${a({ page: 'cleaner' }, 'Cleaner', 'cleaner', l.page === 'cleaner')}
    ${a({ page: 'duplicates' }, 'Duplicate finder', 'dup', l.page === 'duplicates')}
    ${a({ page: 'logger' }, 'New files logger', 'logger', l.page === 'logger', c.logger || '')}
    ${a({ page: 'network' }, S.P.kind === 'desktop' ? 'View on PC / LAN share' : 'Connect to PC', 'network', l.page === 'network')}
    ${a({ page: 'editor' }, 'Note editor', 'note', l.page === 'editor')}
    <h4>Quick switches</h4>
    ${sw('recycleBin', 'Recycle bin')}${sw('showHidden', 'Show hidden files')}${sw('thumbnails', 'Thumbnails')}
    ${a({ page: 'settings' }, 'Settings', 'settings', l.page === 'settings')}
    ${a({ page: 'help' }, 'User manual', 'help', l.page === 'help')}
    <div class="foot">Xfiler ${XF_VERSION} · ${S.P.kind}<br>${COMPANY}<br>${COMPANY_PLACE}</div>`;
  $$('[data-go]', rail).forEach((el) => { el.onclick = (e) => { e.preventDefault(); go(JSON.parse(el.dataset.go), { newTabFlag: e.ctrlKey || e.metaKey }); }; });
  $$('[data-set]', rail).forEach((el) => { el.onchange = async () => { S.settings = await call('setSettings', { [el.dataset.set]: el.checked }); if (tab().loc.dir || tab().loc.cat) render(); }; });
}
function renderTabs() {
  const host = $('.tabs');
  host.innerHTML = S.tabs.map((t, i) => `<button class="tab ${i === S.active ? 'on' : ''}" role="tab" aria-selected="${i === S.active}" data-i="${i}">${icon(t.loc.dir ? 'folder' : t.loc.cat ? CAT_META[t.loc.cat]?.icon || 'file' : ({ home: 'home', analyzer: 'analyzer', cleaner: 'cleaner', vault: 'vault', recycle: 'trash', network: 'network', logger: 'logger', settings: 'settings', about: 'info', help: 'help', editor: 'note', archive: 'archives', duplicates: 'dup' })[t.loc.page] || (t.loc.search ? 'search' : 'tabs'), '')}<span>${esc(locTitle(t.loc))}</span>${S.tabs.length > 1 ? `<span class="x" data-x="${i}" aria-label="Close tab">${icon('close')}</span>` : ''}</button>`).join('') + `<button class="tab add" aria-label="New tab">${icon('plus')}</button>`;
  $$('.tab[data-i]', host).forEach((b) => { b.onclick = (e) => { if (e.target.closest('[data-x]')) return; S.active = +b.dataset.i; S.sel.clear(); render(); }; b.querySelector('.ic').style.cssText = 'width:16px;height:16px'; });
  $$('[data-x]', host).forEach((x) => { x.onclick = () => { const i = +x.dataset.x; S.tabs.splice(i, 1); if (S.active >= S.tabs.length) S.active = S.tabs.length - 1; saveTabs(); render(); }; });
  $('.tab.add', host).onclick = () => go({ page: 'home' }, { newTabFlag: true });
  $('.tab.on', host)?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
export async function render() {
  renderTabs(); renderRail();
  const l = tab().loc; const view = $('.view');
  S.P.setSecure?.(l.page === 'vault');
  const key = l.page === 'home' ? 'home' : l.page === 'collections' || l.collection ? 'collections' : l.page === 'vault' ? 'vault' : l.dir ? 'files' : '';
  $$('.bnav [data-b]').forEach((b) => b.classList.toggle('on', (b.dataset.b.includes('"home"') && key === 'home') || (b.dataset.b.includes('files') && key === 'files') || (b.dataset.b.includes('collections') && key === 'collections') || (b.dataset.b.includes('vault') && key === 'vault')));
  document.body.classList.toggle('in-dir', !!l.dir);
  let dots = $('.tabdots'); if (!dots) { dots = h('<div class="tabdots" aria-hidden="true"></div>'); $('.main').append(dots); }
  dots.innerHTML = S.tabs.length > 1 ? S.tabs.map((_, i) => `<i class="${i === S.active ? 'on' : ''}"></i>`).join('') : '';
  $$('.selbar,.pastebar').forEach((e) => e.remove());
  view.scrollTop = 0;
  try {
    if (S.needPerm && !l.page) return permissionGate(view);
    if (l.page === 'home') return renderHome();
    if (l.page) return pages.render(l, view, api);
    if (l.dir || l.cat || l.search || l.collection) return renderBrowser();
  } catch (e) { errToast(e); }
}

function permissionGate(view) {
  view.innerHTML = `<div class="page"><div class="vault-gate"><div class="seal">${icon('shield')}</div><h2>Allow Xfiler to manage your files</h2>
    <p class="lead" style="margin:6px auto 18px">Android only lets file managers see your folders after you switch on <b>All files access</b>. Tap the button, turn on the switch for Xfiler, then come back.</p>
    <p><button class="btn brass" id="grant">${icon('shield')}Open the permission screen</button></p><p class="lead" style="font-size:13px">Xfiler works offline and never uploads your files.</p></div></div>`;
  $('#grant', view).onclick = () => S.P.requestAllFiles();
}
/* ---------------- home ---------------- */
async function renderHome() {
  const view = $('.view'); const c = S.counts || {}; const d0 = S.info.drives[0] || {};
  const used = d0.total ? d0.total - d0.free : 0;
  const tile = (go, label, ic, color, count) => `<button class="tile" data-go='${esc(JSON.stringify(go))}'><span class="glyph" style="background:${color}">${icon(ic)}</span><span class="name">${esc(label)}</span>${count ? `<span class="count">${count > 999 ? '999+' : count}</span>` : ''}</button>`;
  view.innerHTML = `<div class="home">
    ${S.needPerm ? `<div class="perm">${icon('shield')}<span style="flex:1">Xfiler needs “All files access” to manage your phone storage.</span><button class="btn" id="grant">Allow access</button></div>` : ''}
    ${S.P.kind === 'demo' ? '<div class="demo-note">You are using the in-browser demo with sample files. Nothing leaves this tab. Install the Windows or Android app to manage real files.</div>' : ''}
    <section class="chest" aria-label="Storage">
      <div class="top"><div><div class="free">${d0.free != null ? fmtSize(d0.free).replace(' ', '<small>') + ' free</small>' : '—'}</div>
      <div class="sub">${esc(d0.name || 'Storage')} · ${fmtSize(used)} used of ${fmtSize(d0.total)}</div></div>
      <div class="actions"><button class="btn brass" data-go='{"page":"analyzer"}'>${icon('analyzer')}Analyze</button><button class="btn ghost" data-go='{"page":"cleaner"}'>${icon('cleaner')}Clean</button></div></div>
      <div class="band" id="band" aria-hidden="true"><i style="width:${d0.total ? (used / d0.total) * 100 : 0}%;background:#5d7894"></i></div>
      <div class="legend" id="legend"><span>Scan with Analyze to see what fills your storage.</span></div>
      ${S.info.drives.length > 1 ? `<div class="drives">${S.info.drives.map((d) => `<button class="drive" data-go='${esc(JSON.stringify({ dir: d.path }))}'><b>${esc(d.name)}</b> ${fmtSize(d.free)} free</button>`).join('')}</div>` : ''}
    </section>
    <div class="group"><h3>Library</h3><div class="tiles">
      ${tile({ page: 'collections' }, 'Smart collections', 'crystal', 'linear-gradient(135deg,#1b6e8a,#7a4fc4)')}
      ${['images', 'videos', 'music', 'docs', 'apps', 'archives'].map((k) => tile({ cat: k }, CAT_META[k].label, CAT_META[k].icon, CAT_META[k].color, c[k])).join('')}
      ${tile({ dir: S.settings.downloadPath }, 'Downloads', 'download', '#2f6f9f')}
    </div></div>
    <div class="group"><h3>Protect</h3><div class="tiles">
      ${tile({ page: 'vault' }, 'Vault', 'vault', 'linear-gradient(135deg,#1d3a5f,#102037)')}
      ${tile({ cat: 'encrypted' }, 'Encrypted files', 'encrypted', 'var(--c-encrypted)', c.encrypted)}
      ${tile({ page: 'recycle' }, 'Recycle bin', 'trash', '#6c7a88', c.recycle)}
    </div></div>
    <div class="group"><h3>Tools</h3><div class="tiles">
      ${tile({ page: 'cleaner' }, 'Cleaner', 'cleaner', '#a8744a')}
      ${tile({ page: 'duplicates' }, 'Duplicates', 'dup', '#5a6fa8')}
      ${tile({ page: 'logger' }, 'Logger', 'logger', '#6d5aa8', c.logger)}
      ${tile({ page: 'network' }, S.P.kind === 'desktop' ? 'View on PC' : 'Connect to PC', 'pc', '#3a8a7a')}
      ${tile({ page: 'editor' }, 'Note editor', 'note', '#2a7fb0')}
      ${tile({ dir: S.info.home }, 'All files', 'folder', 'var(--brass)')}
    </div></div>
  </div>`;
  $$('[data-go]', view).forEach((el) => { el.onclick = (e) => go(JSON.parse(el.dataset.go), { newTabFlag: e.ctrlKey || e.metaKey }); });
  const g = $('#grant', view); if (g) g.onclick = () => S.P.requestAllFiles();
  if (S.lastAnalysis && d0.total) drawBand(S.lastAnalysis, d0);
}
export function drawBand(an, d0) {
  const band = $('#band'), leg = $('#legend'); if (!band) return;
  const order = ['images', 'videos', 'music', 'docs', 'apps', 'archives', 'encrypted', 'other'];
  const total = d0.total; const used = total - d0.free; let known = 0;
  band.innerHTML = order.map((k) => { const v = an.byCat[k] || 0; known += v; return v ? `<i title="${CAT_META[k].label}: ${fmtSize(v)}" style="width:${(v / total) * 100}%;background:${CAT_META[k].color}"></i>` : ''; }).join('') + `<i title="System & apps: ${fmtSize(Math.max(0, used - known))}" style="width:${(Math.max(0, used - known) / total) * 100}%;background:#5d7894"></i>`;
  leg.innerHTML = order.filter((k) => an.byCat[k]).map((k) => `<span><b style="background:${CAT_META[k].color}"></b>${CAT_META[k].label} ${fmtSize(an.byCat[k])}</span>`).join('') + `<span><b style="background:#5d7894"></b>System & apps ${fmtSize(Math.max(0, used - known))}</span>`;
}

/* ---------------- browser ---------------- */
const CHUNK = 60;
let thumbIO = null;
function itemHtml(it, i, showParent) {
  return `<div class="item ${it.hidden ? 'hiddenf' : ''} ${S.clip?.mode === 'cut' && S.clip.paths.includes(it.path) ? 'cut' : ''}" role="option" tabindex="0" data-i="${i}" style="--i:${Math.min(i, 24)}" title="${esc(it.name)}"><span class="tick">${icon('check')}</span><div class="thumb">${thumbHtml(it)}</div><div><div class="nm">${esc(it.name)}</div>${showParent ? `<div class="sub">${esc(parentOf(it.path) || '')}</div>` : ''}</div><div class="meta">${it.isDir ? '' : fmtSize(it.size) + '<br>'}${fmtDate(it.mtime)}</div></div>`;
}
function bindThumbs(root, from = 0) {
  const view = $('.view');
  if (S.P.lazyThumbs) {
    thumbIO = thumbIO || new IntersectionObserver((ents) => { for (const en of ents) { if (!en.isIntersecting) continue; const img = en.target; thumbIO.unobserve(img);
      S.P.thumb(img.dataset.th).then((u) => { if (u) { img.src = u; img.style.opacity = 1; } else img.onerror(); }).catch(() => img.onerror && img.onerror()); } }, { root: view, rootMargin: '400px' });
    $$('img[data-th]:not([data-b])', root).forEach((img) => { img.dataset.b = 1; thumbIO.observe(img); });
  }
  $$('.thumb img:not([data-e])', root).forEach((img) => { img.dataset.e = 1; img.onerror = () => { const it = S.items[+img.closest('.item').dataset.i]; if (it) img.replaceWith(h(fileIcon(it))); }; });
}
function sortItems(items) {
  const { sortBy, sortDir } = S.settings; const m = sortDir === 'desc' ? -1 : 1;
  return items.sort((a, b) => (b.isDir - a.isDir) || m * (sortBy === 'size' ? a.size - b.size : sortBy === 'date' ? a.mtime - b.mtime : sortBy === 'type' ? (extOf(a.name).localeCompare(extOf(b.name)) || a.name.localeCompare(b.name, undefined, { numeric: true })) : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
}
const iconCache = new Map();
function fileIcon(it) {
  const ck = it.isDir ? 'd:' + (S.settings.showFolderIcons ? it.name.toLowerCase() : '') : 'f:' + extOf(it.name) + ':' + it.cat;
  if (iconCache.has(ck)) return iconCache.get(ck);
  const out = fileIconRaw(it); iconCache.set(ck, out); return out;
}
function fileIconRaw(it) {
  const meta = CAT_META[it.cat] || CAT_META.other;
  if (it.isDir) return `<svg class="fico" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 12a3 3 0 0 1 3-3h11l4 4h19a3 3 0 0 1 3 3v21a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#d4a23a"/><path d="M4 18h40v19a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#e6b84f"/>${S.settings.showFolderIcons && /^(dcim|camera|pictures|download|downloads|music|movies|videos|documents|desktop)$/i.test(it.name) ? `<g transform="translate(15 20) scale(.75)" fill="none" stroke="#7a5510" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${({ dcim: 'M4 7h4l2-2h4l2 2h4v12H4zM12 10a3 3 0 1 0 0 6a3 3 0 0 0 0-6z', camera: 'M4 7h4l2-2h4l2 2h4v12H4zM12 10a3 3 0 1 0 0 6a3 3 0 0 0 0-6z', pictures: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', download: 'M12 4v11M7 10l5 5 5-5M5 20h14', downloads: 'M12 4v11M7 10l5 5 5-5M5 20h14', music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0z', movies: 'M4 6h12v12H4zM16 10l4-2.5v9L16 14', videos: 'M4 6h12v12H4zM16 10l4-2.5v9L16 14', documents: 'M7 3h7l5 5v12H6V3zM9 12h7M9 16h5', desktop: 'M3 4h18v12H3zM8 20h8' })[it.name.toLowerCase()]}"/></g>` : ''}</svg>`;
  const ext = extOf(it.name).slice(0, 4).toUpperCase();
  return `<svg class="fico" viewBox="0 0 48 48" aria-hidden="true"><path d="M12 4h17l11 11v27a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="var(--surface-2)" stroke="var(--line)" stroke-width="1.5"/><path d="M29 4v9a2 2 0 0 0 2 2h9" fill="none" stroke="var(--line)" stroke-width="1.5"/><rect x="6" y="26" width="${Math.max(20, ext.length * 7 + 8)}" height="12" rx="3" fill="${meta.color}"/><text x="${6 + Math.max(20, ext.length * 7 + 8) / 2}" y="35" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" font-family="Anek,sans-serif">${esc(ext || '?')}</text></svg>`;
}
function thumbHtml(it) {
  if (S.P.lazyThumbs && !it.isDir && S.settings.thumbnails && (it.cat === 'images' || it.cat === 'videos')) return `<img alt="" data-th="${esc(it.path)}" style="opacity:0">`;
  if (!it.isDir && S.settings.thumbnails && it.cat === 'images' && it.size < 60 * 1024 * 1024) return `<img loading="lazy" decoding="async" alt="" src="${esc(S.P.fileUrl(it.path))}">`;
  return fileIcon(it);
}
async function renderBrowser() {
  S.sel.clear();
  const view = $('.view'); const l = tab().loc;
  let title, items, dir = l.dir;
  view.innerHTML = '<div class="empty">Loading…</div>';
  try {
    if (l.dir) { const r = await call('list', l.dir); items = r.items; }
    else if (l.collection) { if (!S.classified) S.classified = await runJob(S.P, 'Classifying files', (id) => call('classify', S.info.home, id)); items = (S.classified?.collections[l.collection]?.items || []).map((f) => ({ ...f, cat: f.cat || catOf(f.name) })); title = COLL_LABEL[l.collection]; }
    else if (l.cat) { items = (await runJob(S.P, `Collecting ${CAT_META[l.cat].label.toLowerCase()}`, (id) => call('category', l.cat, id))) || []; title = CAT_META[l.cat].label; }
    else { items = (await runJob(S.P, `Searching for “${l.search}”`, (id) => call('search', l.root, l.search, id))) || []; title = `Results for “${l.search}”`; }
  } catch (e) {
    view.innerHTML = `<div class="empty">${icon('folder')}<p>${esc(e.message?.replace(/^.*Error: /, '') || 'Cannot open this folder')}</p><button class="btn quiet" id="up">Go back</button></div>`;
    $('#up', view).onclick = goBack; return;
  }
  if (tab().loc !== l) return;
  S.items = sortItems(items);
  const v = S.settings.viewMode;
  let crumbs = '';
  if (dir) {
    const s = sep(); const parts = dir.split(/[\\/]/).filter(Boolean); let acc = dir.startsWith('/') ? '' : '';
    const segs = parts.map((p, i) => { acc = i === 0 ? (dir.startsWith('/') ? '/' + p : p + (s === '\\' ? '\\' : '')) : joinP(acc, p); return { name: p, path: acc }; });
    if (dir.startsWith('/')) segs.unshift({ name: '/', path: '/' });
    if (S.P.kind !== 'desktop' && (dir === S.info.home || dir.startsWith(S.info.home + '/'))) { // Android: start at "Internal storage"
      const depth = S.info.home.split('/').filter(Boolean).length; segs.splice(0, depth + 1, { name: 'Internal storage', path: S.info.home });
    }
    crumbs = segs.map((sg, i) => `${i ? `<span class="sep">${icon('fwd')}</span>` : ''}<button data-p="${esc(sg.path)}">${esc(sg.name === '/' ? 'Root' : sg.name)}</button>`).join('');
  } else crumbs = `<button>${esc(title)} · ${S.items.length.toLocaleString()} items</button>`;
  view.innerHTML = `<div class="crumbs"><button class="ibtn sm" data-a="back" aria-label="Back">${icon('back')}</button>${dir ? `<button class="ibtn sm" data-a="up" aria-label="Up one folder">${icon('up')}</button>` : ''}${crumbs}<span class="spacer"></span>
    <div class="toolbar">${dir ? `<button class="ibtn sm" data-a="new" aria-label="New">${icon('plus')}</button>` : ''}<button class="ibtn sm" data-a="sort" aria-label="Sort">${icon('sort')}</button><button class="ibtn sm" data-a="view" aria-label="Toggle view">${icon(v === 'grid' ? 'list' : 'grid')}</button><button class="ibtn sm" data-a="refresh" aria-label="Refresh">${icon('refresh')}</button></div></div>
    ${S.items.length ? `<div class="files ${v}" role="listbox" aria-multiselectable="true">${S.items.slice(0, CHUNK).map((it, i) => itemHtml(it, i, !dir)).join('')}</div>${S.items.length > CHUNK ? '<div class="more-sentinel" aria-hidden="true"></div>' : ''}`
      : `<div class="empty">${icon(dir ? 'folder' : 'search')}<p>${dir ? 'This folder is empty.' : 'Nothing found.'}</p>${dir ? '<button class="btn quiet" data-a="new">Create something here</button>' : ''}</div>`}`;
  thumbIO?.disconnect(); thumbIO = null; bindThumbs(view);
  // progressive list: render 120 at a time as you scroll (a 10,000-file folder opens instantly)
  const sentinel = $('.more-sentinel', view);
  if (sentinel) {
    let shown = CHUNK; const lst = $('.files', view); const items = S.items;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 16));
    let pending = false;
    const more = new IntersectionObserver((ents) => {
      if (!ents.some((e) => e.isIntersecting) || S.items !== items || pending) return;
      pending = true; idle(() => { pending = false; if (S.items !== items) return; appendNext(); }, { timeout: 120 });
    }, { root: view, rootMargin: '1600px' });
    const appendNext = () => {
      const next = items.slice(shown, shown + CHUNK); const from = shown; shown += next.length;
      lst.insertAdjacentHTML('beforeend', next.map((it, k) => itemHtml(it, from + k, !l.dir)).join(''));
      bindThumbs(lst, from); paintSel();
      if (shown >= items.length) { more.disconnect(); sentinel.remove(); return; }
      // still in view? keep filling during idle time
      const r = sentinel.getBoundingClientRect(); if (r.top < innerHeight + 1600) { pending = true; idle(() => { pending = false; if (S.items === items) appendNext(); }, { timeout: 120 }); }
    };
    more.observe(sentinel);
  }
  $$('[data-p]', view).forEach((b) => { b.onclick = () => openDir(b.dataset.p); });
  $$('[data-a]', view).forEach((b) => { b.onclick = (e) => browserAction(b.dataset.a, e); });
  const files = $('.files', view);
  if (files) {
    files.onclick = (e) => { const el = e.target.closest('.item'); if (!el) { S.sel.clear(); paintSel(); } else itemClick(+el.dataset.i, e); };
    files.ondblclick = (e) => { const el = e.target.closest('.item'); if (el && !isTouch) openItem(S.items[+el.dataset.i]); };
    files.oncontextmenu = (e) => { e.preventDefault(); if (isTouch) return; /* touch: long-press handled below */ const el = e.target.closest('.item'); if (el) { const i = +el.dataset.i; if (!S.sel.has(i)) { S.sel.clear(); S.sel.add(i); paintSel(); } } itemMenu(e.clientX, e.clientY); };
    files.onkeydown = (e) => { const el = e.target.closest('.item'); if (!el) return; if (e.key === 'Enter') openItem(S.items[+el.dataset.i]); if (e.key === ' ') { e.preventDefault(); toggleSel(+el.dataset.i); } };
    // Android-style long-press: enters selection mode with a short vibration; a moving finger cancels it
    let pressT, sx = 0, sy = 0, longFired = false;
    files.addEventListener('touchstart', (e) => { const el = e.target.closest('.item'); if (!el) return; longFired = false; sx = e.touches[0].clientX; sy = e.touches[0].clientY; clearTimeout(pressT); pressT = setTimeout(() => { longFired = true; if (!S.sel.has(+el.dataset.i)) toggleSel(+el.dataset.i); try { navigator.vibrate?.(18); } catch {} }, 420); }, { passive: true });
    files.addEventListener('touchmove', (e) => { if (Math.hypot(e.touches[0].clientX - sx, e.touches[0].clientY - sy) > 10) clearTimeout(pressT); }, { passive: true });
    files.addEventListener('touchend', (e) => { clearTimeout(pressT); if (longFired) { e.preventDefault(); longFired = false; } }, { passive: false });
    files.addEventListener('touchcancel', () => clearTimeout(pressT), { passive: true });
  }
  if (animateItems) { $$('.files .item', view).slice(0, 40).forEach((el) => el.classList.add('enter')); animateItems = false; }
  paintSel();
}
const isTouch = matchMedia('(pointer: coarse)').matches;
function itemClick(i, e) {
  if (e.shiftKey && S.lastClick != null) { const [a, b] = [Math.min(S.lastClick, i), Math.max(S.lastClick, i)]; for (let k = a; k <= b; k++) S.sel.add(k); paintSel(); return; }
  if (e.ctrlKey || e.metaKey || (S.sel.size && (isTouch || e.target.closest('.tick')))) { toggleSel(i); return; }
  if (isTouch) { if (S.sel.size) return toggleSel(i); return openItem(S.items[i]); }
  S.sel.clear(); S.sel.add(i); S.lastClick = i; paintSel();
}
function toggleSel(i) { S.sel.has(i) ? S.sel.delete(i) : S.sel.add(i); S.lastClick = i; paintSel(); }
const selected = () => [...S.sel].map((i) => S.items[i]).filter(Boolean);
function paintSel() {
  document.body.classList.toggle('selecting', S.sel.size > 0);
  $$('.item').forEach((el) => { const on = S.sel.has(+el.dataset.i); el.classList.toggle('sel', on); el.setAttribute('aria-selected', on); });
  $$('.selbar,.pastebar').forEach((e) => e.remove());
  const main = $('.main');
  if (S.sel.size) {
    const one = S.sel.size === 1 ? selected()[0] : null;
    const bar = h(`<div class="selbar" role="toolbar" aria-label="Selection actions"><button data-s="none" aria-label="Clear selection">${icon('close')}</button><span class="count">${S.sel.size} selected</span>
      <button data-s="copy">${icon('copy')}Copy</button><button data-s="cut">${icon('cut')}Cut</button><button data-s="delete">${icon('trash')}Delete</button>
      ${one ? `<button data-s="rename">${icon('rename')}Rename</button>` : ''}<button data-s="lock">${icon('lock')}Encrypt</button><button data-s="hide">${icon('eyeoff')}Hide</button><button data-s="more">${icon('more')}More</button><button data-s="all">${icon('check')}All</button></div>`);
    $$('button', bar).forEach((b) => { b.onclick = (e) => selAction(b.dataset.s, e); });
    main.append(bar);
  } else if (S.clip && tab().loc.dir) {
    const bar = h(`<div class="pastebar">${S.clip.paths.length} item${S.clip.paths.length > 1 ? 's' : ''} to ${S.clip.mode === 'cut' ? 'move' : 'copy'}<button class="btn" data-p="go">${icon('paste')}Paste here</button><button class="ibtn sm" aria-label="Clear clipboard">${icon('close')}</button></div>`);
    $('[data-p]', bar).onclick = paste; $('.ibtn', bar).onclick = () => { S.clip = null; render(); };
    main.append(bar);
  }
}
async function browserAction(a, e) {
  const l = tab().loc;
  if (a === 'back') return goBack();
  if (a === 'up') return goUp();
  if (a === 'refresh') return render();
  if (a === 'view') { S.settings = await call('setSettings', { viewMode: S.settings.viewMode === 'grid' ? 'list' : 'grid' }); return render(); }
  if (a === 'sort') {
    const r = e.currentTarget.getBoundingClientRect(); const set = (k, v) => async () => { S.settings = await call('setSettings', { [k]: v }); render(); };
    return ctxMenu(r.left - 150, r.bottom + 4, [
      { label: 'Name', icon: S.settings.sortBy === 'name' ? 'check' : 'sort', run: set('sortBy', 'name') }, { label: 'Date modified', icon: S.settings.sortBy === 'date' ? 'check' : 'sort', run: set('sortBy', 'date') },
      { label: 'Size', icon: S.settings.sortBy === 'size' ? 'check' : 'sort', run: set('sortBy', 'size') }, { label: 'Type', icon: S.settings.sortBy === 'type' ? 'check' : 'sort', run: set('sortBy', 'type') }, '-',
      { label: S.settings.sortDir === 'asc' ? 'Descending' : 'Ascending', icon: 'sort', run: set('sortDir', S.settings.sortDir === 'asc' ? 'desc' : 'asc') }]);
  }
  if (a === 'new') {
    const r = (e.currentTarget.getBoundingClientRect?.() || { left: e.clientX, bottom: e.clientY });
    return ctxMenu(r.left - 120, r.bottom + 4, [
      { label: 'New folder', icon: 'folder', run: async () => { const n = await promptBox('New folder', 'Folder name', 'New folder'); if (n) { try { await call('mkdir', l.dir, n); render(); } catch (er) { errToast(er); } } } },
      { label: 'Create key file', icon: 'key', run: async () => { try { const p = await call('makeKeyfile', l.dir); S.keyfile = p; toast(`Created ${baseName(p)} and set it as the key file. Back it up — files encrypted with it need it to open.`); render(); } catch (er) { errToast(er); } } },
      { label: 'New text file', icon: 'note', run: async () => { const n = await promptBox('New file', 'File name', 'Untitled.txt'); if (n) { try { const p = await call('newFile', l.dir, n); go({ page: 'editor', path: p }); } catch (er) { errToast(er); } } } },
      { label: S.favorites.includes(l.dir) ? 'Remove from favorites' : 'Add folder to favorites', icon: 'star', run: () => toggleFav(l.dir) },
    ]);
  }
}
function toggleFav(p) { S.favorites = S.favorites.includes(p) ? S.favorites.filter((x) => x !== p) : [...S.favorites, p]; localStorage.setItem('xf.fav', JSON.stringify(S.favorites)); renderRail(); toast(S.favorites.includes(p) ? 'Added to favorites' : 'Removed from favorites'); }

async function paste() {
  const { mode, paths } = S.clip; const dest = tab().loc.dir;
  const r = await runJob(S.P, mode === 'cut' ? 'Moving' : 'Copying', (id) => call('transfer', paths, dest, { move: mode === 'cut' }, id));
  if (r) { toast(`${mode === 'cut' ? 'Moved' : 'Copied'} ${r.length} item${r.length === 1 ? '' : 's'}`); if (mode === 'cut') S.clip = null; }
  S.classified = null; render(); refreshCounts();
}
export async function deletePaths(paths) {
  const bin = S.settings.recycleBin;
  if (S.settings.confirmDelete) { const ok = await confirmBox(bin ? 'Move to recycle bin?' : 'Delete permanently?', `${paths.length} item${paths.length > 1 ? 's' : ''} ${bin ? 'will go to the recycle bin. You can restore them later.' : 'will be deleted. This cannot be undone.'}`, bin ? 'Move to bin' : 'Delete', !bin); if (!ok) return false; }
  try { await call('remove', paths, {}); toast(bin ? 'Moved to recycle bin' : 'Deleted'); refreshCounts(); return true; } catch (e) { errToast(e); return false; }
}
/* ---------- encryption (v2: strength presets, key file, folders) ---------- */
function keyfileRow() {
  return `<div class="field"><label>Key file (optional second factor)</label><div class="kfrow"><span class="kfname">${S.keyfile ? esc(baseName(S.keyfile)) : 'None'}</span>${S.P.kind === 'desktop' ? '<button class="btn quiet" data-kf="pick" type="button">Choose…</button>' : ''}${S.keyfile ? '<button class="btn quiet" data-kf="clear" type="button">Remove</button>' : ''}</div><small class="hint">${S.P.kind === 'desktop' ? 'Any file works (a photo, a song, or one made with “Create key file”).' : 'Long-press any file → More → “Use as key file”.'} Without the key file, the password alone opens nothing.</small></div>`;
}
function bindKeyfile(w) {
  const pick = $('[data-kf=pick]', w); if (pick) pick.onclick = async () => { const f = await call('pickFile'); if (f) { S.keyfile = f; $('.kfname', w).textContent = baseName(f); } };
  const clr = $('[data-kf=clear]', w); if (clr) clr.onclick = () => { S.keyfile = null; $('.kfname', w).textContent = 'None'; clr.remove(); };
}
export async function encryptPaths(paths) {
  const lbl = ['Weak', 'Fair', 'Good', 'Strong', 'Very strong'], col = ['#e2574c', '#e09a3a', '#c9b23a', '#3c9d5f', '#1b6e8a'];
  const { strength: pwStrength } = await import('./lib.js');
  const r = await modal({
    title: 'Encrypt',
    body: `<p>Files become <b>.xflr</b> — AES-256-GCM with an Argon2id key. Folders are encrypted file by file. There is no password recovery.</p>
      <div class="field"><label>Password</label><input type="password" class="p1" autocomplete="new-password"></div>
      <div class="meter"><i style="width:0"></i></div><div class="strength">Use 12+ characters, or a phrase of 4+ words.</div>
      <div class="field"><label>Type it again</label><input type="password" class="p2" autocomplete="new-password"></div>
      <div class="field"><label>Protection level</label><div class="seg wide" role="radiogroup">
        <button type="button" data-s="standard" class="on">Standard</button><button type="button" data-s="strong">Strong</button><button type="button" data-s="paranoid">Paranoid</button></div>
        <small class="hint" id="shint">Fast unlock. Good for everyday files.</small></div>
      ${keyfileRow()}
      <label class="check"><input type="checkbox" class="del" checked> Securely remove the originals</label>`,
    onOpen: (w) => {
      $('.p1', w).oninput = (e) => { const v = pwStrength(e.target.value); const m = $('.meter i', w); m.style.width = `${(v + 1) * 20}%`; m.style.background = col[v]; $('.strength', w).textContent = e.target.value ? `${lbl[v]} password` : ''; };
      const hints = { standard: 'Fast unlock. Good for everyday files.', strong: 'About 2–4× slower to open — and to guess.', paranoid: `Slowest to open; uses ${S.P.kind === 'desktop' ? '256' : '128'} MB of memory per attempt, making guessing very costly.` };
      $$('[data-s]', w).forEach((b) => { b.onclick = () => { $$('[data-s]', w).forEach((x) => x.classList.toggle('on', x === b)); $('#shint', w).textContent = hints[b.dataset.s]; }; });
      bindKeyfile(w);
    },
    actions: [{ label: 'Cancel', value: null }, {
      label: 'Encrypt', cls: '',
      validate: (w) => { const a = $('.p1', w).value; if (!a) { toast('Enter a password', true); return false; } if (a !== $('.p2', w).value) { toast('Passwords do not match', true); return false; } return true; },
      value: (w) => ({ password: $('.p1', w).value, strength: $('[data-s].on', w).dataset.s, del: $('.del', w).checked }),
    }],
  });
  if (!r) return;
  const out = await runJob(S.P, 'Encrypting', (id) => call('encrypt', paths, r.password, { deleteOriginal: r.del, strength: r.strength, keyfile: S.keyfile || undefined }, id));
  if (out) toast(`Encrypted ${out.length} file${out.length === 1 ? '' : 's'}${S.keyfile ? ' (password + key file)' : ''}`);
  S.classified = null; render(); refreshCounts();
}
export async function decryptPaths(paths) {
  const r = await modal({
    title: 'Decrypt',
    body: `<div class="field"><label>Password</label><input type="password" class="p1" autocomplete="current-password"></div>${keyfileRow()}<label class="check"><input type="checkbox" class="del"> Remove the .xflr file after decrypting</label>`,
    onOpen: (w) => bindKeyfile(w),
    actions: [{ label: 'Cancel', value: null }, { label: 'Decrypt', cls: '', validate: (w) => !!$('.p1', w).value || (toast('Enter the password', true), false), value: (w) => ({ password: $('.p1', w).value, del: $('.del', w).checked }) }],
  });
  if (!r) return;
  const out = await runJob(S.P, 'Decrypting', (id) => call('decrypt', paths, r.password, { deleteEncrypted: r.del, keyfile: S.keyfile || undefined }, id));
  if (out) toast(`Decrypted ${out.length} file${out.length === 1 ? '' : 's'}`);
  S.classified = null; render(); refreshCounts();
}

/* ---------- hiding (v2: vault or quick hide) ---------- */
export async function hidePaths(paths, mode) {
  if (!mode) {
    mode = await modal({
      title: `Hide ${paths.length} item${paths.length === 1 ? '' : 's'}`,
      body: `<div class="choice"><button type="button" data-m="vault" class="opt"><b>${icon('vault')} Vault — encrypted</b><span>Encrypted and moved into Xfiler’s private store. Gone from every folder, gallery and app until restored. Takes time on large files.</span></button>
        <button type="button" data-m="quick" class="opt"><b>${icon('eyeoff')} Quick hide — instant</b><span>Moved into a hidden holding folder in a split second, even for huge videos. Galleries and other apps stop showing it, but it is <u>not encrypted</u>.</span></button></div>`,
      onOpen: (w, close) => { $$('[data-m]', w).forEach((b) => { b.onclick = () => close(b.dataset.m); }); },
      actions: [{ label: 'Cancel', value: null }],
    });
    if (!mode) return;
  }
  if (mode === 'quick') {
    const r = await runJob(S.P, 'Hiding', () => call('quickHide', paths).then(() => true));
    if (r) toast('Hidden. Find it in Vault → Quick hidden.');
    S.classified = null; render(); refreshCounts(); return;
  }
  const st = await call('vaultStatus');
  if (!st.unlocked) { toast(st.exists ? 'Unlock the vault first' : 'Set up the vault first'); go({ page: 'vault', pendingHide: paths }); return; }
  const r = await runJob(S.P, 'Hiding in vault', (id) => call('vaultHide', paths, id));
  if (r) toast('Encrypted into the vault');
  S.classified = null; render(); refreshCounts();
}
async function zipPaths(paths, withPw) {
  const dir = parentOf(paths[0]);
  const name = await promptBox(withPw ? 'Zip + encrypt' : 'Compress to zip', 'Archive name', (paths.length === 1 ? baseName(paths[0]).replace(/\.[^.]+$/, '') : 'Archive') + '.zip');
  if (!name) return;
  let pw;
  if (withPw) { const r = await passwordBox({ title: 'Archive password', confirm: true }); if (!r) return; pw = r.password; }
  const out = await runJob(S.P, 'Compressing', (id) => call('zip', paths, joinP(dir, name.endsWith('.zip') ? name : name + '.zip'), { password: pw }, id));
  if (out) toast(`Created ${baseName(out)}`);
  render();
}
async function extractHere(p, dest) {
  const out = await runJob(S.P, 'Extracting', (id) => call('extract', p, dest || parentOf(p), {}, id));
  if (out) { toast(`Extracted to ${baseName(out)}`); render(); }
}
async function properties(it) {
  const st = await call('stat', it.path);
  const body = h(`<div><dl class="kv"><dt>Name</dt><dd>${esc(st.name)}</dd><dt>Location</dt><dd>${esc(parentOf(st.path))}</dd><dt>Type</dt><dd>${st.isDir ? 'Folder' : (CAT_META[st.cat]?.label || 'File') + ' · .' + esc(extOf(st.name))}</dd><dt>Size</dt><dd class="sz">${st.isDir ? 'Calculating…' : fmtSize(st.size) + ` (${st.size.toLocaleString()} bytes)`}</dd><dt>Modified</dt><dd>${fmtDate(st.mtime)}</dd>${st.ctime ? `<dt>Created</dt><dd>${fmtDate(st.ctime)}</dd>` : ''}${!st.isDir ? '<dt>SHA-256</dt><dd class="hash"><button class="btn quiet" style="height:30px">Calculate</button></dd>' : ''}${!st.isDir ? '<dt>Real type</dt><dd class="sniff">Checking…</dd>' : ''}${st.cat === 'encrypted' ? '<dt>Protection</dt><dd class="enc">…</dd>' : ''}</dl></div>`);
  if (!st.isDir) call('identify', st.path).then((r) => { const declared = extOf(st.name); const mismatch = r.ext && declared && r.ext !== declared && !(r.ext === 'zip' && /^(apk|docx|xlsx|pptx|epub|jar|odt|ods|xapk)$/.test(declared)) && !(r.ext === 'jpg' && declared === 'jpeg') && !(r.ext === 'mp4' && /^(mov|m4v|3gp|m4a)$/.test(declared)) && !(r.ext === 'txt' && isText(st.name)); $('.sniff', body).innerHTML = esc(r.label) + (mismatch ? ` <b style="color:var(--coral)">— does not match .${esc(declared)}</b>` : ''); }).catch(() => { $('.sniff', body).textContent = '—'; });
  if (st.isDir) call('folderSize', st.path).then((r) => { $('.sz', body).textContent = `${fmtSize(r.bytes)} · ${r.files.toLocaleString()} files`; }).catch(() => {});
  const hb = $('.hash button', body); if (hb) hb.onclick = async () => { hb.textContent = 'Working…'; try { const x = await call('hash', st.path); $('.hash', body).textContent = x; } catch (e) { errToast(e); } };
  if (st.cat === 'encrypted') call('inspectEncrypted', st.path).then((r) => { $('.enc', body).textContent = `${r.cipher}, ${r.kdfName} ${r.kdf ? `${r.kdf.memKiB / 1024} MiB × ${r.kdf.iterations}` : '(vault key)'} · ${esc(r.mode)} · ${fmtSize(r.chunkSize)} authenticated chunks`; }).catch((e) => { $('.enc', body).textContent = e.message; });
  modal({ title: 'Properties', body, actions: [{ label: 'Close' }] });
}
export function openItem(it) {
  if (!it) return;
  if (it.isDir) return openDir(it.path);
  const c = it.cat;
  if (c === 'images' || c === 'videos' || c === 'music') { const list = S.items.filter((x) => x.cat === c); return openViewer(S, list, Math.max(0, list.findIndex((x) => x.path === it.path)), { onDelete: (x) => deletePaths([x.path]), onHide: (x) => hidePaths([x.path]), onClose: () => render() }); }
  if (c === 'encrypted') return decryptPaths([it.path]);
  if (c === 'archives' && /\.(zip|gz)$/i.test(it.name)) return go({ page: 'archive', path: it.path });
  if (isText(it.name)) return go({ page: 'editor', path: it.path });
  if (c === 'other') return call('identify', it.path).then((r) => { // no/wrong extension: open by real content
    if (r.cat === 'images' || r.cat === 'videos' || r.cat === 'music') return openViewer(S, [{ ...it, cat: r.cat }], 0, { onClose: () => render() });
    if (r.ext === 'txt') return go({ page: 'editor', path: it.path });
    if (r.ext === 'xflr') return decryptPaths([it.path]);
    S.P.openExternal(it.path);
  }).catch(() => S.P.openExternal(it.path));
  S.P.openExternal(it.path);
}
async function selAction(a, e) {
  const items = selected(); const paths = items.map((i) => i.path);
  switch (a) {
    case 'copy': case 'cut': S.clip = { mode: a, paths }; S.sel.clear(); toast(`${paths.length} item${paths.length > 1 ? 's' : ''} ready to ${a === 'cut' ? 'move' : 'copy'}. Open a folder and paste.`); render(); break;
    case 'delete': if (await deletePaths(paths)) { S.sel.clear(); render(); } break;
    case 'rename': { const it = items[0]; const n = await promptBox('Rename', 'New name', it.name); if (n && n !== it.name) { try { await call('rename', it.path, n); S.sel.clear(); render(); } catch (er) { errToast(er); } } break; }
    case 'lock': { const enc = items.filter((i) => i.cat === 'encrypted'); if (enc.length === items.length) decryptPaths(paths); else encryptPaths(items.filter((i) => i.cat !== 'encrypted').map((i) => i.path)); break; }
    case 'hide': hidePaths(paths); break;
    case 'all': S.items.forEach((_, i) => S.sel.add(i)); paintSel(); break;
    case 'none': S.sel.clear(); paintSel(); break;
    case 'more': { const r = e.currentTarget.getBoundingClientRect(); itemMenu(r.left, r.top - 8, true); break; }
  }
}
function itemMenu(x, y, fromBar = false) {
  const items = selected(); const paths = items.map((i) => i.path); const one = items.length === 1 ? items[0] : null;
  const l = tab().loc;
  if (!items.length) { if (l.dir) browserAction('new', { clientX: x, clientY: y, currentTarget: { getBoundingClientRect: () => ({ left: x + 120, bottom: y }) } }); return; }
  const allEnc = items.every((i) => i.cat === 'encrypted'); const files = items.filter((i) => !i.isDir);
  const menu = [
    one && { label: one.isDir ? 'Open' : 'Open', icon: 'open', run: () => openItem(one) },
    one && one.isDir && { label: 'Open in new tab', icon: 'tabs', run: () => openDir(one.path, { newTabFlag: true }) },
    one && !one.isDir && { label: 'Open with system app', icon: 'share', run: () => S.P.openExternal(one.path) },
    one && !one.isDir && isText(one.name) && { label: 'Edit in note editor', icon: 'note', run: () => go({ page: 'editor', path: one.path }) },
    !l.dir && one && { label: 'Show in folder', icon: 'folder', run: () => openDir(parentOf(one.path)) },
    '-',
    { label: 'Copy', icon: 'copy', run: () => selAction('copy') }, { label: 'Cut', icon: 'cut', run: () => selAction('cut') },
    one && { label: 'Rename', icon: 'rename', run: () => selAction('rename') },
    '-',
    !allEnc && { label: 'Encrypt…', icon: 'lock', run: () => encryptPaths(items.filter((i) => i.cat !== 'encrypted').map((i) => i.path)) },
    (allEnc || items.some((i) => i.isDir)) && { label: 'Decrypt…', icon: 'unlock', run: () => decryptPaths(paths) },
    { label: 'Hide in vault (encrypted)', icon: 'vault', run: () => hidePaths(paths, 'vault') },
    { label: 'Quick hide (instant)', icon: 'eyeoff', run: () => hidePaths(paths, 'quick') },
    one && !one.isDir && { label: S.keyfile === one.path ? 'Stop using as key file' : 'Use as key file', icon: 'key', run: () => { S.keyfile = S.keyfile === one.path ? null : one.path; toast(S.keyfile ? `Key file set: ${one.name}` : 'Key file cleared'); } },
    { label: 'Compress to zip', icon: 'zip', run: () => zipPaths(paths, false) },
    { label: 'Zip + encrypt', icon: 'encrypted', run: () => zipPaths(paths, true) },
    one && /\.(zip|gz)$/i.test(one.name) && { label: 'Extract here', icon: 'unzip', run: () => extractHere(one.path) },
    one && /\.zip$/i.test(one.name) && { label: 'Browse archive', icon: 'archives', run: () => go({ page: 'archive', path: one.path }) },
    one && one.isDir && { label: S.favorites.includes(one.path) ? 'Remove from favorites' : 'Add to favorites', icon: 'star', run: () => toggleFav(one.path) },
    one && one.isDir && { label: 'Analyze this folder', icon: 'analyzer', run: () => go({ page: 'analyzer', root: one.path }) },
    S.P.kind === 'desktop' && one && { label: 'Show in Explorer', icon: 'folder', run: () => S.P.showInFolder(one.path) },
    one && { label: 'Copy path', icon: 'copy', run: () => { navigator.clipboard?.writeText(one.path).then(() => toast('Path copied')).catch(() => S.P.call('copyText', one.path)); } },
    '-',
    one && { label: 'Properties', icon: 'info', run: () => properties(one) },
    { label: S.settings.recycleBin ? 'Move to recycle bin' : 'Delete', icon: 'trash', danger: true, run: () => selAction('delete') },
    S.settings.recycleBin && { label: 'Delete permanently', icon: 'trash', danger: true, run: async () => { if (await confirmBox('Delete permanently?', `${paths.length} item(s) will be removed. This cannot be undone.`, 'Delete', true)) { try { await call('remove', paths, { permanent: true }); S.sel.clear(); render(); } catch (er) { errToast(er); } } } },
  ].filter(Boolean);
  ctxMenu(x, y, menu);
}
function topMenu(x, y) {
  const l = tab().loc;
  ctxMenu(x, y, [
    l.dir && { label: 'New folder or file', icon: 'plus', run: () => browserAction('new', { currentTarget: { getBoundingClientRect: () => ({ left: x + 120, bottom: y }) } }) },
    l.dir && { label: 'Select all', icon: 'check', run: () => { S.items.forEach((_, i) => S.sel.add(i)); paintSel(); } },
    l.dir && { label: S.favorites.includes(l.dir) ? 'Remove from favorites' : 'Add to favorites', icon: 'star', run: () => toggleFav(l.dir) },
    l.dir && { label: 'Analyze this folder', icon: 'analyzer', run: () => go({ page: 'analyzer', root: l.dir }) },
    { label: 'New tab', icon: 'tabs', run: () => go({ page: 'home' }, { newTabFlag: true }) },
    { label: S.settings.showHidden ? 'Hide hidden files' : 'Show hidden files', icon: 'eyeoff', run: async () => { S.settings = await call('setSettings', { showHidden: !S.settings.showHidden }); render(); } },
    { label: 'Theme: ' + ({ ocean: 'Ocean', midnight: 'Midnight', crystal: 'Crystal', 'crystal-night': 'Crystal Night' }[S.settings.theme] || 'Ocean'), icon: 'crystal', run: async () => { const next = { crystal: 'crystal-night', 'crystal-night': 'ocean', ocean: 'midnight', midnight: 'crystal' }[S.settings.theme] || 'crystal'; S.settings = await call('setSettings', { theme: next }); applyTheme(); } },
    '-',
    { label: 'Settings', icon: 'settings', run: () => go({ page: 'settings' }) },
    { label: 'User manual', icon: 'help', run: () => go({ page: 'help' }) },
    { label: 'About Xfiler', icon: 'info', run: () => go({ page: 'about' }) },
  ].filter(Boolean));
}
async function searchPrompt() {
  const l = tab().loc;
  const root = l.dir || S.info.home;
  const q = await promptBox('Search', `Find files by name in ${baseName(root) || root}`, '');
  if (q) go({ search: q, root });
}
/** Swipe left/right on the content to move between open tabs (like Chrome or a pager). */
function switchTab(delta) {
  const n = S.active + delta;
  if (n < 0 || n >= S.tabs.length) return false;
  S.active = n; S.sel.clear(); saveTabs(); animateItems = true;
  transition(delta > 0 ? 'fwd' : 'back', render);
  try { navigator.vibrate?.(8); } catch {}
  return true;
}
function bindSwipe() {
  const view = $('.main'); let st = null;
  view.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || S.tabs.length < 2) { st = null; return; }
    const t = e.touches[0];
    // leave screen edges to Android's back gesture, and ignore sideways-scrolling strips
    if (t.clientX < 28 || t.clientX > innerWidth - 28 || e.target.closest('.crumbs,.selbar,.pastebar,.seg,.strip,.kfrow,textarea,input,.viewer')) { st = null; return; }
    st = { x: t.clientX, y: t.clientY, at: Date.now() };
  }, { passive: true });
  view.addEventListener('touchend', (e) => {
    if (!st) return; const t = e.changedTouches[0]; const dx = t.clientX - st.x, dy = t.clientY - st.y; const dt = Date.now() - st.at; st = null;
    if (dt > 600 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || $('.modal-wrap,.viewer')) return;
    if (!switchTab(dx < 0 ? 1 : -1)) toast(dx < 0 ? 'Last tab' : 'First tab');
  }, { passive: true });
}
function bindRipple() {
  // Ripple drawn in a separate fixed layer, so the pressed element's DOM/layout never changes mid-click.
  document.addEventListener('pointerdown', (e) => {
    if (reduceMotion.matches || e.button > 0) return;
    const host = e.target.closest('.tile,.coll,.btn,.rail a,.vcell,.selbar button,.choice .opt,.files.list .item');
    if (!host) return;
    const r = host.getBoundingClientRect(); const d = Math.max(r.width, r.height) * 2.2;
    const layer = document.createElement('div'); layer.className = 'ripple-layer';
    layer.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(host).borderRadius};color:${getComputedStyle(host).color}`;
    const sp = document.createElement('span'); sp.className = 'ripple';
    sp.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    layer.append(sp); document.body.append(layer); setTimeout(() => layer.remove(), 600);
  }, { passive: true });
}
function bindKeys() {
  document.addEventListener('keydown', (e) => {
    if ($('.modal-wrap') || $('.viewer') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const l = tab().loc; const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft')) { e.preventDefault(); goBack(); }
    else if (e.altKey && e.key === 'ArrowRight') goFwd();
    else if (e.altKey && e.key === 'ArrowUp') goUp();
    else if (mod && e.key === 'f') { e.preventDefault(); searchPrompt(); }
    else if (mod && e.key === 't') { e.preventDefault(); go({ page: 'home' }, { newTabFlag: true }); }
    else if (mod && e.key === 'w' && S.tabs.length > 1) { e.preventDefault(); S.tabs.splice(S.active, 1); S.active = Math.max(0, S.active - 1); render(); }
    else if (e.key === 'F5') { e.preventDefault(); render(); }
    else if (e.ctrlKey && e.key === 'Tab') { e.preventDefault(); switchTab(e.shiftKey ? -1 : 1) || (S.active = e.shiftKey ? S.tabs.length - 1 : 0, render()); }
    else if (l.dir || l.cat || l.search || l.collection) {
      if (mod && e.key === 'a') { e.preventDefault(); S.items.forEach((_, i) => S.sel.add(i)); paintSel(); }
      else if (mod && (e.key === 'c' || e.key === 'x') && S.sel.size) selAction(e.key === 'c' ? 'copy' : 'cut');
      else if (mod && e.key === 'v' && S.clip && l.dir) paste();
      else if (e.key === 'Delete' && S.sel.size) { if (e.shiftKey) itemMenu(0, 0); else selAction('delete'); }
      else if (e.key === 'F2' && S.sel.size === 1) selAction('rename');
      else if (e.key === 'Escape') { S.sel.clear(); paintSel(); }
      else if (e.key === 'Enter' && S.sel.size === 1) openItem(selected()[0]);
    }
  });
}
async function lockScreen() {
  const { argon2Verify } = await import('hash-wasm');
  return new Promise((resolve) => {
    const el = h(`<div class="lockscreen"><div class="box"><img src="icon.png" alt=""><h1>Xfiler is locked</h1><input class="pin" type="password" inputmode="numeric" aria-label="App PIN" autocomplete="off"><p style="opacity:.7;font-size:13px;margin-top:14px">${COMPANY}</p></div></div>`);
    document.body.append(el); const inp = $('input', el); inp.focus();
    inp.onkeydown = async (e) => { if (e.key !== 'Enter') return; try { if (await argon2Verify({ password: inp.value, hash: S.settings.lockHash })) { el.remove(); resolve(); } else throw 0; } catch { inp.value = ''; inp.placeholder = 'Wrong PIN'; } };
  });
}

export const api = { S, call, go, openDir, render, refreshCounts, deletePaths, encryptPaths, decryptPaths, hidePaths, openItem, extractHere, joinP, parentOf, baseName, CAT_META, applyTheme, drawBand, fileIcon };
boot().catch((e) => { document.body.innerHTML = `<pre style="padding:20px;color:#c00">Xfiler failed to start:\n${esc(e.stack || e)}</pre>`; });
