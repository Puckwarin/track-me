import { CATEGORIES, GROUPS, SUBTABS, groupOf } from './categories.js';

const DEFAULT_FAVORITES = ['food', 'workout', 'period'];
export const MAX_BOTTOM_NAV_TABS = 4;
export const DEFAULT_BOTTOM_NAV_TABS = ['home', 'food', 'expense', 'workout'];
export const DEFAULT_MORE_MENU_ORDER = [
  'overview',
  'weekly',
  'report',
  'food',
  'workout',
  'period',
  'symptoms',
  'body',
  'expense',
  'care',
  'remind',
  'inventory',
  'notifications',
  'settings'
];
const PROTECTED_TABS = new Set(['home', 'settings', 'notifications']);
const ALL_TABS = [...new Set([...Object.values(GROUPS).flat(), 'weekly', 'report'])];
const MORE_ALLOWED_TABS = ALL_TABS.filter(tab => tab !== 'home');
const STORAGE_PREFIX = 'trackme-navigation-v1:';

function tabMetadata(tab) {
  if (tab === 'home') return { label: 'หน้าหลัก', compactLabel: 'หน้าหลัก', emoji: '⌂', icon: 'home' };
  const item = SUBTABS[tab];
  if (item) return item;
  const category = CATEGORIES.find(candidate => candidate.tab === tab);
  return category ? { label: category.label, emoji: category.emoji, icon: category.icon } : {};
}

function uniqueAllowedTabs(values, allowed = ALL_TABS) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter(value => typeof value === 'string' && allowed.includes(value)))];
}

function normalizeMoreMenuOrder(rawOrder) {
  const canonical = [
    ...DEFAULT_MORE_MENU_ORDER.filter(tab => MORE_ALLOWED_TABS.includes(tab)),
    ...MORE_ALLOWED_TABS.filter(tab => !DEFAULT_MORE_MENU_ORDER.includes(tab))
  ];
  const requested = uniqueAllowedTabs(rawOrder, MORE_ALLOWED_TABS);
  return [...requested, ...canonical.filter(tab => !requested.includes(tab))];
}

function normalizeBottomNavTabs(rawTabs, hasExplicitField = false) {
  const cleaned = uniqueAllowedTabs(rawTabs, ALL_TABS).slice(0, MAX_BOTTOM_NAV_TABS);
  if (cleaned.length > 0) return cleaned;
  return hasExplicitField ? [] : [...DEFAULT_BOTTOM_NAV_TABS];
}

function resolveHiddenList(saved) {
  const hideable = ALL_TABS.filter(tab => !PROTECTED_TABS.has(tab));
  if (Array.isArray(saved?.hiddenModules)) {
    return uniqueAllowedTabs(saved.hiddenModules, hideable);
  }
  return uniqueAllowedTabs(saved?.hiddenTabs, hideable);
}

export function defaultNavigationPreferences() {
  return {
    favorites: [...DEFAULT_FAVORITES],
    landingPage: 'home',
    hiddenTabs: [],
    hiddenModules: [],
    bottomNavTabs: [...DEFAULT_BOTTOM_NAV_TABS],
    moreMenuOrder: normalizeMoreMenuOrder([]),
    showChatEntry: true,
    subnavOrder: Object.fromEntries(Object.entries(GROUPS).map(([group, tabs]) => [group, [...tabs]]))
  };
}

export function readNavigationPreferences(uid) {
  const defaults = defaultNavigationPreferences();
  if (!uid || typeof localStorage === 'undefined') return { ...defaults, customized: false };

  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + uid);
    if (!raw) return { ...defaults, customized: false };
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return { ...defaults, customized: false };

    const favorites = uniqueAllowedTabs(saved.favorites, MORE_ALLOWED_TABS);
    const hiddenModules = resolveHiddenList(saved);
    const hiddenTabs = [...hiddenModules];
    const hasBottomField = Array.isArray(saved.bottomNavTabs);
    const bottomNavTabs = normalizeBottomNavTabs(saved.bottomNavTabs, hasBottomField);
    const moreMenuOrder = normalizeMoreMenuOrder(saved.moreMenuOrder);
    const showChatEntry = typeof saved.showChatEntry === 'boolean' ? saved.showChatEntry : true;
    const subnavOrder = Object.fromEntries(Object.entries(GROUPS).map(([group, tabs]) => {
      const requested = uniqueAllowedTabs(saved.subnavOrder?.[group], tabs);
      return [group, [...requested, ...tabs.filter(tab => !requested.includes(tab))]];
    }));
    const landingPage = ALL_TABS.includes(saved.landingPage) && !hiddenModules.includes(saved.landingPage)
      ? saved.landingPage
      : 'home';
    return {
      favorites,
      hiddenTabs,
      hiddenModules,
      bottomNavTabs,
      moreMenuOrder,
      showChatEntry,
      subnavOrder,
      landingPage,
      customized: true
    };
  } catch {
    return { ...defaults, customized: false };
  }
}

export function saveNavigationPreferences(uid, preferences) {
  if (!uid || typeof localStorage === 'undefined') return false;
  const hideable = ALL_TABS.filter(tab => !PROTECTED_TABS.has(tab));
  const rawHidden = Array.isArray(preferences?.hiddenModules)
    ? preferences.hiddenModules
    : preferences?.hiddenTabs;
  const hiddenModules = uniqueAllowedTabs(rawHidden, hideable);
  const bottomNavTabs = normalizeBottomNavTabs(
    preferences?.bottomNavTabs,
    Array.isArray(preferences?.bottomNavTabs)
  );
  const moreMenuOrder = normalizeMoreMenuOrder(preferences?.moreMenuOrder);
  const showChatEntry = typeof preferences?.showChatEntry === 'boolean' ? preferences.showChatEntry : true;
  const safe = {
    favorites: uniqueAllowedTabs(preferences?.favorites, MORE_ALLOWED_TABS).slice(0, 8),
    hiddenTabs: [...hiddenModules],
    hiddenModules,
    bottomNavTabs,
    moreMenuOrder,
    showChatEntry,
    landingPage: ALL_TABS.includes(preferences?.landingPage) && !hiddenModules.includes(preferences.landingPage)
      ? preferences.landingPage
      : 'home',
    subnavOrder: Object.fromEntries(Object.entries(GROUPS).map(([group, tabs]) => {
      const requested = uniqueAllowedTabs(preferences?.subnavOrder?.[group], tabs);
      return [group, [...requested, ...tabs.filter(tab => !requested.includes(tab))]];
    }))
  };
  try {
    localStorage.setItem(STORAGE_PREFIX + uid, JSON.stringify(safe));
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('trackme:navigation-change'));
    return true;
  } catch {
    return false;
  }
}

export function isModuleHidden(tab, preferences) {
  if (!tab || PROTECTED_TABS.has(tab)) return false;
  const hidden = Array.isArray(preferences?.hiddenModules)
    ? preferences.hiddenModules
    : (Array.isArray(preferences?.hiddenTabs) ? preferences.hiddenTabs : []);
  return hidden.includes(tab);
}

export function isChatEntryVisible(preferences) {
  return preferences?.showChatEntry !== false;
}

export function getBottomNavItems(preferences) {
  const configured = Array.isArray(preferences?.bottomNavTabs)
    ? uniqueAllowedTabs(preferences.bottomNavTabs, ALL_TABS)
    : [...DEFAULT_BOTTOM_NAV_TABS];
  return configured
    .filter(tab => !isModuleHidden(tab, preferences))
    .slice(0, MAX_BOTTOM_NAV_TABS)
    .map(tab => ({ tab, group: groupOf(tab), ...tabMetadata(tab) }))
    .filter(item => item.label);
}

export function getMoreMenuItems(preferences, { includeHidden = false } = {}) {
  const ordered = normalizeMoreMenuOrder(preferences?.moreMenuOrder);
  return ordered
    .filter(tab => includeHidden || !isModuleHidden(tab, preferences))
    .map(tab => ({ tab, group: groupOf(tab), protected: PROTECTED_TABS.has(tab), hidden: isModuleHidden(tab, preferences), ...tabMetadata(tab) }))
    .filter(item => item.label);
}

export function getSubnavTabs(group, preferences, activeTab) {
  const ordered = preferences?.subnavOrder?.[group] || GROUPS[group] || [];
  const visible = ordered.filter(tab => !isModuleHidden(tab, preferences));
  if (activeTab && ordered.includes(activeTab) && !visible.includes(activeTab)) visible.push(activeTab);
  return visible.map(tab => ({ tab, ...tabMetadata(tab) })).filter(item => item.label);
}

export function getHomeShortcuts(preferences) {
  return (preferences?.favorites || DEFAULT_FAVORITES)
    .filter(tab => ALL_TABS.includes(tab) && tab !== 'home' && !isModuleHidden(tab, preferences))
    .map(tab => ({ tab, group: groupOf(tab), ...tabMetadata(tab) }))
    .filter(item => item.label);
}

export function getQuickAddItems(preferences) {
  const pinnedTabs = new Set(getBottomNavItems(preferences).map(item => item.tab));
  const catByTab = new Map(CATEGORIES.map(c => [c.tab, c]));
  const orderedTabs = normalizeMoreMenuOrder(preferences?.moreMenuOrder);
  const items = [];
  for (const tab of orderedTabs) {
    const cat = catByTab.get(tab);
    if (!cat) continue;
    if (isModuleHidden(tab, preferences)) continue;
    if (pinnedTabs.has(tab)) continue;
    const meta = tabMetadata(tab);
    items.push({
      key: cat.key,
      tab: cat.tab,
      icon: meta.icon || cat.icon || cat.tab,
      emoji: meta.emoji || cat.emoji || '',
      label: meta.label || cat.label,
      compactLabel: meta.compactLabel || meta.label || cat.label,
      focus: cat.focus || '',
      group: groupOf(tab)
    });
  }
  return items;
}

export function shouldShowSubnavForGroup(group, tabs = []) {
  if (group === 'more') return false;
  return Array.isArray(tabs) && tabs.length >= 2;
}

export function getAllNavigationTabs() {
  return ALL_TABS.filter(tab => tab !== 'home').map(tab => ({ tab, group: groupOf(tab), ...tabMetadata(tab) }));
}

export function isProtectedNavigationTab(tab) {
  return PROTECTED_TABS.has(tab);
}


