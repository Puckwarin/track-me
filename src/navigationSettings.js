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
import { bindSortableList, moveIdByDirection, reorderIdList } from './dragReorder.js';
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

function clonePreferences(pref) {
  return JSON.parse(JSON.stringify(pref));
}

function sanitizeDraft(preferences) {
  const hiddenSet = new Set(
    (Array.isArray(preferences?.hiddenModules) ? preferences.hiddenModules : [])
      .filter(tab => !isProtectedNavigationTab(tab))
  );
  preferences.hiddenModules = [...hiddenSet];
  preferences.hiddenTabs = [...hiddenSet];
  preferences.bottomNavTabs = (Array.isArray(preferences?.bottomNavTabs) ? preferences.bottomNavTabs : [])
    .filter((tab, idx, arr) => arr.indexOf(tab) === idx && !hiddenSet.has(tab))
    .slice(0, MAX_BOTTOM_NAV_TABS);
  if (hiddenSet.has(preferences.landingPage)) {
    preferences.landingPage = 'home';
  }
  return preferences;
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
  const plusHtml = `<div class="nav-preview-slot is-plus" title="ช่องคงที่: ปุ่มบันทึกด่วน (+)" aria-label="ปุ่มบันทึกด่วน (ช่องคงที่)">${iconSvg('plus', { size: 16 })}</div>`;
  const moreHtml = `<div class="nav-preview-slot is-fixed" title="ช่องคงที่: เพิ่มเติม">${iconSvg('more', { size: 18 })}<span>เพิ่มเติม</span></div>`;
  preview.innerHTML = [...before.map(slotHtml), plusHtml, ...after.map(slotHtml), moreHtml].join('');
}

function renderSaveBar(root, hasPending) {
  const statusEl = $('#st-nav-dirty-note', root);
  const saveBtn = $('#st-nav-save', root);
  const discardBtn = $('#st-nav-discard', root);
  if (statusEl) {
    statusEl.textContent = hasPending
      ? 'มีการปรับแต่งที่ยังไม่บันทึก — ตรวจสอบในตัวอย่างด้านบนแล้วกดบันทึก'
      : 'บันทึกเป็นปัจจุบันแล้ว (เก็บเฉพาะอุปกรณ์นี้)';
    statusEl.className = hasPending ? 'text-xs font-semibold text-amber-800' : 'text-xs text-slate-500';
  }
  if (saveBtn) saveBtn.disabled = !hasPending;
  if (discardBtn) discardBtn.classList.toggle('hidden', !hasPending);
}

function render(root, preferences, hasPending) {
  const landing = $('#st-nav-landing', root);
  if (landing) {
    landing.innerHTML = ITEMS.filter(item => !isModuleHidden(item.tab, preferences)).map(item => {
      const groupLabel = GROUP_LABELS[item.group];
      const displayLabel = !groupLabel || groupLabel === item.label ? item.label : `${groupLabel} · ${item.label}`;
      return `<option value="${esc(item.tab)}">${esc(displayLabel)}</option>`;
    }).join('');
    landing.value = isModuleHidden(preferences.landingPage, preferences) ? 'home' : preferences.landingPage;
  }

  // 1. Live Bottom Navigation Preview + Unified Visibility/Ordering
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
      const canDrag = selected && !hidden;
      return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}" data-bottom-row="${esc(item.tab)}" data-drag-list="bottom">
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          ${canDrag
            ? `<span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อสลับลำดับ" aria-label="ลาก ${esc(item.label)} เพื่อจัดลำดับแถบด้านล่าง">${iconSvg('drag', { size: 15 })}</span>`
            : `<span class="w-8 min-h-[44px] inline-flex items-center justify-center text-slate-300" aria-hidden="true">·</span>`}
          <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
            <input type="checkbox" data-nav-bottom="${esc(item.tab)}" ${selected ? 'checked' : ''} ${hidden ? 'disabled' : ''}>
            <span class="inline-flex items-center shrink-0" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
            <span class="truncate">${esc(item.label)}</span>
            ${hidden ? '<small class="text-slate-400">ซ่อนอยู่</small>' : ''}
          </label>
        </div>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${!canDrag || index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${!canDrag || index === selectedOrder.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`;
    }).join('');
  }

  // 2. Fixed More Menu Order (Unified Handle Drag + Up/Down)
  const moreHost = $('#st-nav-more-list', root);
  if (moreHost) {
    const moreItems = getMoreMenuItems(preferences, { includeHidden: true });
    moreHost.innerHTML = moreItems.map((item, index) => `
      <div class="nav-pref-row${item.hidden ? ' is-hidden-mod' : ''}" data-more-drag-tab="${esc(item.tab)}" data-drag-list="more">
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          <span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อจัดลำดับ" aria-label="ลาก ${esc(item.label)} เพื่อจัดลำดับ">${iconSvg('drag', { size: 15 })}</span>
          <span class="inline-flex items-center shrink-0 text-slate-600" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
          <span class="truncate text-[0.82rem] text-slate-800">${esc(item.label)}</span>
          ${item.protected ? '<small class="text-slate-500 bg-slate-100 rounded-md px-1.5 py-0.5 text-[10px] shrink-0">จำเป็น</small>' : (item.hidden ? '<small class="text-slate-400 shrink-0">ซ่อนอยู่</small>' : '')}
        </div>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${index === moreItems.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`).join('');
  }

  // 3. Single Source of Truth for Module Visibility (never duplicated in submenu list)
  const modulesHost = $('#st-nav-modules-list', root);
  if (modulesHost) {
    modulesHost.innerHTML = ITEMS.map(item => {
      const protectedTab = isProtectedNavigationTab(item.tab);
      const hidden = isModuleHidden(item.tab, preferences);
      return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}">
        <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
          <input type="checkbox" data-nav-module-visible="${esc(item.tab)}" ${!hidden ? 'checked' : ''} ${protectedTab ? 'disabled' : ''}>
          <span class="inline-flex items-center shrink-0" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
          <span class="truncate">${esc(item.label)}</span>
          ${protectedTab ? '<small class="text-slate-500 bg-slate-100 rounded-md px-1.5 py-0.5 text-[10px] shrink-0">จำเป็น</small>' : ''}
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
      <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
        <input type="checkbox" id="st-nav-show-chat" ${showChat ? 'checked' : ''}>
        <span class="inline-flex items-center shrink-0" aria-hidden="true">${iconSvg('chat', { size: 18 })}</span>
        <span>แสดงปุ่มผู้ช่วยแชทบนแถบด้านบน</span>
      </label>
      <span class="nav-pref-status ${showChat ? 'is-on' : 'is-off'}">${showChat ? 'แสดง' : 'ซ่อน'}</span>
    </div>`;
  }

  // 5. Home Shortcuts (unified drag & drop for pinned items + visibility check)
  const favHost = $('#st-nav-favorites', root);
  if (favHost) {
    const selectedFavs = Array.isArray(preferences.favorites) ? preferences.favorites : [];
    const orderedFavItems = [
      ...selectedFavs.map(tab => ITEMS.find(item => item.tab === tab)).filter(Boolean),
      ...ITEMS.filter(item => item.tab !== 'home' && !selectedFavs.includes(item.tab))
    ];
    favHost.innerHTML = orderedFavItems.map(item => {
      const index = selectedFavs.indexOf(item.tab);
      const selected = index >= 0;
      const hidden = isModuleHidden(item.tab, preferences);
      const canDrag = selected && !hidden;
      return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}" data-fav-row="${esc(item.tab)}" data-drag-list="favorite">
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          ${canDrag
            ? `<span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อจัดลำดับทางลัด" aria-label="ลาก ${esc(item.label)} เพื่อจัดลำดับทางลัด">${iconSvg('drag', { size: 15 })}</span>`
            : `<span class="w-8 min-h-[44px] inline-flex items-center justify-center text-slate-300" aria-hidden="true">·</span>`}
          <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
            <input type="checkbox" data-nav-favorite="${esc(item.tab)}" ${selected ? 'checked' : ''} ${hidden ? 'disabled' : ''}>
            <span class="inline-flex items-center shrink-0" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
            <span class="truncate">${esc(item.label)}</span>
            ${hidden ? '<small class="text-slate-400">ซ่อนอยู่</small>' : ''}
          </label>
        </div>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${!selected || index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${!selected || index === selectedFavs.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`;
    }).join('');
  }

  // 6. Desktop Submenu Ordering ONLY (visibility stays unified in section 3 to avoid duplicate controls)
  const subHost = $('#st-nav-submenus', root);
  if (subHost) {
    subHost.innerHTML = Object.entries(GROUPS).filter(([, tabs]) => tabs.length > 1).map(([group, tabs]) => {
      const order = preferences.subnavOrder?.[group] || tabs;
      return `<section class="nav-pref-group" data-subnav-group="${esc(group)}">
        <h5 class="text-xs font-semibold uppercase tracking-wide text-slate-500">${esc(GROUP_LABELS[group] || group)}</h5>
        ${order.map((tab, index) => {
          const item = ITEMS.find(candidate => candidate.tab === tab);
          const protectedTab = isProtectedNavigationTab(tab);
          const hidden = isModuleHidden(tab, preferences);
          return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}" data-sub-row="${esc(tab)}" data-drag-list="sub:${esc(group)}">
            <div class="flex items-center gap-1.5 min-w-0 flex-1">
              <span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อจัดลำดับ" aria-label="ลาก ${esc(item?.label || tab)} เพื่อจัดลำดับ">${iconSvg('drag', { size: 15 })}</span>
              <span class="inline-flex items-center shrink-0 text-slate-600" aria-hidden="true">${renderNavItemIcon(tab, item?.icon)}</span>
              <span class="truncate text-[0.82rem] text-slate-800">${esc(item?.label || tab)}</span>
              ${protectedTab ? '<small class="text-slate-500 bg-slate-100 rounded-md px-1.5 py-0.5 text-[10px] shrink-0">จำเป็น</small>' : (hidden ? '<small class="text-slate-400 shrink-0">ซ่อนอยู่</small>' : '')}
            </div>
            <div class="nav-pref-actions">
              <button type="button" class="nav-pref-move" data-nav-move="${esc(group)}" data-tab="${esc(tab)}" data-direction="-1" aria-label="ย้าย ${esc(item?.label || tab)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
              <button type="button" class="nav-pref-move" data-nav-move="${esc(group)}" data-tab="${esc(tab)}" data-direction="1" aria-label="ย้าย ${esc(item?.label || tab)} ลง" ${index === order.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
            </div>
          </div>`;
        }).join('')}
      </section>`;
    }).join('');
  }

  renderSaveBar(root, hasPending);
}

export function mountNavigationSettings(root) {
  if (!root) return;
  let currentUid = state.uid;
  let savedPreferences = readNavigationPreferences(currentUid);
  let draftPreferences = clonePreferences(savedPreferences);
  let hasPending = false;

  const refreshForUser = () => {
    if (currentUid === state.uid) return;
    currentUid = state.uid;
    savedPreferences = readNavigationPreferences(currentUid);
    draftPreferences = clonePreferences(savedPreferences);
    hasPending = false;
    render(root, draftPreferences, hasPending);
    window.dispatchEvent(new Event('trackme:settings-summary'));
  };
  window.addEventListener('trackme:auth-change', refreshForUser);

  const stageDraft = () => {
    sanitizeDraft(draftPreferences);
    hasPending = true;
    render(root, draftPreferences, hasPending);
  };

  const commitDraft = (message = 'บันทึกการตั้งค่าเมนูแล้ว') => {
    refreshForUser();
    sanitizeDraft(draftPreferences);
    if (!saveNavigationPreferences(state.uid, draftPreferences)) {
      toast('บันทึกเมนูไม่สำเร็จ โปรดตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์', 'err');
      return false;
    }
    savedPreferences = readNavigationPreferences(state.uid);
    draftPreferences = clonePreferences(savedPreferences);
    hasPending = false;
    render(root, draftPreferences, hasPending);
    window.dispatchEvent(new Event('trackme:settings-summary'));
    if (message) toast(message);
    return true;
  };

  root.addEventListener('change', event => {
    const target = event.target;
    if (target.id === 'st-nav-landing') {
      draftPreferences.landingPage = target.value;
      stageDraft();
      return;
    }
    if (target.id === 'st-nav-show-chat') {
      draftPreferences.showChatEntry = Boolean(target.checked);
      stageDraft();
      return;
    }
    if (target.matches('[data-nav-bottom]')) {
      const tab = target.dataset.navBottom;
      const current = Array.isArray(draftPreferences.bottomNavTabs) ? [...draftPreferences.bottomNavTabs] : [];
      if (target.checked) {
        if (current.includes(tab)) return;
        if (current.length >= MAX_BOTTOM_NAV_TABS) {
          target.checked = false;
          toast(`เลือกแถบเมนูด้านล่างได้สูงสุด ${MAX_BOTTOM_NAV_TABS} เมนู`, 'err');
          return;
        }
        draftPreferences.bottomNavTabs = [...current, tab];
      } else {
        draftPreferences.bottomNavTabs = current.filter(item => item !== tab);
      }
      stageDraft();
      return;
    }
    if (target.matches('[data-nav-module-visible]')) {
      const tab = target.dataset.navModuleVisible;
      if (isProtectedNavigationTab(tab)) return;
      const curHidden = Array.isArray(draftPreferences.hiddenModules) ? [...draftPreferences.hiddenModules] : [];
      const nextHidden = target.checked
        ? curHidden.filter(item => item !== tab)
        : [...new Set([...curHidden, tab])];
      draftPreferences.hiddenModules = nextHidden;
      draftPreferences.hiddenTabs = [...nextHidden];
      if (!target.checked && draftPreferences.landingPage === tab) draftPreferences.landingPage = 'home';
      stageDraft();
      return;
    }
    if (target.matches('[data-nav-favorite]')) {
      const tab = target.dataset.navFavorite;
      if (target.checked && draftPreferences.favorites.length >= 8) {
        target.checked = false;
        return toast('เลือกทางลัดได้สูงสุด 8 รายการ', 'err');
      }
      draftPreferences.favorites = target.checked
        ? [...draftPreferences.favorites.filter(item => item !== tab), tab]
        : draftPreferences.favorites.filter(item => item !== tab);
      stageDraft();
    }
  });

  // Unified Drag & Drop + Touch Drag for Bottom Nav, More Menu, Favorites, and Submenus
  bindSortableList({
    container: root,
    rowSelector: '[data-bottom-row]',
    idAttr: 'data-bottom-row',
    listKey: 'bottom',
    getLabel: tab => itemLabel(tab),
    isFixed: tab => !(draftPreferences.bottomNavTabs || []).includes(tab),
    onReorder: (fromTab, toTab) => {
      const next = reorderIdList(draftPreferences.bottomNavTabs, fromTab, toTab);
      if (!next) return;
      draftPreferences.bottomNavTabs = next;
      stageDraft();
    }
  });

  bindSortableList({
    container: root,
    rowSelector: '[data-more-drag-tab]',
    idAttr: 'data-more-drag-tab',
    listKey: 'more',
    getLabel: tab => itemLabel(tab),
    onReorder: (fromTab, toTab) => {
      const next = reorderIdList(draftPreferences.moreMenuOrder, fromTab, toTab);
      if (!next) return;
      draftPreferences.moreMenuOrder = next;
      stageDraft();
    }
  });

  bindSortableList({
    container: root,
    rowSelector: '[data-fav-row]',
    idAttr: 'data-fav-row',
    listKey: 'favorite',
    getLabel: tab => itemLabel(tab),
    isFixed: tab => !(draftPreferences.favorites || []).includes(tab),
    onReorder: (fromTab, toTab) => {
      const next = reorderIdList(draftPreferences.favorites, fromTab, toTab);
      if (!next) return;
      draftPreferences.favorites = next;
      stageDraft();
    }
  });

  for (const [group, tabs] of Object.entries(GROUPS)) {
    if (tabs.length <= 1) continue;
    bindSortableList({
      container: root,
      rowSelector: '[data-sub-row]',
      idAttr: 'data-sub-row',
      listKey: `sub:${group}`,
      getLabel: tab => itemLabel(tab),
      onReorder: (fromTab, toTab) => {
        const current = draftPreferences.subnavOrder?.[group] || tabs;
        const next = reorderIdList(current, fromTab, toTab);
        if (!next) return;
        draftPreferences.subnavOrder = { ...(draftPreferences.subnavOrder || {}), [group]: next };
        stageDraft();
      }
    });
  }

  root.addEventListener('click', async event => {
    const move = event.target.closest('[data-nav-move]');
    if (move) {
      const { navMove, tab, direction } = move.dataset;
      let next = null;
      if (navMove === 'favorite') {
        next = moveIdByDirection(draftPreferences.favorites, tab, direction);
        if (next) draftPreferences.favorites = next;
      } else if (navMove === 'bottom') {
        next = moveIdByDirection(draftPreferences.bottomNavTabs, tab, direction);
        if (next) draftPreferences.bottomNavTabs = next;
      } else if (navMove === 'more') {
        next = moveIdByDirection(draftPreferences.moreMenuOrder, tab, direction);
        if (next) draftPreferences.moreMenuOrder = next;
      } else if (draftPreferences.subnavOrder?.[navMove]) {
        next = moveIdByDirection(draftPreferences.subnavOrder[navMove], tab, direction);
        if (next) draftPreferences.subnavOrder[navMove] = next;
      }
      if (next) stageDraft();
      return;
    }

    if (event.target.closest('#st-nav-save')) {
      commitDraft('บันทึกการตั้งค่าเมนูเรียบร้อยแล้ว');
      return;
    }

    if (event.target.closest('#st-nav-discard')) {
      savedPreferences = readNavigationPreferences(state.uid);
      draftPreferences = clonePreferences(savedPreferences);
      hasPending = false;
      render(root, draftPreferences, hasPending);
      toast('ยกเลิกการปรับแต่งที่ยังไม่บันทึกแล้ว');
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
      savedPreferences = readNavigationPreferences(null);
      savedPreferences.customized = false;
      draftPreferences = clonePreferences(savedPreferences);
      hasPending = false;
      try {
        if (state.uid) localStorage.removeItem(`trackme-navigation-v1:${state.uid}`);
        try { sessionStorage.removeItem('active_tab'); } catch {}
        window.dispatchEvent(new Event('trackme:navigation-change'));
        window.dispatchEvent(new Event('trackme:settings-summary'));
        render(root, draftPreferences, hasPending);
        toast('รีเซ็ตเมนูเป็นค่าเริ่มต้นแล้ว');
      } catch {
        toast('รีเซ็ตเมนูไม่สำเร็จ', 'err');
      }
    }
  });

  render(root, draftPreferences, hasPending);
}
