/* Xfiler UI helpers: dom, dialogs, toasts, jobs, menus. AntonInnovaticA Labs */
import { icon } from './icons.js';
import { fmtSize } from '../core/util.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

export function toast(msg, err = false) {
  let host = $('.toast-host'); if (!host) { host = h('<div class="toast-host" role="status" aria-live="polite"></div>'); document.body.append(host); }
  const t = h(`<div class="toast ${err ? 'err' : ''}">${esc(msg)}</div>`); host.append(t);
  setTimeout(() => t.remove(), err ? 6000 : 3200);
}
export const errToast = (e) => toast(e?.message?.replace(/^Error invoking remote method 'call': (Error: )?/, '') || String(e), true);

export function modal({ title, body = '', actions = [], wide = false, onOpen }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const w = h(`<div class="modal-wrap"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header>${esc(title)}</header><div class="body"></div><footer></footer></div></div>`);
    const b = $('.body', w); if (typeof body === 'string') b.innerHTML = body; else b.append(body);
    const close = (v) => { w.remove(); document.removeEventListener('keydown', key, true); prev && prev.focus && prev.focus(); resolve(v); };
    for (const a of actions) {
      const btn = h(`<button class="btn ${a.cls || 'quiet'}">${esc(a.label)}</button>`);
      btn.onclick = async () => { if (a.validate) { const ok = await a.validate(w); if (!ok) return; } close(a.value !== undefined ? (typeof a.value === 'function' ? a.value(w) : a.value) : a.label); };
      $('footer', w).append(btn);
    }
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); const p = $$('footer .btn', w).pop(); p && p.click(); } };
    document.addEventListener('keydown', key, true);
    w.addEventListener('mousedown', (e) => { if (e.target === w) close(null); });
    document.body.append(w);
    onOpen && onOpen(w, close);
    const f = $('input,select,textarea', w) || $('footer .btn:last-child', w); f && f.focus();
    if (f && f.select && f.type === 'text') { const v = f.value; const dot = v.lastIndexOf('.'); f.setSelectionRange(0, dot > 0 ? dot : v.length); }
  });
}
export const confirmBox = (title, text, okLabel = 'OK', danger = false) => modal({ title, body: `<p>${esc(text)}</p>`, actions: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, cls: danger ? 'danger' : '' }] });
export const promptBox = (title, label, value = '') => modal({
  title, body: `<div class="field"><label>${esc(label)}</label><input type="text" value="${esc(value)}" spellcheck="false"></div>`,
  actions: [{ label: 'Cancel', value: null }, { label: 'OK', value: (w) => $('input', w).value.trim(), cls: '' }],
});

export function strength(pw) {
  let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++; if (pw.length >= 16) s++;
  return Math.min(4, Math.floor(s * 0.75));
}
/** Password dialog. confirm=true asks twice and shows strength. */
export function passwordBox({ title, text = '', confirm = false, options = [] }) {
  const opts = options.map((o, i) => `<label class="check"><input type="checkbox" data-o="${o.key}" ${o.checked ? 'checked' : ''}> ${esc(o.label)}</label>`).join('');
  return modal({
    title,
    body: `${text ? `<p>${esc(text)}</p>` : ''}<div class="field"><label>Password</label><input type="password" class="p1" autocomplete="new-password"></div>${confirm ? '<div class="meter"><i style="width:0"></i></div><div class="strength">Use 12+ characters with a mix of words, numbers and symbols.</div><div class="field"><label>Type it again</label><input type="password" class="p2" autocomplete="new-password"></div>' : ''}${opts}`,
    onOpen: (w) => {
      if (!confirm) return;
      const lbl = ['Weak', 'Fair', 'Good', 'Strong', 'Very strong'], col = ['#e2574c', '#e09a3a', '#c9b23a', '#3c9d5f', '#1b6e8a'];
      $('.p1', w).oninput = (e) => { const s = strength(e.target.value); const m = $('.meter i', w); m.style.width = `${(s + 1) * 20}%`; m.style.background = col[s]; $('.strength', w).textContent = e.target.value ? `${lbl[s]} password` : ''; };
    },
    actions: [{ label: 'Cancel', value: null }, {
      label: 'Continue', cls: '',
      validate: (w) => { const a = $('.p1', w).value; if (!a) { toast('Enter a password', true); return false; } if (confirm && a !== $('.p2', w).value) { toast('Passwords do not match', true); return false; } return true; },
      value: (w) => ({ password: $('.p1', w).value, ...Object.fromEntries($$('[data-o]', w).map((c) => [c.dataset.o, c.checked])) }),
    }],
  });
}

export function ctxMenu(x, y, items) {
  $$('.ctx').forEach((c) => c.remove());
  const m = h('<div class="ctx" role="menu"></div>');
  for (const it of items) {
    if (it === '-') { m.append(h('<hr>')); continue; }
    if (!it || it.hidden) continue;
    const b = h(`<button role="menuitem" class="${it.danger ? 'danger' : ''}">${icon(it.icon || 'file')}<span>${esc(it.label)}</span></button>`);
    b.onclick = () => { m.remove(); it.run(); };
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
  m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  const k = (e) => { if (e.key === 'Escape') { m.remove(); document.removeEventListener('keydown', k); } };
  document.addEventListener('keydown', k);
  $('button', m)?.focus();
}

/* jobs with live progress */
let jobsHost;
const jobEls = new Map();
export function onProgress(d) {
  const el = jobEls.get(d.jobId); if (!el) return;
  if (d.label) $('.l', el).textContent = d.label;
  if (d.total) { $('.meter i', el).style.width = `${Math.min(100, (d.done / d.total) * 100)}%`; $('.n', el).textContent = `${fmtSize(d.done)} / ${fmtSize(d.total)}`; }
  else if (d.scanned != null) $('.n', el).textContent = `${d.scanned.toLocaleString()} items`;
}
export async function runJob(P, label, fn, { silent = false } = {}) {
  const id = 'j' + Math.random().toString(36).slice(2);
  let el;
  const timer = setTimeout(() => {
    if (!jobsHost) { jobsHost = h('<div class="jobs" aria-live="polite"></div>'); document.body.append(jobsHost); }
    el = h(`<div class="job"><span class="l">${esc(label)}</span><button class="ibtn sm" title="Cancel">${icon('close')}</button><span class="n" style="color:var(--muted);font-size:12px"></span><span></span><div class="meter"><i style="width:2%"></i></div></div>`);
    $('button', el).onclick = () => P.call('cancel', id);
    jobsHost.append(el); jobEls.set(id, el);
  }, 250);
  try { return await fn(id); }
  catch (e) { if (!silent && !/Cancelled/.test(e.message)) errToast(e); if (/Cancelled/.test(e.message)) toast('Cancelled'); return undefined; }
  finally { clearTimeout(timer); jobEls.delete(id); el && el.remove(); }
}
