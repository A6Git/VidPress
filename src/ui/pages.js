/* Xfiler pages: analyzer, duplicates, cleaner, vault, recycle bin, network, logger, settings, editor, archive, manual, about. AntonInnovaticA Labs */
import { icon } from './icons.js';
import { $, $$, h, esc, toast, errToast, modal, confirmBox, promptBox, passwordBox, runJob } from './lib.js';
import { fmtSize, fmtDate, catOf, COMPANY, COMPANY_PLACE } from '../core/util.js';
import { openViewer } from './viewer.js';
import manual from '../../docs/USER_MANUAL.md';
import { COLLECTIONS } from '../core/classify.js';

let A; // app api
const P = () => A.S.P;
const call = (...a) => A.call(...a);

export function render(loc, view, api) {
  A = api;
  const f = { collections, analyzer, duplicates, cleaner, vault, recycle, network, logger, settings, editor, archive, help, about }[loc.page];
  if (!f) { view.innerHTML = '<div class="empty">Unknown page</div>'; return; }
  return f(loc, view);
}
const pageHead = (title, lead) => `<h2>${esc(title)}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}`;
const catDot = (c) => `<span class="ftico" style="background:${(A.CAT_META[c] || A.CAT_META.other).color}">${icon((A.CAT_META[c] || A.CAT_META.other).icon)}</span>`;

/* ---------- analyzer ---------- */
async function analyzer(loc, view) {
  const root = loc.root || A.S.info.home;
  view.innerHTML = `<div class="page">${pageHead('Space analyzer', `Scanning <b>${esc(root)}</b>. Large files and folders are listed first so you can decide what to remove.`)}<div class="card"><div class="empty" style="padding:30px">Scanning…</div></div></div>`;
  const an = await runJob(P(), 'Analyzing storage', (id) => call('analyze', root, id));
  if (!an || A.S.tabs[A.S.active].loc !== loc) return;
  A.S.lastAnalysis = an;
  const max = Math.max(1, ...an.folders.map((f) => f.size));
  const cats = Object.entries(an.byCat).sort((a, b) => b[1] - a[1]);
  let ang = 0; const C = 2 * Math.PI * 54;
  const ring = cats.map(([c, v]) => { const len = (v / Math.max(1, an.bytes)) * C; const s = `<circle r="54" cx="70" cy="70" fill="none" stroke="${(A.CAT_META[c] || A.CAT_META.other).color}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-ang}" transform="rotate(-90 70 70)"><title>${A.CAT_META[c]?.label || c}: ${fmtSize(v)}</title></circle>`; ang += len; return s; }).join('');
  view.innerHTML = `<div class="page">${pageHead('Space analyzer', `Results for <b>${esc(root)}</b>.`)}
    <div class="card ring-wrap"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Storage by type">${ring}</svg>
      <div><div class="stat">${fmtSize(an.bytes)}<small>in ${an.files.toLocaleString()} files and ${an.dirs.toLocaleString()} folders</small></div>
      <div class="legend" style="color:var(--muted);margin-top:10px">${cats.map(([c, v]) => `<span><b style="background:${(A.CAT_META[c] || A.CAT_META.other).color}"></b>${A.CAT_META[c]?.label || c} ${fmtSize(v)}</span>`).join('')}</div></div></div>
    <div class="card"><h3>Biggest folders</h3><div class="bars">${an.folders.map((f) => `<div class="b"><div><a href="#" data-dir="${esc(f.path)}">${esc(f.name)}</a></div><div class="track"><i style="width:${(f.size / max) * 100}%;background:var(--brass)"></i></div><div class="v">${fmtSize(f.size)}</div></div>`).join('') || '<p class="lead">No sub-folders.</p>'}</div></div>
    <div class="card"><h3>Largest files</h3><div class="rows">${an.largest.slice(0, 40).map((f, k) => `<div class="r">${catDot(f.cat)}<div class="t"><div>${esc(f.name)}</div><small>${esc(A.parentOf(f.path))}</small></div><span class="v">${fmtSize(f.size)}</span><button class="ibtn sm" data-del="${k}" aria-label="Delete ${esc(f.name)}">${icon('trash')}</button></div>`).join('')}</div></div>
    <p><button class="btn quiet" id="dups">${icon('dup')}Find duplicates here</button></p></div>`;
  $$('[data-dir]', view).forEach((a) => { a.onclick = (e) => { e.preventDefault(); A.openDir(a.dataset.dir); }; });
  $$('[data-del]', view).forEach((b) => { b.onclick = async () => { const f = an.largest[+b.dataset.del]; if (await A.deletePaths([f.path])) b.closest('.r').remove(); }; });
  $('#dups', view).onclick = () => A.go({ page: 'duplicates', root });
}

/* ---------- smart collections ---------- */
async function collections(loc, view) {
  view.innerHTML = `<div class="page">${pageHead('Smart collections', 'Xfiler sorts every file by what it is and where it came from — camera, screenshots, WhatsApp, documents, installers, large or forgotten files, and files whose type is unknown.')}<div class="empty" style="padding:30px">Classifying…</div></div>`;
  if (!A.S.classified || loc.refresh) A.S.classified = await runJob(P(), 'Classifying files', (id) => call('classify', A.S.info.home, id));
  const r = A.S.classified; if (!r || A.S.tabs[A.S.active].loc !== loc) return;
  const cards = COLLECTIONS.map((c) => ({ ...c, ...r.collections[c.id] })).filter((c) => c.count);
  view.innerHTML = `<div class="page">${pageHead('Smart collections', `${r.files.toLocaleString()} files sorted into ${cards.length} collections. A file can be in more than one.`)}
    <p><button class="btn quiet" id="re">${icon('refresh')}Scan again</button></p>
    <div class="colls">${cards.map((c) => `<button class="coll" data-c="${c.id}" style="--cc:${c.color}"><span class="glyph">${icon(c.icon)}</span><span class="n">${c.count.toLocaleString()}</span><span class="name">${esc(c.label)}</span><span class="b">${fmtSize(c.bytes)}</span>
      <span class="peek">${(c.items || []).filter((x) => x.cat === 'images').slice(0, 3).map((x) => `<img alt="" loading="lazy" data-peek="${esc(x.path)}">`).join('')}</span></button>`).join('')}</div></div>`;
  $('#re', view).onclick = () => { A.S.classified = null; collections({ ...loc }, view); };
  $$('[data-c]', view).forEach((b) => { b.onclick = () => A.go({ collection: b.dataset.c }); });
  for (const img of $$('[data-peek]', view)) { const pth = img.dataset.peek; (P().lazyThumbs ? P().thumb(pth) : Promise.resolve(P().fileUrl(pth))).then((u) => { if (u) img.src = u; else img.remove(); }).catch(() => img.remove()); }
}

/* ---------- duplicates ---------- */
async function duplicates(loc, view) {
  const root = loc.root || A.S.info.home;
  view.innerHTML = `<div class="page">${pageHead('Duplicate finder', `Comparing file contents (SHA-256) under <b>${esc(root)}</b>. Files smaller than 1 KB are skipped.`)}<div class="card"><div class="empty" style="padding:30px">Looking for identical files…</div></div></div>`;
  const groups = await runJob(P(), 'Finding duplicates', (id) => call('duplicates', root, id));
  if (!groups || A.S.tabs[A.S.active].loc !== loc) return;
  const waste = groups.reduce((a, g) => a + g.size * (g.files.length - 1), 0);
  view.innerHTML = `<div class="page">${pageHead('Duplicate finder', groups.length ? `${groups.length} sets of identical files. Removing the extra copies frees <b>${fmtSize(waste)}</b>. The first copy in each set is kept unless you change the ticks.` : 'No duplicate files found.')}
    ${groups.map((g, gi) => `<div class="card"><h3>${fmtSize(g.size)} × ${g.files.length}</h3><div class="rows">${g.files.map((f, fi) => `<label class="r"><input type="checkbox" data-g="${gi}" data-f="${fi}" ${fi ? 'checked' : ''}><div class="t"><div>${esc(f.name)}</div><small>${esc(A.parentOf(f.path))}</small></div></label>`).join('')}</div></div>`).join('')}
    ${groups.length ? `<p><button class="btn danger" id="go">${icon('trash')}Remove ticked copies</button></p>` : ''}</div>`;
  const go = $('#go', view); if (go) go.onclick = async () => {
    const paths = $$('input:checked', view).map((c) => groups[+c.dataset.g].files[+c.dataset.f].path);
    if (!paths.length) return toast('Nothing ticked');
    for (const [gi, g] of groups.entries()) if ($$(`input[data-g="${gi}"]`, view).every((c) => c.checked)) { if (!(await confirmBox('Remove every copy?', `All copies of “${g.files[0].name}” are ticked. Continue?`, 'Continue', true))) return; }
    if (await A.deletePaths(paths)) duplicates(loc, view);
  };
}

/* ---------- cleaner ---------- */
async function cleaner(loc, view) {
  view.innerHTML = `<div class="page">${pageHead('Cleaner', 'Finds temporary files, logs, empty folders, thumbnail caches and old large downloads. Nothing is removed until you confirm.')}<div class="card"><div class="empty" style="padding:30px">Scanning…</div></div></div>`;
  const g = await runJob(P(), 'Scanning for junk', (id) => call('cleanerScan', id));
  if (!g || A.S.tabs[A.S.active].loc !== loc) return;
  const groups = [['temp', 'Temporary files', 'Older than a day; safe to remove', true], ['logs', 'Logs, partial downloads and backups', '.log, .tmp, .bak, .part files', true], ['thumbs', 'Thumbnail caches', 'Rebuilt automatically when needed', true], ['empty', 'Empty folders', 'Folders with nothing inside', true], ['oldDownloads', 'Old large downloads', 'Over 5 MB and untouched for 90 days — check before removing', false]];
  const sum = (k) => g[k].reduce((a, x) => a + x.size, 0);
  view.innerHTML = `<div class="page">${pageHead('Cleaner', 'Tick what to remove. Cleaned files are deleted permanently.')}
    <div class="card ring-wrap"><div class="stat" id="tot">0 B<small>selected to clean</small></div></div>
    ${groups.map(([k, t, d, on]) => `<div class="card"><label class="r check" style="margin:0"><input type="checkbox" data-grp="${k}" ${on && g[k].length ? 'checked' : ''} ${g[k].length ? '' : 'disabled'}><span style="flex:1"><b>${t}</b><br><small style="color:var(--muted)">${d}</small></span><span class="v">${g[k].length} · ${fmtSize(sum(k))}</span></label>
      ${g[k].length ? `<details style="margin-top:8px"><summary style="cursor:pointer;color:var(--muted)">Show items</summary><div class="rows">${g[k].slice(0, 300).map((x, i) => `<label class="r"><input type="checkbox" data-k="${k}" data-i="${i}" ${on ? 'checked' : ''}><div class="t"><div>${esc(x.name)}</div><small>${esc(x.path)}</small></div><span class="v">${fmtSize(x.size)}</span></label>`).join('')}</div></details>` : ''}</div>`).join('')}
    <p><button class="btn brass" id="clean">${icon('cleaner')}Clean selected</button></p></div>`;
  const picked = () => $$('input[data-k]:checked', view).map((c) => g[c.dataset.k][+c.dataset.i]);
  const upd = () => { $('#tot', view).innerHTML = `${fmtSize(picked().reduce((a, x) => a + x.size, 0))}<small>selected to clean</small>`; };
  $$('[data-grp]', view).forEach((c) => { c.onchange = () => { $$(`input[data-k="${c.dataset.grp}"]`, view).forEach((x) => { x.checked = c.checked; }); upd(); }; });
  $$('input[data-k]', view).forEach((c) => { c.onchange = upd; });
  upd();
  $('#clean', view).onclick = async () => {
    const items = picked(); if (!items.length) return toast('Nothing selected');
    if (!(await confirmBox('Clean now?', `${items.length} items (${fmtSize(items.reduce((a, x) => a + x.size, 0))}) will be deleted permanently.`, 'Clean', true))) return;
    const r = await runJob(P(), 'Cleaning', () => call('cleanerRun', items.map((x) => x.path)));
    if (r) { toast(`Freed ${fmtSize(r.freed)}`); cleaner(loc, view); A.refreshCounts(); }
  };
}

/* ---------- vault ---------- */
const vaultTabs = (on) => `<div class="seg" role="tablist"><button role="tab" data-vt="vault" class="${on === 'vault' ? 'on' : ''}">Encrypted vault</button><button role="tab" data-vt="quick" class="${on === 'quick' ? 'on' : ''}">Quick hidden</button></div>`;
const bindTabs = (view) => $$('[data-vt]', view).forEach((b) => { b.onclick = () => A.go({ page: 'vault', tab: b.dataset.vt }, { replace: true }); });
async function quickHidden(loc, view) {
  const list = (await call('quickList')).sort((a, b) => b.at - a.at); const sel = new Set();
  const draw = () => {
    view.innerHTML = `<div class="page">${pageHead('Vault', 'Quick-hidden items were moved into a hidden holding folder in an instant. They are out of sight for galleries and other apps, but not encrypted.')}${vaultTabs('quick')}
      <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="un" ${sel.size ? '' : 'disabled'}>${icon('refresh')}Unhide</button><button class="btn quiet" id="enc" ${sel.size ? '' : 'disabled'}>${icon('vault')}Move into encrypted vault</button></p>
      <div class="card">${list.length ? `<div class="rows">${list.map((it, k) => `<label class="r"><input type="checkbox" data-k="${k}" ${sel.has(it.id) ? 'checked' : ''}>${catDot(it.cat)}<div class="t"><div>${esc(it.name)}</div><small>From ${esc(A.parentOf(it.from))} · hidden ${fmtDate(it.at)}</small></div><span class="v">${it.isDir ? 'Folder' : fmtSize(it.size)}</span></label>`).join('')}</div>` : `<div class="empty">${icon('eyeoff')}<p>Nothing quick-hidden. Select files anywhere → Hide → Quick hide.</p></div>`}</div></div>`;
    bindTabs(view);
    $$('[data-k]', view).forEach((c) => { c.onchange = () => { const id = list[+c.dataset.k].id; c.checked ? sel.add(id) : sel.delete(id); draw(); }; });
    $('#un', view).onclick = async () => { const r = await runJob(P(), 'Unhiding', () => call('quickUnhide', [...sel])); if (r) { toast(`Back in place: ${r.length} item${r.length === 1 ? '' : 's'}`); A.refreshCounts(); quickHidden(loc, view); } };
    $('#enc', view).onclick = async () => { const ids = [...sel]; const back = await runJob(P(), 'Preparing', () => call('quickUnhide', ids)); if (back) await A.hidePaths(back, 'vault'); quickHidden(loc, view); };
  };
  draw();
}
async function vault(loc, view) {
  const st = await call('vaultStatus');
  if (loc.tab === 'quick' && (st.unlocked || !st.exists)) return quickHidden(loc, view);
  if (!st.unlocked) {
    view.innerHTML = `<div class="page">${st.exists ? '' : vaultTabs('vault')}<div class="vault-gate"><div class="seal">${icon('vault')}</div>
      <h2>${st.exists ? 'Unlock the vault' : 'Create your vault'}</h2>
      <p class="lead" style="margin:6px auto 18px">${st.exists ? 'Hidden files are encrypted and stored out of sight. Enter your vault password to see them.' : 'Files you hide are encrypted (AES-256-GCM, Argon2id) and moved into Xfiler’s private store. They vanish from every folder, gallery and search — including in other apps.'}</p>
      <input class="pin" type="password" id="p1" placeholder="${st.exists ? 'Vault password' : 'New vault password'}" autocomplete="${st.exists ? 'current-password' : 'new-password'}">
      ${st.exists ? '' : '<input class="pin" type="password" id="p2" placeholder="Type it again" style="margin-top:10px" autocomplete="new-password"><p class="lead" style="font-size:13px;margin-top:10px">There is no recovery. If you forget this password, hidden files cannot be restored.</p>'}
      <p><button class="btn brass" id="go" style="margin-top:14px">${icon(st.exists ? 'unlock' : 'shield')}${st.exists ? 'Unlock' : 'Create vault'}</button></p></div></div>`;
    const p1 = $('#p1', view); p1.focus();
    const submit = async () => {
      const pw = p1.value; if (!pw) return;
      if (!st.exists && pw !== $('#p2', view).value) return toast('Passwords do not match', true);
      const ok = await runJob(P(), st.exists ? 'Unlocking vault' : 'Creating vault', () => call(st.exists ? 'vaultUnlock' : 'vaultSetup', pw).then(() => true));
      if (!ok) { p1.value = ''; p1.focus(); return; }
      if (loc.pendingHide) { const paths = loc.pendingHide; delete loc.pendingHide; await A.hidePaths(paths); }
      vault(loc, view);
    };
    $('#go', view).onclick = submit;
    $$('input', view).forEach((i) => { i.onkeydown = (e) => { if (e.key === 'Enter') submit(); }; });
    return;
  }
  const list = await call('vaultList');
  const sel = new Set();
  const draw = () => {
    view.innerHTML = `<div class="page">${vaultTabs('vault')}${pageHead('Vault', `${list.length} hidden item${list.length === 1 ? '' : 's'}. They exist only as encrypted blobs in Xfiler’s private store. Previews are decrypted in memory.`)}
      <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="add">${icon('plus')}Hide files</button><button class="btn quiet" id="restore" ${sel.size ? '' : 'disabled'}>${icon('unlock')}Restore</button><button class="btn quiet" id="del" ${sel.size ? '' : 'disabled'}>${icon('trash')}Delete forever</button><span style="flex:1"></span><button class="btn quiet" id="pw">${icon('key')}Change password</button><button class="btn quiet" id="second">${icon('plus')}Add another vault</button><button class="btn ghost" id="lock">${icon('lock')}Lock now</button></p>
      ${list.length ? `<div class="vgrid">${list.map((it, k) => `<div class="vcell ${sel.has(it.id) ? 'sel' : ''}" data-k="${k}" tabindex="0"><div class="ph">${it.cat === 'images' ? `<span data-thumb="${k}">${icon('images')}</span>` : catDot(it.cat)}</div><div class="cap" title="${esc(it.name)}">${esc(it.name)}<br><small style="color:var(--muted)">${fmtSize(it.size)}</small></div></div>`).join('')}</div>`
        : `<div class="empty">${icon('eyeoff')}<p>Nothing hidden yet. Select files anywhere and choose “Hide”, or use “Hide files”.</p></div>`}</div>`;
    $('#add', view).onclick = () => { toast('Open any folder, select files, then choose Hide'); A.openDir(A.S.info.home); };
    $('#lock', view).onclick = async () => { await call('vaultLock'); vault(loc, view); };
    bindTabs(view);
    $('#second', view).onclick = async () => {
      const n = await passwordBox({ title: 'Add another vault', text: 'A different password opens a completely separate vault. Use it as a decoy: if you are ever forced to unlock, give this password. On disk, vaults look identical — nobody can tell how many exist or which one is real.', confirm: true });
      if (!n) return;
      const ok = await runJob(P(), 'Creating vault', () => call('vaultAddSecond', n.password).then(() => true)); if (ok) toast('Second vault created. Open it by unlocking with its password.');
    };
    $('#pw', view).onclick = async () => {
      const o = await passwordBox({ title: 'Current vault password' }); if (!o) return;
      const n = await passwordBox({ title: 'New vault password', confirm: true }); if (!n) return;
      const ok = await runJob(P(), 'Re-sealing vault key', () => call('vaultChangePassword', o.password, n.password).then(() => true)); if (ok) toast('Vault password changed');
    };
    $('#restore', view).onclick = async () => {
      const choice = await modal({ title: 'Restore files', body: '<p>Put the files back where they came from, or pick a folder.</p>', actions: [{ label: 'Cancel', value: null }, ...(P().kind === 'desktop' ? [{ label: 'Choose folder…', value: 'pick' }] : []), { label: 'Original location', value: 'orig', cls: '' }] });
      if (!choice) return; let dest = null;
      if (choice === 'pick') { dest = await call('pickFolder'); if (!dest) return; }
      const r = await runJob(P(), 'Restoring', (id) => call('vaultRestore', [...sel], dest, id));
      if (r) { toast(`Restored ${r.length} item${r.length === 1 ? '' : 's'}`); vault(loc, view); A.refreshCounts(); }
    };
    $('#del', view).onclick = async () => { if (await confirmBox('Delete forever?', `${sel.size} hidden item(s) will be destroyed. They cannot be recovered.`, 'Delete forever', true)) { await call('vaultDelete', [...sel]); vault(loc, view); } };
    $$('.vcell', view).forEach((c) => {
      const it = list[+c.dataset.k];
      c.onclick = (e) => { if (e.ctrlKey || e.metaKey || sel.size) { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); draw(); } else preview(it); };
      c.oncontextmenu = (e) => { e.preventDefault(); sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); draw(); };
      c.onkeydown = (e) => { if (e.key === 'Enter') preview(it); if (e.key === ' ') { e.preventDefault(); sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); draw(); } };
    });
    // lazy decrypt thumbnails (memory only), a few at a time
    (async () => { for (const s of $$('[data-thumb]', view)) { const it = list[+s.dataset.thumb]; if (it.size > 25 * 1024 * 1024) continue; try { const u = await thumbUrl(it); if (document.body.contains(s)) s.replaceWith(h(`<img alt="" src="${u}">`)); } catch { break; } } })();
  };
  const thumbs = new Map();
  async function thumbUrl(it) {
    if (thumbs.has(it.id)) return thumbs.get(it.id);
    const u = await P().vaultUrl(it.id);
    if (P().kind !== 'desktop') { // object URL is revoked on next call; snapshot to a small canvas
      const img = await new Promise((ok, ko) => { const m = new Image(); m.onload = () => ok(m); m.onerror = ko; m.src = u; });
      const c = document.createElement('canvas'); const s = Math.min(1, 260 / Math.max(img.naturalWidth || 260, img.naturalHeight || 260)); c.width = (img.naturalWidth || 260) * s; c.height = (img.naturalHeight || 260) * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', 0.8); thumbs.set(it.id, d); return d;
    }
    thumbs.set(it.id, u); return u;
  }
  function preview(it) {
    const media = list.filter((x) => ['images', 'videos', 'music'].includes(x.cat) && x.cat === it.cat).map((x) => ({ ...x, vaultId: x.id }));
    if (!media.length || !['images', 'videos', 'music'].includes(it.cat)) { toast('Preview supports images, video and audio. Restore other files to open them.'); return; }
    openViewer(A.S, media, media.findIndex((x) => x.id === it.id), { actions: [{ label: 'Restore to original folder', icon: 'unlock', run: async (x, v) => { const r = await runJob(P(), 'Restoring', (id) => call('vaultRestore', [x.id], null, id)); if (r) { toast('Restored'); v.remove(); list.splice(list.findIndex((y) => y.id === x.id), 1); } } }], onClose: () => draw() });
  }
  draw();
}

/* ---------- recycle bin ---------- */
async function recycle(loc, view) {
  const list = (await call('trashList')).sort((a, b) => b.deletedAt - a.deletedAt);
  const sel = new Set();
  const draw = () => {
    view.innerHTML = `<div class="page">${pageHead('Recycle bin', A.S.settings.recycleBin ? 'Deleted items wait here until you restore them or empty the bin.' : 'The recycle bin is switched off, so deletions are permanent. Turn it on in the side menu.')}
      <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="res" ${sel.size ? '' : 'disabled'}>${icon('refresh')}Restore</button><button class="btn quiet" id="rm" ${sel.size ? '' : 'disabled'}>${icon('trash')}Delete selected</button><span style="flex:1"></span><button class="btn danger" id="empty" ${list.length ? '' : 'disabled'}>Empty bin</button></p>
      <div class="card">${list.length ? `<div class="rows">${list.map((it, k) => `<label class="r"><input type="checkbox" data-k="${k}" ${sel.has(it.id) ? 'checked' : ''}>${catDot(it.isDir ? 'folder' : catOf(it.name))}<div class="t"><div>${esc(it.name)}</div><small>From ${esc(A.parentOf(it.from))} · deleted ${fmtDate(it.deletedAt)}</small></div><span class="v">${fmtSize(it.size)}</span></label>`).join('')}</div>` : `<div class="empty">${icon('trash')}<p>The bin is empty.</p></div>`}</div></div>`;
    $$('[data-k]', view).forEach((c) => { c.onchange = () => { const id = list[+c.dataset.k].id; c.checked ? sel.add(id) : sel.delete(id); draw(); }; });
    $('#res', view).onclick = async () => { await call('trashRestore', [...sel]); toast('Restored'); A.refreshCounts(); recycle(loc, view); };
    $('#rm', view).onclick = async () => { if (await confirmBox('Delete permanently?', `${sel.size} item(s) will be removed for good.`, 'Delete', true)) { await call('trashEmpty', [...sel]); A.refreshCounts(); recycle(loc, view); } };
    $('#empty', view).onclick = async () => { if (await confirmBox('Empty the recycle bin?', `${list.length} item(s), ${fmtSize(list.reduce((a, x) => a + x.size, 0))}, will be removed for good.`, 'Empty bin', true)) { await call('trashEmpty'); A.refreshCounts(); recycle(loc, view); } };
  };
  draw();
}

/* ---------- network ---------- */
async function network(loc, view) {
  if (P().kind !== 'desktop') {
    const last = localStorage.getItem('xf.pc') || '';
    view.innerHTML = `<div class="page">${pageHead('Connect to PC', 'Start “View on PC” in Xfiler on your computer, then enter the address and PIN it shows. Both devices must be on the same Wi-Fi.')}
      <div class="card"><div class="field"><label>PC address</label><input id="u" placeholder="http://192.168.1.20:8686" value="${esc(last)}" inputmode="url"></div><button class="btn" id="go">${icon('pc')}Open PC files</button></div></div>`;
    $('#go', view).onclick = () => { let u = $('#u', view).value.trim(); if (!u) return; if (!/^https?:/.test(u)) u = 'http://' + u; localStorage.setItem('xf.pc', u); window.open(u, '_blank'); };
    return;
  }
  const st = await call('shareStatus');
  view.innerHTML = `<div class="page">${pageHead('View on PC / LAN share', 'Share a folder over your local Wi-Fi. Phones and other computers open the address in a browser and enter the PIN. Stop sharing when you are done.')}
    ${st.running ? `<div class="chest" style="margin-bottom:14px"><div class="sub">Sharing ${esc(st.root)}</div><div class="free" style="font-size:44px;margin:8px 0">PIN ${esc(st.pin)}</div>${st.urls.map((u) => `<div style="font-size:18px;margin:4px 0"><b>${esc(u)}</b></div>`).join('') || '<div>No network connection found.</div>'}<div class="actions" style="margin-top:14px"><button class="btn danger" id="stop">Stop sharing</button></div></div>`
      : `<div class="card"><div class="field"><label>Folder to share</label><div style="display:flex;gap:8px"><input id="root" style="flex:1" value="${esc(A.S.info.home)}"><button class="btn quiet" id="pick">Browse…</button></div></div>
         <div class="field"><label>Port</label><input id="port" type="number" value="8686" min="1024" max="65535" style="max-width:140px"></div>
         <label class="check"><input type="checkbox" id="up"> Allow uploads into the shared folder</label>
         <button class="btn" id="start" style="margin-top:8px">${icon('network')}Start sharing</button></div>`}
    <div class="card"><h3>How it stays safe</h3><p class="lead" style="margin:0">Only devices on your network can reach it, a new 6-digit PIN is made each time, browsing is limited to the folder you chose, and Xfiler’s vault and recycle bin are never served.</p></div></div>`;
  if (st.running) $('#stop', view).onclick = async () => { await call('shareStop'); network(loc, view); };
  else {
    $('#pick', view).onclick = async () => { const p = await call('pickFolder'); if (p) $('#root', view).value = p; };
    $('#start', view).onclick = async () => { try { await call('shareStart', { root: $('#root', view).value, port: +$('#port', view).value, allowUpload: $('#up', view).checked }); network(loc, view); } catch (e) { errToast(e); } };
  }
}

/* ---------- logger ---------- */
async function logger(loc, view) {
  const list = await call('loggerList');
  view.innerHTML = `<div class="page">${pageHead('New files logger', P().kind === 'desktop' ? 'Watches Downloads, Desktop, Documents, Pictures, Videos and Music while Xfiler is open, and lists files as they arrive.' : 'Lists files created while Xfiler is open.')}
    <p><button class="btn quiet" id="clr" ${list.length ? '' : 'disabled'}>Clear list</button></p>
    <div class="card">${list.length ? `<div class="rows">${list.map((it, k) => `<div class="r" data-k="${k}" style="cursor:pointer">${catDot(it.cat)}<div class="t"><div>${esc(it.name)}</div><small>${esc(A.parentOf(it.path))}</small></div><span class="v">${fmtSize(it.size)}<br>${new Date(it.time).toLocaleTimeString()}</span></div>`).join('')}</div>` : `<div class="empty">${icon('logger')}<p>No new files yet. Downloads and screenshots will show up here.</p></div>`}</div></div>`;
  $('#clr', view).onclick = async () => { await call('loggerClear'); A.S.counts.logger = 0; logger(loc, view); };
  $$('[data-k]', view).forEach((r) => { r.onclick = () => A.openDir(A.parentOf(list[+r.dataset.k].path)); });
}

/* ---------- settings ---------- */
async function settings(loc, view) {
  const s = A.S.settings;
  const sw = (k, t, d) => `<label class="r"><div class="t"><div>${t}</div>${d ? `<small>${d}</small>` : ''}</div><span class="sw"><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></span></label>`;
  const sel = (k, t, opts) => `<div class="r"><div class="t"><div>${t}</div></div><select data-s="${k}" class="btn quiet" style="height:34px">${opts.map(([v, l]) => `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  view.innerHTML = `<div class="page">${pageHead('Settings')}
    <div class="card"><h3>Display</h3><div class="rows">
      ${sel('theme', 'Theme', [['crystal', 'Crystal (glass, light)'], ['crystal-night', 'Crystal Night (glass, dark)'], ['ocean', 'Ocean (solid, light)'], ['midnight', 'Midnight (solid, dark)']])}
      ${sw('crystalViewer', 'Crystal image viewer', 'Blurred, glass-style backdrop behind photos')}
      ${sw('showHidden', 'Show hidden files', 'Files and folders that start with “.”')}
      ${P().kind === 'desktop' ? sw('systemHidden', 'Show system files', 'pagefile, $Recycle.Bin and similar') : ''}
      ${sw('thumbnails', 'Thumbnails', 'Show picture previews in folders')}
      ${sw('showFolderIcons', 'Icons on special folders', 'Camera, Downloads, Music and others')}
    </div></div>
    <div class="card"><h3>Files</h3><div class="rows">
      ${sw('recycleBin', 'Recycle bin', 'Deleted items can be restored until you empty the bin')}
      ${sw('confirmDelete', 'Ask before deleting')}
      ${sw('secureDelete', 'Overwrite originals after encrypting or hiding', 'Makes recovery harder; on SSDs and phone storage it is best effort')}
      ${sel('zipLevel', 'Zip compression', [['0', 'Store (fastest)'], ['3', 'Fast'], ['6', 'Balanced'], ['9', 'Smallest']])}
      <div class="r"><div class="t"><div>Home folder</div><small>${esc(s.homeDir)}</small></div><button class="btn quiet" data-dir="homeDir">Change</button></div>
      <div class="r"><div class="t"><div>Download folder</div><small>${esc(s.downloadPath)}</small></div><button class="btn quiet" data-dir="downloadPath">Change</button></div>
    </div></div>
    <div class="card"><h3>Security</h3><div class="rows">
      <div class="r"><div class="t"><div>App lock</div><small>${s.appLock ? 'A PIN is asked when Xfiler starts' : 'Off'}</small></div><button class="btn quiet" id="lock">${s.appLock ? 'Turn off' : 'Set PIN'}</button></div>
      ${sel('vaultAutoLockMin', 'Lock vault automatically after', [['1', '1 minute'], ['5', '5 minutes'], ['15', '15 minutes'], ['60', '1 hour'], ['0', 'Never (until app closes)']])}
      <div class="r"><div class="t"><div>Vault</div><small>Change password, lock or open</small></div><button class="btn quiet" id="vault">Open vault</button></div>
    </div></div>
    <div class="card"><h3>Notifications & history</h3><div class="rows">
      ${sw('loggerNotify', 'Notify about new files', 'Short message when the logger sees a new file')}
      ${sw('cleanHistoryOnExit', 'Forget open tabs on exit')}
    </div></div>
    <div class="card"><h3>Diagnostics</h3><div class="rows"><div class="r"><div class="t"><div>Recent errors</div><small id="errs">${(() => { try { const l = JSON.parse(localStorage.getItem('xf.errors') || '[]'); return l.length ? l.slice(0, 8).map((x) => esc(new Date(x.t).toLocaleString() + ' — ' + x.m)).join('<br>') : 'None recorded'; } catch { return 'None recorded'; } })()}</small></div><button class="btn quiet" id="cperr">Copy</button></div></div></div>
    <div class="card"><h3>Help</h3><div class="rows"><a class="r" href="#" id="man">User manual</a><a class="r" href="#" id="abt">About Xfiler</a><a class="r" href="#" id="reset">Reset settings</a></div></div></div>`;
  const save = async (patch) => { A.S.settings = await call('setSettings', patch); if ('theme' in patch) A.applyTheme(); };
  $$('[data-k]', view).forEach((c) => { c.onchange = () => save({ [c.dataset.k]: c.checked }); });
  $$('[data-s]', view).forEach((c) => { c.onchange = () => save({ [c.dataset.s]: /^\d+$/.test(c.value) ? +c.value : c.value }); });
  $$('[data-dir]', view).forEach((b) => { b.onclick = async () => { const p = P().kind === 'desktop' ? await call('pickFolder') : await promptBox('Folder path', 'Full path', s[b.dataset.dir]); if (p) { await save({ [b.dataset.dir]: p }); settings(loc, view); } }; });
  $('#vault', view).onclick = () => A.go({ page: 'vault' });
  $('#cperr', view).onclick = async () => { const t = `Xfiler ${XF_VERSION} (${P().kind}) ${navigator.userAgent}\n` + (localStorage.getItem('xf.errors') || '[]'); try { await navigator.clipboard.writeText(t); toast('Copied — paste it to the developer'); } catch { call('copyText', t).then(() => toast('Copied')).catch(() => toast('Copy failed', true)); } };
  $('#man', view).onclick = (e) => { e.preventDefault(); A.go({ page: 'help' }); };
  $('#abt', view).onclick = (e) => { e.preventDefault(); A.go({ page: 'about' }); };
  $('#reset', view).onclick = async (e) => { e.preventDefault(); if (await confirmBox('Reset settings?', 'Display, file and security preferences go back to defaults. The vault is not touched.', 'Reset')) { await save({ theme: 'ocean', showHidden: false, thumbnails: true, recycleBin: true, confirmDelete: true, zipLevel: 6, viewMode: 'grid', sortBy: 'name', sortDir: 'asc', crystalViewer: true }); settings(loc, view); } };
  $('#lock', view).onclick = async () => {
    if (s.appLock) { await save({ appLock: false, lockHash: null }); return settings(loc, view); }
    const r = await passwordBox({ title: 'Set app PIN', text: 'Asked every time Xfiler starts. For real protection of files, use the vault.', confirm: true }); if (!r) return;
    const { argon2id } = await import('hash-wasm');
    const lockHash = await argon2id({ password: r.password, salt: crypto.getRandomValues(new Uint8Array(16)), parallelism: 1, iterations: 3, memorySize: 19456, hashLength: 32, outputType: 'encoded' });
    await save({ appLock: true, lockHash }); toast('App lock is on'); settings(loc, view);
  };
}

/* ---------- note editor ---------- */
async function editor(loc, view) {
  if (!loc.path) {
    view.innerHTML = `<div class="page">${pageHead('Note editor', 'Open a text file from any folder, or start a new note in Documents.')}<p><button class="btn" id="new">${icon('plus')}New note</button></p></div>`;
    $('#new', view).onclick = async () => { const dir = (A.S.info.known.find((k) => /documents/i.test(k.name)) || { path: A.S.info.home }).path; const n = await promptBox('New note', 'File name', `Note ${new Date().toISOString().slice(0, 10)}.txt`); if (!n) return; try { const p = await call('newFile', dir, n); A.go({ page: 'editor', path: p }, { replace: true }); } catch (e) { errToast(e); } };
    return;
  }
  let text; try { text = await call('readText', loc.path); } catch (e) { view.innerHTML = `<div class="empty">${icon('note')}<p>${esc(e.message)}</p></div>`; return; }
  view.innerHTML = `<div class="editor"><div class="bar"><span class="t">${esc(A.baseName(loc.path))}</span><span id="st" style="color:var(--muted);font-size:13px"></span><button class="ibtn sm" id="wrap" title="Word wrap">${icon('list')}</button><button class="btn" id="save">Save</button></div><textarea spellcheck="false" aria-label="File contents"></textarea></div>`;
  const ta = $('textarea', view); ta.value = text; let dirty = false;
  const st = $('#st', view);
  ta.oninput = () => { dirty = true; st.textContent = 'Unsaved changes'; };
  ta.onkeydown = (e) => { if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('\t', ta.selectionStart, ta.selectionEnd, 'end'); ta.oninput(); } if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } };
  const save = async () => { try { await call('writeText', loc.path, ta.value); dirty = false; st.textContent = 'Saved'; toast('Saved'); } catch (e) { errToast(e); } };
  $('#save', view).onclick = save;
  let wrap = true; $('#wrap', view).onclick = () => { wrap = !wrap; ta.style.whiteSpace = wrap ? 'pre-wrap' : 'pre'; };
  ta.focus();
}

/* ---------- archive browser ---------- */
async function archive(loc, view) {
  view.innerHTML = `<div class="page">${pageHead(A.baseName(loc.path), 'Reading archive…')}</div>`;
  const list = await runJob(P(), 'Reading archive', () => call('listArchive', loc.path)); if (!list) return;
  const total = list.reduce((a, x) => a + (x.size || 0), 0);
  view.innerHTML = `<div class="page">${pageHead(A.baseName(loc.path), `${list.filter((x) => !x.isDir).length} files, ${fmtSize(total)} when extracted.`)}
    <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="all">${icon('unzip')}Extract all here</button><button class="btn quiet" id="some">Extract ticked</button>${P().kind === 'desktop' ? '<button class="btn quiet" id="to">Extract to…</button>' : ''}</p>
    <div class="card"><div class="rows">${list.map((e, k) => `<label class="r"><input type="checkbox" data-k="${k}">${catDot(e.isDir ? 'folder' : catOf(e.name))}<div class="t"><div>${esc(e.name)}</div></div><span class="v">${e.isDir ? '' : fmtSize(e.size)}${e.compressed && e.size ? ` · ${Math.max(0, Math.round(100 - (e.compressed / e.size) * 100))}% saved` : ''}</span></label>`).join('')}</div></div></div>`;
  const dest = A.parentOf(loc.path);
  $('#all', view).onclick = () => A.extractHere(loc.path, dest);
  const to = $('#to', view); if (to) to.onclick = async () => { const d = await call('pickFolder'); if (d) A.extractHere(loc.path, d); };
  $('#some', view).onclick = async () => {
    const only = $$('input:checked', view).map((c) => list[+c.dataset.k].name.replace(/\/$/, '')); if (!only.length) return toast('Tick files first');
    const r = await runJob(P(), 'Extracting', (id) => call('extract', loc.path, dest, { only }, id)); if (r) { toast(`Extracted to ${A.baseName(r)}`); A.openDir(r); }
  };
}

/* ---------- manual & about ---------- */
function md(src) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = []; let list = null, table = null;
  const flush = () => { if (list) { out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`); list = null; } if (table) { out.push(`<table class="mdt">${table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('')}</tr>`).join('')}</table>`); table = null; } };
  for (const line of src.split('\n')) {
    let m;
    if ((m = /^(#{1,3}) (.*)/.exec(line))) { flush(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); }
    else if ((m = /^\s*[-*] (.*)/.exec(line))) { if (!list || list.t !== 'ul') { flush(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); }
    else if ((m = /^\s*\d+\. (.*)/.exec(line))) { if (!list || list.t !== 'ol') { flush(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); }
    else if (/^\|/.test(line)) { if (/^\|[\s:-]+\|/.test(line) && /---/.test(line)) continue; if (!table) { flush(); table = []; } table.push(line.split('|').slice(1, -1).map((c) => c.trim())); }
    else if (!line.trim()) flush();
    else { flush(); out.push(`<p>${inline(line)}</p>`); }
  }
  flush(); return out.join('');
}
function help(loc, view) {
  view.innerHTML = `<div class="page manual" style="line-height:1.6;max-width:760px"><style>.manual h2{font-size:26px}.manual h3{margin-top:28px}.manual code{background:var(--surface-2);padding:1px 5px;border-radius:4px}.manual .mdt{border-collapse:collapse;width:100%;margin:10px 0}.manual .mdt td,.manual .mdt th{border:1px solid var(--line);padding:6px 10px;text-align:left;font-size:14px}.manual p,.manual li{color:var(--text)}</style>${md(manual)}</div>`;
}
async function about(loc, view) {
  const v = P().kind === 'desktop' ? await call('appVersion').catch(() => XF_VERSION) : XF_VERSION;
  view.innerHTML = `<div class="page"><div class="vault-gate" style="max-width:520px"><img src="icon.png" alt="" style="width:96px;height:96px;border-radius:24px"><h2 style="font-size:34px;margin-top:14px">Xfiler</h2><p class="lead" style="margin:4px auto">Version ${esc(v)} · ${esc(P().kind)}</p>
    <div class="card" style="text-align:left;margin-top:20px"><dl class="kv"><dt>Made by</dt><dd>${COMPANY}</dd><dt>Studio</dt><dd>${COMPANY_PLACE}</dd><dt>Encryption</dt><dd>AES-256-GCM in 1 MiB authenticated chunks, Argon2id key derivation, per-file random keys</dd><dt>Open source parts</dt><dd>Electron, Capacitor, fflate (MIT), hash-wasm (MIT), Anek Latin font by Ek Type (OFL)</dd></dl></div>
    <p class="lead">© ${new Date().getFullYear()} ${COMPANY}. All rights reserved.</p></div></div>`;
}
