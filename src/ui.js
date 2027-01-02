/* ============================================================
   Track Me — Shared UI Components
   Team 1: Design System & Shared UI Components
   ============================================================ */

import { esc, trapFocus, addDays, isDateStr, localDateStr, mondayOf, toast as sharedToast } from './util.js';
import { iconSvg } from './icons.js';
import { pushOverlay, removeOverlay } from './overlayStack.js';

function renderIcon(icon, size = 16) {
  if (!icon) return '';
  return iconSvg(icon, { size });
}

/* ---- Magic UI-inspired Vanilla JS Number Ticker ---- */
export function animateNumberTicker(el, targetValue, {
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 380
} = {}) {
  if (!el) return;
  const target = Number.isFinite(Number(targetValue)) ? Number(targetValue) : 0;
  const fmt = v => {
    const rounded = decimals > 0
      ? Number(v.toFixed(decimals))
      : Math.round(v);
    return `${prefix}${rounded.toLocaleString('th-TH', decimals > 0 ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : undefined)}${suffix}`;
  };

  const prevRaw = el.dataset.tickerValue;
  const prev = prevRaw !== undefined ? Number(prevRaw) : null;
  el.dataset.tickerValue = String(target);

  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prev === null || !Number.isFinite(prev) || prev === target || reduced || typeof requestAnimationFrame !== 'function') {
    el.textContent = fmt(target);
    return;
  }

  if (el._tmTickerRaf) cancelAnimationFrame(el._tmTickerRaf);
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const delta = target - prev;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(prev + delta * eased);
    if (t < 1) {
      el._tmTickerRaf = requestAnimationFrame(step);
    } else {
      el._tmTickerRaf = null;
      el.textContent = fmt(target);
    }
  };
  el._tmTickerRaf = requestAnimationFrame(step);
}

/* ---- Card ---- */
export function card({ className = '', compact = false, flat = false, raised = false, id = '' } = {}) {
  const cls = ['tm-card'];
  if (compact) cls.push('tm-card-compact');
  if (flat) cls.push('tm-card-flat');
  if (raised) cls.push('tm-card-raised');
  if (className) cls.push(className);
  return `<div class="${cls.join(' ')}"${id ? ` id="${esc(id)}"` : ''}></div>`;
}

/* ---- Button ---- */
export function button({ label = '', icon = '', variant = 'primary', size = '', full = false, id = '', type = 'button', disabled = false, ariaLabel = '' } = {}) {
  const cls = ['tm-btn', `tm-btn-${variant}`];
  if (size === 'sm') cls.push('tm-btn-sm');
  if (size === 'lg') cls.push('tm-btn-lg');
  if (full) cls.push('tm-btn-full');
  const attrs = [
    `class="${cls.join(' ')}"`,
    `type="${esc(type)}"`,
  ];
  if (id) attrs.push(`id="${esc(id)}"`);
  if (disabled) attrs.push('disabled');
  if (ariaLabel) attrs.push(`aria-label="${esc(ariaLabel)}"`);
  const inner = icon ? `${renderIcon(icon, 16)} ${esc(label)}` : esc(label);
  return `<button ${attrs.join(' ')}>${inner}</button>`;
}

/* ---- Icon Button ---- */
export function iconButton({ icon = '', id = '', variant = '', size = '', ariaLabel = '', active = false } = {}) {
  const cls = ['tm-icon-btn'];
  if (variant) cls.push(`tm-icon-btn-${variant}`);
  if (size === 'sm') cls.push('tm-icon-btn-sm');
  if (active) cls.push('is-active');
  const attrs = [`class="${cls.join(' ')}"`];
  if (id) attrs.push(`id="${esc(id)}"`);
  if (ariaLabel) attrs.push(`aria-label="${esc(ariaLabel)}"`);
  return `<button type="button" ${attrs.join(' ')}>${renderIcon(icon, 18)}</button>`;
}

/* ---- Input ---- */
export function input({ id = '', type = 'text', placeholder = '', value = '', label = '', error = false, ariaLabel = '' } = {}) {
  const cls = ['tm-input'];
  if (error) cls.push('tm-input-error');
  const attrs = [`class="${cls.join(' ')}"`, `type="${esc(type)}"`];
  if (id) attrs.push(`id="${esc(id)}"`);
  if (placeholder) attrs.push(`placeholder="${esc(placeholder)}"`);
  if (value) attrs.push(`value="${esc(value)}"`);
  if (ariaLabel) attrs.push(`aria-label="${esc(ariaLabel)}"`);
  const labelHtml = label ? `<label class="tm-label" for="${esc(id)}">${esc(label)}</label>` : '';
  return `${labelHtml}<input ${attrs.join(' ')}>`;
}

/* ---- Select ---- */
export function select({ id = '', options = [], label = '', ariaLabel = '' } = {}) {
  const opts = options.map(o => {
    const v = typeof o === 'string' ? o : o.value;
    const t = typeof o === 'string' ? o : o.label;
    const sel = typeof o === 'object' && o.selected ? ' selected' : '';
    return `<option value="${esc(v)}"${sel}>${esc(t)}</option>`;
  }).join('');
  const attrs = [`class="tm-select"`];
  if (id) attrs.push(`id="${esc(id)}"`);
  if (ariaLabel) attrs.push(`aria-label="${esc(ariaLabel)}"`);
  const labelHtml = label ? `<label class="tm-label" for="${esc(id)}">${esc(label)}</label>` : '';
  return `${labelHtml}<select ${attrs.join(' ')}>${opts}</select>`;
}

/* ---- Chip ---- */
export function chip({ label = '', icon = '', variant = 'default', id = '' } = {}) {
  const cls = ['tm-chip', `tm-chip-${variant}`];
  const attrs = [`class="${cls.join(' ')}"`, 'type="button"'];
  if (id) attrs.push(`id="${esc(id)}"`);
  const inner = icon ? `${renderIcon(icon, 14)} ${esc(label)}` : esc(label);
  return `<button ${attrs.join(' ')}>${inner}</button>`;
}

/* ---- Badge ---- */
export function badge({ label = '', variant = 'info', dot = false } = {}) {
  const cls = ['tm-badge', `tm-badge-${variant}`];
  if (dot) {
    return `<span class="${cls.join(' ')}"><span class="tm-badge-dot tm-badge-dot-${variant}"></span>${esc(label)}</span>`;
  }
  return `<span class="${cls.join(' ')}">${esc(label)}</span>`;
}

/* ---- Section Header ---- */
export function sectionHeader({ title = '', icon = '', subtitle = '' } = {}) {
  return `<div class="tm-section-header">
    ${renderIcon(icon, 18)}
    <span>${esc(title)}</span>
    ${subtitle ? `<span class="tm-section-header-sub">${esc(subtitle)}</span>` : ''}
  </div>`;
}

/* ---- Tabs ---- */
const tabBindings = new WeakMap();

export function tabs({
  items = [],
  activeIndex = 0,
  containerId = '',
  ariaLabel = '',
  orientation = 'horizontal'
} = {}) {
  const list = Array.isArray(items) ? items : [];
  const requested = Number(activeIndex);
  const firstEnabled = list.findIndex(item => !item?.disabled);
  const resolvedActiveIndex = Number.isInteger(requested) && requested >= 0 && requested < list.length && !list[requested]?.disabled
    ? requested
    : firstEnabled;

  const buttons = list.map((item, i) => {
    const disabled = Boolean(item?.disabled);
    const isActive = i === resolvedActiveIndex && !disabled;
    const cls = ['tm-tab'];
    if (isActive) cls.push('is-active');
    const attrs = [
      'type="button"',
      'role="tab"',
      `class="${cls.join(' ')}"`,
      `aria-selected="${isActive ? 'true' : 'false'}"`,
      `tabindex="${isActive ? '0' : '-1'}"`,
      `data-tab-index="${i}"`
    ];
    const tabId = item?.id || (containerId ? `${containerId}-tab-${i}` : '');
    if (tabId) attrs.push(`id="${esc(tabId)}"`);
    if (item?.panelId) attrs.push(`aria-controls="${esc(item.panelId)}"`);
    if (disabled) attrs.push('disabled', 'aria-disabled="true"');
    const icon = renderIcon(item?.icon, 16);
    return `<button ${attrs.join(' ')}>${icon}${esc(item?.label)}</button>`;
  }).join('');

  const attrs = ['class="tm-tabs"', 'role="tablist"'];
  if (containerId) attrs.push(`id="${esc(containerId)}"`);
  if (ariaLabel) attrs.push(`aria-label="${esc(ariaLabel)}"`);
  if (orientation === 'vertical') attrs.push('aria-orientation="vertical"');
  return `<div ${attrs.join(' ')}>${buttons}</div>`;
}

export function bindTabs(container, {
  panels = null,
  onChange = null,
  activateOnFocus = true,
  orientation = null
} = {}) {
  const noop = { destroy() {}, selectIndex() {}, getActiveIndex: () => -1 };
  if (!container) return noop;
  const tablist = container.matches?.('[role="tablist"]')
    ? container
    : container.querySelector?.('[role="tablist"]');
  if (!tablist) return noop;

  const prevBinding = tabBindings.get(tablist);
  if (prevBinding) prevBinding.destroy();

  const getTabs = () => [...tablist.querySelectorAll('[role="tab"]')];
  const isTabDisabled = tab => Boolean(tab?.disabled || tab?.getAttribute?.('aria-disabled') === 'true');
  const escapeSel = val => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(val)
    : String(val).replace(/["\\]/g, '\\$&'));

  const resolvePanels = tabEls => {
    if (panels) {
      if (typeof panels === 'string') return [...container.querySelectorAll(panels)];
      return [...panels];
    }
    const hasAriaControls = tabEls.some(tab => Boolean(tab.getAttribute?.('aria-controls')));
    if (hasAriaControls) {
      return tabEls.map(tab => {
        const panelId = tab.getAttribute?.('aria-controls');
        if (!panelId) return null;
        return container.querySelector?.(`#${escapeSel(panelId)}`)
          || (typeof document !== 'undefined' ? document.getElementById?.(panelId) : null)
          || null;
      });
    }
    if (container !== tablist) {
      return [...container.querySelectorAll('[role="tabpanel"]')];
    }
    return [];
  };

  let activeIndex = -1;

  const syncSelection = (nextIdx, { focus = false, emit = true } = {}) => {
    const tabEls = getTabs();
    if (!tabEls.length) {
      activeIndex = -1;
      return -1;
    }
    const targetTab = tabEls[nextIdx];
    if (!targetTab || isTabDisabled(targetTab)) return activeIndex;

    const prevIdx = activeIndex;
    activeIndex = nextIdx;
    const panelEls = resolvePanels(tabEls);

    tabEls.forEach((tab, i) => {
      const selected = i === nextIdx;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected && !isTabDisabled(tab) ? '0' : '-1');
    });

    panelEls.forEach((panel, i) => {
      if (!panel) return;
      const tab = tabEls[i];
      const selected = i === nextIdx;
      if (!panel.hasAttribute?.('role')) panel.setAttribute?.('role', 'tabpanel');
      if (tab) {
        if (!tab.id && typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
          tab.id = `tm-tab-${crypto.randomUUID()}`;
        }
        if (tab.id && !panel.hasAttribute?.('aria-labelledby')) {
          panel.setAttribute?.('aria-labelledby', tab.id);
        }
        if (panel.id && !tab.hasAttribute?.('aria-controls')) {
          tab.setAttribute?.('aria-controls', panel.id);
        }
      }
      panel.classList?.toggle?.('hidden', !selected);
      panel.hidden = !selected;
      if (selected) panel.removeAttribute?.('hidden');
      else panel.setAttribute?.('hidden', '');
    });

    if (focus) targetTab.focus?.();
    if (emit && prevIdx !== nextIdx && typeof onChange === 'function') {
      onChange({ index: nextIdx, tab: targetTab, panel: panelEls[nextIdx] || null, previousIndex: prevIdx });
    }
    return nextIdx;
  };

  const initialTabs = getTabs();
  if (initialTabs.length) {
    let initIdx = initialTabs.findIndex(t => !isTabDisabled(t) && (t.getAttribute('aria-selected') === 'true' || t.classList.contains('is-active')));
    if (initIdx < 0) initIdx = initialTabs.findIndex(t => !isTabDisabled(t));
    if (initIdx >= 0) syncSelection(initIdx, { focus: false, emit: false });
  }

  const onClick = e => {
    const tab = e.target.closest?.('[role="tab"]');
    if (!tab || !tablist.contains(tab) || isTabDisabled(tab)) return;
    const idx = getTabs().indexOf(tab);
    if (idx >= 0) syncSelection(idx, { focus: false, emit: true });
  };

  const onKeyDown = e => {
    const currentTab = e.target.closest?.('[role="tab"]');
    if (!currentTab || !tablist.contains(currentTab)) return;
    const tabEls = getTabs();
    const enabledIndices = tabEls.map((t, i) => (isTabDisabled(t) ? -1 : i)).filter(i => i >= 0);
    if (!enabledIndices.length) return;

    const currentIdx = tabEls.indexOf(currentTab);
    const resolvedOrientation = orientation || tablist.getAttribute('aria-orientation') || 'horizontal';
    const nextKey = resolvedOrientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
    const prevKey = resolvedOrientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';

    let targetIdx = null;
    if (e.key === nextKey) {
      const pos = enabledIndices.indexOf(currentIdx);
      targetIdx = pos < 0 ? enabledIndices[0] : enabledIndices[(pos + 1) % enabledIndices.length];
    } else if (e.key === prevKey) {
      const pos = enabledIndices.indexOf(currentIdx);
      targetIdx = pos < 0 ? enabledIndices[enabledIndices.length - 1] : enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      targetIdx = enabledIndices[0];
    } else if (e.key === 'End') {
      targetIdx = enabledIndices[enabledIndices.length - 1];
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!isTabDisabled(currentTab) && currentIdx >= 0) {
        e.preventDefault();
        syncSelection(currentIdx, { focus: false, emit: true });
      }
      return;
    } else {
      return;
    }

    e.preventDefault();
    const targetTab = tabEls[targetIdx];
    if (!targetTab) return;
    if (activateOnFocus) {
      syncSelection(targetIdx, { focus: true, emit: true });
    } else {
      tabEls.forEach((t, i) => t.setAttribute('tabindex', i === targetIdx ? '0' : '-1'));
      targetTab.focus?.();
    }
  };

  tablist.addEventListener('click', onClick);
  tablist.addEventListener('keydown', onKeyDown);

  const api = {
    destroy() {
      tablist.removeEventListener('click', onClick);
      tablist.removeEventListener('keydown', onKeyDown);
      if (tabBindings.get(tablist) === api) tabBindings.delete(tablist);
    },
    selectIndex(idx, { focus = false, emit = true } = {}) {
      return syncSelection(idx, { focus, emit });
    },
    getActiveIndex() {
      return activeIndex;
    }
  };

  tabBindings.set(tablist, api);
  return api;
}

const boundGlobalTablistRoots = new WeakSet();

function syncUnmanagedTablistTabindex(tablist, fallbackTab = null) {
  const tabEls = [...tablist.querySelectorAll('[role="tab"]')];
  if (!tabEls.length) return;
  const isDisabled = tab => Boolean(tab?.disabled || tab?.getAttribute?.('aria-disabled') === 'true');
  const active = tabEls.find(t =>
    !isDisabled(t) &&
    (t.getAttribute?.('aria-selected') === 'true' || t.classList?.contains?.('is-active'))
  ) || fallbackTab || tabEls.find(t => !isDisabled(t));
  tabEls.forEach(t => {
    t.setAttribute('tabindex', !isDisabled(t) && t === active ? '0' : '-1');
  });
}

export function bindGlobalTablistKeyboard(root = typeof document !== 'undefined' ? document : null) {
  if (!root || typeof root.addEventListener !== 'function') return () => {};
  if (boundGlobalTablistRoots.has(root)) return () => {};
  boundGlobalTablistRoots.add(root);

  const isDisabled = tab => Boolean(tab?.disabled || tab?.getAttribute?.('aria-disabled') === 'true');

  const onKeyDown = e => {
    const currentTab = e.target?.closest?.('[role="tab"]');
    if (!currentTab) return;
    const tablist = currentTab.closest?.('[role="tablist"]');
    if (!tablist || tabBindings.has(tablist)) return;

    const tabEls = [...tablist.querySelectorAll('[role="tab"]')];
    const enabledIndices = tabEls.map((t, i) => (isDisabled(t) ? -1 : i)).filter(i => i >= 0);
    if (!enabledIndices.length) return;

    const vertical = tablist.getAttribute?.('aria-orientation') === 'vertical';
    const nextKey = vertical ? 'ArrowDown' : 'ArrowRight';
    const prevKey = vertical ? 'ArrowUp' : 'ArrowLeft';
    const currentIdx = tabEls.indexOf(currentTab);

    let targetIdx = null;
    if (e.key === nextKey) {
      const pos = enabledIndices.indexOf(currentIdx);
      targetIdx = pos < 0 ? enabledIndices[0] : enabledIndices[(pos + 1) % enabledIndices.length];
    } else if (e.key === prevKey) {
      const pos = enabledIndices.indexOf(currentIdx);
      targetIdx = pos < 0 ? enabledIndices[enabledIndices.length - 1] : enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (e.key === 'Home') {
      targetIdx = enabledIndices[0];
    } else if (e.key === 'End') {
      targetIdx = enabledIndices[enabledIndices.length - 1];
    } else {
      return;
    }

    e.preventDefault();
    const targetTab = tabEls[targetIdx];
    if (!targetTab) return;

    tabEls.forEach((t, i) => t.setAttribute('tabindex', i === targetIdx ? '0' : '-1'));
    targetTab.focus?.({ preventScroll: true });
    targetTab.click?.();

    if (tablist.isConnected) {
      if (targetTab.isConnected) {
        syncUnmanagedTablistTabindex(tablist, targetTab);
      } else {
        const refreshedTabs = [...tablist.querySelectorAll('[role="tab"]')];
        const refreshedTarget = refreshedTabs[targetIdx];
        if (refreshedTarget && !isDisabled(refreshedTarget)) {
          refreshedTarget.focus?.({ preventScroll: true });
        }
        syncUnmanagedTablistTabindex(tablist, refreshedTarget || null);
      }
    }
  };

  const onClick = e => {
    const clickedTab = e.target?.closest?.('[role="tab"]');
    if (!clickedTab) return;
    const tablist = clickedTab.closest?.('[role="tablist"]');
    if (!tablist || tabBindings.has(tablist) || isDisabled(clickedTab)) return;
    syncUnmanagedTablistTabindex(tablist, clickedTab);
  };

  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('click', onClick);

  return () => {
    root.removeEventListener('keydown', onKeyDown);
    root.removeEventListener('click', onClick);
    boundGlobalTablistRoots.delete(root);
  };
}

/* ---- Empty State ---- */
export function emptyState({ icon = 'inbox', title = 'ยังไม่มีข้อมูล', description = '' } = {}) {
  return `<div class="tm-empty">
    <div class="tm-empty-icon">${renderIcon(icon, 28)}</div>
    <div class="tm-empty-title">${esc(title)}</div>
    ${description ? `<div class="tm-empty-desc">${esc(description)}</div>` : ''}
  </div>`;
}

/* ---- Loading State ---- */
export function loadingState({ label = 'กำลังโหลด…' } = {}) {
  return `<div class="tm-loading"><span class="tm-spinner"></span>${esc(label)}</div>`;
}

/* ---- Error State ---- */
export function errorState({ message = 'เกิดข้อผิดพลาด', icon = 'alert' } = {}) {
  return `<div class="tm-error"><span class="tm-error-icon">${renderIcon(icon, 22)}</span>${esc(message)}</div>`;
}

/* ---- Success Inline ---- */
export function successInline({ message = '' } = {}) {
  return `<div class="tm-success-inline">${iconSvg('check-circle', { size: 16 })}${esc(message)}</div>`;
}

/* ---- Unified Scan/OCR Progress Status ---- */
export function renderScanProgressStatus(el, {
  status = 'busy',
  text = '',
  percent = null,
  current = null,
  total = null,
  label = ''
} = {}) {
  if (!el) return;
  const msg = String(text || label || '').trim();
  if (!status || status === 'idle' || (!msg && status !== 'busy')) {
    el.className = 'hidden';
    el.innerHTML = '';
    return;
  }

  const totalNum = Number(total);
  const currentNum = Number(current);
  const hasCount = Number.isFinite(totalNum) && totalNum > 0;
  const clampedCurrent = hasCount
    ? (status === 'ok'
        ? totalNum
        : Math.max(1, Math.min(totalNum, Number.isFinite(currentNum) && currentNum > 0 ? currentNum : 1)))
    : null;
  const rawPct = status === 'ok' && percent == null ? 100 : percent;
  const pct = rawPct != null && Number.isFinite(Number(rawPct))
    ? Math.max(0, Math.min(100, Math.round(Number(rawPct))))
    : null;

  const badgeItems = [];
  if (hasCount) badgeItems.push(`${clampedCurrent}/${totalNum} รูป`);
  if (pct !== null) badgeItems.push(`${pct}%`);
  const badgeText = badgeItems.join(' · ');

  if (status === 'ok') {
    el.className = 'rounded-xl border border-emerald-200 bg-ok-soft px-3 py-2 text-xs text-green-800 font-semibold flex flex-wrap items-center justify-between gap-2';
    el.innerHTML = `<span class="inline-flex items-center gap-1.5 min-w-0">${iconSvg('check-circle', { size: 15, className: 'text-emerald-800 shrink-0' })}<span class="min-w-0">${esc(msg)}</span></span>${badgeText ? `<span class="shrink-0 tabular-nums font-bold text-emerald-800 bg-white/85 border border-emerald-200 rounded-lg px-2 py-0.5 text-[11px]">${esc(badgeText)}</span>` : ''}`;
    return;
  }

  if (status === 'err') {
    el.className = 'rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 font-medium flex items-start gap-1.5';
    el.innerHTML = `${iconSvg('alert', { size: 15, className: 'text-rose-700 shrink-0 mt-0.5' })}<span class="min-w-0">${esc(msg)}</span>`;
    return;
  }

  const safeMsg = msg || 'กำลังประมวลผล…';
  el.className = 'rounded-xl border border-brand/25 bg-lav-soft/60 px-3 py-2.5 text-xs text-slate-700 space-y-1.5';
  el.innerHTML = `<div class="flex items-center justify-between gap-2"><span class="inline-flex items-center gap-1.5 min-w-0 font-medium text-slate-700">${iconSvg('fa-spinner fa-spin', { size: 14, className: 'text-brand shrink-0' })}<span class="min-w-0 truncate">${esc(safeMsg)}</span></span>${badgeText ? `<span class="shrink-0 tabular-nums font-bold text-brand-dark bg-white/90 border border-brand/20 rounded-lg px-2 py-0.5 text-[11px]">${esc(badgeText)}</span>` : ''}</div><progress class="tm-scan-progress" max="100" value="${pct ?? 0}" aria-label="${esc(safeMsg)}"></progress>`;
}

/* ---- Modal (programmatic) ---- */
export function openModal(innerHtml, { size = '', flush = false, staticBackdrop = false, closeOnEscape = !staticBackdrop, allowBackClose = true, boxClass = '' } = {}) {
  const sizeClass = size === 'xl' ? 'tm-modal-xl' : (size === 'lg' ? 'tm-modal-lg' : '');
  const flushClass = flush ? 'tm-modal-flush' : '';
  const extraClass = boxClass ? ` ${boxClass}` : '';
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const el = document.createElement('div');
  el.className = 'tm-modal-backdrop';
  el.innerHTML = `<div class="tm-modal-box ${sizeClass} ${flushClass}${extraClass}" role="dialog" aria-modal="true">${innerHtml}</div>`;
  const box = el.firstElementChild;
  const heading = box.querySelector('h1, h2, h3, h4, h5, h6');
  box.tabIndex = -1;
  if (heading) {
    if (!heading.id) heading.id = `tm-modal-title-${crypto.randomUUID()}`;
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
  const close = (opts = {}) => {
    if (closed) return;
    closed = true;
    const isPlainOpts = Boolean(opts && typeof opts === 'object' && !('preventDefault' in opts) && !('target' in opts));
    removeOverlay(overlayId, {
      fromPopState: isPlainOpts ? Boolean(opts.fromPopState) : false,
      skipHistoryBack: isPlainOpts ? Boolean(opts.skipHistoryBack) : false
    });
    releaseTrap();
    document.removeEventListener('keydown', onKey);
    el.remove();
    if (trigger?.isConnected) trigger.focus();
  };
  overlayId = pushOverlay({ close, allowBackClose });
  document.addEventListener('keydown', onKey);
  if (!staticBackdrop) {
    el.addEventListener('mousedown', e => { if (e.target === el) close(); });
  }
  el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => close()));
  return { el, close, box: el.firstElementChild };
}

/* ---- Bottom Sheet ---- */
export function openBottomSheet(innerHtml, { allowBackClose = true } = {}) {
  const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const el = document.createElement('div');
  el.className = 'tm-sheet-backdrop';
  el.innerHTML = `<div class="tm-sheet-panel" role="dialog" aria-modal="true"><div class="tm-sheet-handle" aria-hidden="true"></div>${innerHtml}</div>`;
  const panel = el.querySelector('.tm-sheet-panel');
  const heading = panel.querySelector('h1, h2, h3, h4, h5, h6');
  panel.tabIndex = -1;
  if (heading) {
    if (!heading.id) heading.id = `tm-sheet-title-${crypto.randomUUID()}`;
    panel.setAttribute('aria-labelledby', heading.id);
  } else {
    panel.setAttribute('aria-label', 'แผงตัวเลือก');
  }
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-open'));
  const releaseTrap = trapFocus(panel);
  let closed = false;
  let overlayId = '';
  const onKey = e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const close = (opts = {}) => {
    if (closed) return;
    closed = true;
    const isPlainOpts = Boolean(opts && typeof opts === 'object' && !('preventDefault' in opts) && !('target' in opts));
    removeOverlay(overlayId, {
      fromPopState: isPlainOpts ? Boolean(opts.fromPopState) : false,
      skipHistoryBack: isPlainOpts ? Boolean(opts.skipHistoryBack) : false
    });
    releaseTrap();
    document.removeEventListener('keydown', onKey);
    el.classList.remove('is-open');
    setTimeout(() => {
      el.remove();
      if (trigger?.isConnected) trigger.focus();
    }, 220);
  };
  overlayId = pushOverlay({ close, allowBackClose });
  document.addEventListener('keydown', onKey);
  el.addEventListener('mousedown', e => { if (e.target === el) close(); });
  el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => close()));
  return { el, close, panel };
}

/* ---- Toast ---- */
export function toast(message, kind = 'ok') {
  return sharedToast(message, kind);
}

/* ---- Collapsible Details Toggle ---- */
export function detailsToggleHtml({ compact = false } = {}) {
  return `<span class="tm-details-state${compact ? ' is-compact' : ''} shrink-0" aria-hidden="true"><span class="tm-details-label-open">ซ่อน</span><span class="tm-details-label-closed">ดูเพิ่ม</span><span class="tm-details-ico-open">${iconSvg('chevron-up', { size: compact ? 14 : 15 })}</span><span class="tm-details-ico-closed">${iconSvg('chevron-down', { size: compact ? 14 : 15 })}</span></span>`;
}

/* ---- Chart Container ---- */
export function chartContainer({ svgContent = '', legend = [], id = '' } = {}) {
  const legendHtml = legend.length
    ? `<div class="tm-chart-legend">${legend.map(l => `<span class="tm-chart-legend-item"><span class="tm-badge-dot tm-badge-dot-${l.variant || 'info'}"></span>${esc(l.label)}</span>`).join('')}</div>`
    : '';
  const attrs = ['class="tm-chart-container"'];
  if (id) attrs.push(`id="${esc(id)}"`);
  return `<div ${attrs.join(' ')}>${svgContent}${legendHtml}</div>`;
}

/* ---- Floating Tooltip with Viewport Collision Detection ---- */
let floatingTipEl = null;
let floatingTipContainer = null;
let floatingTipScrollBound = false;

export function computeTooltipPosition(anchorRect, tipSize, viewport, { margin = 8, gap = 10 } = {}) {
  const vw = Math.max(margin * 2 + 1, viewport?.width || 360);
  const vh = Math.max(margin * 2 + 1, viewport?.height || 640);
  const tw = Math.min(tipSize?.width || 0, vw - margin * 2);
  const th = Math.min(tipSize?.height || 0, vh - margin * 2);

  const centerX = (anchorRect?.left || 0) + (anchorRect?.width || 0) / 2;
  const rawLeft = centerX - tw / 2;
  const left = Math.max(margin, Math.min(vw - tw - margin, rawLeft));

  const spaceAbove = (anchorRect?.top || 0) - margin;
  const spaceBelow = vh - (anchorRect?.bottom || 0) - margin;
  let placement = 'top';
  let top = (anchorRect?.top || 0) - th - gap;

  if (top < margin && spaceBelow >= spaceAbove) {
    top = (anchorRect?.bottom || 0) + gap;
    placement = 'bottom';
  }
  top = Math.max(margin, Math.min(vh - th - margin, top));

  return { left: Math.round(left), top: Math.round(top), placement };
}

function getFloatingTipEl() {
  if (typeof document === 'undefined') return null;
  if (!floatingTipEl || !floatingTipEl.isConnected) {
    floatingTipEl = document.createElement('div');
    floatingTipEl.className = 'tm-chart-float-tip hidden';
    floatingTipEl.setAttribute('role', 'tooltip');
    floatingTipEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(floatingTipEl);
  }
  return floatingTipEl;
}

function hideFloatingTip() {
  if (!floatingTipEl) return;
  floatingTipEl.classList.add('hidden');
  floatingTipEl.setAttribute('aria-hidden', 'true');
  floatingTipContainer = null;
}

function parseChartRows(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

function showFloatingTip(container, target, pointerPos = null) {
  const tip = getFloatingTipEl();
  if (!tip || !target?.isConnected) return;
  const title = target.dataset.chartTip || '';
  const sub = target.dataset.chartSub || '';
  const color = target.dataset.chartColor || '';
  const rows = parseChartRows(target.dataset.chartRows);
  if (!title && !rows) {
    hideFloatingTip();
    return;
  }
  floatingTipContainer = container;
  if (rows) {
    tip.innerHTML = `<div class="tm-chart-float-head">${esc(sub || title)}</div><div class="tm-chart-float-list">${rows.map(r => `<div class="tm-chart-float-metric${r.muted ? ' is-muted' : ''}"><span class="tm-chart-float-metric-label"><span class="tm-chart-float-swatch is-${esc(r.shape || 'dot')}" style="color:${esc(r.color || '#194971')}" aria-hidden="true"></span><span>${esc(r.label || '')}</span></span><strong class="tm-chart-float-metric-val tabular-nums">${esc(r.value ?? '—')}</strong></div>`).join('')}</div>`;
  } else {
    tip.innerHTML = `<div class="tm-chart-float-row">${color ? `<span class="tm-chart-float-dot" style="background:${esc(color)}" aria-hidden="true"></span>` : ''}<span class="tm-chart-float-title">${esc(title)}</span></div>${sub ? `<div class="tm-chart-float-sub">${esc(sub)}</div>` : ''}`;
  }
  tip.classList.remove('hidden');
  tip.setAttribute('aria-hidden', 'false');

  const tipRect = tip.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const usePointer = pointerPos && Number.isFinite(pointerPos.x) && Number.isFinite(pointerPos.y) && (pointerPos.x > 0 || pointerPos.y > 0);
  const anchorRect = usePointer
    ? { left: pointerPos.x, right: pointerPos.x, top: pointerPos.y, bottom: pointerPos.y, width: 0, height: 0 }
    : rect;

  const pos = computeTooltipPosition(
    anchorRect,
    { width: tipRect.width, height: tipRect.height },
    { width: window.innerWidth || document.documentElement.clientWidth, height: window.innerHeight || document.documentElement.clientHeight }
  );
  tip.style.left = `${pos.left}px`;
  tip.style.top = `${pos.top}px`;
  tip.dataset.placement = pos.placement;

  if (!floatingTipScrollBound && typeof window !== 'undefined') {
    floatingTipScrollBound = true;
    window.addEventListener('scroll', hideFloatingTip, { passive: true, capture: true });
    window.addEventListener('resize', hideFloatingTip, { passive: true });
    document.addEventListener('click', e => {
      if (floatingTipContainer && !floatingTipContainer.contains(e.target)) hideFloatingTip();
    });
  }
}

/* ---- Interactive Chart Inspector (Tap/Click to Read Values) ---- */
export function bindChartInspector(container, {
  hint = 'แตะจุดหรือแท่งกราฟเพื่อดูข้อมูลละเอียด',
  readoutEl = null,
  showReadout = true,
  stopSummaryToggle = false,
  onSelect = null
} = {}) {
  if (!container) return;
  const tips = container.querySelectorAll('[data-chart-tip]');
  let out = readoutEl || container.querySelector('[data-chart-readout]');
  if (!tips.length) {
    if (out) out.classList.add('hidden');
    if (floatingTipContainer === container) hideFloatingTip();
    return;
  }
  if (!showReadout) {
    if (out) out.classList.add('hidden');
    out = null;
  } else {
    if (!out) {
      out = document.createElement('div');
      out.className = 'tm-chart-readout is-empty';
      out.setAttribute('data-chart-readout', '');
      out.setAttribute('aria-live', 'polite');
      container.appendChild(out);
    }
    out.classList.remove('hidden');
  }

  const clearSelection = () => {
    container.querySelectorAll('[data-chart-tip].is-selected').forEach(el => el.classList.remove('is-selected'));
  };
  const showHint = () => {
    clearSelection();
    if (floatingTipContainer === container) hideFloatingTip();
    if (out) {
      out.className = 'tm-chart-readout is-empty';
      out.innerHTML = `<span>${esc(hint)}</span>`;
    }
  };
  const showTarget = (target, pointerPos = null) => {
    clearSelection();
    const idx = target.dataset.chartIdx;
    if (idx !== undefined && idx !== '') {
      const safeIdx = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(idx)
        : String(idx).replace(/["\\]/g, '\\$&');
      container.querySelectorAll(`[data-chart-idx="${safeIdx}"]`).forEach(el => el.classList.add('is-selected'));
    } else {
      target.classList.add('is-selected');
    }
    const title = target.dataset.chartTip || '';
    const sub = target.dataset.chartSub || '';
    const color = target.dataset.chartColor || '';
    const rows = parseChartRows(target.dataset.chartRows);
    if (out) {
      out.className = 'tm-chart-readout';
      if (rows) {
        out.innerHTML = `<span class="tm-chart-readout-date">${esc(sub || title)}</span><span class="tm-chart-readout-metrics">${rows.map(r => `<span class="tm-chart-readout-item${r.muted ? ' is-muted' : ''}"><span class="tm-chart-float-swatch is-${esc(r.shape || 'dot')}" style="color:${esc(r.color || '#194971')}" aria-hidden="true"></span><span>${esc(r.label)}:</span><strong class="tabular-nums">${esc(r.value ?? '—')}</strong></span>`).join('')}</span>`;
      } else {
        out.innerHTML = `<span class="inline-flex items-start gap-1.5 font-semibold min-w-0 flex-1">${color ? `<span class="w-2.5 h-2.5 rounded-full shrink-0 mt-1" style="background:${esc(color)}"></span>` : ''}<span class="tm-chart-readout-text">${esc(title)}</span></span>${sub ? `<span class="text-[11px] opacity-80 shrink-0">${esc(sub)}</span>` : ''}`;
      }
    }
    showFloatingTip(container, target, pointerPos);
    if (typeof onSelect === 'function') onSelect(target);
  };

  showHint();
  if (container.dataset.chartInspectorBound === '1') return;
  container.dataset.chartInspectorBound = '1';

  const activate = e => {
    const target = e.target.closest('[data-chart-tip]');
    if (!target || !container.contains(target)) {
      if (floatingTipContainer === container) hideFloatingTip();
      return;
    }
    if (stopSummaryToggle) {
      e.preventDefault();
      e.stopPropagation();
    }
    showTarget(target, Number.isFinite(e.clientX) ? { x: e.clientX, y: e.clientY } : null);
  };
  container.addEventListener('click', activate);
  container.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      showHint();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const target = e.target.closest('[data-chart-tip]');
      if (!target || !container.contains(target)) return;
      const items = [...container.querySelectorAll('[data-chart-tip]')];
      const curIdx = items.indexOf(target);
      if (curIdx < 0) return;
      const nextItem = items[curIdx + (e.key === 'ArrowRight' ? 1 : -1)];
      if (nextItem) {
        e.preventDefault();
        nextItem.focus?.({ preventScroll: true });
        showTarget(nextItem);
      }
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target.closest('[data-chart-tip]');
    if (!target || !container.contains(target)) return;
    e.preventDefault();
    if (stopSummaryToggle) e.stopPropagation();
    showTarget(target);
  });
  // เมาส์บนเดสก์ท็อป: เลื่อนเมาส์ผ่านก็เห็นค่าได้เลย ไม่ต้องกดก่อน (มือถือยังใช้การแตะ/คลิกตามเดิม)
  container.addEventListener('mouseover', e => {
    const target = e.target.closest('[data-chart-tip]');
    if (!target || !container.contains(target)) return;
    showTarget(target, Number.isFinite(e.clientX) ? { x: e.clientX, y: e.clientY } : null);
  });
  container.addEventListener('mouseout', e => {
    const leftTip = e.target.closest('[data-chart-tip]');
    if (!leftTip || !container.contains(leftTip)) return;
    const enteredTip = e.relatedTarget?.closest?.('[data-chart-tip]');
    if (enteredTip && container.contains(enteredTip)) return;
    if (container.contains(e.relatedTarget)) showHint();
  });
  container.addEventListener('mouseleave', () => showHint());
  // คีย์บอร์ดบนเดสก์ท็อป: ไล่โฟกัสด้วย Tab แล้วเห็นค่าทันทีโดยไม่ต้องกด Enter ซ้ำ
  container.addEventListener(
    'focus',
    e => {
      const target = e.target.closest ? e.target.closest('[data-chart-tip]') : null;
      if (!target || !container.contains(target)) return;
      showTarget(target);
    },
    true
  );
}

/* ---- Shared Mobile Swipe Rows (< 1024px) ---- */
const boundSwipeContainers = new WeakSet();
const swipeContainerCallbacks = new WeakMap();
let activeSwipeState = null;
let globalSwipeListenersBound = false;

function resetSwipeRow(row) {
  if (!row) return;
  row.classList.remove('is-open-left', 'is-swiping');
  row.removeAttribute('data-swipe-dir');
  row.style.setProperty('--swipe-x', '0px');
  row.querySelector?.('[data-swipe-reveal]')?.setAttribute('aria-expanded', 'false');
}

export function closeAllSwipeRows(scope = document, exceptRow = null) {
  if (!scope?.querySelectorAll) return;
  scope.querySelectorAll('.tm-swipe-row.is-open-left, .tm-swipe-row[data-swipe-dir]').forEach(row => {
    if (row !== exceptRow) resetSwipeRow(row);
  });
}

function setRowSwipeX(row, dx) {
  row.style.setProperty('--swipe-x', `${dx}px`);
  if (dx < -4) row.setAttribute('data-swipe-dir', 'left');
  else if (dx > 4) row.setAttribute('data-swipe-dir', 'right');
  else row.removeAttribute('data-swipe-dir');
}

function ensureGlobalSwipeListeners() {
  if (globalSwipeListenersBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  globalSwipeListenersBound = true;

  window.addEventListener('pointermove', e => {
    const s = activeSwipeState;
    if (!s || e.pointerId !== s.pointerId || s.aborted) return;
    const rawDx = e.clientX - s.startX;
    const rawDy = e.clientY - s.startY;
    if (!s.locked) {
      if (Math.abs(rawDy) > 12 && Math.abs(rawDy) > Math.abs(rawDx)) {
        s.aborted = true;
        return;
      }
      if (Math.abs(rawDx) > 10 && Math.abs(rawDx) > Math.abs(rawDy) * 1.15) {
        s.locked = true;
        s.row.classList.add('is-swiping');
      } else {
        return;
      }
    }
    const minX = -(s.openWidth + 8);
    const maxX = s.allowRight ? 116 : 0;
    const nextX = Math.max(minX, Math.min(maxX, s.baseX + rawDx));
    s.dx = nextX;
    setRowSwipeX(s.row, nextX);
  });

  const finishSwipe = e => {
    const s = activeSwipeState;
    if (!s || e.pointerId !== s.pointerId) return;
    activeSwipeState = null;
    const { row, container, dx, locked, baseX, openWidth } = s;
    row.classList.remove('is-swiping');
    if (locked) {
      row.dataset.justSwiped = '1';
      setTimeout(() => { if (row.isConnected) delete row.dataset.justSwiped; }, 90);
    }
    if (!locked) {
      if (baseX < 0) resetSwipeRow(row);
      return;
    }
      const threshold = Math.min(56, Math.round(openWidth * 0.45));
    if (dx <= -threshold) {
      row.classList.add('is-open-left');
      setRowSwipeX(row, -openWidth);
      row.querySelector?.('[data-swipe-reveal]')?.setAttribute('aria-expanded', 'true');
    } else if (dx >= 68 && s.allowRight) {
      resetSwipeRow(row);
      const cb = swipeContainerCallbacks.get(container)?.onSwipeRight;
      if (typeof cb === 'function') cb(row);
    } else {
      resetSwipeRow(row);
    }
  };

  window.addEventListener('pointerup', finishSwipe);
  window.addEventListener('pointercancel', finishSwipe);
  document.addEventListener('click', e => {
    const target = e.target instanceof Element ? e.target : null;
    document.querySelectorAll('.tm-swipe-row.is-open-left').forEach(row => {
      if (!target || !row.contains(target)) resetSwipeRow(row);
    });
  });
}

function hydrateSwipeRevealButtons(container, selector) {
  if (typeof document === 'undefined' || !container?.querySelectorAll) return;
  container.querySelectorAll(selector).forEach(row => {
    const actionsEl = row.querySelector?.('.tm-swipe-actions');
    const cardEl = row.querySelector?.('.tm-swipe-card');
    if (!actionsEl || !cardEl) return;
    row.classList.add('has-swipe-reveal');
    if (cardEl.querySelector?.('[data-swipe-reveal]')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tm-swipe-reveal-btn';
    btn.setAttribute('data-swipe-reveal', '');
    btn.setAttribute('aria-label', 'เปิดเมนูแก้ไขหรือลบ');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = iconSvg('ellipsis', { size: 16 });
    cardEl.appendChild(btn);
  });
}

export function bindSwipeRows(container, { selector = '.tm-swipe-row', onSwipeRight } = {}) {
  if (!container || typeof window === 'undefined') return;
  swipeContainerCallbacks.set(container, { onSwipeRight });
  hydrateSwipeRevealButtons(container, selector);
  if (boundSwipeContainers.has(container)) return;
  boundSwipeContainers.add(container);
  ensureGlobalSwipeListeners();

  container.addEventListener('click', e => {
    const swipedRow = e.target.closest?.(selector);
    if (swipedRow?.dataset.justSwiped === '1') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const revealBtn = e.target.closest?.('[data-swipe-reveal]');
    if (revealBtn) {
      e.preventDefault();
      e.stopPropagation();
      const row = revealBtn.closest(selector);
      if (!row) return;
      if (row.classList.contains('is-open-left')) {
        resetSwipeRow(row);
      } else {
        closeAllSwipeRows(document, row);
        const actionsEl = row.querySelector('.tm-swipe-actions');
        const isSingle = actionsEl?.classList.contains('tm-swipe-actions--single');
        const openWidth = Math.round(actionsEl?.getBoundingClientRect().width || actionsEl?.offsetWidth || (isSingle ? 72 : 136)) || (isSingle ? 72 : 136);
        row.classList.add('is-open-left');
        setRowSwipeX(row, -openWidth);
        revealBtn.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    const actionBtn = e.target.closest?.('.tm-swipe-actions button');
    if (actionBtn) {
      const row = actionBtn.closest(selector);
      requestAnimationFrame(() => resetSwipeRow(row));
    }
  }, true);

  container.addEventListener('pointerdown', e => {
    if (window.matchMedia?.('(min-width: 1024px)').matches) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.tm-swipe-actions, .tm-swipe-fav, .tm-row-actions, .tm-food-row-actions, [data-drag-handle], input, button, a, select, textarea')) return;
    const row = e.target.closest(selector);
    if (!row || !row.querySelector('.tm-swipe-actions')) {
      closeAllSwipeRows(container);
      return;
    }
    closeAllSwipeRows(document, row);
    const actionsEl = row.querySelector('.tm-swipe-actions');
    const isSingle = actionsEl?.classList.contains('tm-swipe-actions--single');
    const openWidth = Math.round(actionsEl?.getBoundingClientRect().width || actionsEl?.offsetWidth || (isSingle ? 72 : 136)) || (isSingle ? 72 : 136);
    const wasOpen = row.classList.contains('is-open-left');
    activeSwipeState = {
      row,
      container,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: wasOpen ? -openWidth : 0,
      dx: wasOpen ? -openWidth : 0,
      openWidth,
      allowRight: Boolean(onSwipeRight || row.querySelector('.tm-swipe-fav')),
      locked: false,
      aborted: false
    };
  });
}

/* ---- Shared Multi-Week Strip & "วันนี้" Navigator (Home / Food / Workout) ---- */
const STRIP_DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

export function buildWeekStripRange(today = localDateStr(), focusDate = today) {
  const safeToday = isDateStr(today) ? today : localDateStr();
  const safeFocus = isDateStr(focusDate) ? focusDate : safeToday;
  const baseMon = mondayOf(safeToday);
  const rangeStart = addDays(baseMon, -21);
  const rangeEnd = addDays(baseMon, 20);
  const finalStart = safeFocus < rangeStart ? mondayOf(safeFocus) : rangeStart;
  const finalEnd = safeFocus > rangeEnd ? addDays(mondayOf(safeFocus), 6) : rangeEnd;
  const days = [];
  for (let ds = finalStart; ds <= finalEnd; ds = addDays(ds, 1)) {
    const [yy, mm, dd] = ds.split('-').map(Number);
    const dow = STRIP_DOW[new Date(yy, mm - 1, dd).getDay()];
    days.push({ date: ds, dow, dayNum: dd, isToday: ds === safeToday });
  }
  return days;
}

export function centerStripPill(stripEl, selector = '.is-active', { behavior = 'auto' } = {}) {
  if (!stripEl || typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(() => {
    if (!stripEl.isConnected) return;
    const target = stripEl.querySelector(selector);
    if (!target) return;
    const stripRect = stripEl.getBoundingClientRect?.();
    const btnRect = target.getBoundingClientRect?.();
    if (stripRect && btnRect && stripRect.width > 0 && btnRect.width > 0) {
      const nextLeft = Math.max(
        0,
        stripEl.scrollLeft + (btnRect.left - stripRect.left) - (stripRect.width - btnRect.width) / 2
      );
      if (behavior === 'smooth' && typeof stripEl.scrollTo === 'function') {
        stripEl.scrollTo({ left: nextLeft, behavior: 'smooth' });
      } else {
        stripEl.scrollLeft = nextLeft;
      }
      return;
    }
    target.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  });
}

export function weekNavBarHtml({
  isToday = false,
  prevAttrs = '',
  todayAttrs = '',
  nextAttrs = '',
  ariaLabel = 'เลื่อนดูสัปดาห์',
  showArrows = true
} = {}) {
  return `<div class="pl-week-nav" role="group" aria-label="${esc(ariaLabel)}">
    ${showArrows ? `<button type="button" ${prevAttrs} class="pl-week-nav-btn" aria-label="สัปดาห์ก่อนหน้า" title="สัปดาห์ก่อนหน้า">${iconSvg('chevron-left', { size: 14 })}</button>` : ''}
    <button type="button" ${todayAttrs} class="pl-week-nav-label ${isToday ? 'is-current' : ''}" aria-label="กลับไปวันนี้" title="กลับไปวันนี้">วันนี้</button>
    ${showArrows ? `<button type="button" ${nextAttrs} class="pl-week-nav-btn" aria-label="สัปดาห์ถัดไป" title="สัปดาห์ถัดไป">${iconSvg('chevron-right', { size: 14 })}</button>` : ''}
  </div>`;
}

/* ---- Mobile Bottom Nav Clearance & Focus Scroll Protection ---- */
export function measureBottomNavClearance({
  bottomNav = typeof document !== 'undefined' ? document.getElementById('bottom-nav') : null,
  header = typeof document !== 'undefined' ? document.querySelector('.app-header') : null,
  viewportHeight = typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight || 0) : 0,
  getStyle = typeof getComputedStyle === 'function' ? getComputedStyle : null
} = {}) {
  if (!bottomNav || !viewportHeight) return 0;
  const navStyle = getStyle?.(bottomNav);
  if (navStyle?.display === 'none' || navStyle?.visibility === 'hidden') return 0;
  const plusBtn = bottomNav.querySelector?.('.nav-plus');
  const innerEl = bottomNav.querySelector?.('.bottom-nav-inner');
  const rects = [bottomNav, innerEl, plusBtn]
    .filter(Boolean)
    .map(el => el.getBoundingClientRect?.())
    .filter(r => r && r.height > 0 && r.bottom > 0);
  if (!rects.length) return 0;
  const topMost = Math.min(...rects.map(r => r.top));
  const rawClearance = Math.ceil(Math.max(0, viewportHeight - topMost));
  if (!rawClearance) return 0;
  const headerRect = header?.getBoundingClientRect?.();
  if (headerRect && headerRect.bottom >= viewportHeight) return rawClearance;
  // +8px covers the outer halo/shadow around .nav-plus
  return rawClearance + 8;
}

export function ensureFocusedElementAboveBottomNav(target, {
  bottomNav = typeof document !== 'undefined' ? document.getElementById('bottom-nav') : null,
  header = typeof document !== 'undefined' ? document.querySelector('.app-header') : null,
  subnav = typeof document !== 'undefined' ? document.getElementById('subnav') : null,
  win = typeof window !== 'undefined' ? window : null,
  getStyle = typeof getComputedStyle === 'function' ? getComputedStyle : null,
  gap = 16
} = {}) {
  if (!target || !win || typeof target.getBoundingClientRect !== 'function') return false;
  if (target.closest?.('#bottom-nav, .modal-backdrop, .modal-box, .tm-modal-backdrop, .tm-modal-box, .sheet-backdrop, .ai-chat-drawer')) {
    return false;
  }
  const tag = String(target.tagName || '').toUpperCase();
  const type = String(target.getAttribute?.('type') || '').toLowerCase();
  if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return false;
  if (tag === 'INPUT' && ['hidden', 'checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset'].includes(type)) {
    return false;
  }
  const navStyle = bottomNav ? getStyle?.(bottomNav) : null;
  if (!bottomNav || navStyle?.display === 'none' || navStyle?.visibility === 'hidden') return false;

  const viewportHeight = win.visualViewport?.height || win.innerHeight || 0;
  const viewportTop = win.visualViewport?.offsetTop || 0;
  const clearance = measureBottomNavClearance({ bottomNav, header, viewportHeight, getStyle });
  if (!clearance || !viewportHeight) return false;

  const rect = target.getBoundingClientRect();
  const safeBottom = viewportTop + viewportHeight - clearance - gap;
  const headerBottom = Math.max(
    header?.getBoundingClientRect?.()?.bottom || 0,
    subnav && getStyle?.(subnav)?.display !== 'none' ? (subnav.getBoundingClientRect?.()?.bottom || 0) : 0
  );
  const safeTop = viewportTop + headerBottom + gap;

  const reduced = typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = reduced ? 'auto' : 'smooth';

  if (rect.bottom > safeBottom) {
    const delta = Math.ceil(rect.bottom - safeBottom);
    if (typeof win.scrollBy === 'function') {
      win.scrollBy({ top: delta, behavior });
      return true;
    }
    target.scrollIntoView?.({ block: 'center', behavior });
    return true;
  }
  if (rect.top < safeTop) {
    const delta = Math.floor(rect.top - safeTop);
    if (typeof win.scrollBy === 'function') {
      win.scrollBy({ top: delta, behavior });
      return true;
    }
    target.scrollIntoView?.({ block: 'center', behavior });
    return true;
  }
  return false;
}