import '@fontsource/prompt/thai-400.css';
import '@fontsource/prompt/thai-500.css';
import '@fontsource/prompt/thai-600.css';
import '@fontsource/prompt/thai-700.css';
import '@fontsource/prompt/latin-400.css';
import '@fontsource/prompt/latin-500.css';
import '@fontsource/prompt/latin-600.css';
import '@fontsource/prompt/latin-700.css';
import './style.css';
import './design-tokens.css';
import './home.css';
import { registerSW } from 'virtual:pwa-register';
import { initPwaInstall } from './pwaInstall.js';

import { createRuntimeErrorSink, initRuntimeErrorMonitoring, reportRuntimeError, setRuntimeErrorSink } from './runtimeErrorMonitor.js';
import { state, on, emit, getAuthEpoch, isAuthEpochCurrent, resetCoreState, runAccountResetHooks } from './state.js';
import { SANITIZERS, unwrapProfileSetting } from './schema.js';
import { $, esc, localDateStr, addDays, toast, trapFocus } from './util.js';
import { isSessionTransitionError } from './batch.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { quarantineLegacyGlobalKeys } from './storageIsolation.js';
import { APP_VERSION_LABEL } from './version.js';
import { watch, stopAll, renderSyncStatus } from './sync.js';
import { initAuth, exitPreviewMode } from './auth.js';
import { isPreviewMode, getPreviewCollection, getPreviewFoodByDate } from './preview.js';
import { GROUPS, groupOf } from './categories.js';
import {
  getBottomNavItems,
  getHomeShortcuts,
  getMoreMenuItems,
  getQuickAddItems,
  getSubnavTabs,
  isChatEntryVisible,
  isModuleHidden,
  readNavigationPreferences,
  shouldShowSubnavForGroup
} from './navigation.js';
import { iconSvg, iconBubble } from './icons.js';
import { getHomeWidgetConfig, mountHome, renderHome, resetHomePlannerState, resetHomePlannerToToday } from './home.js';
import { bindGlobalTablistKeyboard, ensureFocusedElementAboveBottomNav, measureBottomNavClearance } from './ui.js';
import { closeOverlaysForNavigation, handleOverlayPopState, hasOverlayHistoryState, pushOverlay, removeOverlay } from './overlayStack.js';
import { isFormToolbarTarget, mountInputToolbar } from './inputToolbar.js';
import { getPeriodRemindDays } from './periodStats.js';
import { createOnboardingProgressStore, shouldShowOnboarding } from './onboardingState.js';
import { refreshProfile } from './profile.js';
import { renderSummary, copySummary } from './summary.js';
import { getFrequentExpenses, getFrequentFoods } from './quickCapture.js';
import { applyCloudHomeWidgetConfig, applyCloudNavigationPreferences } from './uiPreferencesSync.js';

let firestoreRuntimePromise = null;
let firestoreRuntime = null;
let firestoreRecordStorePromise = null;
let recordRepositoryPromise = null;
function loadFirestoreRecordStore() {
  if (!firestoreRecordStorePromise) {
    firestoreRecordStorePromise = import('./repositories/firestoreRecordStore.js')
      .catch(error => {
        firestoreRecordStorePromise = null;
        throw error;
      });
  }
  return firestoreRecordStorePromise;
}
function loadRecordRepository() {
  if (!recordRepositoryPromise) {
    recordRepositoryPromise = loadFirestoreRecordStore()
      .then(({ firestoreRecordStore }) => createRecordRepository(firestoreRecordStore))
      .catch(error => {
        recordRepositoryPromise = null;
        throw error;
      });
  }
  return recordRepositoryPromise;
}

function loadFirestoreRuntime() {
  if (!firestoreRuntimePromise) {
    firestoreRuntimePromise = Promise.all([
      import('firebase/firestore'),
      import('./firestore.js')
    ])
      .then(([firestore, store]) => ({ ...firestore, ...store }))
      .catch(error => {
        firestoreRuntimePromise = null;
        throw error;
      });
  }
  return firestoreRuntimePromise;
}

setRuntimeErrorSink(createRuntimeErrorSink({
  writeLogs: (uid, reports) => loadFirestoreRecordStore().then(({ firestoreRecordStore }) => firestoreRecordStore.createRuntimeErrorLogs(uid, reports)),
  getEpoch: getAuthEpoch,
  isEpochCurrent: isAuthEpochCurrent,
  isPreview: isPreviewMode
}));
initRuntimeErrorMonitoring();
if (import.meta.env.PROD) {
  registerSW();
} else if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  // Remove leftover dev-sw.js registrations from earlier VitePWA dev sessions so they cannot intercept or break dynamic ESM imports
  navigator.serviceWorker.getRegistrations?.()
    .then(regs => Promise.all(regs.map(reg => {
      const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
      if (/dev-sw\.js|\/sw\.js(?:[?#]|$)/i.test(scriptUrl)) {
        return reg.unregister().catch(() => false);
      }
      return false;
    })))
    .catch(() => {});
  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /workbox|vite-pwa/i.test(k)).map(k => caches.delete(k).catch(() => false))))
      .catch(() => {});
  }
}
initPwaInstall();
document.querySelectorAll('.tm-app-version').forEach(el => {
  el.textContent = APP_VERSION_LABEL;
});

const CHUNK_RELOAD_KEY = 'trackme-chunk-reloaded';
try {
  if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
    setTimeout(() => sessionStorage.removeItem(CHUNK_RELOAD_KEY), 30_000);
  }
} catch (error) {
  console.warn('Could not access session storage for chunk recovery:', error?.message);
}
window.addEventListener('vite:preloadError', event => {
  event.preventDefault();
  reportRuntimeError(event.payload, { category: 'chunk', source: 'chunk-recovery' });
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
      toast('โหลดส่วนนี้ไม่สำเร็จหลังรีเฟรช กรุณาลองรีเฟรชหน้าอีกครั้ง', 'err');
      return;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
    window.location.reload();
  } catch (error) {
    console.error('Could not recover from a stale application chunk:', error);
    toast('โหลดส่วนของแอปไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง', 'err');
  }
});

const TABS = ['home', 'food', 'overview', 'workout', 'weekly', 'period', 'symptoms', 'care', 'remind', 'expense', 'inventory', 'body', 'report', 'notifications', 'settings'];
const lastSub = {};   // จำหน้าย่อยล่าสุดของแต่ละกลุ่ม (เช่น สุขภาพ → ประจำเดือน)
const collapsedDesktopGroups = new Set();

function renderDesktopNav(activeTab = document.documentElement.dataset.page || 'home') {
  const host = $('#desktop-nav-list');
  if (!host) return;
  const preferences = readNavigationPreferences(state.uid);
  const activeSub = activeTab === 'weekly' || activeTab === 'report' ? 'overview' : activeTab;

  const renderGroup = (groupKey, iconName, label) => {
    const items = getSubnavTabs(groupKey, preferences, activeSub);
    if (!items.length) return '';
    const isOpen = !collapsedDesktopGroups.has(groupKey);
    return `
      <details class="desktop-nav-group" data-nav-group="${esc(groupKey)}" ${isOpen ? 'open' : ''}>
        <summary class="desktop-nav-group-btn">
          <span class="rail-ico" aria-hidden="true">${iconSvg(iconName, { size: 19 })}</span>
          <span class="flex-1 text-left">${esc(label)}</span>
          <span class="rail-chev" aria-hidden="true">${iconSvg('chevron-down', { size: 14 })}</span>
        </summary>
        <div class="desktop-nav-sublist">
          ${items.map(item => `
            <button type="button" data-nav="${esc(groupKey)}" data-tab="${esc(item.tab)}" class="desktop-nav-subitem">
              <span class="rail-ico" aria-hidden="true">${iconSvg(item.icon || item.tab, { size: 16 })}</span>
              <span>${esc(item.label)}</span>
            </button>`).join('')}
        </div>
      </details>`;
  };

  const showOverview = !isModuleHidden('overview', preferences) || activeSub === 'overview';
  const showFood = !isModuleHidden('food', preferences) || activeSub === 'food';
  const showExpense = !isModuleHidden('expense', preferences) || activeSub === 'expense';

  host.innerHTML = `
    <button type="button" data-nav="home" data-tab="home" class="desktop-nav-item">
      <span class="rail-ico" aria-hidden="true">${iconSvg('home', { size: 19 })}</span>
      <span>หน้าหลัก</span>
    </button>
    ${showOverview ? `<button type="button" data-nav="overview" data-tab="overview" class="desktop-nav-item">
      <span class="rail-ico" aria-hidden="true">${iconSvg('overview', { size: 19 })}</span>
      <span>ประวัติ &amp; รายงาน</span>
    </button>` : ''}
    ${showFood ? `<button type="button" data-nav="food" data-tab="food" class="desktop-nav-item">
      <span class="rail-ico" aria-hidden="true">${iconSvg('food', { size: 19 })}</span>
      <span>อาหาร</span>
    </button>` : ''}
    ${renderGroup('health', 'health', 'สุขภาพ')}
    ${showExpense ? `<button type="button" data-nav="expense" data-tab="expense" class="desktop-nav-item">
      <span class="rail-ico" aria-hidden="true">${iconSvg('expense', { size: 19 })}</span>
      <span>การเงิน</span>
    </button>` : ''}
    ${renderGroup('care', 'care', 'ดูแล')}`;

  syncNavActiveState(activeTab);
}

function renderBottomNav(activeTab = document.documentElement.dataset.page || 'home') {
  const nav = $('#bottom-nav');
  const inner = nav?.querySelector('.bottom-nav-inner');
  if (!inner) return;
  const preferences = readNavigationPreferences(state.uid);
  const items = getBottomNavItems(preferences);
  const splitIdx = Math.ceil(items.length / 2);
  const before = items.slice(0, splitIdx);
  const after = items.slice(splitIdx);
  const totalCols = Math.min(5, Math.max(2, items.length + 1));
  inner.dataset.cols = String(totalCols);

  const renderTabBtn = item => `
    <button type="button" data-nav="${esc(item.group || item.tab)}" data-tab="${esc(item.tab)}" class="nav-item">
      <span class="nav-ico" aria-hidden="true">${iconSvg(item.icon || item.tab, { size: 20 })}</span>
      <span>${esc(item.compactLabel || item.label)}</span>
    </button>`;

  const quickExpanded = $('#quick-sheet') && !$('#quick-sheet').classList.contains('hidden') ? 'true' : 'false';
  const plusBtn = `<button id="btn-quick-add" type="button" class="nav-plus" aria-label="เปิดเมนูบันทึกข้อมูลด่วน" aria-haspopup="dialog" aria-expanded="${quickExpanded}" aria-controls="quick-sheet">${iconSvg('plus', { size: 22, className: 'nav-plus-svg' })}</button>`;

  inner.innerHTML = [
    ...before.map(renderTabBtn),
    plusBtn,
    ...after.map(renderTabBtn)
  ].join('');
  syncNavActiveState(activeTab);
}

function syncNavActiveState(name) {
  const group = groupOf(name);
  const activeSub = name === 'weekly' || name === 'report' ? 'overview' : name;
  document.querySelectorAll('[data-nav]').forEach(b => {
    const on_ = b.dataset.tab
      ? b.dataset.tab === activeSub
      : b.dataset.nav === group;
    b.classList.toggle('is-active', on_);
    if (on_) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.desktop-nav-group[data-nav-group]').forEach(groupEl => {
    const summary = $('.desktop-nav-group-btn', groupEl);
    if (summary) summary.classList.toggle('is-group-active', groupEl.dataset.navGroup === group);
  });
}

function renderSubnav(group, name) {
  const nav = $('#subnav');
  if (!nav) return;
  if (group === 'more') {
    nav.classList.add('hidden');
    nav.classList.remove('subnav--tiles');
    nav.innerHTML = '';
    return;
  }
  const preferences = readNavigationPreferences(state.uid);
  // ใช้ลำดับคงที่จาก moreMenuOrder เสมอ (ไม่สลับลำดับตามหน้าปัจจุบันอีกต่อไป)
  const tabs = (group === 'care' || group === 'health')
    ? getMoreMenuItems(preferences).filter(item => item.group === 'care' || item.group === 'health')
    : getSubnavTabs(group, preferences, name);
  const show = shouldShowSubnavForGroup(group, tabs);
  const useTiles = show && (group === 'health' || group === 'care');
  nav.classList.toggle('hidden', !show);
  nav.classList.toggle('subnav--tiles', useTiles);
  if (!show) { nav.innerHTML = ''; return; }
  if (useTiles) {
    nav.innerHTML = `<div class="subnav-tiles" role="list" aria-label="หมวดหมู่ย่อย">${tabs.map(item => `<button type="button" role="listitem" data-sub="${esc(item.tab)}" class="hx-cat sub-tile ${item.tab === name ? 'is-active' : ''}" ${item.tab === name ? 'aria-current="page"' : ''}><span class="hx-cat-icon" aria-hidden="true">${iconSvg(item.icon || item.tab, { size: 18 })}</span><span class="hx-cat-label">${esc(item.compactLabel || item.label)}</span></button>`).join('')}</div>`;
  } else {
    nav.innerHTML = `<div class="subnav-row">${tabs.map(item => `<button type="button" data-sub="${esc(item.tab)}" class="sub-chip ${item.tab === name ? 'is-active' : ''}" ${item.tab === name ? 'aria-current="page"' : ''}>${iconSvg(item.icon || item.tab, { size: 15 })}${esc(item.label)}</button>`).join('')}</div>`;
  }
  nav.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function renderHomeShortcuts() {
  const home = $('#tab-home');
  if (!home) return;
  const widgets = $('#home-widgets', home);
  let section = $('#home-shortcuts', home);
  if (!section) {
    section = document.createElement('section');
    section.id = 'home-shortcuts';
    section.className = 'nav-shortcuts';
    if (widgets) {
      widgets.prepend(section);
    } else {
      const anchor = $('#home-head', home) || $('#home-today', home);
      anchor?.insertAdjacentElement(anchor.id === 'home-head' ? 'afterend' : 'afterbegin', section);
    }
  } else if (widgets && section.parentElement !== widgets) {
    widgets.prepend(section);
  }
  const shortcuts = getHomeShortcuts(readNavigationPreferences(state.uid));
  const hideShortcuts = shortcuts.length === 0 || getHomeWidgetConfig().hidden.has('shortcuts');
  section.classList.toggle('hidden', hideShortcuts);
  section.setAttribute('aria-label', 'ทางลัดที่ปักหมุด');
  section.innerHTML = shortcuts.length ? `<h2>ทางลัดที่ปักหมุด</h2><div class="nav-shortcuts-grid" data-count="${shortcuts.length}">${shortcuts.map(item => `<button type="button" data-go="${item.tab}" class="nav-shortcut"><span class="nav-shortcut-ico" aria-hidden="true">${iconSvg(item.icon || item.tab, { size: 16 })}</span><span>${item.label}</span></button>`).join('')}</div>` : '';
}

function isTransientImportError(error) {
  const msg = String(error?.message || error || '');
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i.test(msg);
}

function makeLazyFeature(loader, onMount, errorLabel) {
  let feature = null;
  let promise = null;
  const loadWithRetry = async () => {
    try {
      return await loader();
    } catch (error) {
      if (!isTransientImportError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 350));
      return loader();
    }
  };
  return {
    get: () => feature,
    ensure: () => {
      if (!promise) {
        promise = loadWithRetry()
          .then(module => {
            feature = module;
            onMount(module);
            return module;
          })
          .catch(error => {
            promise = null;
            reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
            console.error(`Could not load ${errorLabel}:`, error);
            toast(`เปิด${errorLabel}ไม่สำเร็จ: ` + (error?.message || 'โหลดโมดูลไม่ได้'), 'err');
            return null;
          });
      }
      return promise;
    }
  };
}

const reportLoader = makeLazyFeature(() => import('./reports.js'), m => m.mountReport($('#tab-report')), 'รายงานสุขภาพ');
const workoutLoader = makeLazyFeature(() => import('./workout.js'), m => m.mountWorkout($('#tab-workout')), 'หน้าออกกำลังกาย');
const overviewLoader = makeLazyFeature(() => import('./dashboard.js'), m => m.mountDashboard($('#tab-overview')), 'ประวัติ & รายงาน');
const expenseLoader = makeLazyFeature(() => import('./expense.js'), m => m.mountExpense($('#tab-expense')), 'หน้ารายรับ-รายจ่าย');
const careLoader = makeLazyFeature(() => import('./care.js'), m => m.mountCare($('#tab-care')), 'หน้าสัตว์เลี้ยง');
const inventoryLoader = makeLazyFeature(() => import('./inventory.js'), m => m.mountInventory($('#tab-inventory')), 'หน้าของใช้ & สต๊อก');
const foodLoader = makeLazyFeature(() => import('./food.js'), m => { m.mountFood($('#tab-food')); m.watchDay(); }, 'หน้าอาหาร');
const weeklyLoader = makeLazyFeature(() => import('./weekly.js'), m => m.mountWeekly($('#db-weekly')), 'หน้าสรุป');
const remindLoader = makeLazyFeature(() => import('./remindLog.js'), m => m.mountRemind($('#tab-remind')), 'หน้าบันทึกเตือน');
const settingsLoader = makeLazyFeature(() => import('./settings.js'), m => { m.mountSettings($('#tab-settings')); m.refreshAccount?.(); }, 'หน้าตั้งค่า');
const periodLoader = makeLazyFeature(() => import('./period.js'), m => m.mountPeriod($('#tab-period')), 'หน้าประจำเดือน');
const symptomsLoader = makeLazyFeature(() => import('./symptoms.js'), m => m.mountSymptoms($('#tab-symptoms')), 'หน้าอาการประจำวัน');
const bodyLoader = makeLazyFeature(() => import('./body.js'), m => m.mountBody($('#tab-body')), 'หน้าน้ำหนัก & สัดส่วน');
const remindersLoader = makeLazyFeature(() => import('./reminders.js'), m => m.mountReminders($('#tab-notifications')), 'หน้าการแจ้งเตือน');

let onboardingModule = null;
const onboardingStore = createOnboardingProgressStore({
  getItem: key => { try { return localStorage.getItem(key); } catch { return null; } },
  setItem: (key, value) => { try { localStorage.setItem(key, value); } catch {} }
});

function maybeMountOnboarding(uid, user, profile) {
  if (!shouldShowOnboarding({ uid, metadata: user?.metadata, profile, progressStore: onboardingStore })) return;
  const epoch = getAuthEpoch();
  if (onboardingModule) {
    if (isAuthEpochCurrent(epoch, uid) && !isPreviewMode()) {
      onboardingModule.mountOnboarding(user, profile);
    }
    return;
  }
  void import('./onboarding.js')
    .then(m => {
      onboardingModule = m;
      if (isAuthEpochCurrent(epoch, uid) && !isPreviewMode()) m.mountOnboarding(state.user, state.profile);
    })
    .catch(err => reportRuntimeError(err, { category: 'chunk', source: 'onboarding-load' }));
}

let bellRefreshTimer = 0;
function scheduleBellSync() {
  if (remindersLoader.get()) {
    updateBell();
    void remindersLoader.get().runForegroundReminderCheck?.();
    return;
  }
  const hasPotentialReminders = Boolean(
    (state.petCare && state.petCare.length) ||
    (state.replacements && state.replacements.length) ||
    (getPeriodRemindDays() >= 0 && state.period && state.period.length)
  );
  if (!hasPotentialReminders || bellRefreshTimer) return;
  const epoch = getAuthEpoch();
  const uid = state.uid;
  bellRefreshTimer = window.setTimeout(() => {
    bellRefreshTimer = 0;
    void remindersLoader.ensure().then(() => {
      if (isAuthEpochCurrent(epoch, uid)) {
        updateBell();
        void remindersLoader.get()?.runForegroundReminderCheck?.();
      }
    });
  }, 600);
}

function checkPeriodReminderIfNeeded() {
  const loadedPeriod = periodLoader.get();
  if (loadedPeriod) {
    loadedPeriod.checkReminder?.();
    return;
  }
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (uid && getPeriodRemindDays() >= 0 && (state.period || []).length) {
    void periodLoader.ensure().then(m => {
      if (isAuthEpochCurrent(epoch, uid)) m?.checkReminder?.();
    });
  }
}

let chatFeature = null;
let chatMountPromise = null;
function ensureChatWidgetMounted(openAfterLoad = false) {
  if (!chatMountPromise) {
    const fab = $('#ai-chat-fab');
    if (fab) fab.disabled = true;
    chatMountPromise = import('./chatWidget.js')
      .then(module => {
        if (fab) fab.disabled = false;
        chatFeature = module;
        module.mountChatWidget(goTo);
        if (openAfterLoad) module.openChatWidget();
        return module;
      })
      .catch(error => {
        chatMountPromise = null;
        reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
        console.error('Could not load AI chat widget:', error);
        toast('เปิดผู้ช่วยแชทไม่สำเร็จ: ' + (error?.message || 'โหลดโมดูลไม่ได้'), 'err');
        return null;
      })
      .finally(() => {
        if (fab) fab.disabled = false;
      });
  } else if (openAfterLoad && chatFeature) {
    chatFeature.toggleChatWidget();
  }
  return chatMountPromise;
}

function syncChatFabVisibility() {
  const fab = $('#ai-chat-fab');
  if (!fab) return;
  const visible = isChatEntryVisible(readNavigationPreferences(state.uid));
  fab.classList.toggle('hidden', !visible);
  if (visible) fab.removeAttribute('aria-hidden');
  else fab.setAttribute('aria-hidden', 'true');
}

function mountChatFab() {
  const fab = $('#ai-chat-fab');
  if (fab) {
    if (!fab.dataset.bound) {
      fab.dataset.bound = '1';
      fab.addEventListener('click', () => {
        if (chatFeature) chatFeature.toggleChatWidget();
        else void ensureChatWidgetMounted(true);
      });
    }
    syncChatFabVisibility();
    return;
  }
  const host = $('#app-shell') || document.body;
  const wrap = document.createElement('div');
  wrap.className = 'no-print';
  wrap.innerHTML = `
    <button id="ai-chat-fab" type="button" class="icon-btn ai-chat-header-btn" data-lazy-managed="1" aria-label="เปิดผู้ช่วย AI Track Me" aria-expanded="false" aria-controls="ai-chat-drawer" title="ผู้ช่วย AI">
      ${iconSvg('chat', { size: 18 })}
    </button>`;
  host.appendChild(wrap);
  const createdFab = $('#ai-chat-fab');
  if (createdFab) {
    createdFab.dataset.bound = '1';
    createdFab.addEventListener('click', () => {
      if (chatFeature) chatFeature.toggleChatWidget();
      else void ensureChatWidgetMounted(true);
    });
  }
  syncChatFabVisibility();
}

function updateStickyOffsets() {
  const header = $('.app-header');
  const desktopNav = $('#desktop-nav');
  const bottomNav = $('#bottom-nav');
  const headerHeight = header?.getBoundingClientRect().height || 0;
  const safeArea = Number.parseFloat(header ? getComputedStyle(header).paddingTop : '0') || 0;
  const navRect = desktopNav?.getBoundingClientRect();
  const isVerticalRail = !!(desktopNav && getComputedStyle(desktopNav).position === 'fixed' && navRect && navRect.height > 120);
  const bottomClearance = measureBottomNavClearance({ bottomNav, header });
  document.documentElement.style.setProperty('--header-h', `${Math.max(0, headerHeight - safeArea)}px`);
  document.documentElement.style.setProperty('--nav-bar-h', `${isVerticalRail ? 0 : (navRect?.height || 0)}px`);
  document.documentElement.style.setProperty('--bottom-clearance', `${bottomClearance}px`);
}

const stickyOffsetObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateStickyOffsets);
const stickyHeader = $('.app-header');
const stickyDesktopNav = $('#desktop-nav');
const stickyBottomNav = $('#bottom-nav');
if (stickyHeader) stickyOffsetObserver?.observe(stickyHeader);
if (stickyDesktopNav) stickyOffsetObserver?.observe(stickyDesktopNav);
if (stickyBottomNav) stickyOffsetObserver?.observe(stickyBottomNav);
window.addEventListener('resize', updateStickyOffsets, { passive: true });
window.visualViewport?.addEventListener('resize', updateStickyOffsets, { passive: true });
updateStickyOffsets();

mountInputToolbar();

let focusClearanceTimer = 0;
document.addEventListener('focusin', event => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (isFormToolbarTarget(target)) return;
  clearTimeout(focusClearanceTimer);
  requestAnimationFrame(() => {
    ensureFocusedElementAboveBottomNav(target);
  });
  focusClearanceTimer = window.setTimeout(() => {
    updateStickyOffsets();
    if (document.activeElement === target) ensureFocusedElementAboveBottomNav(target);
  }, 220);
});

let historySeeded = false;
function syncTabBrowserHistory(name, fromPopState = false) {
  if (fromPopState || typeof window === 'undefined' || !window.history?.pushState) return;
  try {
    const currentStateTab = window.history.state?.trackmeTab;
    if (!historySeeded) {
      window.history.replaceState({ ...(window.history.state || {}), trackmeTab: name }, '');
      historySeeded = true;
      return;
    }
    if (hasOverlayHistoryState()) {
      window.history.replaceState({ trackmeTab: name }, '');
      return;
    }
    if (currentStateTab !== name) {
      window.history.pushState({ trackmeTab: name }, '');
    }
  } catch {
    // Ignore history API restrictions in sandboxed environments
  }
}

export function showTab(name, { preserveDate = false, fromPopState = false } = {}) {
  if (!TABS.includes(name)) name = 'home';
  if (!fromPopState) closeOverlaysForNavigation();
  const visibleTab = name === 'weekly' ? 'overview' : name;
  TABS.forEach(t => { const panel = $('#tab-' + t); if (panel) panel.classList.toggle('hidden', t !== visibleTab); });
  window.dispatchEvent(new CustomEvent('trackme:tab-change', { detail: { tab: name } }));
  const group = groupOf(name);
  lastSub[group] = name === 'weekly' || name === 'report' ? 'overview' : name;
  const activeSub = lastSub[group];
  if (!document.querySelector(`#desktop-nav-list [data-tab="${activeSub}"]`) && (group === 'health' || group === 'care')) {
    renderDesktopNav(name);
  } else {
    syncNavActiveState(name);
  }
  const btnBell = $('#btn-bell');
  const btnSettings = $('#btn-settings');
  const isNotif = name === 'notifications';
  const isSettings = name === 'settings';
  btnBell?.classList.toggle('is-active', isNotif);
  if (btnBell) {
    if (isNotif) btnBell.setAttribute('aria-current', 'page');
    else btnBell.removeAttribute('aria-current');
  }
  btnSettings?.classList.toggle('is-active', isSettings);
  if (btnSettings) {
    if (isSettings) btnSettings.setAttribute('aria-current', 'page');
    else btnSettings.removeAttribute('aria-current');
  }
  document.documentElement.dataset.page = name;
  syncTabBrowserHistory(name, fromPopState);
  renderBottomNav(name);
  renderSubnav(group, lastSub[group]);
  let pending = Promise.resolve();
  if (!preserveDate && name === 'home') resetHomePlannerToToday();
  if (name === 'home') { renderHomeShortcuts(); renderHome(); }
  if (name === 'food') pending = foodLoader.ensure().then(m => { if (!preserveDate) m?.resetFoodToToday?.(); });
  if (name === 'overview' || name === 'weekly') {
    pending = overviewLoader.ensure().then(async m => {
      if (name === 'weekly') m?.setOverviewScope?.('weekly');
      m?.renderDashboard?.();
      const weekly = await weeklyLoader.ensure();
      if (!preserveDate) weekly?.resetWeeklyToToday?.();
      weekly?.renderWeekly?.();
    });
  }
  if (name === 'period') pending = periodLoader.ensure().then(m => { if (!preserveDate) m?.resetPeriodToToday?.(); else m?.render?.(); });
  if (name === 'symptoms') pending = symptomsLoader.ensure().then(m => { if (!preserveDate) m?.resetSymptomsToToday?.(); else { m?.renderList?.(); m?.renderSkinList?.(); } });
  if (name === 'body') pending = bodyLoader.ensure().then(m => { if (!preserveDate) m?.resetBodyToToday?.(); else m?.render?.(); });
  if (name === 'care') pending = careLoader.ensure().then(m => { if (!preserveDate) m?.resetCareToToday?.(); });
  if (name === 'remind') pending = remindLoader.ensure().then(m => m?.renderRemind?.());
  if (name === 'expense') pending = expenseLoader.ensure().then(m => { if (!preserveDate) m?.resetExpenseToToday?.(); m?.renderExpense?.(); });
  if (name === 'inventory') pending = inventoryLoader.ensure().then(m => m?.renderInventory?.());
  if (name === 'notifications') pending = remindersLoader.ensure().then(m => m?.renderReminders?.());
  if (name === 'settings') pending = settingsLoader.ensure().then(m => m?.refreshAccount?.());
  if (name === 'report') pending = reportLoader.ensure().then(m => { if (!preserveDate) m?.resetReportToToday?.(); });
  if (name === 'workout') pending = workoutLoader.ensure().then(m => { if (!preserveDate) m?.resetToToday?.(); });
  try { sessionStorage.setItem('active_tab', name); } catch (e) {}
  void pending.finally(() => {
    requestAnimationFrame(() => updateScrollFab({ reveal: false }));
  });
  return pending;
}

// เปิดกลุ่มเมนูจากแถบนำทางหลัก (จำหน้าย่อยล่าสุดของกลุ่ม)
function goToGroup(group) {
  const target = GROUPS[group] ? (lastSub[group] || GROUPS[group][0]) : group;
  goTo(target);
}

// เปิดหน้าแท็บเจาะจงแล้วเลื่อนไปที่ฟอร์มบันทึก (ไม่เขียนทับด้วย lastSub ของกลุ่ม)
async function goTo(name, focusId) {
  await showTab(name);
  if (focusId) {
    window.dispatchEvent(new CustomEvent('trackme:focus', { detail: { tab: name, focusId } }));
  }
  if (name === 'care' && focusId && focusId.startsWith('lb-')) {
    await careLoader.get()?.ensureLabMounted?.();
    window.dispatchEvent(new CustomEvent('trackme:focus', { detail: { tab: name, focusId } }));
  }
  if (!focusId) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  requestAnimationFrame(() => {
    const field = document.getElementById(focusId);
    const card = field?.closest('.card');
    if (!card) { window.scrollTo({ top: 0 }); return; }
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card.classList.remove('card-flash'); void card.offsetWidth; card.classList.add('card-flash');
    if (matchMedia('(hover: hover)').matches) field.focus({ preventScroll: true });
  });
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-page-go]');
  if (button && TABS.includes(button.dataset.pageGo)) void goTo(button.dataset.pageGo, button.dataset.focus || null);
});

function updateBell() {
  const mod = remindersLoader.get();
  if (!mod) return;
  const n = mod.collectReminders().length;
  const badge = $('#bell-badge');
  const btnBell = $('#btn-bell');
  if (badge) {
    badge.textContent = n > 9 ? '9+' : String(n);
    badge.classList.toggle('is-multi', n > 9);
    badge.classList.toggle('hidden', !n);
  }
  btnBell?.setAttribute('aria-label', n > 0 ? `แจ้งเตือน (${n} รายการ)` : 'แจ้งเตือน');
}

let quickTrigger = null;
let releaseQuickTrap = () => {};
let quickOverlayId = '';
let quickHideTimer = 0;
let quickExpensePresets = [];
let quickFoodPresets = [];
function renderQuickFrequentSection() {
  const box = $('#quick-frequent');
  if (!box) return;
  quickExpensePresets = getFrequentExpenses(state.expenses || [], 4);
  quickFoodPresets = getFrequentFoods({
    todayFood: state.todayFood || [],
    customFoods: state.customFoods || []
  }, 4);

  const sections = [];
  if (quickExpensePresets.length) {
    sections.push(`
      <div class="space-y-1.5">
        <p class="text-[11px] font-semibold text-slate-500">ใช้บ่อย · รายรับ-รายจ่าย</p>
        <div class="tm-quick-freq-strip">
          ${quickExpensePresets.map((item, idx) => `
            <button type="button" data-quick-expense="${idx}" class="tm-quick-freq-chip tabular-nums">
              <span class="truncate max-w-[8.5rem]">${esc(item.label)}</span>
              <b class="${item.type === 'income' ? 'text-green-800' : 'text-brand-dark'} shrink-0">${item.type === 'income' ? '+' : '-'}${Number(item.amount || 0).toLocaleString('th-TH')}฿</b>
            </button>`).join('')}
        </div>
      </div>`);
  }
  if (quickFoodPresets.length) {
    sections.push(`
      <div class="space-y-1.5">
        <p class="text-[11px] font-semibold text-slate-500">ใช้บ่อย · อาหาร</p>
        <div class="tm-quick-freq-strip">
          ${quickFoodPresets.map((item, idx) => `
            <button type="button" data-quick-food="${idx}" class="tm-quick-freq-chip tabular-nums">
              <span class="truncate max-w-[8.5rem]">${esc(item.name)}</span>
              <b class="text-brand-dark shrink-0">${Math.round(item.calories || 0)} kcal</b>
            </button>`).join('')}
        </div>
      </div>`);
  }

  box.classList.toggle('hidden', sections.length === 0);
  box.innerHTML = sections.join('');
}

function openQuick(event, triggerEl = null) {
  const sheet = $('#quick-sheet');
  const panel = $('#quick-sheet .sheet-panel') || sheet;
  if (!sheet) return;
  if (quickHideTimer) { window.clearTimeout(quickHideTimer); quickHideTimer = 0; }
  const preferences = readNavigationPreferences(state.uid);
  const candidate = triggerEl
    || (event?.target instanceof Element ? event.target.closest('#btn-quick-add') : null)
    || event?.currentTarget;
  quickTrigger = candidate instanceof HTMLElement && candidate.matches('button, [tabindex], a[href]')
    ? candidate
    : (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : $('#btn-quick-add'));
  renderQuickFrequentSection();
  const quickItems = getQuickAddItems(preferences);
  $('#quick-grid').innerHTML = quickItems.length
    ? quickItems.map(c => `<button type="button" data-quick="${esc(c.tab)}" data-focus="${esc(c.focus || '')}" class="cat-tile">${iconBubble(c.icon || c.key, { size: 22 })}<span>${esc(c.compactLabel || c.label)}</span></button>`).join('')
    : '<p class="col-span-3 text-xs text-slate-500 py-3 text-center">หมวดบันทึกด่วนทั้งหมดปักหมุดไว้ที่แถบด้านล่างหรือถูกซ่อนอยู่</p>';
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => sheet.classList.add('is-open'));
  $('#btn-quick-add')?.setAttribute('aria-expanded', 'true');
  if (!quickOverlayId) {
    quickOverlayId = pushOverlay({
      id: 'quick-sheet',
      close: opts => closeQuick(opts)
    });
  }
  releaseQuickTrap();
  releaseQuickTrap = trapFocus(panel, { autoFocus: false });
  ($('#quick-frequent button') || $('#quick-grid button'))?.focus({ preventScroll: true });
}
function closeQuick(opts = {}) {
  const sheet = $('#quick-sheet');
  const isPlainOpts = Boolean(opts && typeof opts === 'object' && !('preventDefault' in opts) && !('target' in opts));
  const fromPopState = isPlainOpts ? Boolean(opts.fromPopState) : false;
  const skipHistoryBack = isPlainOpts ? Boolean(opts.skipHistoryBack) : false;
  if (quickOverlayId) {
    const id = quickOverlayId;
    quickOverlayId = '';
    removeOverlay(id, { fromPopState, skipHistoryBack });
  }
  releaseQuickTrap();
  releaseQuickTrap = () => {};
  if (!sheet) return;
  sheet.classList.remove('is-open');
  $('#btn-quick-add')?.setAttribute('aria-expanded', 'false');
  if (quickHideTimer) window.clearTimeout(quickHideTimer);
  quickHideTimer = window.setTimeout(() => { sheet.classList.add('hidden'); quickHideTimer = 0; }, 200);
  if (!skipHistoryBack && quickTrigger?.isConnected) quickTrigger.focus({ preventScroll: true });
  quickTrigger = null;
}

let moreTrigger = null;
let releaseMoreTrap = () => {};
let moreOverlayId = '';
let moreHideTimer = 0;
function openMoreMenu(event, triggerEl = null) {
  const sheet = $('#more-sheet');
  const grid = $('#more-sheet-grid');
  if (!sheet || !grid) return;
  if (moreHideTimer) { window.clearTimeout(moreHideTimer); moreHideTimer = 0; }
  const panel = $('#more-sheet .sheet-panel') || sheet;
  const candidate = triggerEl
    || (event?.target instanceof Element ? event.target.closest('[data-more-open]') : null)
    || event?.currentTarget;
  moreTrigger = candidate instanceof HTMLElement && candidate.matches('button, [tabindex], a[href]')
    ? candidate
    : (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  const preferences = readNavigationPreferences(state.uid);
  const activeTab = document.documentElement.dataset.page || 'home';
  const items = getMoreMenuItems(preferences);
  grid.innerHTML = items.map(item => `
    <button type="button" data-more-tab="${esc(item.tab)}" class="cat-tile${item.tab === activeTab ? ' is-active' : ''}" ${item.tab === activeTab ? 'aria-current="page"' : ''}>
      ${iconBubble(item.icon || item.tab, { size: 22 })}
      <span>${esc(item.compactLabel || item.label)}</span>
    </button>`).join('');
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => sheet.classList.add('is-open'));
  document.querySelector('[data-more-open]')?.setAttribute('aria-expanded', 'true');
  if (!moreOverlayId) {
    moreOverlayId = pushOverlay({
      id: 'more-sheet',
      close: opts => closeMoreMenu(opts)
    });
  }
  releaseMoreTrap();
  releaseMoreTrap = trapFocus(panel, { autoFocus: false });
  grid.querySelector('button')?.focus({ preventScroll: true });
}
function closeMoreMenu(opts = {}) {
  const sheet = $('#more-sheet');
  const isPlainOpts = Boolean(opts && typeof opts === 'object' && !('preventDefault' in opts) && !('target' in opts));
  const fromPopState = isPlainOpts ? Boolean(opts.fromPopState) : false;
  const skipHistoryBack = isPlainOpts ? Boolean(opts.skipHistoryBack) : false;
  if (moreOverlayId) {
    const id = moreOverlayId;
    moreOverlayId = '';
    removeOverlay(id, { fromPopState, skipHistoryBack });
  }
  releaseMoreTrap();
  releaseMoreTrap = () => {};
  if (!sheet) return;
  sheet.classList.remove('is-open');
  document.querySelector('[data-more-open]')?.setAttribute('aria-expanded', 'false');
  if (moreHideTimer) window.clearTimeout(moreHideTimer);
  moreHideTimer = window.setTimeout(() => { sheet.classList.add('hidden'); moreHideTimer = 0; }, 200);
  if (!skipHistoryBack && moreTrigger?.isConnected) moreTrigger.focus({ preventScroll: true });
  moreTrigger = null;
}

let scrollHideTimer = 0;
let lastScrollY = 0;
function hideScrollFab() {
  const wrap = $('#scroll-fabs');
  const btn = $('#fab-scroll');
  $('#bottom-nav')?.classList.remove('has-scroll-up');
  if (!wrap || !btn) return;
  wrap.classList.add('is-hidden');
  wrap.setAttribute('aria-hidden', 'true');
  btn.tabIndex = -1;
}
function scheduleScrollFabHide() {
  clearTimeout(scrollHideTimer);
  scrollHideTimer = window.setTimeout(() => {
    const btn = $('#fab-scroll');
    if (btn && btn.matches(':hover, :focus-visible')) {
      scheduleScrollFabHide();
      return;
    }
    hideScrollFab();
  }, 1800);
}
function updateScrollFab({ reveal = false } = {}) {
  const wrap = $('#scroll-fabs');
  const btn = $('#fab-scroll');
  if (!wrap || !btn) return;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
  const scrollingDown = y > lastScrollY + 4;
  const scrollingUp = y < lastScrollY - 2;
  const isMobileViewport = window.innerWidth < 768;
  const nearBottom = maxScroll > 0 && y >= maxScroll - 140;
  lastScrollY = y;

  if (maxScroll <= 140 || (y < 16 && !scrollingDown) || (isMobileViewport && (y <= 260 || (scrollingDown && !nearBottom)))) {
    clearTimeout(scrollHideTimer);
    hideScrollFab();
    return;
  }

  const shouldGoBottom = !isMobileViewport && y <= 180 && (scrollingDown || y < 80);
  const dir = shouldGoBottom ? 'bottom' : 'top';
  btn.dataset.dir = dir;
  const label = dir === 'bottom' ? 'เลื่อนลงล่างสุด' : 'เลื่อนขึ้นบนสุด';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', dir === 'bottom' ? 'ลงล่างสุด' : 'ขึ้นบนสุด');

  if (!reveal && y < 80) {
    clearTimeout(scrollHideTimer);
    hideScrollFab();
    return;
  }

  if (reveal && (!isMobileViewport || scrollingUp || nearBottom)) {
    wrap.classList.remove('is-hidden');
    wrap.setAttribute('aria-hidden', 'false');
    btn.tabIndex = 0;
    scheduleScrollFabHide();
  }
}

let mounted = false;
function mountAll() {
  if (mounted) return;
  mounted = true;
  mountHome(goTo);
  renderHomeShortcuts();
  renderHome();
  mountChatFab();
}

let expenseRecordsLoaded = false;
let migratingLegacyExpenses = false;
let legacyMigrationBlocked = false;
let onboardingCheckedUid = null;
let lastAuthUid = null;

function stableLegacyExpenseId(docId, index) {
  const hash = Array.from(`${docId}_${index}`).reduce(
    (acc, char) => ((acc << 5) - acc + char.charCodeAt(0)) | 0,
    0
  );
  return 'lg' + Math.abs(hash).toString(36).padStart(8, '0');
}

function mergeExpenses() {
  const byId = new Map();
  // ให้ expense_records เป็นแหล่งข้อมูลหลักเสมอ (กันข้อมูลเก่าทับการแก้/ลบใหม่)
  for (const r of state.expenseRecords || []) {
    if (r?.id) byId.set(r.id, r);
  }
  for (const doc of state.legacyExpenseDocs || []) {
    if (doc.migratedAt) continue;
    for (const item of doc.items || []) {
      if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
    }
  }
  state.expenses = [...byId.values()].sort((a, b) =>
    String((b.date || '') + (b.time || '')).localeCompare(String((a.date || '') + (a.time || '')))
  );
}

async function migrateLegacyExpensesIfNeeded(uid) {
  if (isPreviewMode() || migratingLegacyExpenses || legacyMigrationBlocked || !expenseRecordsLoaded || !navigator.onLine) return;
  const legacyDocs = (state.legacyExpenseDocs || []).filter(doc => !doc.migratedAt);
  if (!legacyDocs.length) return;

  const epoch = getAuthEpoch();
  const isCurrent = () => isAuthEpochCurrent(epoch, uid) && !isPreviewMode();
  if (!isCurrent()) return;

  migratingLegacyExpenses = true;
  try {
    const recordRepository = await loadRecordRepository();
    if (!isCurrent()) return;
    const existingRecords = await recordRepository.list(uid, 'expense_records');
    if (!isCurrent()) return;
    const existingIds = new Set(existingRecords.map(doc => doc.id));
    const toWrite = new Map();

    for (const doc of legacyDocs) {
      for (const [itemIndex, item] of (doc.items || []).entries()) {
        const itemId = item?.id && /^[\w-]{1,80}$/.test(item.id)
          ? item.id
          : stableLegacyExpenseId(doc.id, itemIndex);
        if (existingIds.has(itemId) || toWrite.has(itemId)) continue;
        const clean = SANITIZERS.expense_records(item);
        if (clean) toWrite.set(itemId, clean);
      }
    }

    const writes = [...toWrite.entries()].map(([id, data]) => ({ ...data, id, schemaVersion: '1.0' }));
    for (let start = 0; start < writes.length; start += 450) {
      if (!isCurrent()) return;
      await recordRepository.createMany(uid, 'expense_records', writes.slice(start, start + 450));
    }

    for (const doc of legacyDocs) {
      if (!isCurrent()) return;
      await recordRepository.upsert(uid, 'settings', doc.id, {
        migratedAt: new Date(), migratedCount: toWrite.size
      });
    }
  } catch (err) {
    if (isSessionTransitionError(err) || !isCurrent()) return;
    // ถ้าการย้ายหรือทำเครื่องหมายไม่สำเร็จ ให้รอบถัดไปทำซ้ำด้วย ID เดิม
    reportRuntimeError(err, { category: 'firebase', source: 'sync' });
    console.warn('Legacy expense migration deferred:', err?.code || err?.message);
    if (/permission-denied/i.test(String(err?.code || err?.message || ''))) {
      legacyMigrationBlocked = true;
    }
  } finally {
    migratingLegacyExpenses = false;
  }
}

function hydratePreviewState() {
  state.loaded = { period: true, body: true, todayFood: true, expenses: true };
  state.period = getPreviewCollection('period_records');
  state.body = getPreviewCollection('body_records');
  state.customFoods = getPreviewCollection('custom_foods');
  state.petProfiles = getPreviewCollection('pet_profiles');
  state.petCare = getPreviewCollection('pet_care_records');
  state.petFoods = getPreviewCollection('pet_food_records');
  state.trackedProducts = getPreviewCollection('tracked_products');
  state.replacements = getPreviewCollection('replacement_records');
  state.skincareProducts = getPreviewCollection('skincare_products');
  state.ingredientBlacklist = getPreviewCollection('ingredient_blacklist');
  state.symptoms = getPreviewCollection('symptom_records');
  state.skinRecords = getPreviewCollection('skin_records');
  state.workouts = getPreviewCollection('workout_records');
  state.labs = getPreviewCollection('lab_records');
  state.templates = getPreviewCollection('workout_templates');
  state.expenseRecords = getPreviewCollection('expense_records');
  expenseRecordsLoaded = true;
  state.expenseSettings = getPreviewCollection('settings');
  state.profile = unwrapProfileSetting(state.expenseSettings.find(x => x.id === 'profile'));
  state.planner = state.expenseSettings.find(x => x.id === 'planner') || null;
  state.pushSettings = null;
  state.assistantNotes = state.expenseSettings
    .filter(x => x.kind === 'assistant_note' || String(x.id || '').startsWith('note_'))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  state.userFeedback = state.expenseSettings
    .filter(x => x.kind === 'user_feedback' || String(x.id || '').startsWith('feedback_'))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  state.legacyExpenseDocs = [];
  mergeExpenses();
  todayKey = localDateStr();
  state.todayFood = getPreviewFoodByDate(todayKey);

  refreshProfile();
  emit('profile');
  emit('customFoods');
  emit('pushSettings');
  periodLoader.get()?.render?.();
  bodyLoader.get()?.render?.();
  symptomsLoader.get()?.renderList?.();
  symptomsLoader.get()?.renderSkinList?.();
  checkPeriodReminderIfNeeded();
  remindersLoader.get()?.renderReminders?.();
  scheduleBellSync();
  renderHome();
  renderSummary();
  careLoader.get()?.renderCare?.();
  careLoader.get()?.onLabsUpdated?.();
  inventoryLoader.get()?.renderInventory?.();
  workoutLoader.get()?.render?.();
  weeklyLoader.get()?.renderWeekly?.();
  expenseLoader.get()?.renderExpense?.();
  overviewLoader.get()?.renderDashboard?.();
  foodLoader.get()?.watchDay?.();
  window.dispatchEvent(new Event('trackme:notes-change'));
}

async function startData() {
  if (isPreviewMode()) {
    hydratePreviewState();
    return;
  }
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) return;
  const isCurrent = () => isAuthEpochCurrent(epoch, uid) && !isPreviewMode();

  expenseRecordsLoaded = false;
  legacyMigrationBlocked = false;
  state.loaded = { period: false, body: false, todayFood: false, expenses: false };
  let runtime;
  try {
    runtime = await loadFirestoreRuntime();
  } catch (error) {
    if (isCurrent()) {
      reportRuntimeError(error, { category: 'chunk', source: 'feature-load' });
      console.error('Could not load Firestore:', error);
      toast('โหลดข้อมูลไม่สำเร็จ: ' + (error?.message || 'โหลด Firebase ไม่ได้'), 'err');
    }
    return;
  }
  if (!isCurrent()) return;
  firestoreRuntime = runtime;

  const { query, where } = runtime;
  const { userCol } = runtime;
  watch('period_records', userCol(uid, 'period_records'), list => {
    if (!isCurrent()) return;
    state.period = list; state.loaded.period = true; periodLoader.get()?.render?.(); renderSummary(); checkPeriodReminderIfNeeded(); remindersLoader.get()?.renderReminders?.(); scheduleBellSync(); renderHome(); weeklyLoader.get()?.renderWeekly?.(); overviewLoader.get()?.renderDashboard?.();
  });
  watch('body_records', userCol(uid, 'body_records'), list => {
    if (!isCurrent()) return;
    state.body = list; state.loaded.body = true; bodyLoader.get()?.render?.(); remindersLoader.get()?.renderReminders?.(); renderSummary(); refreshProfile(); emit('profile'); renderHome(); weeklyLoader.get()?.renderWeekly?.(); overviewLoader.get()?.renderDashboard?.();
  });
  watch('custom_foods', userCol(uid, 'custom_foods'), list => {
    if (!isCurrent()) return;
    state.customFoods = list; emit('customFoods');
  });
  for (const [key, col] of [['petProfiles', 'pet_profiles'], ['petCare', 'pet_care_records'], ['petFoods', 'pet_food_records']]) {
    watch(`care:${col}`, userCol(uid, col), records => {
      if (!isCurrent()) return;
      state[key] = records;
      careLoader.get()?.renderCare?.();
      scheduleBellSync();
      weeklyLoader.get()?.renderWeekly?.();
      overviewLoader.get()?.renderDashboard?.();
      window.dispatchEvent(new Event('trackme:data-change'));
    });
  }
  for (const [key, col] of [['trackedProducts', 'tracked_products'], ['replacements', 'replacement_records'], ['skincareProducts', 'skincare_products'], ['ingredientBlacklist', 'ingredient_blacklist']]) {
    watch(`inventory:${col}`, userCol(uid, col), rows => {
      if (!isCurrent()) return;
      state[key] = rows;
      inventoryLoader.get()?.renderInventory?.();
      scheduleBellSync();
      weeklyLoader.get()?.renderWeekly?.();
      overviewLoader.get()?.renderDashboard?.();
      window.dispatchEvent(new Event('trackme:data-change'));
    });
  }
  watch('symptom_records', query(userCol(uid, 'symptom_records'), where('date', '>=', addDays(localDateStr(), -399))), list => {
    if (!isCurrent()) return;
    state.symptoms = list; symptomsLoader.get()?.renderList?.(); periodLoader.get()?.render?.(); remindersLoader.get()?.renderReminders?.(); renderHome(); weeklyLoader.get()?.renderWeekly?.(); overviewLoader.get()?.renderDashboard?.();
  });
  watch('skin_records', query(userCol(uid, 'skin_records'), where('date', '>=', addDays(localDateStr(), -399))), list => {
    if (!isCurrent()) return;
    state.skinRecords = list; symptomsLoader.get()?.renderSkinList?.();
  });
  watch('workout_records', query(userCol(uid, 'workout_records'), where('date', '>=', addDays(localDateStr(), -400))), list => {
    if (!isCurrent()) return;
    state.workouts = list; workoutLoader.get()?.render?.(); weeklyLoader.get()?.renderWeekly?.(); renderHome(); renderSummary(); overviewLoader.get()?.renderDashboard?.();
  });
  watch('lab_records', userCol(uid, 'lab_records'), list => {
    if (!isCurrent()) return;
    state.labs = list; careLoader.get()?.onLabsUpdated?.();
  });
  watch('workout_templates', userCol(uid, 'workout_templates'), list => {
    if (!isCurrent()) return;
    state.templates = list; workoutLoader.get()?.render?.();
  });
  watch('expense_records', userCol(uid, 'expense_records'), list => {
    if (!isCurrent()) return;
    state.expenseRecords = list;
    state.loaded.expenses = true;
    expenseRecordsLoaded = true;
    mergeExpenses();
    expenseLoader.get()?.renderExpense?.();
    renderHome();
    weeklyLoader.get()?.renderWeekly?.();
    renderSummary();
    overviewLoader.get()?.renderDashboard?.();
    migrateLegacyExpensesIfNeeded(uid);
  });
  watch('settings', userCol(uid, 'settings'), list => {
    if (!isCurrent()) return;
    state.expenseSettings = list;
    state.profile = unwrapProfileSetting(list.find(x => x.id === 'profile'));
    state.planner = list.find(x => x.id === 'planner') || null;
    state.pushSettings = list.find(x => x.id === 'push') || null;
    applyCloudNavigationPreferences(uid, list.find(x => x.id === 'navigation') || null);
    applyCloudHomeWidgetConfig(uid, list.find(x => x.id === 'home_widgets') || null);
    state.assistantNotes = list
      .filter(x => x.kind === 'assistant_note' || String(x.id || '').startsWith('note_'))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    state.userFeedback = list
      .filter(x => x.kind === 'user_feedback' || String(x.id || '').startsWith('feedback_'))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    if (isCurrent() && onboardingCheckedUid !== uid) {
      onboardingCheckedUid = uid;
      maybeMountOnboarding(uid, state.user, state.profile);
    }
    state.legacyExpenseDocs = list.filter(x => x.kind === 'expense_month' && Array.isArray(x.items));
    mergeExpenses();
    refreshProfile();
    emit('profile');
    emit('pushSettings');
    expenseLoader.get()?.renderExpense?.();
    renderHome();
    weeklyLoader.get()?.renderWeekly?.();
    renderSummary();
    overviewLoader.get()?.renderDashboard?.();
    window.dispatchEvent(new Event('trackme:push-change'));
    window.dispatchEvent(new Event('trackme:notes-change'));
    migrateLegacyExpensesIfNeeded(uid);
  });
  watchToday();
  foodLoader.get()?.watchDay?.();
}

// อาหารของ "วันนี้" สำหรับหน้า Home (อ่านอย่างเดียว แยกจากวันที่ที่เลือกในหน้าอาหาร)
let todayKey = null;
function watchToday() {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) return;
  todayKey = localDateStr();
  state.loaded = { ...(state.loaded || {}), todayFood: false };
  if (isPreviewMode()) {
    state.todayFood = getPreviewFoodByDate(todayKey);
    state.loaded.todayFood = true;
    renderHome();
    renderSummary();
    return;
  }
  const runtime = firestoreRuntime;
  if (!runtime) return;
  watch('food-today', runtime.query(runtime.userCol(uid, 'food_records'), runtime.where('date', '==', todayKey)), list => {
    if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) return;
    state.todayFood = list;
    state.loaded.todayFood = true;
    renderHome();
    renderSummary();
    weeklyLoader.get()?.renderWeekly?.();
    overviewLoader.get()?.renderDashboard?.();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !state.uid) return;
  if (todayKey !== localDateStr()) {
    watchToday();
    renderHome();
    renderSummary();
  }
  void remindersLoader.get()?.runForegroundReminderCheck?.();
});
window.setInterval(() => {
  if (document.hidden || !state.uid) return;
  if (todayKey && todayKey !== localDateStr()) {
    watchToday();
    renderHome();
    renderSummary();
  }
  void remindersLoader.get()?.runForegroundReminderCheck?.();
}, 60_000);

on('auth', user => {
  stopAll();
  clearTimeout(bellRefreshTimer);
  bellRefreshTimer = 0;
  expenseRecordsLoaded = false;
  migratingLegacyExpenses = false;
  legacyMigrationBlocked = false;
  todayKey = null;
  onboardingCheckedUid = null;
  quickExpensePresets = [];
  quickFoodPresets = [];
  if ($('#quick-sheet') && !$('#quick-sheet').classList.contains('hidden')) {
    closeQuick();
  }
  const nextUid = user?.uid || state.uid || null;
  if (lastAuthUid !== nextUid) {
    Object.keys(lastSub).forEach(k => delete lastSub[k]);
    if (!nextUid || lastAuthUid !== null) {
      try { sessionStorage.removeItem('active_tab'); } catch {}
    }
  }
  lastAuthUid = nextUid;
  quarantineLegacyGlobalKeys();
  onboardingModule?.unmountOnboarding?.();
  overviewLoader.get()?.resetDashboardState?.();
  resetHomePlannerState();
  resetCoreState();
  runAccountResetHooks({ user, uid: state.uid, isPreview: isPreviewMode(), epoch: getAuthEpoch() });
  settingsLoader.get()?.refreshAccount?.();
  $('#preview-banner')?.classList.toggle('hidden', !isPreviewMode());
  window.dispatchEvent(new Event('trackme:auth-change'));
  if (user) {
    mountAll();
    updateStickyOffsets();
    settingsLoader.get()?.refreshAccount?.();
    renderSummary();
    startData();
    let start = null;
    if (!isPreviewMode()) {
      try { start = sessionStorage.getItem('active_tab'); } catch (e) {}
    }
    const navigationPreferences = readNavigationPreferences(state.uid);
    void showTab(navigationPreferences.customized ? navigationPreferences.landingPage : (start || 'home'));
    if (!isPreviewMode() && new URLSearchParams(window.location.search).has('shared-slip')) {
      void expenseLoader.ensure().then(m => m?.handleSharedSlipLaunch?.(showTab));
    }
  }
  renderSyncStatus();
});

const onNavClick = e => {
  const quickBtn = e.target.closest('#btn-quick-add');
  if (quickBtn) { openQuick(e, quickBtn); return; }
  const moreBtn = e.target.closest('[data-more-open]');
  if (moreBtn) { openMoreMenu(e, moreBtn); return; }
  const b = e.target.closest('[data-nav]');
  if (!b) return;
  if (b.dataset.tab) void goTo(b.dataset.tab);
  else goToGroup(b.dataset.nav);
};
$('#desktop-nav')?.addEventListener('click', onNavClick);
$('#bottom-nav')?.addEventListener('click', onNavClick);
$('#desktop-nav')?.addEventListener('toggle', e => {
  const groupEl = e.target.closest('.desktop-nav-group[data-nav-group]');
  if (!groupEl) return;
  if (groupEl.open) collapsedDesktopGroups.delete(groupEl.dataset.navGroup);
  else collapsedDesktopGroups.add(groupEl.dataset.navGroup);
}, true);
$('#subnav').addEventListener('click', e => { const b = e.target.closest('[data-sub]'); if (b) goTo(b.dataset.sub); });
window.addEventListener('popstate', e => {
  if (handleOverlayPopState(e)) return;
  const nextTab = e.state?.trackmeTab;
  if (nextTab && TABS.includes(nextTab)) {
    void showTab(nextTab, { preserveDate: true, fromPopState: true });
  }
});
window.addEventListener('trackme:goto', e => { if (e.detail?.tab) goTo(e.detail.tab, e.detail?.focus || null); });
$('#btn-logo').addEventListener('click', () => goTo('home'));
$('#btn-bell').addEventListener('click', () => goTo('notifications'));
$('#btn-settings').addEventListener('click', () => goTo('settings'));
$('#btn-exit-preview')?.addEventListener('click', exitPreviewMode);
$('#btn-copy-summary').addEventListener('click', copySummary);
$('#fab-scroll')?.addEventListener('click', () => {
  const btn = $('#fab-scroll');
  const targetTop = btn?.dataset.dir === 'bottom'
    ? Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)
    : 0;
  window.scrollTo({ top: targetTop, behavior: 'smooth' });
});
$('#fab-scroll')?.addEventListener('mouseleave', () => {
  if (!$('#scroll-fabs')?.classList.contains('is-hidden')) scheduleScrollFabHide();
});
window.addEventListener('scroll', () => updateScrollFab({ reveal: true }), { passive: true });
window.addEventListener('resize', () => updateScrollFab({ reveal: false }), { passive: true });
$('#quick-close').addEventListener('click', () => closeQuick());
$('#more-sheet-close')?.addEventListener('click', () => closeMoreMenu());
$('#more-sheet')?.addEventListener('click', e => {
  if (e.target.id === 'more-sheet') return closeMoreMenu();
  const b = e.target.closest('[data-more-tab]');
  if (b) { closeMoreMenu({ skipHistoryBack: true }); void goTo(b.dataset.moreTab); }
});
$('#quick-sheet').addEventListener('click', async e => {
  if (e.target.id === 'quick-sheet') return closeQuick();
  const quickExpenseBtn = e.target.closest('[data-quick-expense]');
  if (quickExpenseBtn) {
    const preset = quickExpensePresets[Number(quickExpenseBtn.dataset.quickExpense)];
    closeQuick({ skipHistoryBack: true });
    await goTo('expense', 'ex-amount');
    if (preset) expenseLoader.get()?.prefillExpenseForm?.(preset);
    return;
  }
  const quickFoodBtn = e.target.closest('[data-quick-food]');
  if (quickFoodBtn) {
    const preset = quickFoodPresets[Number(quickFoodBtn.dataset.quickFood)];
    closeQuick({ skipHistoryBack: true });
    await goTo('food', 'f-qty');
    if (preset) foodLoader.get()?.prefillFoodPreset?.(preset);
    return;
  }
  const b = e.target.closest('[data-quick]');
  if (b) { closeQuick({ skipHistoryBack: true }); goTo(b.dataset.quick, b.dataset.focus || null); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.modal-backdrop, .tm-modal-backdrop')) return;
  const moreSheet = $('#more-sheet');
  if (moreSheet && !moreSheet.classList.contains('hidden')) {
    e.preventDefault();
    closeMoreMenu();
    return;
  }
  const sheet = $('#quick-sheet');
  if (!sheet || sheet.classList.contains('hidden')) return;
  e.preventDefault();
  closeQuick();
});
window.addEventListener('trackme:show-symptoms', async e => {
  await showTab('symptoms', { preserveDate: true });
  if (e.detail?.date) symptomsLoader.get()?.setDateOnly?.(e.detail.date, e.detail?.targetTab || null);
});
window.addEventListener('trackme:data-change', () => { remindLoader.get()?.renderRemind?.(); remindersLoader.get()?.renderReminders?.(); scheduleBellSync(); renderHome(); renderHomeShortcuts(); renderSummary(); });
window.addEventListener('trackme:auth-change', () => {
  const page = document.documentElement.dataset.page || 'home';
  renderDesktopNav(page);
  renderBottomNav(page);
  syncChatFabVisibility();
});
window.addEventListener('trackme:navigation-change', () => {
  const page = document.documentElement.dataset.page || 'home';
  renderHomeShortcuts();
  renderHome();
  renderDesktopNav(page);
  renderBottomNav(page);
  renderSubnav(groupOf(page), lastSub[groupOf(page)] || page);
  syncChatFabVisibility();
});
window.addEventListener('trackme:home-widgets-change', () => {
  renderHome();
});
window.addEventListener('trackme:reminders', updateBell);
window.addEventListener('trackme:push-change', () => renderHome());
navigator.serviceWorker?.addEventListener('message', e => {
  if (e.data?.type === 'TRACKME_OPEN_TAB') void showTab(e.data.tab);
});
function hydrateStaticIcons() {
  document.querySelectorAll('[data-ph-icon]').forEach(el => {
    const name = el.dataset.phIcon;
    const size = Number(el.dataset.phSize) || 18;
    const className = el.dataset.phClass || '';
    if (name) el.innerHTML = iconSvg(name, { size, className });
  });
}

hydrateStaticIcons();
bindGlobalTablistKeyboard(document);
renderDesktopNav();
renderBottomNav();
syncChatFabVisibility();
initAuth();
