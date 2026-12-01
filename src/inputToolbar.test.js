import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  canClearField,
  collectScopeFields,
  computeKeyboardMetrics,
  ensureElementVisibleAboveToolbar,
  isFormToolbarTarget,
  mountInputToolbar,
  resolveFieldLabel
} from './inputToolbar.js';

const readSrc = relPath => readFileSync(resolve(process.cwd(), relPath), 'utf8');

class FakeNode {
  constructor(tagName, { id = '', className = '', attrs = {}, value = '', textContent = '', disabled = false, readOnly = false } = {}) {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this._attrs = { ...attrs };
    if (id) this._attrs.id = id;
    this.dataset = {};
    this.value = value;
    this.textContent = textContent;
    this.disabled = disabled;
    this.readOnly = readOnly;
    this.isContentEditable = this._attrs.contenteditable === 'true';
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.isConnected = true;
    this._listeners = new Map();
    this._rect = { top: 180, bottom: 224, left: 16, right: 300, width: 284, height: 44 };
    this._classSet = new Set(String(className).split(/\s+/).filter(Boolean));
    this.classList = {
      _set: this._classSet,
      add: (...cls) => { cls.forEach(c => this._classSet.add(c)); },
      remove: (...cls) => { cls.forEach(c => this._classSet.delete(c)); },
      toggle: (c, force) => {
        const next = force === undefined ? !this._classSet.has(c) : Boolean(force);
        if (next) this._classSet.add(c);
        else this._classSet.delete(c);
        return next;
      },
      contains: c => this._classSet.has(c)
    };
  }

  get className() {
    return [...this._classSet].join(' ');
  }

  set className(val) {
    this._classSet.clear();
    for (const c of String(val || '').split(/\s+/).filter(Boolean)) {
      this._classSet.add(c);
    }
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null;
  }

  setAttribute(name, val) {
    this._attrs[name] = String(val);
    if (name === 'id') this.id = String(val);
  }

  appendChild(child) {
    child.parentElement = this;
    const syncTree = node => {
      node.ownerDocument = this.ownerDocument;
      node.isConnected = this.isConnected;
      for (const c of node.children) syncTree(c);
    };
    syncTree(child);
    this.children.push(child);
    return child;
  }

  remove() {
    this.isConnected = false;
    if (this.parentElement) {
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
  }

  set innerHTML(html) {
    this._innerHTML = html;
    this.children = [];
    if (html.includes('data-it-prev')) {
      const prevBtn = new FakeNode('button', { attrs: { 'data-it-prev': '' } });
      const nextBtn = new FakeNode('button', { attrs: { 'data-it-next': '' } });
      const labelEl = new FakeNode('span', { id: 'tm-it-label', textContent: 'กรอกข้อมูล' });
      const countEl = new FakeNode('span', { id: 'tm-it-count', className: 'hidden' });
      const clearBtn = new FakeNode('button', { className: 'hidden', attrs: { 'data-it-clear': '' } });
      const doneBtn = new FakeNode('button', { attrs: { 'data-it-done': '' } });
      [prevBtn, nextBtn, labelEl, countEl, clearBtn, doneBtn].forEach(c => this.appendChild(c));
    }
  }

  get innerHTML() {
    return this._innerHTML || '';
  }

  getClientRects() {
    return this.classList.contains('hidden') ? [] : [this._rect];
  }

  getBoundingClientRect() {
    return this._rect;
  }

  matchesSelector(sel) {
    return sel.split(',').map(s => s.trim()).some(part => {
      if (!part) return false;
      if (part === 'input' || part === 'select' || part === 'textarea' || part === 'form' || part === 'label' || part === 'main' || part === 'button' || part === 'summary') {
        return this.tagName === part.toUpperCase();
      }
      if (part === '[contenteditable="true"]') return this.isContentEditable;
      if (part === '[hidden]') return this.getAttribute('hidden') !== null;
      if (part === '[inert]') return this.getAttribute('inert') !== null;
      if (part === 'details:not([open])') return this.tagName === 'DETAILS' && this.getAttribute('open') === null;
      if (part.startsWith('#')) return this.id === part.slice(1);
      if (part.startsWith('.')) return this.classList.contains(part.slice(1));
      if (part.startsWith('[') && part.endsWith(']')) {
        const inner = part.slice(1, -1);
        if (inner.includes('=')) {
          const [k, v] = inner.split('=');
          return this.getAttribute(k) === v.replace(/^"|"$/g, '');
        }
        return this.getAttribute(inner) !== null;
      }
      return false;
    });
  }

  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matchesSelector?.(sel)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(sel) {
    const out = [];
    const visit = node => {
      for (const child of node.children) {
        if (child.matchesSelector(sel)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }

  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }

  removeEventListener(type, fn) {
    this._listeners.get(type)?.delete(fn);
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    const set = this._listeners.get(event.type);
    if (set) {
      for (const fn of set) fn(event);
    }
    if (event.bubbles && this.parentElement) {
      this.parentElement.dispatchEvent(event);
    }
    return true;
  }

  focus(opts) {
    this._lastFocusOpts = opts;
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  blur() {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = null;
    }
  }
}

function createFakeEnv() {
  const doc = {
    documentElement: new FakeNode('html'),
    body: new FakeNode('body'),
    activeElement: null,
    _listeners: new Map(),
    createElement: tag => {
      const n = new FakeNode(tag);
      n.ownerDocument = doc;
      return n;
    },
    getElementById: id => doc.body.querySelector(`#${id}`) || doc.documentElement.querySelector(`#${id}`),
    querySelector: sel => {
      if (sel.startsWith('label[for="') && sel.endsWith('"]')) {
        const targetFor = sel.slice(11, -2);
        return doc.body.querySelectorAll('label').find(l => l.getAttribute('for') === targetFor) || null;
      }
      return doc.body.querySelector(sel);
    },
    querySelectorAll: sel => doc.body.querySelectorAll(sel),
    addEventListener: (type, fn) => {
      if (!doc._listeners.has(type)) doc._listeners.set(type, new Set());
      doc._listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      doc._listeners.get(type)?.delete(fn);
    },
    dispatchEvent: event => {
      const set = doc._listeners.get(event.type);
      if (set) {
        for (const fn of set) fn(event);
      }
    }
  };
  doc.documentElement.ownerDocument = doc;
  doc.body.ownerDocument = doc;
  doc.documentElement.style = {
    _props: new Map(),
    setProperty: (k, v) => doc.documentElement.style._props.set(k, v),
    getPropertyValue: k => doc.documentElement.style._props.get(k) || ''
  };
  doc.documentElement.clientHeight = 844;
  doc.documentElement.clientWidth = 390;

  const vvListeners = new Map();
  const winListeners = new Map();
  const win = {
    innerHeight: 844,
    innerWidth: 390,
    scrollBy: vi.fn(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: id => clearTimeout(id),
    requestAnimationFrame: fn => setTimeout(fn, 0),
    cancelAnimationFrame: id => clearTimeout(id),
    matchMedia: () => ({ matches: false }),
    Event: class MockEvent {
      constructor(type, opts = {}) {
        this.type = type;
        this.bubbles = Boolean(opts.bubbles);
      }
    },
    visualViewport: {
      height: 844,
      width: 390,
      offsetTop: 0,
      offsetLeft: 0,
      addEventListener: (type, fn) => {
        if (!vvListeners.has(type)) vvListeners.set(type, new Set());
        vvListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => vvListeners.get(type)?.delete(fn),
      dispatch: type => {
        for (const fn of vvListeners.get(type) || []) fn({ type });
      }
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => winListeners.get(type)?.delete(fn),
    dispatch: (type, payload = {}) => {
      for (const fn of winListeners.get(type) || []) fn({ type, ...payload });
    }
  };
  doc.body.dispatchEvent = event => {
    doc.dispatchEvent(event);
    return true;
  };
  return { doc, win };
}

describe('Persistent Input Toolbar & Keyboard Protection', () => {
  it('identifies eligible form controls and excludes non-keyboard, readonly, hidden, and chat composer controls', () => {
    const textInput = new FakeNode('input', { attrs: { type: 'text' } });
    const numInput = new FakeNode('input', { attrs: { type: 'number' } });
    const selectEl = new FakeNode('select');
    const textarea = new FakeNode('textarea');
    const editable = new FakeNode('div', { attrs: { contenteditable: 'true' } });
    const checkbox = new FakeNode('input', { attrs: { type: 'checkbox' } });
    const range = new FakeNode('input', { attrs: { type: 'range' } });
    const readonlyInput = new FakeNode('input', { attrs: { type: 'text' }, readOnly: true });
    const disabledInput = new FakeNode('input', { attrs: { type: 'text' }, disabled: true });

    const chatForm = new FakeNode('form', { id: 'ai-chat-form' });
    const chatTextarea = new FakeNode('textarea', { id: 'ai-chat-input' });
    chatForm.appendChild(chatTextarea);

    const hiddenWrap = new FakeNode('div', { className: 'hidden' });
    const hiddenInput = new FakeNode('input', { attrs: { type: 'text' } });
    hiddenWrap.appendChild(hiddenInput);

    expect(isFormToolbarTarget(textInput)).toBe(true);
    expect(isFormToolbarTarget(numInput)).toBe(true);
    expect(isFormToolbarTarget(selectEl)).toBe(true);
    expect(isFormToolbarTarget(textarea)).toBe(true);
    expect(isFormToolbarTarget(editable)).toBe(true);

    expect(isFormToolbarTarget(checkbox)).toBe(false);
    expect(isFormToolbarTarget(range)).toBe(false);
    expect(isFormToolbarTarget(readonlyInput)).toBe(false);
    expect(isFormToolbarTarget(disabledInput)).toBe(false);
    expect(isFormToolbarTarget(chatTextarea)).toBe(false);
    expect(isFormToolbarTarget(hiddenInput)).toBe(false);
  });

  it('determines clearability and resolves labels cleanly', () => {
    const { doc } = createFakeEnv();
    const card = new FakeNode('div', { className: 'card' });
    const lbl = new FakeNode('label', { attrs: { for: 'b-weight' }, textContent: '  น้ำหนัก   (กก.) ' });
    const weight = new FakeNode('input', { id: 'b-weight', attrs: { type: 'number' }, value: '55.4' });
    const emptyNote = new FakeNode('input', { id: 'b-note', attrs: { type: 'text', placeholder: 'ไม่บังคับ' }, value: '' });
    const dateInput = new FakeNode('input', { id: 'b-date', attrs: { type: 'date' }, value: '2026-11-30' });
    const mealSel = new FakeNode('select', { attrs: { 'aria-label': 'เลือกมื้ออาหาร' }, value: 'เช้า' });

    [lbl, weight, emptyNote, dateInput, mealSel].forEach(n => card.appendChild(n));
    doc.body.appendChild(card);

    expect(resolveFieldLabel(weight, doc)).toBe('น้ำหนัก (กก.)');
    expect(resolveFieldLabel(emptyNote, doc)).toBe('ไม่บังคับ');
    expect(resolveFieldLabel(mealSel, doc)).toBe('เลือกมื้ออาหาร');

    expect(canClearField(weight)).toBe(true);
    expect(canClearField(emptyNote)).toBe(false);
    expect(canClearField(dateInput)).toBe(false);
    expect(canClearField(mealSel)).toBe(false);
  });

  it('computes visualViewport keyboard offsets accurately for iOS Safari and Android Chrome', () => {
    const iosMetrics = computeKeyboardMetrics({
      layoutHeight: 844,
      layoutWidth: 390,
      visualViewport: { height: 520, width: 390, offsetTop: 64, offsetLeft: 0 },
      toolbarHeight: 52
    });
    expect(iosMetrics).toEqual({
      vvTop: 64,
      vvLeft: 0,
      vvWidth: 390,
      vvHeight: 520,
      keyboardHeight: 324,
      bottomOffset: 260,
      toolbarHeight: 52,
      isKeyboardLikelyOpen: true
    });

    const desktopMetrics = computeKeyboardMetrics({
      layoutHeight: 900,
      layoutWidth: 1440,
      visualViewport: null,
      toolbarHeight: 52
    });
    expect(desktopMetrics.isKeyboardLikelyOpen).toBe(false);
    expect(desktopMetrics.bottomOffset).toBe(0);
  });

  it('prevents obscuring inputs above keyboard/toolbar without jumping when already in safe zone', () => {
    const { doc, win } = createFakeEnv();
    win.visualViewport.height = 540;
    const header = new FakeNode('header', { className: 'app-header' });
    header._rect = { top: 0, bottom: 56, height: 56 };
    const toolbar = new FakeNode('div', { id: 'tm-input-toolbar' });
    toolbar._rect = { top: 488, bottom: 540, height: 52 };

    // Case 1: Input already cleanly in [72, 472] -> zero scroll jump
    const safeInput = new FakeNode('input', { attrs: { type: 'text' } });
    safeInput._rect = { top: 200, bottom: 244, height: 44 };
    expect(ensureElementVisibleAboveToolbar(safeInput, { toolbarEl: toolbar, header, win, doc })).toBe(false);
    expect(win.scrollBy).not.toHaveBeenCalled();

    // Case 2: Input obscured behind toolbar/keyboard -> scrolls exact minimal delta
    const lowInput = new FakeNode('input', { attrs: { type: 'number' } });
    lowInput._rect = { top: 470, bottom: 514, height: 44 };
    // safeBottom = 488 - 16 = 472 -> delta = 514 - 472 = 42
    expect(ensureElementVisibleAboveToolbar(lowInput, { toolbarEl: toolbar, header, win, doc })).toBe(true);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 42, behavior: 'smooth' });

    // Case 3: Input inside modal-box scrolls modal container, not window
    win.scrollBy.mockClear();
    const modalBox = new FakeNode('div', { className: 'modal-box' });
    modalBox._rect = { top: 60, bottom: 488, height: 428 };
    modalBox.scrollBy = vi.fn();
    const modalInput = new FakeNode('input', { attrs: { type: 'text' } });
    modalInput._rect = { top: 450, bottom: 494, height: 44 };
    modalBox.appendChild(modalInput);
    expect(ensureElementVisibleAboveToolbar(modalInput, { toolbarEl: toolbar, header, win, doc })).toBe(true);
    expect(win.scrollBy).not.toHaveBeenCalled();
    expect(modalBox.scrollBy).toHaveBeenCalledWith({ top: 22, behavior: 'smooth' });
  });

  it('mounts persistent toolbar, steps Prev/Next within scope, clears values, prevents premature blur, and dismisses cleanly', async () => {
    const { doc, win } = createFakeEnv();
    const card = new FakeNode('div', { className: 'card' });
    const l1 = new FakeNode('label', { attrs: { for: 'f1' }, textContent: 'ชื่ออาหาร' });
    const f1 = new FakeNode('input', { id: 'f1', attrs: { type: 'text' }, value: 'ข้าวผัด' });
    const l2 = new FakeNode('label', { attrs: { for: 'f2' }, textContent: 'แคลอรี่' });
    const f2 = new FakeNode('input', { id: 'f2', attrs: { type: 'number' }, value: '' });
    [l1, f1, l2, f2].forEach(n => card.appendChild(n));
    doc.body.appendChild(card);

    const api = mountInputToolbar({ doc, win });
    expect(api.el.id).toBe('tm-input-toolbar');
    expect(api.el.classList.contains('hidden')).toBe(true);

    // Focusing f1 shows toolbar with field label, counter 1/2, clear visible
    f1.focus();
    doc.dispatchEvent({ type: 'focusin', target: f1 });
    expect(api.el.classList.contains('hidden')).toBe(false);
    expect(doc.documentElement.classList.contains('tm-input-toolbar-open')).toBe(true);
    expect(doc.getElementById('tm-it-label').textContent).toBe('ชื่ออาหาร');
    expect(doc.getElementById('tm-it-count').textContent).toBe('· 1/2');
    expect(api.el.querySelector('[data-it-prev]').disabled).toBe(true);
    expect(api.el.querySelector('[data-it-next]').disabled).toBe(false);
    expect(api.el.querySelector('[data-it-clear]').classList.contains('hidden')).toBe(false);

    // pointerdown on toolbar button prevents premature blur/jump
    const pointerPrevent = vi.fn();
    api.el.dispatchEvent({
      type: 'pointerdown',
      target: api.el.querySelector('[data-it-next]'),
      preventDefault: pointerPrevent
    });
    expect(pointerPrevent).toHaveBeenCalledTimes(1);

    // Clear active field dispatches input & change events and stays focused
    const inputSpy = vi.fn();
    const changeSpy = vi.fn();
    f1.addEventListener('input', inputSpy);
    f1.addEventListener('change', changeSpy);
    expect(api.clearActiveField()).toBe(true);
    expect(f1.value).toBe('');
    expect(inputSpy).toHaveBeenCalledTimes(1);
    expect(changeSpy).toHaveBeenCalledTimes(1);
    expect(api.el.querySelector('[data-it-clear]').classList.contains('hidden')).toBe(true);

    // Step Next moves focus with preventScroll: true and updates counter to 2/2
    expect(api.stepField(1)).toBe(true);
    expect(doc.activeElement).toBe(f2);
    expect(f2._lastFocusOpts).toEqual({ preventScroll: true });
    expect(doc.getElementById('tm-it-label').textContent).toBe('แคลอรี่');
    expect(doc.getElementById('tm-it-count').textContent).toBe('· 2/2');
    expect(api.el.querySelector('[data-it-next]').disabled).toBe(true);

    // Virtual keyboard resize updates CSS variables and tm-keyboard-open
    win.visualViewport.height = 500;
    win.visualViewport.offsetTop = 40;
    win.visualViewport.dispatch('resize');
    await new Promise(r => setTimeout(r, 20));
    expect(doc.documentElement.classList.contains('tm-keyboard-open')).toBe(true);
    expect(doc.documentElement.style.getPropertyValue('--it-keyboard-h')).toBe('344px');
    expect(doc.documentElement.style.getPropertyValue('--it-bottom-offset')).toBe('304px');

    // Done blurs input and hides toolbar
    api.dismiss();
    expect(doc.activeElement).toBeNull();
    expect(api.el.classList.contains('hidden')).toBe(true);
    expect(doc.documentElement.classList.contains('tm-input-toolbar-open')).toBe(false);
    expect(doc.documentElement.style.getPropertyValue('--it-toolbar-h')).toBe('0px');

    // Escape key on non-modal field also dismisses cleanly
    f1.focus();
    doc.dispatchEvent({ type: 'focusin', target: f1 });
    expect(api.el.classList.contains('hidden')).toBe(false);
    const escPrevent = vi.fn();
    doc.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault: escPrevent });
    expect(escPrevent).toHaveBeenCalledTimes(1);
    expect(api.el.classList.contains('hidden')).toBe(true);
    expect(doc.activeElement).toBeNull();

    api.destroy();
  });

  it('wires inputToolbar in src/app.js and defines keyboard/modal/bottom-nav anti-jump CSS in src/style.css', () => {
    const appSrc = readSrc('src/app.js');
    expect(appSrc).toContain("from './inputToolbar.js'");
    expect(appSrc).toContain('mountInputToolbar();');
    expect(appSrc).toContain('if (isFormToolbarTarget(target)) return;');
    expect(appSrc).toContain("trackme:tab-change");

    const css = readSrc('src/style.css');
    expect(css).toContain('.tm-input-toolbar');
    expect(css).toContain('--it-bottom-offset');
    expect(css).toContain('html.tm-input-toolbar-open #bottom-nav');
    expect(css).toContain('html.tm-input-toolbar-open .modal-box');
    expect(css).toContain('html.tm-keyboard-open .ai-chat-drawer');

    const { scope, fields } = collectScopeFields(null);
    expect(scope).toBeNull();
    expect(fields).toEqual([]);
  });
});
