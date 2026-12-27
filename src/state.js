// สถานะกลางของแอป + event bus อย่างง่าย
export const state = {
  user: null,
  uid: null,
  isPreview: false,
  period: [],
  body: [],
  customFoods: [],
  demoFoodRecords: [],
  symptoms: [],
  workouts: [],
  templates: [],
  labs: [],
  profile: null,
  homeWidgets: null,
  planner: null,
  pushSettings: null,
  expenses: [],
  expenseRecords: [],
  expenseSettings: [],
  legacyExpenseDocs: [],
  skinRecords: [],
  skincareProducts: [],
  ingredientBlacklist: [],
  trackedProducts: [],
  replacements: [],
  petProfiles: [],
  petCare: [],
  petFoods: [],
  assistantNotes: [],
  userFeedback: [],
  loaded: { period: false, body: false, expenses: false }
};
const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export function on(name, fn, options) {
  if (typeof name !== 'string' || !name.trim() || typeof fn !== 'function') return () => {};
  const listener = event => fn(event.detail);
  bus.addEventListener(name, listener, options);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    bus.removeEventListener(name, listener, options);
  };
}

let authEpoch = 0;
const accountResetHooks = new Set();

export function getAuthEpoch() {
  return authEpoch;
}

export function bumpAuthEpoch() {
  authEpoch += 1;
  return authEpoch;
}

export function isAuthEpochCurrent(epoch, expectedUid = state.uid) {
  return epoch === authEpoch && state.uid === expectedUid;
}

export function registerAccountResetHook(fn) {
  if (typeof fn !== 'function') return () => {};
  accountResetHooks.add(fn);
  return () => accountResetHooks.delete(fn);
}

export function resetCoreState() {
  state.loaded = { period: false, body: false, todayFood: false, expenses: false };
  state.period = [];
  state.body = [];
  state.customFoods = [];
  state.demoFoodRecords = [];
  state.symptoms = [];
  state.workouts = [];
  state.templates = [];
  state.labs = [];
  state.profile = null;
  state.homeWidgets = null;
  state.planner = null;
  state.pushSettings = null;
  state.expenses = [];
  state.expenseRecords = [];
  state.expenseSettings = [];
  state.legacyExpenseDocs = [];
  state.todayFood = [];
  state.skinRecords = [];
  state.skincareProducts = [];
  state.ingredientBlacklist = [];
  state.trackedProducts = [];
  state.replacements = [];
  state.petProfiles = [];
  state.petCare = [];
  state.petFoods = [];
  state.assistantNotes = [];
  state.userFeedback = [];
}

export function runAccountResetHooks(ctx = {}) {
  for (const hook of accountResetHooks) {
    try {
      hook(ctx);
    } catch {}
  }
}
