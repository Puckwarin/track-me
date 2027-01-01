import { getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook, state } from './state.js';
import { pushOverlay, removeOverlay } from './overlayStack.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const z = n => String(n).padStart(2, '0');
// วันที่ท้องถิ่น (toISOString เป็น UTC ทำให้ช่วงเช้าในไทยได้วันเมื่อวาน)
export function localDateStr(d = new Date()) { return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
export function parseLocal(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}
export function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${z(dt.getUTCMonth() + 1)}-${z(dt.getUTCDate())}`;
}
export function fmtDate(s) { return s ? parseLocal(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'; }
export function fmtDateTime(ts) {
  return new Date(ts).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export const isDateStr = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function isValidCalendarDate(s) {
  if (!isDateStr(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function addMonthsLocal(ymd, months) {
  const [y, m, d] = ymd.split('-').map(Number);
  const total = (y * 12 + (m - 1)) + Number(months || 0);
  const targetYear = Math.floor(total / 12);
  const targetMonth1 = ((total % 12) + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth1, 0)).getUTCDate();
  return `${String(targetYear).padStart(4, '0')}-${z(targetMonth1)}-${z(Math.min(d, lastDay))}`;
}
export function mondayOf(dateStr = localDateStr()) {
  const s = dateStr || localDateStr();
  const [y, m, d] = s.split('-').map(Number);
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(s, -wd);
}
export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const total = (y * 12 + (m - 1)) + Number(delta || 0);
  const targetYear = Math.floor(total / 12);
  const targetMonth1 = ((total % 12) + 12) % 12 + 1;
  return `${String(targetYear).padStart(4, '0')}-${z(targetMonth1)}`;
}
export function monthEndDate(ym) {
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, '0')}-${z(m)}-${z(lastDay)}`;
}
export const toNum = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
export const numField = (root, id) => toNum(root.querySelector('#' + id).value);
export const round1 = n => Math.round(n * 10) / 10;

export function downloadFile(name, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const csvCell = v => {
  const isNumber = typeof v === 'number' && Number.isFinite(v);
  let s = v == null ? '' : String(v);
  // Preserve real numeric values (including negatives); neutralize text that
  // spreadsheet applications may interpret as a formula after whitespace.
  if (!isNumber && /^[\s\u0000-\u001f]*[=+@-]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
// BOM ให้ Excel อ่านภาษาไทย (UTF-8) ถูกต้อง
export function toCsv(rows) { return '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'); }

const TOAST_DURATION_MS = 3200;
const TOAST_MAX_VISIBLE = 4;
const TOAST_STACK_GAP = 8;
const liveToasts = [];
const toastTimers = new WeakMap();

function pruneLiveToasts() {
  for (let i = liveToasts.length - 1; i >= 0; i--) {
    const node = liveToasts[i];
    if (!node || node._tmDismissed || node.isConnected === false) {
      const tid = toastTimers.get(node);
      if (tid) clearTimeout(tid);
      toastTimers.delete(node);
      liveToasts.splice(i, 1);
    }
  }
}

function reflowToasts() {
  pruneLiveToasts();
  let offset = 0;
  for (let i = liveToasts.length - 1; i >= 0; i--) {
    const node = liveToasts[i];
    if (node.style?.setProperty) node.style.setProperty('--toast-offset', `${offset}px`);
    if (node.dataset) node.dataset.toastIndex = String(liveToasts.length - 1 - i);
    const rectH = typeof node.getBoundingClientRect === 'function'
      ? Number(node.getBoundingClientRect()?.height) || 0
      : 0;
    const height = Number(node.offsetHeight) || rectH || 44;
    offset += Math.round(height) + TOAST_STACK_GAP;
  }
}

function dismissToast(el, { skipReflow = false } = {}) {
  if (!el || el._tmDismissed) return;
  el._tmDismissed = true;
  const tid = toastTimers.get(el);
  if (tid) clearTimeout(tid);
  toastTimers.delete(el);
  const idx = liveToasts.indexOf(el);
  if (idx >= 0) liveToasts.splice(idx, 1);
  if (typeof el.remove === 'function') el.remove();
  if (!skipReflow) reflowToasts();
}

export function toast(msg, kind = 'ok') {
  pruneLiveToasts();
  while (liveToasts.length >= TOAST_MAX_VISIBLE) {
    dismissToast(liveToasts[0], { skipReflow: true });
  }
  const el = document.createElement('div');
  const toneClass = kind === 'err'
    ? 'bg-rose-600 text-white'
    : (kind === 'warn' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-white');
  el.className = `toast fixed left-1/2 -translate-x-1/2 z-[130] px-4 py-2.5 rounded-full text-sm shadow-lg max-w-[90vw] text-center ${toneClass}`;
  el.setAttribute('data-tm-toast', '');
  el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  liveToasts.push(el);
  reflowToasts();
  const timerId = setTimeout(() => dismissToast(el), TOAST_DURATION_MS);
  toastTimers.set(el, timerId);
  return el;
}

export function actionToast({
  title = '',
  message = '',
  actionText = 'ตกลง',
  cancelText = 'ปิด',
  tone = 'info',
  durationMs = 15000,
  onAction = null,
  onCancel = null
} = {}) {
  pruneLiveToasts();
  while (liveToasts.length >= TOAST_MAX_VISIBLE) {
    dismissToast(liveToasts[0], { skipReflow: true });
  }
  const el = document.createElement('div');
  const toneClass = tone === 'warn'
    ? 'bg-amber-900 text-white border border-amber-700'
    : 'bg-slate-800 text-white border border-slate-700';
  el.className = `toast fixed left-1/2 -translate-x-1/2 z-[130] px-4 py-3 rounded-2xl text-xs shadow-xl w-[min(92vw,30rem)] text-left ${toneClass}`;
  el.setAttribute('data-tm-toast', '');
  el.setAttribute('data-tm-action-toast', '');
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="space-y-2">
      ${title ? `<p class="font-bold text-sm text-white leading-snug">${esc(title)}</p>` : ''}
      ${message ? `<p class="text-xs text-slate-100 leading-relaxed whitespace-pre-line">${esc(message)}</p>` : ''}
      <div class="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        ${cancelText ? `<button type="button" data-toast-cancel class="min-h-[44px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium">${esc(cancelText)}</button>` : ''}
        ${actionText ? `<button type="button" data-toast-action class="min-h-[44px] px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold">${esc(actionText)}</button>` : ''}
      </div>
    </div>`;

  let settled = false;
  const finish = result => {
    if (settled) return;
    settled = true;
    dismissToast(el);
    if (result === 'action' && typeof onAction === 'function') onAction();
    if (result === 'cancel' && typeof onCancel === 'function') onCancel();
  };

  el.querySelector('[data-toast-action]')?.addEventListener('click', () => finish('action'));
  el.querySelector('[data-toast-cancel]')?.addEventListener('click', () => finish('cancel'));
  document.body.appendChild(el);
  liveToasts.push(el);
  reflowToasts();
  if (durationMs > 0) {
    const timerId = setTimeout(() => dismissToast(el), durationMs);
    toastTimers.set(el, timerId);
  }
  return { el, dismiss: () => dismissToast(el) };
}

export function trapFocus(el, { autoFocus = true } = {}) {
  const sel = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';
  const getNodes = () => [...el.querySelectorAll(sel)].filter(node => node.getClientRects().length);
  if (autoFocus) {
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      const nodes = getNodes();
      (nodes[0] || el).focus();
    });
  }
  const handler = e => {
    if (e.key !== 'Tab') return;
    const nodes = getNodes();
    if (!nodes.length) {
      e.preventDefault();
      el.focus();
      return;
    }
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  };
  el.addEventListener('keydown', handler);
  return () => el.removeEventListener('keydown', handler);
}

// Modal เล็ก ๆ ใช้ซ้ำได้
const openModals = new Set();

function closeSessionModals() {
  for (const close of [...openModals]) close(false);
}

registerAccountResetHook(closeSessionModals);

export function openModal(innerHtml, { wide = false, size = '', flush = false, staticBackdrop = false, closeOnEscape = !staticBackdrop, allowBackClose = true, onClose = null, boxClass = '' } = {}) {
  const sessionUid = state.uid;
  const sessionEpoch = getAuthEpoch();
  const widthClass = size === 'xl' ? 'max-w-5xl' : (size === 'lg' || wide ? 'max-w-2xl' : 'max-w-lg');
  const bodyClass = flush ? 'is-flush p-0 overflow-hidden flex flex-col' : 'overflow-y-auto p-6';
  const extraClass = boxClass ? ` ${boxClass}` : '';
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const el = document.createElement('div');
  el.className = 'modal-backdrop fixed inset-0 z-[85] flex items-center justify-center p-4';
  el.innerHTML = `<div class="modal-box bg-white w-full ${widthClass} ${bodyClass}${extraClass}" role="dialog" aria-modal="true">${innerHtml}</div>`;
  const box = el.firstElementChild;
  const heading = box.querySelector('h1, h2, h3, h4, h5, h6');
  box.tabIndex = -1;
  if (heading) {
    if (!heading.id) heading.id = `modal-title-${crypto.randomUUID()}`;
    box.setAttribute('aria-labelledby', heading.id);
  } else {
    box.setAttribute('aria-label', 'หน้าต่างโต้ตอบ');
  }
  document.body.appendChild(el);
  const releaseTrap = trapFocus(box);
  let closed = false;
  let overlayId = '';
  const onKey = e => {
    if (e.key === 'Escape' && closeOnEscape) {
      const modals = document.querySelectorAll('.modal-backdrop, .tm-modal-backdrop');
      if (modals.length && modals[modals.length - 1] !== el) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    }
  };
  const close = (arg = true) => {
    if (closed) return;
    closed = true;
    const isPlainOpts = Boolean(arg && typeof arg === 'object' && !('preventDefault' in arg) && !('target' in arg));
    const restoreFocus = arg === false ? false : (isPlainOpts && arg.restoreFocus === false ? false : true);
    const fromPopState = isPlainOpts ? Boolean(arg.fromPopState) : false;
    const skipHistoryBack = isPlainOpts ? Boolean(arg.skipHistoryBack) : (arg === false);
    openModals.delete(close);
    removeOverlay(overlayId, { fromPopState, skipHistoryBack });
    releaseTrap();
    document.removeEventListener('keydown', onKey);
    el.remove();
    if (typeof onClose === 'function') {
      try { onClose(); } catch {}
    }
    if (restoreFocus && trigger?.isConnected) trigger.focus();
  };
  overlayId = pushOverlay({
    close: opts => close({ ...opts, restoreFocus: true }),
    allowBackClose
  });
  openModals.add(close);
  const blockStaleInteraction = event => {
    if (!isAuthEpochCurrent(sessionEpoch, sessionUid) || closed) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      close(false);
    }
  };
  ['click', 'input', 'change', 'submit'].forEach(type => {
    el.addEventListener(type, blockStaleInteraction, true);
  });
  document.addEventListener('keydown', onKey);
  if (!staticBackdrop) {
    el.addEventListener('mousedown', e => { if (e.target === el) close(); });
  }
  $$('[data-close]', el).forEach(b => b.addEventListener('click', () => close()));
  return {
    el,
    close,
    box: el.firstElementChild,
    uid: sessionUid,
    epoch: sessionEpoch,
    isSessionCurrent: () => !closed && isAuthEpochCurrent(sessionEpoch, sessionUid)
  };
}

export function confirmDialog({
  title = 'ยืนยันการทำรายการ',
  message = '',
  confirmText = 'ยืนยัน',
  cancelText = 'ยกเลิก',
  danger = false
} = {}) {
  return new Promise(resolve => {
    let settled = false;
    let onEsc = null;
    let close = () => {};
    const finish = result => {
      if (settled) return;
      settled = true;
      if (onEsc) document.removeEventListener('keydown', onEsc);
      close();
      resolve(result);
    };
    const modal = openModal(`
      <div class="space-y-4">
        <div class="space-y-1.5">
          <h3 class="text-base font-bold text-slate-800">${esc(title)}</h3>
          ${message ? `<p class="text-sm text-slate-600 leading-relaxed break-words whitespace-pre-line">${esc(message)}</p>` : ''}
        </div>
        <div class="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" data-confirm-no class="btn btn-ghost min-h-[44px]">${esc(cancelText)}</button>
          <button type="button" data-confirm-yes class="btn ${danger ? 'btn-pink' : 'btn-primary'} min-h-[44px]">${esc(confirmText)}</button>
        </div>
      </div>`, { staticBackdrop: true, closeOnEscape: false, onClose: () => finish(false) });
    const { el } = modal;
    close = modal.close;
    const yesBtn = $('[data-confirm-yes]', el);
    const noBtn = $('[data-confirm-no]', el);
    yesBtn?.addEventListener('click', () => finish(true));
    noBtn?.addEventListener('click', () => finish(false));
    el.addEventListener('mousedown', e => { if (e.target === el) finish(false); });
    onEsc = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };
    document.addEventListener('keydown', onEsc);
    requestAnimationFrame(() => noBtn?.focus());
  });
}

export function noticeDialog({
  title = 'ไม่สามารถทำรายการได้',
  message = '',
  okText = 'เข้าใจแล้ว',
  actionText = '',
  tone = 'warn'
} = {}) {
  return new Promise(resolve => {
    let settled = false;
    let onEsc = null;
    let close = () => {};
    const finish = result => {
      if (settled) return;
      settled = true;
      if (onEsc) document.removeEventListener('keydown', onEsc);
      close();
      resolve(result);
    };
    const toneClass = tone === 'danger'
      ? 'border-rose-200 bg-rose-50/70 text-rose-900'
      : 'border-amber-200 bg-amber-50/70 text-amber-950';
    const modal = openModal(`
      <div class="space-y-4" role="alertdialog" aria-modal="true" aria-labelledby="tm-notice-title">
        <div class="space-y-2">
          <h3 id="tm-notice-title" class="text-base font-bold text-slate-800">${esc(title)}</h3>
          ${message ? `<div class="rounded-xl border ${toneClass} px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-line">${esc(message)}</div>` : ''}
        </div>
        <div class="flex flex-wrap justify-end gap-2 pt-1">
          ${actionText ? `<button type="button" data-notice-action class="btn btn-soft min-h-[44px]">${esc(actionText)}</button>` : ''}
          <button type="button" data-notice-ok class="btn btn-primary min-h-[44px]">${esc(okText)}</button>
        </div>
      </div>`, { staticBackdrop: true, closeOnEscape: false, onClose: () => finish(null) });
    const { el } = modal;
    close = modal.close;
    const okBtn = $('[data-notice-ok]', el);
    const actionBtn = $('[data-notice-action]', el);
    okBtn?.addEventListener('click', () => finish('ok'));
    actionBtn?.addEventListener('click', () => finish('action'));
    el.addEventListener('mousedown', e => { if (e.target === el) finish('ok'); });
    onEsc = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish('ok');
      }
    };
    document.addEventListener('keydown', onEsc);
    requestAnimationFrame(() => okBtn?.focus());
  });
}
