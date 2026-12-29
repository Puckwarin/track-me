import { reportRuntimeError } from './runtimeErrorMonitor.js';

let catalogue;
const STOP_WORDS = new Set(['in','on','of','with','and','to','from','the','a','an','at','by']);
const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9ก-๙]+/g,' ').trim();
const tokens=s=>norm(s).split(/\s+/).filter(t=>t && !STOP_WORDS.has(t));
function scoreName(query, candidate) {
  const q = tokens(query), c = tokens(candidate);
  if (!q.length || !c.length) return 0;
  if (norm(query) === norm(candidate)) return 1;
  // A single generic word is too ambiguous to match safely.
  if (q.length === 1) return 0;
  const overlap = q.filter(t => c.includes(t)).length;
  const precision = overlap / q.length;
  const recall = overlap / c.length;
  const jaccard = overlap / new Set([...q, ...c]).size;
  return precision >= .8 && recall >= .5 && jaccard >= .6 ? .7 * precision + .3 * recall : 0;
}
const EX_CACHE = 'trackme_eximg_v1';
const EX_CACHE_MAX = 300;

function readExCache() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const parsed = JSON.parse(localStorage.getItem(EX_CACHE) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeExCache(key, value) {
  try {
    if (typeof localStorage === 'undefined' || !key || !value?.url) return;
    const cache = readExCache();
    cache[key] = { ...value, t: Date.now() };
    const keys = Object.keys(cache).sort((a, b) => (cache[a]?.t || 0) - (cache[b]?.t || 0));
    keys.slice(0, Math.max(0, keys.length - EX_CACHE_MAX)).forEach(k => delete cache[k]);
    localStorage.setItem(EX_CACHE, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedExerciseImage(name) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  if (!key) return null;
  const cached = readExCache()[key];
  const primary = cached?.url || (Array.isArray(cached?.images) ? cached.images[0] : '');
  return primary ? { name: cached.name || name, url: primary } : null;
}

function dedupeUrls(list = []) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const s = String(raw || '').trim();
    if (!s || !/^https?:\/\//i.test(s)) continue;
    if (!seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

export function getExerciseImages(name, extraUrls = []) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  const cached = key ? readExCache()[key] : null;
  const combined = dedupeUrls([
    cached?.url,
    ...(Array.isArray(cached?.images) ? cached.images : []),
    ...(Array.isArray(extraUrls) ? extraUrls : [])
  ]);
  const primaryUrl = cached?.url && combined.includes(cached.url)
    ? cached.url
    : (combined[0] || '');
  return { primaryUrl, images: combined };
}

export function addExerciseImage(name, url, { setPrimary = false, seedUrls = [] } = {}) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  const cleanUrl = String(url || '').trim();
  if (!key || !/^https?:\/\//i.test(cleanUrl)) return { ok: false, reason: 'invalid_url', primaryUrl: '', images: [] };
  const cache = readExCache();
  const prev = cache[key] || { name: String(name || '').trim() };
  const images = dedupeUrls([
    ...(setPrimary ? [cleanUrl] : []),
    prev.url,
    ...(Array.isArray(prev.images) ? prev.images : []),
    ...seedUrls,
    cleanUrl
  ]);
  const primaryUrl = setPrimary ? cleanUrl : (prev.url && images.includes(prev.url) ? prev.url : images[0]);
  writeExCache(key, { name: prev.name || String(name || '').trim(), url: primaryUrl, images });
  return { ok: true, primaryUrl, images };
}

export function setPrimaryExerciseImage(name, url, { seedUrls = [] } = {}) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  const cleanUrl = String(url || '').trim();
  if (!key || !/^https?:\/\//i.test(cleanUrl)) return { ok: false, reason: 'invalid_url', primaryUrl: '', images: [] };
  const cache = readExCache();
  const prev = cache[key] || { name: String(name || '').trim() };
  const images = dedupeUrls([cleanUrl, prev.url, ...(Array.isArray(prev.images) ? prev.images : []), ...seedUrls]);
  writeExCache(key, { name: prev.name || String(name || '').trim(), url: cleanUrl, images });
  return { ok: true, primaryUrl: cleanUrl, images };
}

export function removeExerciseImage(name, url, { seedUrls = [] } = {}) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  const cleanUrl = String(url || '').trim();
  if (!key || !cleanUrl) return { ok: false, reason: 'invalid_url', primaryUrl: '', images: [] };
  const cache = readExCache();
  const prev = cache[key] || { name: String(name || '').trim() };
  const current = dedupeUrls([prev.url, ...(Array.isArray(prev.images) ? prev.images : []), ...seedUrls]);
  if (!current.includes(cleanUrl)) {
    return { ok: false, reason: 'not_found', primaryUrl: prev.url || current[0] || '', images: current };
  }
  if (current.length <= 1) {
    return { ok: false, reason: 'last_image', primaryUrl: current[0] || '', images: current };
  }
  const nextImages = current.filter(u => u !== cleanUrl);
  const nextPrimary = prev.url === cleanUrl || !nextImages.includes(prev.url) ? nextImages[0] : prev.url;
  writeExCache(key, { name: prev.name || String(name || '').trim(), url: nextPrimary, images: nextImages });
  return { ok: true, primaryUrl: nextPrimary, images: nextImages };
}

export async function findExerciseImage(name) {
  const key = norm(name) || String(name || '').toLowerCase().trim();
  if (!key) return null;
  const cached = readExCache()[key];
  if (cached?.url) return { name: cached.name, url: cached.url };

  if (!catalogue) catalogue = fetch('https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json').then(r => {
    if (!r.ok) throw new Error('โหลดคลังท่าไม่สำเร็จ');
    return r.json();
  }).catch(err => {
    catalogue = null;
    reportRuntimeError(err, { category: 'api', source: 'exercise-media' });
    throw err;
  });
  const list = await catalogue;
  const ranked = list.map(x => ({ item:x, score:scoreName(name, x.name) }))
    .filter(x => x.score > 0)
    .sort((a,b) => b.score - a.score);
  const best = ranked[0]?.item;
  if (!best?.images?.length) return null;
  const allUrls = best.images.map(img => 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/' + img);
  const result = { name:best.name, url:allUrls[0] };
  writeExCache(key, { ...result, images: allUrls });
  return result;
}