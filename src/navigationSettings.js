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
import { resetNavigationPreferencesInCloud, syncNavigationPreferencesToCloud } from './uiPreferencesSync.js';

const GROUP_LABELS = { home: 'หน้าหลัก', overview: 'ประวัติ & รายงาน', food: 'อาหาร', health: 'สุขภาพ', expense: 'การเงิน', care: 'ดูแล', more: 'เพิ่มเติม' };
const OVERVIEW_SUB_TABS = new Set(['weekly', 'report']);
const ITEMS = [{ tab: 'home', label: 'หน้าหลัก', compactLabel: 'หน้าหลัก', emoji: '⌂', group: 'home', icon: 'home' }, ...getAllNavigationTabs()];

function withHiddenSubTabsPreserved(visibleOrder) {
  const result = [];
  for (const tab of visibleOrder) {
    result.push(tab);
    if (tab === 'overview') result.push('weekly', 'report');
  }
  for (const sub of OVERVIEW_SUB_TABS) {
    if (!result.includes(sub)) result.push(sub);
  }
  return result;
}

function renderNavItemIcon(tab, icon) {
  return iconSvg(tab === 'home' ? 'home' : (icon || tab), { size: 18 });
}

function itemLabel(tab) {
  return ITEMS.find(item => item.tab === tab)?.label || tab;
}

function clonePreferences(pref) {
  return JSON.parse(JSON.stringify(pref));
}

function syncSubnavOrderFromMore(preferences) {
  const moreOrder = Array.isArray(preferences?.moreMenuOrder) ? preferences.moreMenuOrder : [];
  const nextSubnav = {};
  for (const [group, tabs] of Object.entries(GROUPS)) {
    nextSubnav[group] = [
      ...moreOrder.filter(tab => tabs.includes(tab)),
      ...tabs.filter(tab => !moreOrder.includes(tab))
    ];
  }
  preferences.subnavOrder = nextSubnav;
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
  syncSubnavOrderFromMore(preferences);
  return preferences;
}

function renderBottomNavPreview(root, preferences) {
  const preview = $('#st-nav-bottom-preview', root);
  if (!preview) return;
  const items = getBottomNavItems(preferences);
  const splitIdx = Math.ceil(items.length / 2);
  const before = items.slice(0, splitIdx);
  const after = items.slice(splitIdx);
  const totalCols = Math.min(5, Math.max(2, items.length + 1));
  preview.dataset.cols = String(totalCols);
  const slotHtml = item => `<div class="nav-preview-slot">${renderNavItemIcon(item.tab, item.icon)}<span>${esc(item.compactLabel || item.label)}</span></div>`;
  const plusHtml = `<div class="nav-preview-slot is-plus" title="ช่องคงที่: ปุ่มบันทึกด่วน (+)" aria-label="ปุ่มบันทึกด่วน (ช่องคงที่)">${iconSvg('plus', { size: 16 })}</div>`;
  preview.innerHTML = [...before.map(slotHtml), plusHtml, ...after.map(slotHtml)].join('');
}

function renderSaveBar(root, hasPending) {
  const statusEl = $('#st-nav-dirty-note', root);
  const saveBtn = $('#st-nav-save', root);
  const discardBtn = $('#st-nav-discard', root);
  if (statusEl) {
    statusEl.textContent = hasPending
      ? 'มีการปรับแต่งที่ยังไม่บันทึก — ตรวจสอบในตัวอย่างด้านบนแล้วกดบันทึก'
      : 'บันทึกเป็นปัจจุบันแล้ว (ซิงค์ข้ามอุปกรณ์เมื่อล็อกอิน)';
    statusEl.className = hasPending ? 'text-xs font-semibold text-amber-800' : 'text-xs text-slate-500';
  }
  if (saveBtn) saveBtn.disabled = !hasPending;
  if (discardBtn) discardBtn.classList.toggle('hidden', !hasPending);
}

function render(root, preferences, hasPending) {
  const landing = $('#st-nav-landing', root);
  if (landing) {
    const activeLanding = isModuleHidden(preferences.landingPage, preferences) ? 'home' : preferences.landingPage;
    landing.innerHTML = ITEMS
      .filter(item => !isModuleHidden(item.tab, preferences) && (!OVERVIEW_SUB_TABS.has(item.tab) || item.tab === activeLanding))
      .map(item => {
        const groupLabel = GROUP_LABELS[item.group];
        const displayLabel = !groupLabel || groupLabel === item.label ? item.label : `${groupLabel} · ${item.label}`;
        return `<option value="${esc(item.tab)}">${esc(displayLabel)}</option>`;
      }).join('');
    landing.value = activeLanding;
  }

  // 1. Live Bottom Navigation Preview + Compact 4-Slot Dropdowns
  renderBottomNavPreview(root, preferences);
  const selectedOrder = Array.isArray(preferences.bottomNavTabs) ? preferences.bottomNavTabs : [];
  const bottomCount = getBottomNavItems(preferences).length;
  const bottomSumEl = $('#st-nav-bottom-summary', root);
  if (bottomSumEl) bottomSumEl.textContent = `${bottomCount}/${MAX_BOTTOM_NAV_TABS} เมนู`;

  const bottomHost = $('#st-nav-bottom-list', root);
  if (bottomHost) {
    const visibleTabs = ITEMS.filter(item => !isModuleHidden(item.tab, preferences));
    bottomHost.innerHTML = Array.from({ length: MAX_BOTTOM_NAV_TABS }, (_, slotIdx) => {
      const currentTab = selectedOrder[slotIdx] || '';
      const otherPicked = new Set(selectedOrder.filter((tab, idx) => idx !== slotIdx && tab));
      const options = visibleTabs
        .filter(item => item.tab === currentTab || (!otherPicked.has(item.tab) && !OVERVIEW_SUB_TABS.has(item.tab)))
        .map(item => `<option value="${esc(item.tab)}" ${item.tab === currentTab ? 'selected' : ''}>${esc(item.label)}</option>`)
        .join('');
      const hasItem = Boolean(currentTab);
      return `<div class="flex items-center gap-2">
        <label class="text-xs font-medium text-slate-600 w-14 shrink-0" for="st-nav-bottom-slot-${slotIdx}">ช่องที่ ${slotIdx + 1}</label>
        <select id="st-nav-bottom-slot-${slotIdx}" data-nav-bottom-slot="${slotIdx}" class="input flex-1 min-w-0 min-h-[44px] !py-1.5 text-xs">
          <option value="" ${!currentTab ? 'selected' : ''}>— ว่าง —</option>
          ${options}
        </select>
        <div class="nav-pref-actions shrink-0">
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(currentTab)}" data-direction="-1" aria-label="ย้ายช่องที่ ${slotIdx + 1} ขึ้น" ${!hasItem || slotIdx === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="bottom" data-tab="${esc(currentTab)}" data-direction="1" aria-label="ย้ายช่องที่ ${slotIdx + 1} ลง" ${!hasItem || slotIdx >= selectedOrder.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`;
    }).join('');
  }

  // 2. Unified Module Visibility + Menu Ordering (Mobile +, Health/Care subnav, More Menu)
  // Hide internal overview sub-tabs (weekly, report) so users only manage the parent ประวัติ & รายงาน entry
  const moreItems = getMoreMenuItems(preferences, { includeHidden: true })
    .filter(item => !OVERVIEW_SUB_TABS.has(item.tab));
  const hiddenMoreCount = moreItems.filter(item => item.hidden).length;
  const moreSumEl = $('#st-nav-more-summary', root);
  if (moreSumEl) {
    moreSumEl.textContent = hiddenMoreCount ? `ซ่อน ${hiddenMoreCount} โมดูล` : `เปิดครบ ${moreItems.length}`;
  }
  const moreHost = $('#st-nav-more-list', root);
  if (moreHost) {
    moreHost.innerHTML = moreItems.map((item, index) => `
      <div class="nav-pref-row${item.hidden ? ' is-hidden-mod' : ''}" data-more-drag-tab="${esc(item.tab)}" data-drag-list="more">
        <div class="flex items-center gap-1.5 min-w-0 flex-1">
          <span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อจัดลำดับ" aria-label="ลาก ${esc(item.label)} เพื่อจัดลำดับ">${iconSvg('drag', { size: 15 })}</span>
          <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
            <input type="checkbox" data-nav-module-visible="${esc(item.tab)}" ${!item.hidden ? 'checked' : ''} ${item.protected ? 'disabled' : ''}>
            <span class="inline-flex items-center shrink-0 text-slate-600" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
            <span class="truncate text-[0.82rem] text-slate-800">${esc(item.label)}</span>
            ${item.protected ? '<small class="text-slate-500 bg-slate-100 rounded-md px-1.5 py-0.5 text-[10px] shrink-0">จำเป็น</small>' : (item.hidden ? '<small class="text-slate-400 shrink-0">ซ่อน</small>' : '')}
          </label>
        </div>
        <div class="nav-pref-actions">
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
          <button type="button" class="nav-pref-move" data-nav-move="more" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${index === moreItems.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
        </div>
      </div>`).join('');
  }

  // 3. AI Chat Entry Point toggle
  const showChat = isChatEntryVisible(preferences);
  const chatHost = $('#st-nav-chat-control', root);
  if (chatHost) {
    chatHost.innerHTML = `<div class="nav-pref-row">
      <label class="nav-pref-label flex-1 min-w-0 cursor-pointer">
        <input type="checkbox" id="st-nav-show-chat" ${showChat ? 'checked' : ''}>
        <span class="inline-flex items-center shrink-0" aria-hidden="true">${iconSvg('chat', { size: 18 })}</span>
        <span>แสดงปุ่มผู้ช่วยแชทบนแถบด้านบน</span>
      </label>
      <span class="nav-pref-status ${showChat ? 'is-on' : 'is-off'}">${showChat ? 'แสดง' : 'ซ่อน'}</span>
    </div>`;
  }

  // 4. Home Shortcuts (Dropdown add picker + compact pinned list)
  const selectedFavs = Array.isArray(preferences.favorites) ? preferences.favorites : [];
  const favSumEl = $('#st-nav-fav-summary', root);
  if (favSumEl) favSumEl.textContent = `${selectedFavs.length}/8 รายการ`;

  const favAddWrap = $('#st-nav-fav-add-wrap', root);
  if (favAddWrap) {
    const availableFavs = ITEMS.filter(item => item.tab !== 'home' && !OVERVIEW_SUB_TABS.has(item.tab) && !selectedFavs.includes(item.tab) && !isModuleHidden(item.tab, preferences));
    const atLimit = selectedFavs.length >= 8;
    favAddWrap.innerHTML = `<div class="flex items-center gap-2">
      <select id="st-nav-fav-add" class="input flex-1 min-w-0 min-h-[44px] !py-1.5 text-xs" aria-label="เลือกทางลัดบนหน้าหลัก" ${atLimit || !availableFavs.length ? 'disabled' : ''}>
        <option value="">${atLimit ? 'เลือกครบสูงสุด 8 รายการแล้ว' : (!availableFavs.length ? 'เพิ่มเมนูครบทุกรายการแล้ว' : '+ เลือกทางลัดที่ต้องการเพิ่ม…')}</option>
        ${availableFavs.map(item => `<option value="${esc(item.tab)}">${esc(item.label)}</option>`).join('')}
      </select>
    </div>`;
  }

  const favHost = $('#st-nav-favorites', root);
  if (favHost) {
    if (!selectedFavs.length) {
      favHost.innerHTML = '<p class="text-xs text-slate-500 px-1 py-2">ยังไม่ได้เลือกทางลัด — เลือกจาก Dropdown ด้านบนได้เลย</p>';
    } else {
      favHost.innerHTML = selectedFavs.map((tab, index) => {
        const item = ITEMS.find(candidate => candidate.tab === tab);
        if (!item) return '';
        const hidden = isModuleHidden(item.tab, preferences);
        return `<div class="nav-pref-row${hidden ? ' is-hidden-mod' : ''}" data-fav-row="${esc(item.tab)}" data-drag-list="favorite">
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <span class="tm-drag-handle !w-8 !min-h-[44px]" data-drag-handle="1" draggable="true" title="ลากเพื่อจัดลำดับทางลัด" aria-label="ลาก ${esc(item.label)} เพื่อจัดลำดับทางลัด">${iconSvg('drag', { size: 15 })}</span>
            <span class="inline-flex items-center shrink-0 text-slate-600" aria-hidden="true">${renderNavItemIcon(item.tab, item.icon)}</span>
            <span class="truncate text-[0.82rem] text-slate-800">${esc(item.label)}</span>
            ${hidden ? '<small class="text-slate-400 shrink-0">ซ่อนอยู่</small>' : ''}
          </div>
          <div class="nav-pref-actions">
            <button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="-1" aria-label="ย้าย ${esc(item.label)} ขึ้น" ${index === 0 ? 'disabled' : ''}>${iconSvg('chevron-up', { size: 13 })}</button>
            <button type="button" class="nav-pref-move" data-nav-move="favorite" data-tab="${esc(item.tab)}" data-direction="1" aria-label="ย้าย ${esc(item.label)} ลง" ${index === selectedFavs.length - 1 ? 'disabled' : ''}>${iconSvg('chevron-down', { size: 13 })}</button>
            <button type="button" class="nav-pref-move text-rose-600" data-nav-fav-remove="${esc(item.tab)}" aria-label="เอา ${esc(item.label)} ออกจากทางลัด" title="เอาออก">${iconSvg('close', { size: 13 })}</button>
          </div>
        </div>`;
      }).join('');
    }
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
  window.addEventListener('trackme:navigation-change', () => {
    if (hasPending) return;
    currentUid = state.uid;
    savedPreferences = readNavigationPreferences(currentUid);
    draftPreferences = clonePreferences(savedPreferences);
    render(root, draftPreferences, hasPending);
  });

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
    void syncNavigationPreferencesToCloud(state.uid, savedPreferences, {
      onError: () => toast('บันทึกในเครื่องแล้ว แต่ซิงค์เมนูข้ามอุปกรณ์ไม่สำเร็จ', 'warn')
    });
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
    if (target.matches('[data-nav-bottom-slot]')) {
      const slotIdx = Number(target.dataset.navBottomSlot);
      const nextTab = target.value;
      const slots = Array.from({ length: MAX_BOTTOM_NAV_TABS }, (_, i) => (draftPreferences.bottomNavTabs || [])[i] || '');
      slots[slotIdx] = nextTab;
      draftPreferences.bottomNavTabs = slots.filter((tab, idx, arr) => tab && arr.indexOf(tab) === idx);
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
    if (target.id === 'st-nav-fav-add') {
      const tab = target.value;
      if (!tab) return;
      const curFavs = Array.isArray(draftPreferences.favorites) ? [...draftPreferences.favorites] : [];
      if (curFavs.length >= 8) {
        target.value = '';
        return toast('เลือกทางลัดได้สูงสุด 8 รายการ', 'err');
      }
      if (!curFavs.includes(tab)) {
        draftPreferences.favorites = [...curFavs, tab];
        stageDraft();
      }
    }
  });

  // Unified Drag & Drop + Touch Drag for More Menu (drives both web & mobile) and Favorites
  bindSortableList({
    container: root,
    rowSelector: '[data-more-drag-tab]',
    idAttr: 'data-more-drag-tab',
    listKey: 'more',
    getLabel: tab => itemLabel(tab),
    onReorder: (fromTab, toTab) => {
      const visibleMore = (draftPreferences.moreMenuOrder || []).filter(t => !OVERVIEW_SUB_TABS.has(t));
      const next = reorderIdList(visibleMore, fromTab, toTab);
      if (!next) return;
      draftPreferences.moreMenuOrder = withHiddenSubTabsPreserved(next);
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

  root.addEventListener('click', async event => {
    const removeFav = event.target.closest('[data-nav-fav-remove]');
    if (removeFav) {
      const tab = removeFav.dataset.navFavRemove;
      draftPreferences.favorites = (draftPreferences.favorites || []).filter(item => item !== tab);
      stageDraft();
      return;
    }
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
        const visibleMore = (draftPreferences.moreMenuOrder || []).filter(t => !OVERVIEW_SUB_TABS.has(t));
        next = moveIdByDirection(visibleMore, tab, direction);
        if (next) draftPreferences.moreMenuOrder = withHiddenSubTabsPreserved(next);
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
        void resetNavigationPreferencesInCloud(state.uid, {
          onError: () => toast('รีเซ็ตในเครื่องแล้ว แต่ล้างค่าซิงค์บนคลาวด์ไม่สำเร็จ', 'warn')
        });
      } catch {
        toast('รีเซ็ตเมนูไม่สำเร็จ', 'err');
      }
    }
  });

  render(root, draftPreferences, hasPending);
}
