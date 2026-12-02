/* Xfiler crystal media viewer — AntonInnovaticA Labs */
import { icon } from './icons.js';
import { $, $$, h, esc, toast } from './lib.js';
import { fmtSize, fmtDate } from '../core/util.js';

/**
 * list: [{name, path, size, mtime, cat, vaultId?}]
 * opts.onDelete(item), opts.actions: extra [{icon,label,run(item)}]
 */
export function openViewer(S, list, index = 0, opts = {}) {
  const P = S.P;
  let i = index, z = 1, fitZ = 1, rot = 0, flipX = 1, tx = 0, ty = 0, nat = { w: 0, h: 0 }, show = null, adj = { b: 100, c: 100, s: 100, hue: 0 };
  let mode = S.settings.crystalViewer === false ? 'dark' : (localStorage.getItem('xf.vmode') || 'crystal');
  const el = h(`<div class="viewer mode-${mode}" role="dialog" aria-label="Media viewer">
    <div class="backdrop"></div>
    <div class="vbar"><button class="ibtn" data-v="close" aria-label="Close viewer">${icon('back')}</button>
      <div class="title"><b></b><small></small></div>
      <button class="ibtn" data-v="mode" aria-label="Background style" title="Background: crystal / dark / checker">${icon('crystal')}</button>
      <button class="ibtn" data-v="adjust" aria-label="Adjust" title="Adjust (A)">${icon('sliders')}</button>
      <button class="ibtn" data-v="info" aria-label="Details" title="Details (I)">${icon('info')}</button>
      <button class="ibtn" data-v="menu" aria-label="More">${icon('more')}</button></div>
    <div class="stage"></div>
    <button class="nav l glass" data-v="prev" aria-label="Previous">${icon('back')}</button><button class="nav r glass" data-v="next" aria-label="Next">${icon('fwd')}</button>
    <div class="hint glass"></div>
    <div class="dock glass" role="toolbar">
      <button class="ibtn" data-v="zout" aria-label="Zoom out">${icon('zoomout')}</button><span class="zoomv">100%</span><button class="ibtn" data-v="zin" aria-label="Zoom in">${icon('zoomin')}</button>
      <button class="ibtn" data-v="fit" aria-label="Fit to screen" title="Fit (0)">${icon('fit')}</button><button class="ibtn" data-v="rot" aria-label="Rotate" title="Rotate (R)">${icon('rotate')}</button><button class="ibtn" data-v="flip" aria-label="Flip" title="Flip (F)">${icon('flip')}</button>
      <button class="ibtn" data-v="play" aria-label="Slideshow" title="Slideshow (Space)">${icon('play')}</button></div>
    <div class="strip"></div></div>`);
  document.body.append(el);
  const stage = $('.stage', el); const hint = $('.hint', el);
  const imgs = list.filter((x) => x.cat === 'images');
  const flash = (t) => { hint.textContent = t; hint.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => hint.classList.remove('on'), 700); };
  const urlOf = async (it) => (it.vaultId ? P.vaultUrl(it.vaultId) : P.fileUrl(it.path));
  let panel = null;

  function apply() {
    const m = stage.firstElementChild; if (!m || m.tagName !== 'IMG') return;
    m.style.transform = `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) rotate(${rot}deg) scale(${z * flipX}, ${z})`;
    m.style.filter = `brightness(${adj.b}%) contrast(${adj.c}%) saturate(${adj.s}%) hue-rotate(${adj.hue}deg)`;
    $('.zoomv', el).textContent = Math.round(z * 100) + '%';
  }
  function fit() {
    const r = stage.getBoundingClientRect(); const sw = rot % 180 ? nat.h : nat.w, sh = rot % 180 ? nat.w : nat.h;
    fitZ = Math.min((r.width - 40) / sw, (r.height - 30) / sh, 1) || 1; z = fitZ; tx = ty = 0; apply();
  }
  async function load() {
    const it = list[i]; if (!it) return;
    rot = 0; flipX = 1; adj = { b: 100, c: 100, s: 100, hue: 0 };
    $('.title b', el).textContent = it.name;
    $('.title small', el).textContent = `${i + 1} of ${list.length} · ${fmtSize(it.size)}${it.mtime ? ' · ' + fmtDate(it.mtime) : ''}`;
    stage.innerHTML = ''; el.classList.remove('playing');
    const isImg = it.cat === 'images';
    $('.dock', el).style.display = isImg ? '' : 'none'; $('.strip', el).style.display = isImg && imgs.length > 1 ? '' : 'none';
    $$('[data-v=adjust],[data-v=mode]', el).forEach((b) => { b.style.display = isImg ? '' : 'none'; });
    let url; try { url = await urlOf(it); } catch (e) { toast(e.message, true); return; }
    if (list[i] !== it) return;
    $('.backdrop', el).style.backgroundImage = isImg ? `url("${url}")` : 'linear-gradient(135deg,#102037,#1b6e8a 60%,#6b4f1a)';
    if (isImg) {
      const m = new Image(); m.alt = it.name; m.draggable = false; m.decoding = 'async';
      m.onload = () => { nat = { w: m.naturalWidth || 800, h: m.naturalHeight || 600 }; m.style.width = nat.w + 'px'; m.style.height = nat.h + 'px'; fit(); if (panel === 'info') infoPanel(); };
      m.onerror = () => { stage.innerHTML = '<div class="hint glass on">This image format cannot be shown here</div>'; };
      m.src = url; stage.append(m);
    } else if (it.cat === 'videos') {
      const v = h(`<video controls autoplay playsinline style="max-width:96%;max-height:96%;transform:translate(-50%,-50%)"></video>`); v.src = url; stage.append(v);
    } else {
      const card = h(`<div class="audio-card glass"><div class="disc"></div><h3 style="margin:0 0 4px">${esc(it.name.replace(/\.[^.]+$/, ''))}</h3><p style="opacity:.7;margin:0 0 16px">${i + 1} of ${list.length}</p><audio controls autoplay></audio></div>`);
      const a = $('audio', card); a.src = url; a.onplay = () => el.classList.add('playing'); a.onpause = () => el.classList.remove('playing'); a.onended = () => { if (i < list.length - 1) go(1); };
      stage.append(card);
    }
    $$('.strip img', el).forEach((t) => t.classList.toggle('on', +t.dataset.k === imgs.indexOf(it)));
    $('.strip img.on', el)?.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (panel === 'info') infoPanel();
  }
  async function buildStrip() {
    const s = $('.strip', el);
    for (const [k, it] of imgs.entries()) { const t = h(`<img alt="" data-k="${k}" loading="lazy">`); s.append(t); urlOf(it).then((u) => { t.src = u; }).catch(() => {}); t.onclick = () => { i = list.indexOf(it); load(); }; if (k > 300) break; }
  }
  const go = (d) => { const n = i + d; if (n < 0 || n >= list.length) { flash(n < 0 ? 'First item' : 'Last item'); return false; } i = n; load(); return true; };
  function zoomAt(f, cx, cy) {
    const r = stage.getBoundingClientRect(); const ox = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), oy = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const nz = Math.max(fitZ * 0.25, Math.min(z * f, 16)); const k = nz / z; tx = ox - (ox - tx) * k; ty = oy - (oy - ty) * k; z = nz; apply();
  }
  function infoPanel() {
    closePanel(false); panel = 'info'; const it = list[i];
    const p = h(`<div class="panel glass"><h4>Details</h4><dl class="kv"><dt>Name</dt><dd>${esc(it.name)}</dd>${nat.w && it.cat === 'images' ? `<dt>Dimensions</dt><dd>${nat.w} × ${nat.h} px (${((nat.w * nat.h) / 1e6).toFixed(1)} MP)</dd>` : ''}<dt>Size</dt><dd>${fmtSize(it.size)}</dd>${it.mtime ? `<dt>Modified</dt><dd>${fmtDate(it.mtime)}</dd>` : ''}<dt>${it.vaultId ? 'Status' : 'Location'}</dt><dd>${it.vaultId ? 'Inside the vault — decrypted in memory only' : esc(it.path)}</dd></dl></div>`);
    el.append(p);
  }
  function adjustPanel() {
    closePanel(false); panel = 'adjust';
    const row = (k, label, min, max) => `<label>${label}<span data-o="${k}">${adj[k]}</span></label><input type="range" min="${min}" max="${max}" value="${adj[k]}" data-k="${k}">`;
    const p = h(`<div class="panel glass"><h4>Adjust view</h4>${row('b', 'Brightness', 30, 200)}${row('c', 'Contrast', 30, 200)}${row('s', 'Saturation', 0, 250)}${row('hue', 'Hue', -180, 180)}<p style="font-size:12px;opacity:.75;margin:10px 0 8px">Preview only — your file is not changed.</p><button class="btn quiet" style="height:32px">Reset</button></div>`);
    $$('input', p).forEach((r) => { r.oninput = () => { adj[r.dataset.k] = +r.value; $(`[data-o=${r.dataset.k}]`, p).textContent = r.value; apply(); }; });
    $('button', p).onclick = () => { adj = { b: 100, c: 100, s: 100, hue: 0 }; adjustPanel(); apply(); };
    el.append(p);
  }
  function closePanel(reset = true) { $$('.panel', el).forEach((x) => x.remove()); if (reset) panel = null; }
  function slideshow() {
    if (show) { clearInterval(show); show = null; $('[data-v=play]', el).innerHTML = icon('play'); flash('Slideshow off'); return; }
    show = setInterval(() => { if (!go(1)) { i = -1; go(1); } }, 3500); $('[data-v=play]', el).innerHTML = icon('pause'); flash('Slideshow');
  }
  function close() { clearInterval(show); document.removeEventListener('keydown', keys, true); el.querySelectorAll('video,audio').forEach((m) => m.pause()); el.remove(); opts.onClose && opts.onClose(); }
  function more(e) {
    const it = list[i]; const r = e.currentTarget.getBoundingClientRect();
    const items = [
      ...(opts.actions || []).map((a) => ({ ...a, run: () => a.run(it, { close, remove: () => { list.splice(i, 1); if (!list.length) close(); else { i = Math.min(i, list.length - 1); load(); } } }) })),
      !it.vaultId && { label: 'Open with system app', icon: 'share', run: () => P.openExternal(it.path) },
      !it.vaultId && opts.onHide && { label: 'Hide in vault', icon: 'eyeoff', run: async () => { close(); opts.onHide(it); } },
      !it.vaultId && opts.onDelete && { label: 'Delete', icon: 'trash', danger: true, run: async () => { if (await opts.onDelete(it)) { list.splice(i, 1); if (!list.length) close(); else { i = Math.min(i, list.length - 1); load(); } } } },
    ].filter(Boolean);
    import('./lib.js').then(({ ctxMenu }) => ctxMenu(r.right - 220, r.bottom + 4, items));
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    ({ close, prev: () => go(-1), next: () => go(1), zin: () => zoomAt(1.25), zout: () => zoomAt(0.8), fit, play: slideshow, menu: () => more(e),
      rot: () => { rot = (rot + 90) % 360; fit(); flash(`${rot}°`); }, flip: () => { flipX *= -1; apply(); },
      info: () => (panel === 'info' ? closePanel() : infoPanel()), adjust: () => (panel === 'adjust' ? closePanel() : adjustPanel()),
      mode: () => { mode = { crystal: 'dark', dark: 'checker', checker: 'crystal' }[mode]; el.className = `viewer mode-${mode}`; localStorage.setItem('xf.vmode', mode); flash({ crystal: 'Crystal', dark: 'Dark', checker: 'Transparency grid' }[mode]); },
    })[b.dataset.v]?.();
  });
  // pointer: pan, pinch, swipe
  const pts = new Map(); let start = null, pinch = null, moved = false;
  stage.addEventListener('pointerdown', (e) => { if (list[i]?.cat !== 'images') return; stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false; start = { x: e.clientX, y: e.clientY, tx, ty, t: Date.now() }; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; } stage.classList.add('drag'); });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); zoomAt((pinch.z * (d / pinch.d)) / z, pinch.cx, pinch.cy); moved = true; return; }
    if (start) { const dx = e.clientX - start.x, dy = e.clientY - start.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true; if (z > fitZ * 1.01) { tx = start.tx + dx; ty = start.ty + dy; apply(); } }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId); stage.classList.remove('drag');
    if (pts.size < 2) pinch = null;
    if (start && pts.size === 0 && z <= fitZ * 1.01) { const dx = e.clientX - start.x; if (Math.abs(dx) > 60 && Date.now() - start.t < 600) go(dx < 0 ? 1 : -1); }
    if (pts.size === 0) start = null;
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', (e) => { if (list[i]?.cat !== 'images') return; if (z > fitZ * 1.05) fit(); else zoomAt(Math.max(2, 1 / z) , e.clientX, e.clientY); });
  stage.addEventListener('wheel', (e) => { if (list[i]?.cat !== 'images') return; e.preventDefault(); if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * 0.0018), e.clientX, e.clientY); }, { passive: false });
  addEventListener('resize', () => list[i]?.cat === 'images' && fit());
  function keys(e) {
    if (!document.body.contains(el)) return;
    if ($('.modal-wrap')) return;
    const k = e.key; const map = { Escape: () => (panel ? closePanel() : close()), ArrowRight: () => go(1), ArrowLeft: () => go(-1), '+': () => zoomAt(1.25), '=': () => zoomAt(1.25), '-': () => zoomAt(0.8), 0: fit, r: () => $('[data-v=rot]', el).click(), f: () => $('[data-v=flip]', el).click(), i: () => $('[data-v=info]', el).click(), a: () => $('[data-v=adjust]', el).click(), 1: () => { z = 1; tx = ty = 0; apply(); }, ' ': () => list[i]?.cat === 'images' && slideshow(), Delete: () => opts.onDelete && $('[data-v=menu]', el) && more({ currentTarget: $('[data-v=menu]', el) }) };
    if (map[k] && !(/INPUT|BUTTON/.test(e.target.tagName) && k === ' ')) { e.preventDefault(); e.stopPropagation(); map[k](); }
  }
  document.addEventListener('keydown', keys, true);
  buildStrip(); load(); $('[data-v=close]', el).focus();
  return { close };
}
