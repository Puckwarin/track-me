import { state, emit } from './state.js';
import { $, esc, toNum, round1, toast } from './util.js';
import { bodyLatest } from './bodyStats.js';
import { iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';

export const ACTIVITY = [
  ['sedentary', 'นั่งทำงานเป็นหลัก แทบไม่ออกกำลังกาย', 1.2],
  ['light', 'ออกกำลังกายเบา 1–3 วัน/สัปดาห์', 1.375],
  ['moderate', 'ออกกำลังกายปานกลาง 3–5 วัน/สัปดาห์', 1.55],
  ['active', 'ออกกำลังกายหนัก 6–7 วัน/สัปดาห์', 1.725],
  ['very', 'หนักมาก / งานใช้แรงทั้งวัน', 1.9]
];
export const GOAL_PRESETS = [['-500', 'ลดน้ำหนัก (−500 kcal)'], ['-300', 'ลดน้ำหนักช้า ๆ (−300 kcal)'], ['0', 'คงน้ำหนัก'], ['300', 'เพิ่มน้ำหนัก/กล้ามเนื้อ (+300 kcal)']];
export const DEFAULT_MEALS = [{ id: 'breakfast', name: 'มื้อเช้า' }, { id: 'lunch', name: 'มื้อกลางวัน' }, { id: 'dinner', name: 'มื้อเย็น' }];
// ขั้นต่ำของสารอาหารหลัก (ไม่ให้ตั้งต่ำกว่านี้)
//  โปรตีน: RDA ผู้ใหญ่ 0.8 g/กก./วัน (ลดน้ำหนัก/ออกกำลังกายแนะนำ ~1.2–2.0)  ไขมัน: ช่วงที่แนะนำ 20–35% ของพลังงาน (WHO/DRI) — ขั้นต่ำ 20%
export const PROTEIN_MIN = 0.8, PROTEIN_MAX = 3.0, FAT_MIN = 20, FAT_MAX = 40;
export const defaultProtein = adjust => (adjust < 0 ? 1.6 : adjust > 0 ? 1.8 : 1.2);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const FALLBACK = { kcal: 2000, protein: 100, carbs: 200, fat: 60 };

export const getMeals = () => (state.profile?.meals?.length ? state.profile.meals : DEFAULT_MEALS);
const currentWeight = p => bodyLatest(state.body).weight?.v ?? p?.weightKg ?? null;

// BMR: Mifflin-St Jeor · TDEE = BMR × ตัวคูณกิจกรรม
export function calcBody(p, weightOverride) {
  const w = weightOverride ?? currentWeight(p), h = p?.heightCm, age = p?.birthYear ? new Date().getFullYear() - p.birthYear : null;
  if (!w || !h || !age || age < 10 || age > 100) return null;
  const bmr = 10 * w + 6.25 * h - 5 * age + (p.sex === 'male' ? 5 : -161);
  const tdee = bmr * (ACTIVITY.find(a => a[0] === p.activity)?.[2] ?? 1.375);
  const bmi = w / ((h / 100) ** 2);
  return { w, h, age, bmr, tdee, bmi };
}
// เกณฑ์ BMI สำหรับคนเอเชีย (WHO Asia-Pacific / กรมอนามัยไทย)
export function bmiLabel(b) {
  return b < 18.5 ? 'น้ำหนักน้อย' : b < 23 ? 'สมส่วน' : b < 25 ? 'น้ำหนักเกิน (ท้วม)' : b < 30 ? 'โรคอ้วนระดับ 1' : 'โรคอ้วนระดับ 2';
}

export function getTargets(p = state.profile) {
  const c = calcBody(p);
  if (!p || !c) return { ...FALLBACK, source: 'default' };
  const kcal = Math.round(p.kcalOverride || c.tdee + (p.adjust || 0));
  const protein = Math.round(clamp(p.proteinPerKg ?? defaultProtein(p.adjust || 0), PROTEIN_MIN, PROTEIN_MAX) * c.w);
  const fat = Math.round(kcal * clamp(p.fatPct ?? 25, FAT_MIN, FAT_MAX) / 100 / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, source: 'profile' };
}

let root, dirty = false, meals = [], originalMeals = [];

export function mountProfile(el) {
  root = el;
  root.innerHTML = `
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('target', { size: 17, className: 'text-brand shrink-0' })}<span>เป้าหมายพลังงาน (BMI / TDEE)</span></h3>
    <div class="grid grid-cols-2 gap-3">
      <div><label class="lbl" for="pf-sex">เพศ (ใช้ในสูตร BMR)</label><select id="pf-sex" class="input min-h-[44px]"><option value="female">หญิง</option><option value="male">ชาย</option></select></div>
      <div><label class="lbl" for="pf-birth">ปีเกิด (ค.ศ.)</label><input id="pf-birth" type="number" inputmode="numeric" placeholder="เช่น 1995" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-height">ส่วนสูง (ซม.)</label><input id="pf-height" type="number" inputmode="decimal" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-weight">น้ำหนัก (กก.)</label><input id="pf-weight" type="number" inputmode="decimal" class="input min-h-[44px]"><p id="pf-wnote" class="text-[11px] text-slate-400 mt-0.5"></p></div>
      <div class="col-span-2"><label class="lbl" for="pf-act">ระดับกิจกรรม</label><select id="pf-act" class="input min-h-[44px]">${ACTIVITY.map(a => `<option value="${a[0]}">${a[1]}</option>`).join('')}</select></div>
      <div class="col-span-2"><label class="lbl" for="pf-goal">เป้าหมาย</label><select id="pf-goal" class="input min-h-[44px]">${GOAL_PRESETS.map(g => `<option value="${g[0]}">${g[1]}</option>`).join('')}<option value="custom">กำหนดส่วนต่างเอง</option></select></div>
      <div><label class="lbl" for="pf-adj">ส่วนต่างจาก TDEE (kcal/วัน)</label><input id="pf-adj" type="number" inputmode="numeric" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-kcal">หรือตั้งแคลอรี่เป้าหมายเอง</label><input id="pf-kcal" type="number" inputmode="numeric" placeholder="เว้นว่าง = คำนวณให้" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-prot">โปรตีน (g ต่อ กก.) · ขั้นต่ำ ${PROTEIN_MIN}</label><input id="pf-prot" type="number" step="0.1" min="${PROTEIN_MIN}" max="${PROTEIN_MAX}" inputmode="decimal" class="input min-h-[44px]"></div>
      <div><label class="lbl" for="pf-fat">ไขมัน (% ของพลังงาน) · ขั้นต่ำ ${FAT_MIN}</label><input id="pf-fat" type="number" min="${FAT_MIN}" max="${FAT_MAX}" inputmode="numeric" class="input min-h-[44px]"></div>
      <p id="pf-macro-hint" class="col-span-2 text-[11px] text-slate-500"></p>
    </div>
    <div id="pf-result" class="rounded-xl bg-white border border-slate-100 p-3 text-sm space-y-1"></div>
    <p class="text-xs text-slate-400">ค่าที่คำนวณเป็นค่าประมาณทั่วไป (สูตร Mifflin-St Jeor) ไม่ใช่คำแนะนำทางการแพทย์ — มีโรคประจำตัว ตั้งครรภ์ หรือต้องการลดน้ำหนักมาก ควรปรึกษาแพทย์/นักกำหนดอาหาร</p>
    <hr class="border-slate-200">
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('food', { size: 17, className: 'text-brand shrink-0' })}<span>มื้ออาหารของฉัน</span></h3>
    <p class="text-xs text-slate-500">เพิ่ม/ลด/เปลี่ยนชื่อมื้อได้ (เช่น มื้อสาย มื้อบ่าย) — หน้าอาหารจะแสดงกราฟพลังงานที่กินแต่ละมื้อเปรียบเทียบกันเอง</p>
    <div id="pf-meals" class="space-y-2"></div>
    <div class="flex items-center justify-between text-xs"><button id="pf-add-meal" class="chip min-h-[44px] bg-lav-soft text-brand-dark">${iconSvg('plus', { size: 13 })} เพิ่มมื้อ</button></div>
    <div class="flex justify-end"><button id="pf-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกการตั้งค่า</button></div>`;
  root.addEventListener('input', e => { dirty = true; if (e.target.closest('#pf-meals')) readMeals(); preview(); });
  root.addEventListener('change', e => {
    if (e.target.id === 'pf-goal') { const v = e.target.value; if (v !== 'custom') $('#pf-adj', root).value = v; }
    if (e.target.id === 'pf-adj') $('#pf-goal', root).value = GOAL_PRESETS.some(g => g[0] === e.target.value) ? e.target.value : 'custom';
    if (e.target.id === 'pf-prot' || e.target.id === 'pf-fat') enforceMinimums(true);
    dirty = true; preview();
  });
  $('#pf-add-meal', root).addEventListener('click', () => { readMeals(); meals.push({ id: 'm' + Date.now().toString(36), name: 'มื้อใหม่' }); dirty = true; renderMeals(); });
  $('#pf-meals', root).addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    if (meals.length <= 1) return toast('ต้องมีอย่างน้อย 1 มื้อ', 'err');
    readMeals(); meals.splice(+b.dataset.rm, 1); dirty = true; renderMeals();
  });
  $('#pf-save', root).addEventListener('click', save);
  fill();
}

function fill() {
  if (!root) return;
  const p = state.profile || {};
  const set = (id, v) => { $('#' + id, root).value = v ?? ''; };
  set('pf-sex', p.sex || 'female'); set('pf-birth', p.birthYear); set('pf-height', p.heightCm); set('pf-weight', p.weightKg);
  set('pf-act', p.activity || 'light'); set('pf-adj', p.adjust ?? -300); set('pf-kcal', p.kcalOverride); set('pf-prot', p.proteinPerKg ?? defaultProtein(p.adjust ?? -300)); set('pf-fat', p.fatPct ?? 25);
  $('#pf-goal', root).value = GOAL_PRESETS.some(g => g[0] === String(p.adjust ?? -300)) ? String(p.adjust ?? -300) : 'custom';
  meals = getMeals().map(m => ({ ...m }));
  originalMeals = meals.map(m => ({ ...m }));
  renderMeals();
}

// เรียกเมื่อข้อมูลโปรไฟล์/น้ำหนักเปลี่ยน — ไม่เขียนทับสิ่งที่กำลังพิมพ์
export function refreshProfile() { if (root && !dirty) fill(); else preview(); }

function renderMeals() {
  $('#pf-meals', root).innerHTML = meals.map((m, i) => `
    <div class="flex items-center gap-2">
      <input data-k="name" data-i="${i}" class="input min-h-[44px]" value="${esc(m.name)}" maxlength="30" aria-label="ชื่อมื้อ">
      <button type="button" data-rm="${i}" class="tm-row-action-btn is-del shrink-0" aria-label="ลบมื้อ">${iconSvg('trash', { size: 15 })}</button>
    </div>`).join('');
  preview();
}
function readMeals() {
  $('#pf-meals', root).querySelectorAll('input[data-k]').forEach(inp => {
    const m = meals[+inp.dataset.i]; if (!m) return;
    m[inp.dataset.k] = inp.value;
  });
}

// ถ้ากรอกต่ำกว่าขั้นต่ำ/สูงเกินไป ให้ปรับกลับเป็นขั้นต่ำทันทีและแจ้งเตือน
function enforceMinimums(notify) {
  let fixed = [];
  const pr = $('#pf-prot', root), ft = $('#pf-fat', root);
  const v1 = toNum(pr.value), v2 = toNum(ft.value);
  if (v1 !== null && v1 < PROTEIN_MIN) { pr.value = PROTEIN_MIN; fixed.push(`โปรตีนต่ำกว่าขั้นต่ำ ${PROTEIN_MIN} g/กก.`); }
  if (v1 !== null && v1 > PROTEIN_MAX) { pr.value = PROTEIN_MAX; fixed.push(`โปรตีนสูงสุด ${PROTEIN_MAX} g/กก.`); }
  if (v2 !== null && v2 < FAT_MIN) { ft.value = FAT_MIN; fixed.push(`ไขมันต่ำกว่าขั้นต่ำ ${FAT_MIN}% ของพลังงาน`); }
  if (v2 !== null && v2 > FAT_MAX) { ft.value = FAT_MAX; fixed.push(`ไขมันสูงสุด ${FAT_MAX}%`); }
  if (fixed.length && notify) toast('ปรับเป็นค่าที่ปลอดภัย: ' + fixed.join(' · '), 'err');
  return fixed.length === 0;
}

function draft() {
  const g = id => $('#' + id, root).value;
  return {
    sex: g('pf-sex'), birthYear: toNum(g('pf-birth')), heightCm: toNum(g('pf-height')), weightKg: toNum(g('pf-weight')),
    activity: g('pf-act'), adjust: toNum(g('pf-adj')) ?? 0, kcalOverride: toNum(g('pf-kcal')),
    proteinPerKg: toNum(g('pf-prot')) ?? defaultProtein(toNum(g('pf-adj')) ?? 0), fatPct: toNum(g('pf-fat')) ?? 25
  };
}

function preview() {
  if (!root) return;
  const p = draft(), live = bodyLatest(state.body).weight;
  $('#pf-wnote', root).textContent = live ? `ใช้น้ำหนักล่าสุดจากแท็บน้ำหนักเป็นหลัก (${live.v} กก.)` : 'ยังไม่มีน้ำหนักในแท็บน้ำหนัก จึงใช้ค่านี้';
  const c = calcBody(p), box = $('#pf-result', root);
  if (!c) { box.innerHTML = '<span class="text-slate-500">กรอกเพศ ปีเกิด ส่วนสูง และน้ำหนัก เพื่อคำนวณ BMI / BMR / TDEE (ตอนนี้ใช้ค่าเริ่มต้น 2,000 kcal)</span>'; return; }
  const t = getTargets({ ...p });
  const w = c.w, adj = p.adjust || 0, lo = adj < 0 ? 1.2 : 0.8, hi = adj > 0 ? 2.2 : 2.0;
  $('#pf-macro-hint', root).innerHTML = `ขั้นต่ำโปรตีน <b>${Math.ceil(PROTEIN_MIN * w)} g</b>/วัน · แนะนำ ${Math.round(lo * w)}–${Math.round(hi * w)} g (${lo}–${hi} g/กก. ${adj < 0 ? 'ช่วงลดน้ำหนักต้องการโปรตีนสูงขึ้นเพื่อรักษากล้ามเนื้อ' : 'ถ้าออกกำลังกายแบบเวทแนะนำ 1.6+'}) · ไขมันขั้นต่ำ ${FAT_MIN}% ≈ <b>${Math.round(t.kcal * FAT_MIN / 100 / 9)} g</b>`;
  const lowKcal = t.kcal < c.bmr ? '<p class="text-xs text-amber-700">⚠️ เป้าหมายต่ำกว่า BMR (' + Math.round(c.bmr) + ' kcal) — ร่างกายไม่ได้ใช้พลังงานน้อยกว่านี้แม้นอนอยู่เฉย ๆ ควรปรับให้สูงขึ้น</p>' : '';
  const warn = lowKcal + (t.kcal < 1200 ? '<p class="text-xs text-rose-600">⚠️ เป้าหมายต่ำกว่า 1,200 kcal/วัน ซึ่งต่ำมากสำหรับคนส่วนใหญ่ — ควรปรึกษาแพทย์หรือนักกำหนดอาหารก่อน</p>' : '');
  box.innerHTML = `<p><b>BMI ${round1(c.bmi)}</b> · ${bmiLabel(c.bmi)} <span class="text-[11px] text-slate-400">(เกณฑ์เอเชีย: 18.5–22.9 สมส่วน)</span></p>
    <p>BMR ${Math.round(c.bmr)} kcal · <b>TDEE ${Math.round(c.tdee)} kcal</b>/วัน</p>
    <p class="font-semibold text-brand-dark">เป้าหมายต่อวัน: ${t.kcal.toLocaleString()} kcal · โปรตีน ${t.protein} g · คาร์บ ${t.carbs} g · ไขมัน ${t.fat} g</p>${warn}`;
}

async function syncRenamedMealsToFoodRecords(uid, renamedPairs) {
  if (!uid || !renamedPairs.length) return;
  try {
    const [firestore, store] = await Promise.all([
      import('firebase/firestore'),
      import('./firestore.js')
    ]);
    const snap = await firestore.getDocs(store.userCol(uid, 'food_records'));
    const now = new Date();
    const targets = [];
    snap.forEach(dSnap => {
      const d = dSnap.data();
      const match = renamedPairs.find(pair => (d.mealId && d.mealId === pair.id) || (d.meal && d.meal === pair.prevName));
      if (match && (d.meal !== match.nextName || d.mealId !== match.id)) {
        targets.push({ id: dSnap.id, meal: match.nextName, mealId: match.id });
      }
    });
    for (let i = 0; i < targets.length; i += 450) {
      const batch = firestore.writeBatch(store.db);
      targets.slice(i, i + 450).forEach(item => {
        batch.update(firestore.doc(store.userCol(uid, 'food_records'), item.id), {
          meal: item.meal,
          mealId: item.mealId,
          updatedAt: now
        });
      });
      await batch.commit();
    }
  } catch (err) {
    toast('อัปเดตชื่อมื้อในประวัติอาหารไม่ครบ: ' + (err?.message || 'เกิดข้อผิดพลาด'), 'err');
  }
}

function save() {
  if (guardPreviewWrite('การบันทึกเป้าหมายและมื้ออาหาร')) return;
  readMeals();
  if (!enforceMinimums(true)) return;
  const p = draft();
  const maxBirthYear = new Date().getFullYear();
  if (p.birthYear !== null && (!Number.isInteger(p.birthYear) || p.birthYear < 1900 || p.birthYear > maxBirthYear)) {
    return toast(`ปีเกิดต้องเป็น ค.ศ. ระหว่าง 1900 – ${maxBirthYear}`, 'err');
  }
  if (p.heightCm !== null && (p.heightCm <= 0 || p.heightCm > 300)) {
    return toast('ส่วนสูงต้องอยู่ระหว่าง 1 – 300 ซม.', 'err');
  }
  if (p.weightKg !== null && (p.weightKg <= 0 || p.weightKg > 500)) {
    return toast('น้ำหนักต้องอยู่ระหว่าง 1 – 500 กก.', 'err');
  }
  if (!Number.isFinite(p.adjust) || Math.abs(p.adjust) > 1500) {
    return toast('ส่วนต่างจาก TDEE ต้องอยู่ระหว่าง -1,500 ถึง +1,500 kcal', 'err');
  }
  if (p.kcalOverride !== null && (p.kcalOverride <= 0 || p.kcalOverride > 20000)) {
    return toast('แคลอรี่เป้าหมายต้องอยู่ระหว่าง 1 – 20,000 kcal', 'err');
  }
  if (!meals.every(m => String(m.name).trim())) return toast('ตั้งชื่อมื้อให้ครบ', 'err');
  const nextMeals = meals.map(m => ({ id: m.id, name: String(m.name).trim() }));
  const renamedPairs = nextMeals
    .map(next => {
      const prev = originalMeals.find(o => o.id === next.id);
      if (!prev || prev.name === next.name) return null;
      return { id: next.id, prevName: prev.name, nextName: next.name };
    })
    .filter(Boolean);

  const rec = { ...p, meals: nextMeals, updatedAt: new Date() };
  for (const k of Object.keys(rec)) if (rec[k] === null || rec[k] === undefined) delete rec[k];
  const uid = state.uid;
  void Promise.all([
    import('firebase/firestore'),
    import('./firestore.js')
  ])
    .then(([firestore, store]) => firestore.setDoc(store.userDoc(uid, 'settings', 'profile'), rec))
    .catch(error => toast('บันทึกไม่สำเร็จ: ' + error.message, 'err'));

  state.profile = { ...(state.profile || {}), ...rec };
  if (renamedPairs.length && Array.isArray(state.todayFood)) {
    state.todayFood = state.todayFood.map(r => {
      const match = renamedPairs.find(pair => (r.mealId && r.mealId === pair.id) || (r.meal && r.meal === pair.prevName));
      return match ? { ...r, meal: match.nextName, mealId: match.id } : r;
    });
    emit('todayFood');
  }
  emit('profile');
  window.dispatchEvent(new Event('trackme:data-change'));

  originalMeals = nextMeals.map(m => ({ ...m }));
  if (renamedPairs.length) void syncRenamedMealsToFoodRecords(state.uid, renamedPairs);

  dirty = false;
  toast('บันทึกแล้ว');
}
