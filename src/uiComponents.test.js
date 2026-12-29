import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  animateNumberTicker,
  badge,
  bindChartInspector,
  bindGlobalTablistKeyboard,
  bindSwipeRows,
  bindTabs,
  button,
  card,
  chartContainer,
  chip,
  closeAllSwipeRows,
  computeTooltipPosition,
  detailsToggleHtml,
  emptyState,
  ensureFocusedElementAboveBottomNav,
  errorState,
  iconButton,
  input,
  loadingState,
  measureBottomNavClearance,
  openBottomSheet,
  openModal,
  renderScanProgressStatus,
  sectionHeader,
  select,
  successInline,
  tabs,
  weekNavBarHtml
} from './ui.js';

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function decodeEntities(str) {
  return String(str ?? '')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function createDomHarness({ reducedMotion = false, viewport = { width: 390, height: 844 } } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  let activeElement = null;

  class FakeClassList {
    constructor(el) {
      this.el = el;
    }

    _tokens() {
      return String(this.el._className || '').trim().split(/\s+/).filter(Boolean);
    }

    _set(tokens) {
      this.el._className = tokens.join(' ');
    }

    add(...names) {
      const set = new Set(this._tokens());
      for (const n of names) if (n) set.add(n);
      this._set([...set]);
    }

    remove(...names) {
      const drop = new Set(names);
      this._set(this._tokens().filter(t => !drop.has(t)));
    }

    toggle(name, force) {
      const has = this.contains(name);
      const next = force === undefined ? !has : Boolean(force);
      if (next) this.add(name);
      else this.remove(name);
      return next;
    }

    contains(name) {
      return this._tokens().includes(name);
    }
  }

  class FakeElement {
    constructor(tagName = 'div') {
      this.tagName = String(tagName).toUpperCase();
      this._className = '';
      this.classList = new FakeClassList(this);
      this.attrs = Object.create(null);
      this.dataset = Object.create(null);
      this.style = {
        _props: Object.create(null),
        setProperty: (k, v) => { this.style._props[k] = String(v); },
        getPropertyValue: k => this.style._props[k] || ''
      };
      this.children = [];
      this._nodes = [];
      this.parentNode = null;
      this.isConnected = false;
      this.disabled = false;
      this.tabIndex = 0;
      this.scrollLeft = 0;
      this.offsetWidth = 0;
      this.offsetHeight = 0;
      this._innerHTML = '';
      this._listeners = new Map();
      this._rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }

    get id() {
      return this.attrs.id || '';
    }

    set id(val) {
      if (val) this.attrs.id = String(val);
      else delete this.attrs.id;
    }

    get type() {
      return this.attrs.type || '';
    }

    set type(val) {
      this.attrs.type = String(val);
    }

    get className() {
      return this._className;
    }

    set className(val) {
      this._className = String(val ?? '');
    }

    get firstElementChild() {
      return this.children[0] || null;
    }

    get textContent() {
      return this._nodes.map(n => n.textContent).join('');
    }

    set textContent(val) {
      for (const prev of this.children) {
        prev.parentNode = null;
        syncConnected(prev, false);
      }
      this.children = [];
      const str = String(val ?? '');
      this._nodes = str ? [{ nodeType: 3, textContent: str }] : [];
    }

    get innerHTML() {
      return this._innerHTML;
    }

    set innerHTML(html) {
      for (const prev of this.children) {
        prev.parentNode = null;
        syncConnected(prev, false);
      }
      this._innerHTML = String(html ?? '');
      this.children = [];
      this._nodes = [];
      const parsed = parseHtmlFragment(this._innerHTML);
      for (const child of parsed) {
        if (child.nodeType === 3) {
          this._nodes.push(child);
        } else {
          this.appendChild(child);
        }
      }
    }

    setAttribute(name, val) {
      const key = String(name);
      const str = String(val ?? '');
      this.attrs[key] = str;
      if (key === 'class') this._className = str;
      if (key === 'disabled') this.disabled = true;
      if (key === 'tabindex') this.tabIndex = Number(str);
      if (key.startsWith('data-')) {
        const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }

    getAttribute(name) {
      const key = String(name);
      if (key === 'class') return this._className;
      if (key in this.attrs) return this.attrs[key];
      if (key.startsWith('data-')) {
        const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        if (camel in this.dataset) return this.dataset[camel];
      }
      return null;
    }

    hasAttribute(name) {
      return this.getAttribute(name) !== null;
    }

    removeAttribute(name) {
      const key = String(name);
      delete this.attrs[key];
      if (key === 'disabled') this.disabled = false;
      if (key.startsWith('data-')) {
        const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        delete this.dataset[camel];
      }
    }

    getAttributeNames() {
      const names = new Set(Object.keys(this.attrs));
      if (this._className) names.add('class');
      return [...names];
    }

    appendChild(node) {
      if (!node) return node;
      if (node.parentNode) {
        const idx = node.parentNode.children.indexOf(node);
        if (idx >= 0) node.parentNode.children.splice(idx, 1);
        const nIdx = node.parentNode._nodes.indexOf(node);
        if (nIdx >= 0) node.parentNode._nodes.splice(nIdx, 1);
      }
      node.parentNode = this;
      this.children.push(node);
      this._nodes.push(node);
      syncConnected(node, this.isConnected);
      return node;
    }

    remove() {
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        const nIdx = this.parentNode._nodes.indexOf(this);
        if (nIdx >= 0) this.parentNode._nodes.splice(nIdx, 1);
        this.parentNode = null;
      }
      syncConnected(this, false);
    }

    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    focus() {
      if (this.isConnected) {
        activeElement = this;
        const focusEvent = createEvent('focus', this);
        dispatchTargetEvent(this, focusEvent);
      }
    }

    getBoundingClientRect() {
      return { ...this._rect };
    }

    getClientRects() {
      if (!this.isConnected) return [];
      if (this.classList.contains('hidden')) return [];
      return [this.getBoundingClientRect()];
    }

    addEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push({ fn, capture });
    }

    removeEventListener(type, fn, options) {
      const list = this._listeners.get(type);
      if (!list) return;
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      this._listeners.set(type, list.filter(entry => !(entry.fn === fn && entry.capture === capture)));
    }

    matches(selector) {
      return matchesSelector(this, selector);
    }

    closest(selector) {
      let cur = this;
      while (cur && cur instanceof FakeElement) {
        if (matchesSelector(cur, selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }

    querySelectorAll(selector) {
      const out = [];
      const walk = node => {
        for (const child of node.children) {
          if (matchesSelector(child, selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }

    dispatch(type, init = {}) {
      const event = createEvent(type, init.target || this, init);
      dispatchTargetEvent(this, event);
      return event;
    }

    click() {
      return this.dispatch('click');
    }
  }

  function syncConnected(node, connected) {
    node.isConnected = connected;
    for (const child of node.children) syncConnected(child, connected);
  }

  function matchCompound(el, compound) {
    if (!compound) return false;
    let rest = compound.trim();
    const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
    if (tagMatch) {
      if (el.tagName !== tagMatch[0].toUpperCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    while (rest.length) {
      if (rest.startsWith('#')) {
        const m = rest.slice(1).match(/^[a-zA-Z0-9_-]+/);
        if (!m || el.id !== m[0]) return false;
        rest = rest.slice(1 + m[0].length);
      } else if (rest.startsWith('.')) {
        const m = rest.slice(1).match(/^[a-zA-Z0-9_-]+/);
        if (!m || !el.classList.contains(m[0])) return false;
        rest = rest.slice(1 + m[0].length);
      } else if (rest.startsWith('[')) {
        const closeIdx = rest.indexOf(']');
        if (closeIdx < 0) return false;
        const inner = rest.slice(1, closeIdx);
        const eqIdx = inner.indexOf('=');
        if (eqIdx < 0) {
          if (!el.hasAttribute(inner.trim())) return false;
        } else {
          const attrName = inner.slice(0, eqIdx).trim();
          let expected = inner.slice(eqIdx + 1).trim();
          if ((expected.startsWith('"') && expected.endsWith('"')) || (expected.startsWith("'") && expected.endsWith("'"))) {
            expected = expected.slice(1, -1).replace(/\\(["\\])/g, '$1');
          }
          if (el.getAttribute(attrName) !== expected) return false;
        }
        rest = rest.slice(closeIdx + 1);
      } else if (rest.startsWith(':not(')) {
        const closeIdx = rest.indexOf(')');
        if (closeIdx < 0) return false;
        const inner = rest.slice(5, closeIdx).trim();
        if (inner === ':disabled' && el.disabled) return false;
        rest = rest.slice(closeIdx + 1);
      } else {
        return false;
      }
    }
    return true;
  }

  function matchesSelector(el, selector) {
    const parts = String(selector || '').split(',').map(s => s.trim()).filter(Boolean);
    return parts.some(part => {
      const chain = part.split(/\s+/).filter(Boolean);
      if (!chain.length) return false;
      if (!matchCompound(el, chain[chain.length - 1])) return false;
      let cur = el.parentNode;
      for (let i = chain.length - 2; i >= 0; i--) {
        while (cur && cur instanceof FakeElement && !matchCompound(cur, chain[i])) {
          cur = cur.parentNode;
        }
        if (!cur || !(cur instanceof FakeElement)) return false;
        cur = cur.parentNode;
      }
      return true;
    });
  }

  function parseAttributes(rawAttrs, el) {
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let match;
    while ((match = attrRe.exec(rawAttrs))) {
      const name = match[1];
      const val = match[2] ?? match[3] ?? match[4] ?? '';
      el.setAttribute(name, decodeEntities(val));
    }
  }

  function parseHtmlFragment(html) {
    const roots = [];
    const stack = [];
    const tokenRe = /<(\/)?([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/)?>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(html))) {
      if (m[5] !== undefined) {
        const txt = decodeEntities(m[5]);
        const textNode = { nodeType: 3, textContent: txt };
        if (stack.length) stack[stack.length - 1]._nodes.push(textNode);
        else roots.push(textNode);
        continue;
      }
      const isClose = Boolean(m[1]);
      const tag = m[2].toLowerCase();
      const rawAttrs = m[3] || '';
      const selfClose = Boolean(m[4]) || VOID_TAGS.has(tag);

      if (isClose) {
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i].tagName.toLowerCase() === tag) {
            stack.length = i;
            break;
          }
        }
        continue;
      }

      const el = new FakeElement(tag);
      parseAttributes(rawAttrs, el);
      if (stack.length) stack[stack.length - 1].appendChild(el);
      else roots.push(el);
      if (!selfClose) stack.push(el);
    }
    return roots;
  }

  function createEvent(type, target, init = {}) {
    return {
      type,
      target,
      currentTarget: null,
      relatedTarget: init.relatedTarget ?? null,
      key: init.key ?? '',
      shiftKey: Boolean(init.shiftKey),
      clientX: init.clientX,
      clientY: init.clientY,
      pointerId: init.pointerId,
      pointerType: init.pointerType,
      button: init.button ?? 0,
      defaultPrevented: false,
      propagationStopped: false,
      immediateStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      stopImmediatePropagation() {
        this.immediateStopped = true;
        this.propagationStopped = true;
      }
    };
  }

  function dispatchTargetEvent(target, event) {
    const chain = [];
    let cur = target;
    while (cur && cur instanceof FakeElement) {
      chain.push(cur);
      cur = cur.parentNode;
    }

    // Capture phase from outermost ancestor down to target
    for (let i = chain.length - 1; i >= 0; i--) {
      if (event.propagationStopped) return;
      const node = chain[i];
      event.currentTarget = node;
      for (const entry of [...(node._listeners.get(event.type) || [])]) {
        if (!entry.capture) continue;
        entry.fn(event);
        if (event.immediateStopped) return;
      }
    }

    // Bubble phase from target upward to document
    const skipBubble = event.type === 'focus' || event.type === 'mouseleave';
    if (!skipBubble) {
      for (let i = 0; i < chain.length; i++) {
        if (event.propagationStopped) return;
        const node = chain[i];
        event.currentTarget = node;
        for (const entry of [...(node._listeners.get(event.type) || [])]) {
          if (entry.capture) continue;
          entry.fn(event);
          if (event.immediateStopped) return;
        }
      }
      if (!event.propagationStopped) {
        event.currentTarget = doc;
        for (const fn of [...(docListeners.get(event.type) || [])]) {
          fn(event);
          if (event.immediateStopped) return;
        }
      }
    }
  }

  const body = new FakeElement('body');
  body.isConnected = true;

  const doc = {
    body,
    documentElement: { clientWidth: viewport.width, clientHeight: viewport.height },
    get activeElement() {
      return activeElement;
    },
    set activeElement(node) {
      activeElement = node;
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    querySelector(selector) {
      return body.querySelector(selector);
    },
    querySelectorAll(selector) {
      return body.querySelectorAll(selector);
    },
    getElementById(id) {
      return body.querySelector(`#${id}`);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatch(type, init = {}) {
      const event = createEvent(type, init.target || body, init);
      event.currentTarget = doc;
      for (const fn of [...(docListeners.get(type) || [])]) {
        fn(event);
        if (event.immediateStopped) break;
      }
      return event;
    }
  };

  const win = {
    innerWidth: viewport.width,
    innerHeight: viewport.height,
    matchMedia: vi.fn(query => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion : false,
      media: query
    })),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    }
  };

  const rafQueue = [];
  const raf = vi.fn(cb => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  const cancelRaf = vi.fn();

  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('matchMedia', win.matchMedia);
  vi.stubGlobal('requestAnimationFrame', raf);
  vi.stubGlobal('cancelAnimationFrame', cancelRaf);

  const flushRaf = (ts = 16) => {
    while (rafQueue.length) {
      const cb = rafQueue.shift();
      cb(ts);
    }
  };

  const parse = html => {
    const host = doc.createElement('div');
    host.innerHTML = html;
    body.appendChild(host);
    return host;
  };

  return { body, doc, win, FakeElement, parse, flushRaf, raf, cancelRaf };
}

describe('Shared UI Accessibility Regression Tests (src/ui.js)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('1. Semantic Form Controls, Buttons, Status & Escaping Contracts', () => {
    it('renders native button types, aria-labels, disabled state, decorative aria-hidden icons, and HTML escaping', () => {
      const { parse } = createDomHarness();

      const btnHost = parse(button({
        id: 'save"btn',
        label: '<script>alert(1)</script>',
        icon: 'check',
        disabled: true,
        ariaLabel: 'บันทึก "ข้อมูล"'
      }));
      const btn = btnHost.querySelector('button');
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.disabled).toBe(true);
      expect(btn.getAttribute('aria-label')).toBe('บันทึก "ข้อมูล"');
      expect(btn.querySelector('script')).toBeNull();
      expect(btn.textContent).toContain('<script>alert(1)</script>');
      expect(btn.querySelector('svg').getAttribute('aria-hidden')).toBe('true');

      const iconHost = parse(iconButton({
        id: 'close-icon',
        icon: 'close',
        ariaLabel: 'ปิดหน้าต่าง',
        active: true
      }));
      const iconBtn = iconHost.querySelector('button');
      expect(iconBtn.getAttribute('type')).toBe('button');
      expect(iconBtn.getAttribute('aria-label')).toBe('ปิดหน้าต่าง');
      expect(iconBtn.classList.contains('is-active')).toBe(true);
      expect(iconBtn.querySelector('svg').getAttribute('aria-hidden')).toBe('true');

      const chipHost = parse(chip({ id: 'chip-1', label: 'โปรตีน <b>สูง</b>', icon: 'flame' }));
      const chipBtn = chipHost.querySelector('button');
      expect(chipBtn.getAttribute('type')).toBe('button');
      expect(chipBtn.querySelector('b')).toBeNull();
      expect(chipBtn.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    });

    it('associates <label for> with matching <input> and <select> IDs and preserves aria-label', () => {
      const { parse } = createDomHarness();

      const inputHost = parse(input({
        id: 'food-cal',
        type: 'number',
        label: 'แคลอรี่ <kcal>',
        placeholder: 'เช่น 350',
        value: '420',
        error: true,
        ariaLabel: 'แคลอรี่รวม'
      }));
      const lbl = inputHost.querySelector('label');
      const inp = inputHost.querySelector('input');
      expect(lbl.getAttribute('for')).toBe('food-cal');
      expect(inp.id).toBe('food-cal');
      expect(inp.getAttribute('aria-label')).toBe('แคลอรี่รวม');
      expect(inp.classList.contains('tm-input-error')).toBe(true);
      expect(lbl.textContent).toBe('แคลอรี่ <kcal>');

      const selectHost = parse(select({
        id: 'meal-type',
        label: 'มื้ออาหาร',
        ariaLabel: 'เลือกมื้ออาหาร',
        options: [
          'มื้อเช้า',
          { value: 'lunch', label: 'มื้อกลางวัน', selected: true }
        ]
      }));
      const selLbl = selectHost.querySelector('label');
      const selEl = selectHost.querySelector('select');
      expect(selLbl.getAttribute('for')).toBe('meal-type');
      expect(selEl.id).toBe('meal-type');
      expect(selEl.getAttribute('aria-label')).toBe('เลือกมื้ออาหาร');
      const options = selectHost.querySelectorAll('option');
      expect(options).toHaveLength(2);
      expect(options[1].hasAttribute('selected')).toBe(true);
      expect(options[1].textContent).toBe('มื้อกลางวัน');
    });

    it('renders weekNavBarHtml group role, Thai accessible labels, and decorative detailsToggleHtml aria-hidden', () => {
      const { parse } = createDomHarness();

      const navHost = parse(weekNavBarHtml({ isToday: true, ariaLabel: 'เลือกสัปดาห์ "อาหาร"' }));
      const group = navHost.querySelector('[role="group"]');
      expect(group).not.toBeNull();
      expect(group.getAttribute('aria-label')).toBe('เลือกสัปดาห์ "อาหาร"');

      const btns = navHost.querySelectorAll('button');
      expect(btns).toHaveLength(3);
      expect(btns.map(b => b.getAttribute('type'))).toEqual(['button', 'button', 'button']);
      expect(btns.map(b => b.getAttribute('aria-label'))).toEqual(['สัปดาห์ก่อนหน้า', 'กลับไปวันนี้', 'สัปดาห์ถัดไป']);
      expect(btns[1].classList.contains('is-current')).toBe(true);
      expect(btns[0].querySelector('svg').getAttribute('aria-hidden')).toBe('true');

      const noArrowHost = parse(weekNavBarHtml({ showArrows: false }));
      expect(noArrowHost.querySelectorAll('button')).toHaveLength(1);

      const detailsHost = parse(detailsToggleHtml({ compact: true }));
      const toggleSpan = detailsHost.querySelector('.tm-details-state');
      expect(toggleSpan.getAttribute('aria-hidden')).toBe('true');
      expect(toggleSpan.classList.contains('is-compact')).toBe(true);
    });

    it('renders accessible tabs, structural cards, badges, headers, and feedback states safely escaped', () => {
      const { parse } = createDomHarness();

      const tabHost = parse(tabs({
        containerId: 'main-tabs',
        ariaLabel: 'หมวดหมู่หลัก',
        activeIndex: 1,
        items: [
          { label: 'ภาพรวม', icon: 'home', panelId: 'panel-overview' },
          { label: 'สถิติ <ใหม่>', icon: 'health', panelId: 'panel-stats' }
        ]
      }));
      const tabList = tabHost.querySelector('#main-tabs');
      const tabBtns = tabHost.querySelectorAll('.tm-tab');
      expect(tabList).not.toBeNull();
      expect(tabList.getAttribute('role')).toBe('tablist');
      expect(tabList.getAttribute('aria-label')).toBe('หมวดหมู่หลัก');
      expect(tabBtns).toHaveLength(2);
      expect(tabBtns.every(b => b.getAttribute('type') === 'button')).toBe(true);
      expect(tabBtns.every(b => b.getAttribute('role') === 'tab')).toBe(true);
      expect(tabBtns[0].classList.contains('is-active')).toBe(false);
      expect(tabBtns[0].getAttribute('aria-selected')).toBe('false');
      expect(tabBtns[0].getAttribute('tabindex')).toBe('-1');
      expect(tabBtns[0].getAttribute('aria-controls')).toBe('panel-overview');
      expect(tabBtns[1].classList.contains('is-active')).toBe(true);
      expect(tabBtns[1].getAttribute('aria-selected')).toBe('true');
      expect(tabBtns[1].getAttribute('tabindex')).toBe('0');
      expect(tabBtns[1].getAttribute('aria-controls')).toBe('panel-stats');
      expect(tabBtns[1].querySelector('svg').getAttribute('aria-hidden')).toBe('true');

      const miscHtml = [
        card({ id: 'c1', compact: true, raised: true }),
        badge({ label: 'ผ่านเกณฑ์', variant: 'success', dot: true }),
        sectionHeader({ title: 'สรุป', subtitle: '7 วัน', icon: 'clock' }),
        emptyState({ title: 'ว่าง', description: 'ลองเพิ่มข้อมูล' }),
        loadingState({ label: 'กำลังโหลดข้อมูล' }),
        errorState({ message: 'ผิดพลาด <500>' }),
        successInline({ message: 'สำเร็จ' }),
        chartContainer({ id: 'chart-box', svgContent: '<svg role="img" aria-label="กราฟ"></svg>', legend: [{ label: 'แคลอรี่', variant: 'info' }] })
      ].join('');
      const miscHost = parse(miscHtml);
      expect(miscHost.querySelector('#c1').classList.contains('tm-card-raised')).toBe(true);
      expect(miscHost.querySelector('.tm-badge-dot')).not.toBeNull();
      expect(miscHost.querySelector('.tm-empty-title').textContent).toBe('ว่าง');
      expect(miscHost.querySelector('.tm-loading').textContent).toContain('กำลังโหลดข้อมูล');
      expect(miscHost.querySelector('.tm-error').textContent).toContain('ผิดพลาด <500>');
      expect(miscHost.querySelector('.tm-success-inline').textContent).toContain('สำเร็จ');
      expect(miscHost.querySelector('#chart-box .tm-chart-legend-item').textContent).toBe('แคลอรี่');
    });
  });

  describe('2. Reduced Motion & Scan Progress Contracts', () => {
    it('jumps animateNumberTicker immediately without requestAnimationFrame when prefers-reduced-motion: reduce is active', () => {
      const { doc, raf } = createDomHarness({ reducedMotion: true });
      const el = doc.createElement('span');
      el.dataset.tickerValue = '100';

      animateNumberTicker(el, 1250.5, { decimals: 1, prefix: '฿', suffix: ' บาท' });

      expect(raf).not.toHaveBeenCalled();
      expect(el.dataset.tickerValue).toBe('1250.5');
      expect(el.textContent).toBe('฿1,250.5 บาท');
    });

    it('renders semantic <progress> in renderScanProgressStatus, clamps values, and clears cleanly on idle', () => {
      const { doc } = createDomHarness();
      const el = doc.createElement('div');
      doc.body.appendChild(el);

      renderScanProgressStatus(el, {
        status: 'busy',
        text: 'กำลังสแกน <รูปฉลาก>',
        current: 5,
        total: 3,
        percent: 140
      });
      const progress = el.querySelector('progress.tm-scan-progress');
      expect(progress).not.toBeNull();
      expect(progress.getAttribute('max')).toBe('100');
      expect(progress.getAttribute('value')).toBe('100');
      expect(progress.getAttribute('aria-label')).toBe('กำลังสแกน <รูปฉลาก>');
      expect(el.textContent).toContain('3/3 รูป · 100%');

      renderScanProgressStatus(el, { status: 'ok', text: 'อ่านครบแล้ว', total: 3 });
      expect(el.querySelector('progress')).toBeNull();
      expect(el.textContent).toContain('3/3 รูป · 100%');

      renderScanProgressStatus(el, { status: 'err', text: 'ไม่สามารถอ่านรูปได้' });
      expect(el.textContent).toContain('ไม่สามารถอ่านรูปได้');

      renderScanProgressStatus(el, { status: 'idle' });
      expect(el.className).toBe('hidden');
      expect(el.children).toHaveLength(0);
    });
  });

  describe('3. Modal & Bottom Sheet Dialog Accessibility (ARIA, Focus Trap, Escape Stack & Restore)', () => {
    it('wires role="dialog", aria-modal="true", heading aria-labelledby, initial focus, Tab wrap, and trigger focus restore', () => {
      const { doc, flushRaf } = createDomHarness();
      const trigger = doc.createElement('button');
      trigger.textContent = 'เปิดฟอร์ม';
      doc.body.appendChild(trigger);
      trigger.focus();
      expect(doc.activeElement).toBe(trigger);

      const modal = openModal(`
        <div>
          <h2>เพิ่มมื้ออาหาร</h2>
          <input id="m-name" type="text">
          <button type="button" disabled>ปุ่มปิดใช้งาน</button>
          <button type="button" id="m-save">บันทึก</button>
          <button type="button" data-close>ปิด</button>
        </div>
      `);

      const { el, box, close } = modal;
      expect(box.getAttribute('role')).toBe('dialog');
      expect(box.getAttribute('aria-modal')).toBe('true');
      expect(box.tabIndex).toBe(-1);

      const heading = box.querySelector('h2');
      expect(heading.id).toMatch(/^tm-modal-title-/);
      expect(box.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(box.hasAttribute('aria-label')).toBe(false);

      flushRaf();
      const inputEl = box.querySelector('#m-name');
      const closeBtn = box.querySelector('[data-close]');
      expect(doc.activeElement).toBe(inputEl);

      // Shift+Tab from first focusable node wraps to last non-disabled focusable node
      const shiftTab = box.dispatch('keydown', { key: 'Shift' }); // unrelated key ignored
      expect(shiftTab.defaultPrevented).toBe(false);

      const wrapBack = box.dispatch('keydown', { key: 'Tab', shiftKey: true });
      expect(wrapBack.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(closeBtn);

      // Tab from last focusable node wraps to first focusable node
      const wrapForward = box.dispatch('keydown', { key: 'Tab', shiftKey: false });
      expect(wrapForward.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(inputEl);

      // Clicking [data-close] dismisses modal and restores focus to trigger
      closeBtn.dispatch('click');
      expect(el.isConnected).toBe(false);
      expect(doc.activeElement).toBe(trigger);

      // Calling close() again is idempotent
      expect(() => close()).not.toThrow();
    });

    it('provides fallback aria-label when modal has no heading, traps empty modals on box, and closes only topmost on Escape', () => {
      const { body, doc, flushRaf } = createDomHarness();
      const firstTrigger = doc.createElement('button');
      body.appendChild(firstTrigger);
      firstTrigger.focus();

      const bottom = openModal('<p>ไม่มีปุ่มและไม่มีหัวข้อ</p>');
      expect(bottom.box.getAttribute('aria-label')).toBe('หน้าต่างโต้ตอบ');
      expect(bottom.box.hasAttribute('aria-labelledby')).toBe(false);

      flushRaf();
      expect(doc.activeElement).toBe(bottom.box);
      const emptyTab = bottom.box.dispatch('keydown', { key: 'Tab' });
      expect(emptyTab.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(bottom.box);

      const top = openModal('<h3>ยืนยันซ้อน</h3><button type="button" id="top-ok">ตกลง</button>');
      flushRaf();

      // First Escape closes only the topmost modal
      doc.dispatch('keydown', { key: 'Escape' });
      expect(top.el.isConnected).toBe(false);
      expect(bottom.el.isConnected).toBe(true);

      // Second Escape closes underlying modal and safely skips focus if trigger was removed
      firstTrigger.remove();
      doc.dispatch('keydown', { key: 'Escape' });
      expect(bottom.el.isConnected).toBe(false);
      expect(doc.activeElement).not.toBe(firstTrigger);
    });

    it('respects staticBackdrop and closeOnEscape options on openModal', () => {
      const { doc } = createDomHarness();
      const locked = openModal('<h3>กำลังอัปโหลด</h3><button type="button" data-close>ปิด</button>', {
        staticBackdrop: true
      });

      // Backdrop mousedown & Escape are blocked when staticBackdrop is true
      locked.el.dispatch('mousedown', { target: locked.el });
      doc.dispatch('keydown', { key: 'Escape' });
      expect(locked.el.isConnected).toBe(true);

      // Explicit closeOnEscape: true still works even with staticBackdrop
      locked.close();
      const escAllowed = openModal('<h3>อนุญาต Escape</h3>', {
        staticBackdrop: true,
        closeOnEscape: true
      });
      escAllowed.el.dispatch('mousedown', { target: escAllowed.el });
      expect(escAllowed.el.isConnected).toBe(true);
      doc.dispatch('keydown', { key: 'Escape' });
      expect(escAllowed.el.isConnected).toBe(false);
    });

    it('configures openBottomSheet dialog semantics, aria-hidden handle, focus trap, Escape dismiss, and focus restoration', () => {
      vi.useFakeTimers();
      const { doc, flushRaf } = createDomHarness();
      const trigger = doc.createElement('button');
      doc.body.appendChild(trigger);
      trigger.focus();

      const sheet = openBottomSheet('<h4>ตัวเลือกด่วน</h4><button type="button" id="sh-act">เลือก</button>');
      expect(sheet.panel.getAttribute('role')).toBe('dialog');
      expect(sheet.panel.getAttribute('aria-modal')).toBe('true');
      expect(sheet.panel.tabIndex).toBe(-1);

      const handle = sheet.panel.querySelector('.tm-sheet-handle');
      expect(handle.getAttribute('aria-hidden')).toBe('true');

      const heading = sheet.panel.querySelector('h4');
      expect(heading.id).toMatch(/^tm-sheet-title-/);
      expect(sheet.panel.getAttribute('aria-labelledby')).toBe(heading.id);

      flushRaf();
      expect(sheet.el.classList.contains('is-open')).toBe(true);
      expect(doc.activeElement).toBe(sheet.panel.querySelector('#sh-act'));

      doc.dispatch('keydown', { key: 'Escape' });
      expect(sheet.el.classList.contains('is-open')).toBe(false);
      expect(sheet.el.isConnected).toBe(true);

      vi.advanceTimersByTime(220);
      expect(sheet.el.isConnected).toBe(false);
      expect(doc.activeElement).toBe(trigger);

      // Verify fallback aria-label when bottom sheet has no heading
      const plainSheet = openBottomSheet('<button type="button" data-close>ปิด</button>');
      expect(plainSheet.panel.getAttribute('aria-label')).toBe('แผงตัวเลือก');
      plainSheet.panel.querySelector('[data-close]').dispatch('click');
      vi.advanceTimersByTime(220);
      expect(plainSheet.el.isConnected).toBe(false);
    });
  });

  describe('4. Chart Inspector Live Region, Keyboard Navigation & Tooltip Collision', () => {
    it('supports keyboard focus, ArrowLeft/Right, Enter/Space, Escape, aria-live readout, and role="tooltip" state', () => {
      const { doc, parse } = createDomHarness();
      const container = parse(`
        <div>
          <button type="button" id="pt-0" data-chart-idx="0" data-chart-tip="จันทร์: 1,750 kcal" data-chart-sub="12 ธ.ค." data-chart-color="#194971">จ</button>
          <button type="button" id="pt-1" data-chart-idx="1" data-chart-tip="อังคาร" data-chart-rows='[{"label":"โปรตีน","value":"120 ก.","color":"#194971"}]'>อ</button>
        </div>
      `);
      const onSelect = vi.fn();

      bindChartInspector(container, {
        hint: 'เลือกจุดข้อมูล',
        onSelect
      });

      const readout = container.querySelector('[data-chart-readout]');
      expect(readout).not.toBeNull();
      expect(readout.getAttribute('aria-live')).toBe('polite');
      expect(readout.textContent).toBe('เลือกจุดข้อมูล');

      const pt0 = container.querySelector('#pt-0');
      const pt1 = container.querySelector('#pt-1');
      pt0._rect = { left: 20, right: 40, top: 200, bottom: 220, width: 20, height: 20 };
      pt1._rect = { left: 100, right: 120, top: 180, bottom: 200, width: 20, height: 20 };

      // Focus on first chart target triggers readout & visible tooltip
      pt0.focus();
      expect(pt0.classList.contains('is-selected')).toBe(true);
      expect(readout.textContent).toContain('จันทร์: 1,750 kcal');
      expect(onSelect).toHaveBeenCalledWith(pt0);

      const tooltip = doc.querySelector('[role="tooltip"]');
      expect(tooltip).not.toBeNull();
      expect(tooltip.getAttribute('aria-hidden')).toBe('false');
      expect(tooltip.classList.contains('hidden')).toBe(false);

      // ArrowRight moves focus and updates live readout + multi-row tooltip
      const rightEv = pt0.dispatch('keydown', { key: 'ArrowRight' });
      expect(rightEv.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(pt1);
      expect(pt1.classList.contains('is-selected')).toBe(true);
      expect(pt0.classList.contains('is-selected')).toBe(false);
      expect(readout.textContent).toContain('โปรตีน:');
      expect(readout.textContent).toContain('120 ก.');

      // ArrowLeft returns focus to pt0
      const leftEv = pt1.dispatch('keydown', { key: 'ArrowLeft' });
      expect(leftEv.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(pt0);
      expect(pt0.classList.contains('is-selected')).toBe(true);

      // Space activates target without bubbling toggle when stopSummaryToggle is false/true
      const spaceEv = pt0.dispatch('keydown', { key: ' ' });
      expect(spaceEv.defaultPrevented).toBe(true);

      // Escape resets selection, restores hint text, and hides tooltip cleanly
      container.dispatch('keydown', { key: 'Escape' });
      expect(pt0.classList.contains('is-selected')).toBe(false);
      expect(readout.textContent).toBe('เลือกจุดข้อมูล');
      expect(tooltip.getAttribute('aria-hidden')).toBe('true');
      expect(tooltip.classList.contains('hidden')).toBe(true);
    });

    it('clamps computeTooltipPosition inside viewport edges and flips below anchor near top edge', () => {
      const topLeftTip = computeTooltipPosition(
        { left: 4, right: 24, top: 6, bottom: 26, width: 20, height: 20 },
        { width: 160, height: 48 },
        { width: 320, height: 600 }
      );
      expect(topLeftTip.placement).toBe('bottom');
      expect(topLeftTip.left).toBe(8);
      expect(topLeftTip.top).toBe(36);

      const rightEdgeTip = computeTooltipPosition(
        { left: 300, right: 316, top: 300, bottom: 320, width: 16, height: 20 },
        { width: 140, height: 44 },
        { width: 320, height: 600 }
      );
      expect(rightEdgeTip.placement).toBe('top');
      expect(rightEdgeTip.left).toBe(172);
      expect(rightEdgeTip.top).toBe(246);
    });
  });

  describe('5. Mobile Swipe Rows Accessible Reveal Button & Mutual Exclusion', () => {
    it('injects accessible reveal buttons once, toggles aria-expanded, and closes previously opened rows', () => {
      const { doc, parse, flushRaf } = createDomHarness();
      const container = parse(`
        <div>
          <div class="tm-swipe-row" id="row-1">
            <div class="tm-swipe-actions tm-swipe-actions--single"><button type="button" id="act-1">ลบ</button></div>
            <div class="tm-swipe-card"><span>รายการ 1</span></div>
          </div>
          <div class="tm-swipe-row" id="row-2">
            <div class="tm-swipe-actions"><button type="button" id="act-2">แก้ไข</button></div>
            <div class="tm-swipe-card"><span>รายการ 2</span></div>
          </div>
        </div>
      `);

      bindSwipeRows(container);
      // Re-binding must remain idempotent and not duplicate reveal buttons
      bindSwipeRows(container);

      const row1 = container.querySelector('#row-1');
      const row2 = container.querySelector('#row-2');
      const rev1 = row1.querySelector('[data-swipe-reveal]');
      const rev2 = row2.querySelector('[data-swipe-reveal]');

      expect(row1.querySelectorAll('[data-swipe-reveal]')).toHaveLength(1);
      expect(rev1.getAttribute('type')).toBe('button');
      expect(rev1.getAttribute('aria-label')).toBe('เปิดเมนูแก้ไขหรือลบ');
      expect(rev1.getAttribute('aria-expanded')).toBe('false');

      // Open row 1 via keyboard-focusable reveal button
      rev1.dispatch('click');
      expect(row1.classList.contains('is-open-left')).toBe(true);
      expect(row1.getAttribute('data-swipe-dir')).toBe('left');
      expect(row1.style.getPropertyValue('--swipe-x')).toBe('-72px');
      expect(rev1.getAttribute('aria-expanded')).toBe('true');

      // Opening row 2 closes row 1 automatically and syncs aria-expanded
      rev2.dispatch('click');
      expect(row2.classList.contains('is-open-left')).toBe(true);
      expect(row2.style.getPropertyValue('--swipe-x')).toBe('-136px');
      expect(rev2.getAttribute('aria-expanded')).toBe('true');
      expect(row1.classList.contains('is-open-left')).toBe(false);
      expect(rev1.getAttribute('aria-expanded')).toBe('false');
      expect(row1.style.getPropertyValue('--swipe-x')).toBe('0px');

      // Clicking an action button inside row 2 resets row on next frame
      row2.querySelector('#act-2').dispatch('click');
      flushRaf();
      expect(row2.classList.contains('is-open-left')).toBe(false);
      expect(rev2.getAttribute('aria-expanded')).toBe('false');

      // Second reveal click closes row; closeAllSwipeRows respects exceptRow
      rev1.dispatch('click');
      rev1.dispatch('click');
      expect(row1.classList.contains('is-open-left')).toBe(false);

      rev1.dispatch('click');
      closeAllSwipeRows(doc, row2);
      expect(row1.classList.contains('is-open-left')).toBe(false);
      expect(rev1.getAttribute('aria-expanded')).toBe('false');
    });
  });

  describe('6. Bottom Nav Clearance & Reduced-Motion Focus Scroll Protection', () => {
    it('skips modal/bottom-nav controls and non-text inputs, scrolls top-occluded inputs, and honors reduced motion', () => {
      const { parse } = createDomHarness({ reducedMotion: true });
      const bottomNav = {
        getBoundingClientRect: () => ({ top: 760, bottom: 844, height: 84 }),
        querySelector: () => null
      };
      const header = { getBoundingClientRect: () => ({ top: 0, bottom: 56, height: 56 }) };
      const subnav = { getBoundingClientRect: () => ({ top: 56, bottom: 96, height: 40 }) };
      const getStyle = () => ({ display: 'block', visibility: 'visible' });

      expect(measureBottomNavClearance({ bottomNav, header, viewportHeight: 0, getStyle })).toBe(0);

      const tree = parse(`
        <div class="tm-modal-backdrop"><input id="in-modal" type="text"></div>
        <div id="bottom-nav"><input id="in-nav" type="text"></div>
        <input id="chk" type="checkbox">
        <button id="btn" type="button">กด</button>
        <input id="top-input" type="text">
        <textarea id="fallback-area"></textarea>
      `);

      const scrollBy = vi.fn();
      const win = {
        innerHeight: 844,
        scrollBy,
        matchMedia: () => ({ matches: true })
      };

      for (const sel of ['#in-modal', '#in-nav', '#chk', '#btn']) {
        const node = tree.querySelector(sel);
        node._rect = { top: 790, bottom: 830, height: 40, width: 100 };
        expect(ensureFocusedElementAboveBottomNav(node, { bottomNav, header, subnav, win, getStyle })).toBe(false);
      }
      expect(scrollBy).not.toHaveBeenCalled();

      // Element occluded beneath sticky header + subnav (safeTop = 96 + 16 = 112) scrolls upward with behavior:'auto'
      const topInput = tree.querySelector('#top-input');
      topInput._rect = { top: 80, bottom: 120, height: 40, width: 200 };
      expect(ensureFocusedElementAboveBottomNav(topInput, { bottomNav, header, subnav, win, getStyle })).toBe(true);
      expect(scrollBy).toHaveBeenCalledWith({ top: -32, behavior: 'auto' });

      // Fallback to scrollIntoView when scrollBy is absent
      const area = tree.querySelector('#fallback-area');
      area._rect = { top: 720, bottom: 800, height: 80, width: 200 };
      area.scrollIntoView = vi.fn();
      expect(ensureFocusedElementAboveBottomNav(area, {
        bottomNav,
        header,
        win: { innerHeight: 844, matchMedia: () => ({ matches: false }) },
        getStyle
      })).toBe(true);
      expect(area.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    });
  });

  describe('7. Accessible Tabs Semantics, Keyboard Navigation & Panel Sync (tabs / bindTabs)', () => {
    it('renders fallback active tab when activeIndex is out of range or disabled and sets aria-disabled cleanly', () => {
      const { parse } = createDomHarness();

      const host = parse(tabs({
        containerId: 'fallback-tabs',
        activeIndex: 0,
        items: [
          { label: 'ปิดใช้งาน', disabled: true, panelId: 'fp-0' },
          { label: 'พร้อมใช้ 1', panelId: 'fp-1' },
          { label: 'พร้อมใช้ 2', panelId: 'fp-2' }
        ]
      }));

      const btns = host.querySelectorAll('[role="tab"]');
      expect(btns).toHaveLength(3);
      expect(btns[0].disabled).toBe(true);
      expect(btns[0].getAttribute('aria-disabled')).toBe('true');
      expect(btns[0].getAttribute('aria-selected')).toBe('false');
      expect(btns[0].getAttribute('tabindex')).toBe('-1');
      expect(btns[1].classList.contains('is-active')).toBe(true);
      expect(btns[1].getAttribute('aria-selected')).toBe('true');
      expect(btns[1].getAttribute('tabindex')).toBe('0');

      const oobHost = parse(tabs({
        activeIndex: 99,
        items: [{ label: 'แท็บแรก' }, { label: 'แท็บสอง' }]
      }));
      const oobBtns = oobHost.querySelectorAll('[role="tab"]');
      expect(oobBtns[0].getAttribute('aria-selected')).toBe('true');
      expect(oobBtns[0].getAttribute('tabindex')).toBe('0');
      expect(oobBtns[1].getAttribute('aria-selected')).toBe('false');
      expect(oobBtns[1].getAttribute('tabindex')).toBe('-1');
    });

    it('synchronizes initial panels and supports ArrowLeft/Right wrap, Home/End, disabled skip, click, and focus movement', () => {
      const { doc, parse } = createDomHarness();
      const onChange = vi.fn();
      const host = parse(`
        <div>
          ${tabs({
            containerId: 'nav-tabs',
            ariaLabel: 'แท็บสรุปข้อมูล',
            activeIndex: 1,
            items: [
              { label: 'ห้ามเลือก', disabled: true, panelId: 'p-0' },
              { label: 'รายวัน', icon: 'home', panelId: 'p-1' },
              { label: 'รายสัปดาห์', icon: 'weekly', panelId: 'p-2' },
              { label: 'รายเดือน', icon: 'overview', panelId: 'p-3' }
            ]
          })}
          <section id="p-0" role="tabpanel">เนื้อหา 0</section>
          <section id="p-1" role="tabpanel" class="hidden" hidden>เนื้อหา 1</section>
          <section id="p-2" role="tabpanel">เนื้อหา 2</section>
          <section id="p-3" role="tabpanel">เนื้อหา 3</section>
        </div>
      `);

      const binding = bindTabs(host, { onChange });
      const btns = host.querySelectorAll('[role="tab"]');
      const panels = ['#p-0', '#p-1', '#p-2', '#p-3'].map(s => host.querySelector(s));

      // Initial mount syncs panels and aria-labelledby without firing onChange
      expect(onChange).not.toHaveBeenCalled();
      expect(binding.getActiveIndex()).toBe(1);
      expect(panels[0].classList.contains('hidden')).toBe(true);
      expect(panels[1].classList.contains('hidden')).toBe(false);
      expect(panels[1].hasAttribute('hidden')).toBe(false);
      expect(panels[1].getAttribute('aria-labelledby')).toBe('nav-tabs-tab-1');
      expect(panels[2].classList.contains('hidden')).toBe(true);
      expect(panels[2].hasAttribute('hidden')).toBe(true);

      // ArrowRight moves focus & active tab to index 2
      btns[1].focus();
      const r1 = btns[1].dispatch('keydown', { key: 'ArrowRight' });
      expect(r1.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(btns[2]);
      expect(btns[2].getAttribute('aria-selected')).toBe('true');
      expect(btns[2].getAttribute('tabindex')).toBe('0');
      expect(btns[1].getAttribute('aria-selected')).toBe('false');
      expect(btns[1].getAttribute('tabindex')).toBe('-1');
      expect(panels[2].classList.contains('hidden')).toBe(false);
      expect(panels[1].classList.contains('hidden')).toBe(true);
      expect(onChange).toHaveBeenLastCalledWith({ index: 2, tab: btns[2], panel: panels[2], previousIndex: 1 });

      // ArrowRight at index 3 wraps around disabled index 0 -> index 1
      btns[2].dispatch('keydown', { key: 'ArrowRight' });
      expect(doc.activeElement).toBe(btns[3]);
      btns[3].dispatch('keydown', { key: 'ArrowRight' });
      expect(doc.activeElement).toBe(btns[1]);
      expect(binding.getActiveIndex()).toBe(1);

      // ArrowLeft from index 1 wraps around disabled index 0 -> index 3
      const l1 = btns[1].dispatch('keydown', { key: 'ArrowLeft' });
      expect(l1.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(btns[3]);
      expect(btns[3].getAttribute('aria-selected')).toBe('true');
      expect(panels[3].classList.contains('hidden')).toBe(false);

      // Home skips disabled tab 0 and selects first enabled tab (index 1); End jumps to index 3
      btns[3].dispatch('keydown', { key: 'Home' });
      expect(doc.activeElement).toBe(btns[1]);
      expect(binding.getActiveIndex()).toBe(1);

      btns[1].dispatch('keydown', { key: 'End' });
      expect(doc.activeElement).toBe(btns[3]);
      expect(binding.getActiveIndex()).toBe(3);

      // Clicking disabled tab is ignored; clicking child SVG inside enabled tab selects it
      btns[0].dispatch('click');
      expect(binding.getActiveIndex()).toBe(3);

      btns[2].querySelector('svg').dispatch('click');
      expect(binding.getActiveIndex()).toBe(2);
      expect(panels[2].classList.contains('hidden')).toBe(false);
      expect(panels[3].classList.contains('hidden')).toBe(true);

      // Re-binding replaces previous listeners cleanly (no duplicate onChange invocations)
      const onChange2 = vi.fn();
      const rebound = bindTabs(host, { onChange: onChange2 });
      btns[1].dispatch('click');
      expect(onChange2).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledTimes(7);

      rebound.selectIndex(3, { focus: true });
      expect(doc.activeElement).toBe(btns[3]);
      expect(rebound.getActiveIndex()).toBe(3);
      rebound.destroy();
    });

    it('supports vertical orientation (ArrowUp/ArrowDown) and manual activation mode (activateOnFocus: false)', () => {
      const { doc, parse } = createDomHarness();
      const onChange = vi.fn();
      const host = parse(`
        <div>
          ${tabs({
            containerId: 'vert-tabs',
            orientation: 'vertical',
            activeIndex: 0,
            items: [
              { label: 'ขั้นตอน 1', panelId: 'vp-0' },
              { label: 'ขั้นตอน 2', panelId: 'vp-1' },
              { label: 'ขั้นตอน 3', panelId: 'vp-2' }
            ]
          })}
          <div id="vp-0">1</div>
          <div id="vp-1">2</div>
          <div id="vp-2">3</div>
        </div>
      `);

      const tablist = host.querySelector('#vert-tabs');
      expect(tablist.getAttribute('aria-orientation')).toBe('vertical');

      const binding = bindTabs(host, { activateOnFocus: false, onChange });
      const btns = host.querySelectorAll('[role="tab"]');
      const panels = ['#vp-0', '#vp-1', '#vp-2'].map(s => host.querySelector(s));

      // Horizontal arrows do not intercept vertical tablist
      btns[0].focus();
      const horiz = btns[0].dispatch('keydown', { key: 'ArrowRight' });
      expect(horiz.defaultPrevented).toBe(false);
      expect(doc.activeElement).toBe(btns[0]);

      // ArrowDown moves focus and roving tabindex without activating panel yet
      const down = btns[0].dispatch('keydown', { key: 'ArrowDown' });
      expect(down.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(btns[1]);
      expect(btns[1].getAttribute('tabindex')).toBe('0');
      expect(btns[0].getAttribute('tabindex')).toBe('-1');
      expect(btns[0].getAttribute('aria-selected')).toBe('true');
      expect(btns[1].getAttribute('aria-selected')).toBe('false');
      expect(panels[0].classList.contains('hidden')).toBe(false);
      expect(panels[1].classList.contains('hidden')).toBe(true);
      expect(onChange).not.toHaveBeenCalled();

      // Enter activates the focused tab and synchronizes panels
      const enter = btns[1].dispatch('keydown', { key: 'Enter' });
      expect(enter.defaultPrevented).toBe(true);
      expect(binding.getActiveIndex()).toBe(1);
      expect(btns[1].getAttribute('aria-selected')).toBe('true');
      expect(panels[1].classList.contains('hidden')).toBe(false);
      expect(panels[0].classList.contains('hidden')).toBe(true);
      expect(onChange).toHaveBeenCalledTimes(1);

      // ArrowUp wraps to last tab (index 2) and Space activates it
      btns[1].dispatch('keydown', { key: 'ArrowUp' });
      expect(doc.activeElement).toBe(btns[0]);
      btns[0].dispatch('keydown', { key: 'ArrowUp' });
      // From 1 -> 0 -> 2
      expect(doc.activeElement).toBe(btns[2]);
      const space = btns[2].dispatch('keydown', { key: ' ' });
      expect(space.defaultPrevented).toBe(true);
      expect(binding.getActiveIndex()).toBe(2);
      expect(panels[2].classList.contains('hidden')).toBe(false);
    });

    it('provides bindGlobalTablistKeyboard() Arrow/Home/End navigation for inline tablists without interfering with bindTabs()', () => {
      const { doc, parse } = createDomHarness();
      const teardown = bindGlobalTablistKeyboard(doc);

      const inlineHost = parse(`
        <div class="tm-seg" role="tablist" aria-label="หมวดบันทึกอาการ">
          <button type="button" role="tab" data-tab="symptoms" aria-selected="true" class="is-active">อาการทั่วไป</button>
          <button type="button" role="tab" data-tab="disabled" disabled aria-disabled="true">ปิดใช้งาน</button>
          <button type="button" role="tab" data-tab="skin" aria-selected="false">บันทึกผิว</button>
        </div>
      `);
      const inlineList = inlineHost.querySelector('[role="tablist"]');
      const inlineTabs = inlineHost.querySelectorAll('[role="tab"]');
      const clicks = [];
      inlineList.addEventListener('click', e => {
        const btn = e.target.closest('[role="tab"]');
        if (!btn) return;
        clicks.push(btn.dataset.tab);
        inlineTabs.forEach(t => {
          const on = t === btn;
          t.setAttribute('aria-selected', on ? 'true' : 'false');
          t.classList.toggle('is-active', on);
        });
      });

      inlineTabs[0].focus();
      const r1 = inlineTabs[0].dispatch('keydown', { key: 'ArrowRight' });
      expect(r1.defaultPrevented).toBe(true);
      expect(doc.activeElement).toBe(inlineTabs[2]);
      expect(clicks).toEqual(['skin']);
      expect(inlineTabs[2].getAttribute('aria-selected')).toBe('true');
      expect(inlineTabs[2].getAttribute('tabindex')).toBe('0');
      expect(inlineTabs[0].getAttribute('tabindex')).toBe('-1');

      // ArrowRight wraps across disabled index 1 back to index 0; Home/End work cleanly
      inlineTabs[2].dispatch('keydown', { key: 'ArrowRight' });
      expect(doc.activeElement).toBe(inlineTabs[0]);
      inlineTabs[0].dispatch('keydown', { key: 'End' });
      expect(doc.activeElement).toBe(inlineTabs[2]);
      inlineTabs[2].dispatch('keydown', { key: 'Home' });
      expect(doc.activeElement).toBe(inlineTabs[0]);

      // Handles tablists whose click handler re-renders buttons in-place
      const rerenderHost = parse(`
        <div id="rerender-list" role="tablist" aria-orientation="vertical">
          <button type="button" role="tab" aria-selected="true">ก</button>
          <button type="button" role="tab" aria-selected="false">ข</button>
        </div>
      `);
      const rerenderList = rerenderHost.querySelector('#rerender-list');
      rerenderList.addEventListener('click', () => {
        rerenderList.innerHTML = `
          <button type="button" role="tab" aria-selected="false">ก</button>
          <button type="button" role="tab" aria-selected="true" class="is-active">ข</button>
        `;
      });
      const beforeTabs = rerenderList.querySelectorAll('[role="tab"]');
      beforeTabs[0].focus();
      beforeTabs[0].dispatch('keydown', { key: 'ArrowDown' });
      const afterTabs = rerenderList.querySelectorAll('[role="tab"]');
      expect(doc.activeElement).toBe(afterTabs[1]);
      expect(afterTabs[1].getAttribute('tabindex')).toBe('0');
      expect(afterTabs[0].getAttribute('tabindex')).toBe('-1');

      // Does not override bindTabs()-managed tablists with activateOnFocus: false
      const managedHost = parse(`
        <div>
          ${tabs({
            containerId: 'managed-global-skip',
            activeIndex: 0,
            items: [{ label: 'หนึ่ง', panelId: 'mg-0' }, { label: 'สอง', panelId: 'mg-1' }]
          })}
          <div id="mg-0">0</div>
          <div id="mg-1">1</div>
        </div>
      `);
      const onManagedChange = vi.fn();
      const binding = bindTabs(managedHost, { activateOnFocus: false, onChange: onManagedChange });
      const managedBtns = managedHost.querySelectorAll('[role="tab"]');
      managedBtns[0].focus();
      managedBtns[0].dispatch('keydown', { key: 'ArrowRight' });
      expect(doc.activeElement).toBe(managedBtns[1]);
      expect(onManagedChange).not.toHaveBeenCalled();

      binding.destroy();
      teardown();
    });
  });
});
