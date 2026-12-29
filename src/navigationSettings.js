import { GROUPS } from './categories.js';
import {
  MAX_BOTTOM_NAV_TABS,
  getAllNavigationTabs,
  getBottomNavItems,
  getMoreMenuItems,
  isChatEntryVisible,
  isModuleHidden,
  isProtectedNavigationTab,
  readNavigationPreferences,
  saveNavigationPreferences
} from './navigation.js';
import { $, esc, toast, confirmDialog } from './util.js';
import { state } from './state.js';
import { iconSvg } from './icons.js';

const GROUP_LABELS = { home: 'หน้าหลัก', overview: 'ประวัติ & รายงาน', food: 'อาหาร', health: 'สุขภาพ', expense: 'การเงิน', care: 'ดูแล', more: 'เพิ่มเติม' };
const ITEMS = [{ tab: 'home', label: 'หน้าหลัก', compactLabel: 'หน้าหลัก', emoji: '⌂', group: 'home', icon: 'home' }, ...getAllNavigationTabs()];

function renderNavItemIcon(tab, icon) {
  return iconSvg(tab === 'home' ? 'home' : (icon || tab), { size: 18 });
}

function itemLabel(tab) {
  return ITEMS.find(item => item.tab === tab)?.label || tab;
}

function itemCompactLabel(tab) {
  const found = ITEMS.find(item => item.tab === tab);
  return found?.compactLabel || found?.label || tab;
}

function renderBottomNavPreview(root, preferences) {
  const preview = $('#st-nav-bottom-preview', root);
  if (!preview) return;
  const items = getBottomNavItems(preferences);
  const splitIdx = Math.ceil(items.length / 2);
  const before = items.slice(0, splitIdx);
  const after = items.slice(splitIdx);
  const totalCols = Math.min(6, Math.max(2, items.length + 2));
  preview.dataset.cols = String(totalCols);
  const slotHtml = item => `<div class="nav-preview-slot">${renderNavItemIcon(item.tab, item.icon)}<span>${esc(item.compactLabel || item.label)}</span></div>`;
  const plusHtml = `<div class="nav-preview-slot is-plus" aria-label="ปุ่มบันทึกด่วน">${iconSvg('plus', { size: 16 })}</div>`;
  const moreHtml = `<div class="nav-preview-slot">${iconSvg('more', { size: 18 })}<span>เพิ่มเติม</span></div>`;
  preview.innerHTML = [...before.map(slotHtml), plusHtml, ...after.map(slotHtml), moreHtml].join('');
}

function render(root, preferences) {
  const landing = $('#st-nav-landing', root);
  if (landing) {
    landing.innerHTML = ITEMS.filter(item => !isModuleHidden(item.tab, preferences)).map(item => {
      const groupLabel = GROUP_LABELS[item.group];
      const displayLabel = !groupLabel || groupLabel === item.label ? item.label : `${groupLabel} · ${item.label}`;
      return `<option value="${item.tab}">${esc(displayLabel)}</option>`;
    }).join('');
    landing.value = isModuleHidden(preferences.landingPage, preferences) ? 'home' : preferences.landingPage;
  }

  // 1. Bottom Navigation (independent, max 4, no duplicates)
  renderBottomNavPreview(root, preferences);
  const bottomHost = $('#st-nav-bottom-list', root);
  if (bottomHost) {
    const selectedOrder = Array.isArray(preferences.bottomNavTabs) ? preferences.bottomNavTabs : [];
    const orderedItems = [
      ...selectedOrder.map(tab => ITEMS.find(item => item.tab === tab)).filter(Boolean),
      ...ITEMS.filter(item => !selectedOrder.includes(item.tab))
    ];
    bottomHost.innerHTML = orderedItems.map(item => {
      const index = selectedOrder.indexOf(item.tab);
      const selected = index >= 0;
      const hidden = isModuleHidden(item.tab, preferences);
      return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}">
        <label class="nav-pref-label">
          <input type="checkbox" data-nav-bottom="${esc(item.tab)}" ${selected ? 'checked' : ''} ${hidden ? 'disabled' : ''}>
          <span class="inline-flex items-center" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
          <span>${esc(item.label)}</span>
          ${hidden ? '<small class="text-slate-400">ซ่อนอยู่</small>' : ''}
        </label>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${!selected || index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${!selected || index === selectedOrder.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`;
    }).join('');
  }

  // 2. Fixed More Menu Order (Drag & Drop + Up/Down)
  const moreHost = $('#st-nav-more-list', root);
  if (moreHost) {
    const moreItems = getMoreMenuItems(preferences, { includeHidden: true });
    moreHost.innerHTML = moreItems.map((item, index) => `
      <div class="nav-pref-row${item.hidden ? ' is-hidden-mod' : ''}" draggable="true" data-more-drag-tab="${esc(item.tab)}">
        <div class="nav-pref-label min-w-0 flex-1">
          <span class="nav-pref-drag" aria-hidden="true" title="ลากเพื่อจัดลำดับ">${iconSvg('drag', { size: 14 })}</span>
          <span class="inline-flex items-center" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
          <span class="truncate">${esc(item.label)}</span>
          ${item.protected ? '<small class="text-slate-400">จำเป็น</small>' : (item.hidden ? '<small class="text-slate-400">ซ่อนอยู่</small>' : '')}
        </div>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${index === moreItems.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`).join('');
  }

  // 3. Module Visibility (separate from ordering, preserves data)
  const modulesHost = $('#st-nav-modules-list', root);
  if (modulesHost) {
    modulesHost.innerHTML = ITEMS.map(item => {
      const protectedTab = isProtectedNavigationTab(item.tab);
      const hidden = isModuleHidden(item.tab, preferences);
      return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}">
        <label class="nav-pref-label flex-1 min-w-0">
          <input type="checkbox" data-nav-module-visible="${esc(item.tab)}" ${!hidden ? 'checked' : ''} ${protectedTab ? 'disabled' : ''}>
          <span class="inline-flex items-center" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
          <span class="truncate">${esc(item.label)}</span>
          ${protectedTab ? '<small class="text-slate-400">จำเป็น</small>' : ''}
        </label>
        <span class="nav-pref-status ${hidden ? 'is-off' : 'is-on'}">${hidden ? 'ซ่อน' : 'เปิด'}</span>
      </div>`;
    }).join('');
  }

  // 4. AI Chat Entry Point toggle
  const chatHost = $('#st-nav-chat-control', root);
  if (chatHost) {
    const showChat = isChatEntryVisible(preferences);
    chatHost.innerHTML = `<div class="nav-pref-row">
      <label class="nav-pref-label flex-1 min-w-0">
        <input type="checkbox" id="st-nav-show-chat" ${showChat ? 'checked' : ''}>
        <span class="inline-flex items-center" aria-hidden="true">${iconSvg('chat', { size: 18 })}</span>
        <span>แสดงปุ่มผู้ช่วยแชทบนแถบด้านบน</span>
      </label>
      <span class="nav-pref-status ${showChat ? 'is-on' : 'is-off'}">${showChat ? 'แสดง' : 'ซ่อน'}</span>
    </div>`;
  }

  // 5. Home Shortcuts (existing contract preserved)
  const favHost = $('#st-nav-favorites', root);
  if (favHost) {
    favHost.innerHTML = ITEMS.filter(item => item.tab !== 'home').map(item => {
      const index = preferences.favorites.indexOf(item.tab);
      const selected = index >= 0;
      return `<div class="nav-pref-row"><label class="nav-pref-label"><input type="checkbox" data-nav-favorite="${esc(item.tab)}" ${selected ? 'checked' : ''}><span class="inline-flex items-center" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span><span>${esc(item.label)}</span></label><div class="nav-pref-actions"><button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${!selected || index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button><button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${!selected || index === preferences.favorites.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button></div></div>`;
    }).join('');
  }

  // 6. Desktop Submenu ordering
  const subHost = $('#st-nav-submenus', root);
  if (subHost) {
    subHost.innerHTML = Object.entries(GROUPS).filter(([, tabs]) => tabs.length > 1).map(([group, tabs]) => {
      const order = preferences.subnavOrder[group] || tabs;
      return `<section class="nav-pref-group"><h5 class="text-xs font-semibold uppercase tracking-wide text-slate-500">${esc(GROUP_LABELS[group] || group)}</h5>${order.map((tab, index) => {
        const item = ITEMS.find(candidate => candidate.tab === tab);
        const protectedTab = isProtectedNavigationTab(tab);
        const hidden = isModuleHidden(tab, preferences);
        return `<div class="nav-pref-row"><label class="nav-pref-label"><input type="checkbox" data-nav-visible="${esc(tab)}" ${!hidden ? 'checked' : ''} ${protectedTab ? 'disabled' : ''}><span class="inline-flex items-center" aria-hidden="true">${renderNavItemIcon(tab, item?.icon)}</span><span>${esc(item?.label || tab)}</span>${protectedTab ? '<small class="text-slate-400">จำเป็น</small>' : ''}</label><div class="nav-pref-actions"><button type="button" class="nav-pref-move" data-nav-move="${esc(group)}" data-tab="${esc(tab)}" data-direction="-1" aria-label="ย้าย ${esc(item?.label || tab)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button><button type="button" class="nav-pref-move" data-nav-move="${esc(group)}" data-tab="${esc(tab)}" data-direction="1" aria-label="ย้าย ${esc(item?.label || tab)} ลง" ${index === order.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button></div></div>`;
      }).join('')}</section>`;
    }).join('');
  }
}

export function mountNavigationSettings(root) {
  if (!root) return;
  let currentUid = state.uid;
  let preferences = readNavigationPreferences(currentUid);
  let dragSourceTab = null;

  const refreshForUser = () => {
    if (currentUid === state.uid) return;
    currentUid = state.uid;
    preferences = readNavigationPreferences(currentUid);
    render(root, preferences);
  };
  window.addEventListener('trackme:auth-change', refreshForUser);

  const persist = message => {
    refreshForUser();
    if (!saveNavigationPreferences(state.uid, preferences)) {
      toast('บันทึกเมนูไม่สำเร็จ โปรดตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์', 'err');
      return false;
    }
    preferences = readNavigationPreferences(state.uid);
    render(root, preferences);
    if (message) toast(message);
    return true;
  };

  root.addEventListener('change', event => {
    const target = event.target;
    if (target.id === 'st-nav-landing') {
      preferences.landingPage = target.value;
      persist('บันทึกหน้าเริ่มต้นแล้ว');
      return;
    }
    if (target.id === 'st-nav-show-chat') {
      preferences.showChatEntry = Boolean(target.checked);
      persist(target.checked ? 'แสดงปุ่มผู้ช่วยแชทแล้ว' : 'ซ่อนปุ่มผู้ช่วยแชทแล้ว (เปิดกลับได้ทุกเมื่อ)');
      return;
    }
    if (target.matches('[data-nav-bottom]')) {
      const tab = target.dataset.navBottom;
      const current = Array.isArray(preferences.bottomNavTabs) ? [...preferences.bottomNavTabs] : [];
      if (target.checked) {
        if (current.includes(tab)) return;
        if (current.length >= MAX_BOTTOM_NAV_TABS) {
          target.checked = false;
          toast(`เลือกแถบเมนูด้านล่างได้สูงสุด ${MAX_BOTTOM_NAV_TABS} เมนู`, 'err');
          return;
        }
        preferences.bottomNavTabs = [...current, tab];
      } else {
        preferences.bottomNavTabs = current.filter(item => item !== tab);
      }
      persist(`อัปเดตแถบเมนูด้านล่างแล้ว (${itemCompactLabel(tab)})`);
      return;
    }
    if (target.matches('[data-nav-module-visible]') || target.matches('[data-nav-visible]')) {
      const tab = target.dataset.navModuleVisible || target.dataset.navVisible;
      if (isProtectedNavigationTab(tab)) return;
      const curHidden = Array.isArray(preferences.hiddenModules) ? [...preferences.hiddenModules] : [];
      const nextHidden = target.checked
        ? curHidden.filter(item => item !== tab)
        : [...new Set([...curHidden, tab])];
      preferences.hiddenModules = nextHidden;
      preferences.hiddenTabs = [...nextHidden];
      if (!target.checked && preferences.landingPage === tab) preferences.landingPage = 'home';
      persist(target.checked ? `เปิดแสดงโมดูล ${itemLabel(tab)} แล้ว` : `ซ่อนโมดูล ${itemLabel(tab)} แล้ว (ข้อมูลไม่ถูกลบ)`);
      return;
    }
    if (target.matches('[data-nav-favorite]')) {
      const tab = target.dataset.navFavorite;
      if (target.checked && preferences.favorites.length >= 8) {
        target.checked = false;
        return toast('เลือกทางลัดได้สูงสุด 8 รายการ', 'err');
      }
      preferences.favorites = target.checked
        ? [...preferences.favorites, tab]
        : preferences.favorites.filter(item => item !== tab);
      persist('บันทึกทางลัดแล้ว');
    }
  });

  // Drag & drop reorder for More Menu
  root.addEventListener('dragstart', event => {
    const row = event.target.closest('[data-more-drag-tab]');
    if (!row) return;
    dragSourceTab = row.dataset.moreDragTab;
    row.classList.add('is-dragging');
    event.dataTransfer?.setData('text/plain', dragSourceTab);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });
  root.addEventListener('dragover', event => {
    const row = event.target.closest('[data-more-drag-tab]');
    if (!row || !dragSourceTab || row.dataset.moreDragTab === dragSourceTab) return;
    event.preventDefault();
    root.querySelectorAll('.is-drop-target').forEach(el => el.classList.remove('is-drop-target'));
    row.classList.add('is-drop-target');
  });
  root.addEventListener('drop', event => {
    const row = event.target.closest('[data-more-drag-tab]');
    if (!row || !dragSourceTab) return;
    event.preventDefault();
    const targetTab = row.dataset.moreDragTab;
    root.querySelectorAll('.is-drop-target, .is-dragging').forEach(el => el.classList.remove('is-drop-target', 'is-dragging'));
    if (targetTab && targetTab !== dragSourceTab) {
      const order = [...preferences.moreMenuOrder];
      const from = order.indexOf(dragSourceTab);
      const to = order.indexOf(targetTab);
      if (from >= 0 && to >= 0) {
        order.splice(from, 1);
        order.splice(to, 0, dragSourceTab);
        preferences.moreMenuOrder = order;
        persist('บันทึกลำดับเมนูเพิ่มเติมแล้ว');
      }
    }
    dragSourceTab = null;
  });
  root.addEventListener('dragend', () => {
    dragSourceTab = null;
    root.querySelectorAll('.is-drop-target, .is-dragging').forEach(el => el.classList.remove('is-drop-target', 'is-dragging'));
  });

  root.addEventListener('click', async event => {
    const move = event.target.closest('[data-nav-move]');
    if (move) {
      const { navMove, tab, direction } = move.dataset;
      let list;
      if (navMove === 'favorite') list = preferences.favorites;
      else if (navMove === 'bottom') list = preferences.bottomNavTabs;
      else if (navMove === 'more') list = preferences.moreMenuOrder;
      else list = preferences.subnavOrder[navMove];
      if (!Array.isArray(list)) return;
      const from = list.indexOf(tab);
      const to = from + Number(direction);
      if (from < 0 || to < 0 || to >= list.length) return;
      [list[from], list[to]] = [list[to], list[from]];
      persist('บันทึกลำดับเมนูแล้ว');
      return;
    }
    if (event.target.closest('#st-nav-reset')) {
      const ok = await confirmDialog({
        title: 'รีเซ็ตเมนูและทางลัด?',
        message: 'รีเซ็ตแถบเมนูด้านล่าง ลำดับเมนูเพิ่มเติม การแสดงผลโมดูล ปุ่มแชท ทางลัด และหน้าเริ่มต้นเป็นค่าเริ่มต้นหรือไม่? ข้อมูลอื่นของบัญชีจะไม่เปลี่ยนแปลง',
        confirmText: 'รีเซ็ตเมนู',
        cancelText: 'ยกเลิก',
        danger: true
      });
      if (!ok) return;
      preferences = readNavigationPreferences(null);
      preferences.customized = false;
      try {
        if (state.uid) localStorage.removeItem(`trackme-navigation-v1:${state.uid}`);
        try { sessionStorage.removeItem('active_tab'); } catch {}
        window.dispatchEvent(new Event('trackme:navigation-change'));
        render(root, preferences);
        toast('รีเซ็ตเมนูเป็นค่าเริ่มต้นแล้ว');
      } catch {
        toast('รีเซ็ตเมนูไม่สำเร็จ', 'err');
      }
    }
  });

  render(root, preferences);
}

