import { $ } from './util.js';
import { iconSvg } from './icons.js';
import { measureBottomNavClearance } from './ui.js';

const EXCLUDED_INPUT_TYPES = new Set([
  'hidden',
  'checkbox',
  'radio',
  'range',
  'file',
  'button',
  'submit',
  'reset',
  'image',
  'color'
]);

const CLEARABLE_INPUT_TYPES = new Set([
  '',
  'text',
  'number',
  'search',
  'email',
  'tel',
  'url',
  'password'
]);

const TOOLBAR_ID = 'tm-input-toolbar';
const DEFAULT_TOOLBAR_HEIGHT = 52;
const KEYBOARD_MIN_HEIGHT = 110;

function isNodeDisabledOrHidden(el) {
  if (!el) return true;
  if (el.disabled) return true;
  if (el.getAttribute?.('aria-hidden') === 'true') return true;
  const hiddenAncestor = el.closest?.('.hidden, [hidden], [inert]');
  if (hiddenAncestor) return true;
  const closedDetails = el.closest?.('details:not([open])');
  if (closedDetails && !el.closest?.('summary')) return true;
  return false;
}

export function isFormToolbarTarget(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.closest?.(`#${TOOLBAR_ID}`)) return false;
  if (el.closest?.('#ai-chat-form')) return false;
  if (isNodeDisabledOrHidden(el)) return false;

  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT') {
    if (el.readOnly) return false;
    const type = String(el.getAttribute?.('type') || el.type || 'text').trim().toLowerCase();
    return !EXCLUDED_INPUT_TYPES.has(type);
  }
  if (tag === 'TEXTAREA') {
    if (el.readOnly) return false;
    return el.id !== 'ai-chat-input';
  }
  if (tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable || el.getAttribute?.('contenteditable') === 'true') {
    return true;
  }
  return false;
}

export function canClearField(el) {
  if (!isFormToolbarTarget(el)) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'SELECT') return false;
  if (tag === 'INPUT') {
    const type = String(el.getAttribute?.('type') || el.type || 'text').trim().toLowerCase();
    if (!CLEARABLE_INPUT_TYPES.has(type)) return false;
    return String(el.value ?? '').length > 0;
  }
  if (tag === 'TEXTAREA') {
    return String(el.value ?? '').length > 0;
  }
  if (el.isContentEditable || el.getAttribute?.('contenteditable') === 'true') {
    return String(el.textContent ?? '').length > 0;
  }
  return false;
}

export function getFormScopeContainer(el) {
  if (!el || typeof el.closest !== 'function') return null;
  return (
    el.closest('form') ||
    el.closest('.modal-box, .tm-modal-box, .sheet-panel, #onb-dialog, #ai-chat-role-panel, #lock-form') ||
    el.closest('.card, .tm-card') ||
    el.closest('.page, main') ||
    el.ownerDocument?.body ||
    null
  );
}

function isFieldVisible(el, getStyle) {
  if (!isFormToolbarTarget(el)) return false;
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
  if (typeof getStyle === 'function') {
    const style = getStyle(el);
    if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  }
  return true;
}

export function collectScopeFields(el, { getStyle = typeof getComputedStyle === 'function' ? getComputedStyle : null } = {}) {
  const scope = getFormScopeContainer(el);
  if (!scope || typeof scope.querySelectorAll !== 'function') {
    return { scope: null, fields: el ? [el] : [], index: el ? 0 : -1 };
  }
  const raw = [...scope.querySelectorAll('input, select, textarea, [contenteditable="true"]')];
  const fields = raw.filter(node => isFieldVisible(node, getStyle));
  if (el && !fields.includes(el) && isFormToolbarTarget(el)) {
    fields.push(el);
  }
  return {
    scope,
    fields,
    index: el ? fields.indexOf(el) : -1
  };
}

function cleanLabelText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function resolveFieldLabel(el, doc = typeof document !== 'undefined' ? document : null) {
  if (!el) return 'กรอกข้อมูล';
  const id = el.id;
  if (id && doc?.querySelector) {
    const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(id)
      : String(id).replace(/["\\]/g, '\\$&');
    const explicit = doc.querySelector(`label[for="${escaped}"]`);
    const text = cleanLabelText(explicit?.textContent);
    if (text) return text;
  }
  const wrappingLabel = el.closest?.('label');
  if (wrappingLabel) {
    const text = cleanLabelText(wrappingLabel.textContent);
    if (text) return text;
  }
  const aria = cleanLabelText(el.getAttribute?.('aria-label'));
  if (aria) return aria;
  const placeholder = cleanLabelText(el.getAttribute?.('placeholder'));
  if (placeholder) return placeholder;
  return 'กรอกข้อมูล';
}

export function computeKeyboardMetrics({
  layoutHeight = 0,
  layoutWidth = 0,
  visualViewport = null,
  toolbarHeight = DEFAULT_TOOLBAR_HEIGHT
} = {}) {
  const safeLayoutH = Math.max(0, Number(layoutHeight) || 0);
  const safeLayoutW = Math.max(0, Number(layoutWidth) || 0);
  const safeToolbarH = Math.max(0, Number(toolbarHeight) || 0);

  const vvHeight = Number(visualViewport?.height);
  if (visualViewport && Number.isFinite(vvHeight) && vvHeight > 0) {
    const vvTop = Math.max(0, Number(visualViewport.offsetTop) || 0);
    const vvLeft = Math.max(0, Number(visualViewport.offsetLeft) || 0);
    const rawVvWidth = Number(visualViewport.width);
    const vvWidth = Number.isFinite(rawVvWidth) && rawVvWidth > 0
      ? (safeLayoutW > 0 ? Math.min(safeLayoutW, rawVvWidth) : rawVvWidth)
      : safeLayoutW;
    const keyboardHeight = safeLayoutH > 0 ? Math.max(0, Math.round(safeLayoutH - vvHeight)) : 0;
    const bottomOffset = safeLayoutH > 0 ? Math.max(0, Math.round(safeLayoutH - (vvTop + vvHeight))) : 0;
    return {
      vvTop: Math.round(vvTop),
      vvLeft: Math.round(vvLeft),
      vvWidth: Math.round(vvWidth),
      vvHeight: Math.round(vvHeight),
      keyboardHeight,
      bottomOffset,
      toolbarHeight: Math.round(safeToolbarH),
      isKeyboardLikelyOpen: keyboardHeight >= KEYBOARD_MIN_HEIGHT
    };
  }

  return {
    vvTop: 0,
    vvLeft: 0,
    vvWidth: Math.round(safeLayoutW),
    vvHeight: Math.round(safeLayoutH),
    keyboardHeight: 0,
    bottomOffset: 0,
    toolbarHeight: Math.round(safeToolbarH),
    isKeyboardLikelyOpen: false
  };
}

function getModalScrollContainer(target) {
  if (!target || typeof target.closest !== 'function') return null;
  return target.closest('.modal-box, .tm-modal-box, .sheet-panel, #onb-dialog, .ai-chat-messages');
}

export function ensureElementVisibleAboveToolbar(target, {
  toolbarEl = null,
  header = typeof document !== 'undefined' ? document.querySelector('.app-header') : null,
  subnav = typeof document !== 'undefined' ? document.getElementById('subnav') : null,
  bottomNav = typeof document !== 'undefined' ? document.getElementById('bottom-nav') : null,
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  getStyle = typeof getComputedStyle === 'function' ? getComputedStyle : null,
  gap = 16,
  behavior = 'smooth'
} = {}) {
  if (!target || !win || typeof target.getBoundingClientRect !== 'function') return false;
  if (!isFormToolbarTarget(target)) return false;

  const layoutH = doc?.documentElement?.clientHeight || win.innerHeight || 0;
  const metrics = computeKeyboardMetrics({
    layoutHeight: layoutH,
    layoutWidth: doc?.documentElement?.clientWidth || win.innerWidth || 0,
    visualViewport: win.visualViewport || null,
    toolbarHeight: toolbarEl?.getBoundingClientRect?.()?.height || DEFAULT_TOOLBAR_HEIGHT
  });

  const visibleBottom = metrics.vvHeight > 0
    ? metrics.vvTop + metrics.vvHeight
    : (win.innerHeight || 0);
  if (!visibleBottom) return false;

  const toolbarRect = toolbarEl?.getBoundingClientRect?.();
  const effectiveToolbarTop = toolbarRect && toolbarRect.height > 0 && toolbarRect.top > 0
    ? Math.min(visibleBottom, toolbarRect.top)
    : (visibleBottom - metrics.toolbarHeight);

  const navClearance = toolbarEl
    ? 0
    : measureBottomNavClearance({ bottomNav, header, viewportHeight: visibleBottom, getStyle });
  const safeBottom = Math.min(effectiveToolbarTop, visibleBottom - navClearance) - gap;

  const reduced = typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = reduced ? 'auto' : behavior;
  const rect = target.getBoundingClientRect();

  const modalBox = getModalScrollContainer(target);
  if (modalBox && typeof modalBox.getBoundingClientRect === 'function') {
    const boxRect = modalBox.getBoundingClientRect();
    const safeTop = Math.max(metrics.vvTop + gap, boxRect.top + gap);
    const modalSafeBottom = Math.min(safeBottom, boxRect.bottom - gap);
    let delta = 0;
    if (rect.bottom > modalSafeBottom) {
      delta = Math.ceil(rect.bottom - modalSafeBottom);
    } else if (rect.top < safeTop) {
      delta = Math.floor(rect.top - safeTop);
    }
    if (!delta) return false;
    if (typeof modalBox.scrollBy === 'function') {
      modalBox.scrollBy({ top: delta, behavior: scrollBehavior });
      return true;
    }
    if (typeof modalBox.scrollTop === 'number') {
      modalBox.scrollTop += delta;
      return true;
    }
    return false;
  }

  const headerBottom = Math.max(
    header?.getBoundingClientRect?.()?.bottom || 0,
    subnav && getStyle?.(subnav)?.display !== 'none' ? (subnav.getBoundingClientRect?.()?.bottom || 0) : 0
  );
  const safeTop = metrics.vvTop + headerBottom + gap;

  let delta = 0;
  if (rect.bottom > safeBottom) {
    delta = Math.ceil(rect.bottom - safeBottom);
  } else if (rect.top < safeTop) {
    delta = Math.floor(rect.top - safeTop);
  }
  if (!delta) return false;
  if (typeof win.scrollBy === 'function') {
    win.scrollBy({ top: delta, behavior: scrollBehavior });
    return true;
  }
  target.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior });
  return true;
}

export function mountInputToolbar({
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null
} = {}) {
  if (!doc || !win) return null;

  let bar = doc.getElementById(TOOLBAR_ID);
  if (!bar) {
    bar = doc.createElement('div');
    bar.id = TOOLBAR_ID;
    bar.className = 'tm-input-toolbar hidden no-print';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'แถบเครื่องมือช่วยพิมพ์');
    bar.innerHTML = `
      <div class="tm-input-toolbar-inner">
        <div class="tm-it-nav">
          <button type="button" data-it-prev class="tm-it-icon-btn" aria-label="ช่องก่อนหน้า" title="ช่องก่อนหน้า">
            ${iconSvg('chevron-up', { size: 17 })}
          </button>
          <button type="button" data-it-next class="tm-it-icon-btn" aria-label="ช่องถัดไป" title="ช่องถัดไป">
            ${iconSvg('chevron-down', { size: 17 })}
          </button>
        </div>
        <div class="tm-it-meta">
          <span id="tm-it-label" class="tm-it-label">กรอกข้อมูล</span>
          <span id="tm-it-count" class="tm-it-count hidden"></span>
        </div>
        <div class="tm-it-actions">
          <button type="button" data-it-clear class="tm-it-icon-btn hidden" aria-label="ล้างค่าในช่องนี้" title="ล้างช่องนี้">
            ${iconSvg('eraser', { size: 16 })}
          </button>
          <button type="button" data-it-done class="tm-it-done-btn" aria-label="เสร็จสิ้นการพิมพ์">
            ${iconSvg('check', { size: 15 })}
            <span>เสร็จ</span>
          </button>
        </div>
      </div>`;
    doc.body.appendChild(bar);
  }

  const prevBtn = $('[data-it-prev]', bar);
  const nextBtn = $('[data-it-next]', bar);
  const clearBtn = $('[data-it-clear]', bar);
  const doneBtn = $('[data-it-done]', bar);
  const labelEl = $('#tm-it-label', bar);
  const countEl = $('#tm-it-count', bar);

  let activeTarget = null;
  let blurTimer = 0;
  let settleTimer = 0;
  let rafSync = 0;
  let lastKeyboardHeight = -1;

  const applyCssVars = metrics => {
    const rootStyle = doc.documentElement?.style;
    if (!rootStyle?.setProperty) return;
    rootStyle.setProperty('--it-keyboard-h', `${metrics.keyboardHeight}px`);
    rootStyle.setProperty('--it-bottom-offset', `${metrics.bottomOffset}px`);
    rootStyle.setProperty('--it-offset-x', `${metrics.vvLeft}px`);
    rootStyle.setProperty('--it-vv-height', metrics.vvHeight > 0 ? `${metrics.vvHeight}px` : '100dvh');
    rootStyle.setProperty('--it-vv-width', metrics.vvWidth > 0 ? `${metrics.vvWidth}px` : '100vw');
    rootStyle.setProperty('--it-toolbar-h', activeTarget ? `${metrics.toolbarHeight}px` : '0px');
    doc.documentElement.classList.toggle('tm-keyboard-open', metrics.isKeyboardLikelyOpen);
  };

  const updateMetrics = ({ ensureVisible = false, scrollBehavior = 'auto' } = {}) => {
    const layoutHeight = doc.documentElement?.clientHeight || win.innerHeight || 0;
    const layoutWidth = doc.documentElement?.clientWidth || win.innerWidth || 0;
    const measuredH = activeTarget && !bar.classList.contains('hidden')
      ? (bar.getBoundingClientRect?.()?.height || DEFAULT_TOOLBAR_HEIGHT)
      : DEFAULT_TOOLBAR_HEIGHT;

    const metrics = computeKeyboardMetrics({
      layoutHeight,
      layoutWidth,
      visualViewport: win.visualViewport || null,
      toolbarHeight: measuredH
    });
    applyCssVars(metrics);

    const kbChanged = lastKeyboardHeight !== metrics.keyboardHeight;
    lastKeyboardHeight = metrics.keyboardHeight;

    if (activeTarget && (!activeTarget.isConnected || !isFormToolbarTarget(activeTarget))) {
      hide();
      return metrics;
    }

    if (activeTarget && (ensureVisible || kbChanged)) {
      ensureElementVisibleAboveToolbar(activeTarget, {
        toolbarEl: bar,
        win,
        doc,
        behavior: scrollBehavior
      });
    }
    return metrics;
  };

  const refresh = () => {
    if (!activeTarget || !activeTarget.isConnected || !isFormToolbarTarget(activeTarget)) {
      hide();
      return;
    }
    const { fields, index } = collectScopeFields(activeTarget);
    const total = fields.length;
    const label = resolveFieldLabel(activeTarget, doc);

    if (labelEl) labelEl.textContent = label;
    if (countEl) {
      if (total > 1 && index >= 0) {
        countEl.textContent = `· ${index + 1}/${total}`;
        countEl.classList.remove('hidden');
      } else {
        countEl.textContent = '';
        countEl.classList.add('hidden');
      }
    }
    if (prevBtn) prevBtn.disabled = index <= 0 || total <= 1;
    if (nextBtn) nextBtn.disabled = index < 0 || index >= total - 1 || total <= 1;

    const clearable = canClearField(activeTarget);
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !clearable);
      clearBtn.disabled = !clearable;
    }
  };

  const showFor = target => {
    clearTimeout(blurTimer);
    blurTimer = 0;
    activeTarget = target;
    bar.classList.remove('hidden');
    doc.documentElement.classList.add('tm-input-toolbar-open');
    refresh();
    updateMetrics({ ensureVisible: false });
    if (typeof win.requestAnimationFrame === 'function') {
      win.requestAnimationFrame(() => {
        if (activeTarget === target) {
          updateMetrics({ ensureVisible: true, scrollBehavior: 'smooth' });
        }
      });
    }
    clearTimeout(settleTimer);
    settleTimer = win.setTimeout(() => {
      if (activeTarget === target && doc.activeElement === target) {
        updateMetrics({ ensureVisible: true, scrollBehavior: 'auto' });
      }
    }, 240);
  };

  const hide = () => {
    clearTimeout(blurTimer);
    clearTimeout(settleTimer);
    blurTimer = 0;
    settleTimer = 0;
    activeTarget = null;
    bar.classList.add('hidden');
    doc.documentElement.classList.remove('tm-input-toolbar-open');
    updateMetrics({ ensureVisible: false });
  };

  const stepField = delta => {
    if (!activeTarget || !activeTarget.isConnected) return false;
    const { fields, index } = collectScopeFields(activeTarget);
    if (index < 0) return false;
    const next = fields[index + delta];
    if (!next) return false;
    next.focus({ preventScroll: true });
    activeTarget = next;
    refresh();
    updateMetrics({ ensureVisible: true, scrollBehavior: 'smooth' });
    return true;
  };

  const clearActiveField = () => {
    if (!activeTarget || !canClearField(activeTarget)) return false;
    if (activeTarget.isContentEditable || activeTarget.getAttribute?.('contenteditable') === 'true') {
      activeTarget.textContent = '';
    } else {
      activeTarget.value = '';
    }
    const EventCtor = win.Event || Event;
    activeTarget.dispatchEvent(new EventCtor('input', { bubbles: true }));
    activeTarget.dispatchEvent(new EventCtor('change', { bubbles: true }));
    activeTarget.focus({ preventScroll: true });
    refresh();
    return true;
  };

  const dismiss = () => {
    const target = activeTarget;
    if (target && typeof target.blur === 'function') {
      target.blur();
    }
    hide();
  };

  // Prevent pointerdown/mousedown on toolbar controls from blurring active input prematurely
  const preventFocusSteal = e => {
    if (e.target.closest?.('button')) {
      e.preventDefault();
    }
  };
  bar.addEventListener('pointerdown', preventFocusSteal);
  bar.addEventListener('mousedown', preventFocusSteal);

  prevBtn?.addEventListener('click', () => stepField(-1));
  nextBtn?.addEventListener('click', () => stepField(1));
  clearBtn?.addEventListener('click', clearActiveField);
  doneBtn?.addEventListener('click', dismiss);

  const onFocusIn = e => {
    const target = e.target;
    if (!target || typeof target.tagName !== 'string' || typeof target.closest !== 'function') return;
    if (target.closest(`#${TOOLBAR_ID}`)) return;
    if (isFormToolbarTarget(target)) {
      showFor(target);
    } else {
      hide();
    }
  };

  const onFocusOut = () => {
    clearTimeout(blurTimer);
    blurTimer = win.setTimeout(() => {
      blurTimer = 0;
      const cur = doc.activeElement;
      if (cur && cur.closest?.(`#${TOOLBAR_ID}`)) return;
      if (cur && isFormToolbarTarget(cur)) {
        if (cur !== activeTarget) showFor(cur);
        else refresh();
        return;
      }
      hide();
    }, 100);
  };

  const onInputOrChange = e => {
    if (!activeTarget) return;
    if (e.target === activeTarget || activeTarget.closest?.('form, .card, .modal-box, .tm-modal-box')) {
      refresh();
    }
  };

  const scheduleViewportSync = () => {
    if (rafSync) return;
    const raf = typeof win.requestAnimationFrame === 'function'
      ? win.requestAnimationFrame.bind(win)
      : fn => win.setTimeout(fn, 16);
    rafSync = raf(() => {
      rafSync = 0;
      updateMetrics({ ensureVisible: Boolean(activeTarget), scrollBehavior: 'auto' });
    });
  };

  const onTabChange = () => {
    if (activeTarget && (!activeTarget.isConnected || !isFormToolbarTarget(activeTarget))) {
      hide();
    } else if (activeTarget) {
      refresh();
    }
  };

  const onKeyDown = e => {
    if (e.key !== 'Escape' || !activeTarget) return;
    if (activeTarget.closest?.('.modal-backdrop, .tm-modal-backdrop, .tm-sheet-backdrop, #onb-dialog')) return;
    e.preventDefault();
    dismiss();
  };

  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('focusout', onFocusOut, true);
  doc.addEventListener('input', onInputOrChange, true);
  doc.addEventListener('change', onInputOrChange, true);
  doc.addEventListener('keydown', onKeyDown);
  win.addEventListener('resize', scheduleViewportSync, { passive: true });
  win.addEventListener('trackme:tab-change', onTabChange);
  win.visualViewport?.addEventListener('resize', scheduleViewportSync, { passive: true });
  win.visualViewport?.addEventListener('scroll', scheduleViewportSync, { passive: true });

  updateMetrics({ ensureVisible: false });

  const destroy = () => {
    clearTimeout(blurTimer);
    clearTimeout(settleTimer);
    if (rafSync && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(rafSync);
    }
    rafSync = 0;
    doc.removeEventListener('focusin', onFocusIn, true);
    doc.removeEventListener('focusout', onFocusOut, true);
    doc.removeEventListener('input', onInputOrChange, true);
    doc.removeEventListener('change', onInputOrChange, true);
    doc.removeEventListener('keydown', onKeyDown);
    win.removeEventListener('resize', scheduleViewportSync);
    win.removeEventListener('trackme:tab-change', onTabChange);
    win.visualViewport?.removeEventListener('resize', scheduleViewportSync);
    win.visualViewport?.removeEventListener('scroll', scheduleViewportSync);
    hide();
    bar.remove();
  };

  return {
    el: bar,
    destroy,
    refresh,
    updateMetrics,
    stepField,
    clearActiveField,
    dismiss,
    getActiveTarget: () => activeTarget
  };
}
