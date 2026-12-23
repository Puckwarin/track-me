import { getDocs } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent } from './state.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { openModal, toast, esc, isValidCalendarDate } from './util.js';
import { iconSvg } from './icons.js';
import { calculateRiceAdjustment, riceProfileFromName } from './foodCalculations.js';
import {
  createSubmitLock,
  planSafeImportWrites,
  canonicalImportValue,
  isSessionTransitionError
} from './batch.js';

const hiwpintoSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

const MONTHS = { 'ม.ค.':0,'มกราคม':0,'ก.พ.':1,'กุมภาพันธ์':1,'มี.ค.':2,'มีนาคม':2,'เม.ย.':3,'เมษายน':3,'พ.ค.':4,'พฤษภาคม':4,'มิ.ย.':5,'มิถุนายน':5,'ก.ค.':6,'กรกฎาคม':6,'ส.ค.':7,'สิงหาคม':7,'ก.ย.':8,'กันยายน':8,'ต.ค.':9,'ตุลาคม':9,'พ.ย.':10,'พฤศจิกายน':10,'ธ.ค.':11,'ธันวาคม':11 };
export const cleanHiwpintoName = name => String(name || '').replace(/\s*\((?=[^()]*)(?:[^()]*(?:ข้าว|ขาว|ไรซ์|กล้อง|rice|brown)[^()]*)\)/gi, '').replace(/\s+/g, ' ').trim();
const WEEK_MODES = {
  auto: { label: 'สัปดาห์ก่อนหน้า / ปัจจุบัน / ถัดไป (อัตโนมัติ)' },
  current: { offset: 0, label: 'สัปดาห์ปัจจุบัน' },
  prev: { offset: -1, label: 'สัปดาห์ก่อนหน้า' },
  next: { offset: 1, label: 'สัปดาห์ถัดไป' }
};

function toIsoDate(d) {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function getHiwpintoWeekRange(week = 'auto', now = new Date()) {
  const mode = Object.hasOwn(WEEK_MODES, week) ? week : 'auto';
  const baseMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekday = (baseMonday.getDay() + 6) % 7;
  baseMonday.setDate(baseMonday.getDate() - weekday);

  const offsetRange = offset => {
    const start = new Date(baseMonday);
    start.setDate(start.getDate() + offset * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { start: toIsoDate(start), end: toIsoDate(end) };
  };

  if (mode === 'auto') {
    const prev = offsetRange(-1);
    const next = offsetRange(1);
    return { week: 'auto', start: prev.start, end: next.end };
  }
  return { week: mode, ...offsetRange(WEEK_MODES[mode].offset) };
}

function classifyHiwpintoWeek(date, now = new Date()) {
  for (const key of ['prev', 'current', 'next']) {
    const r = getHiwpintoWeekRange(key, now);
    if (date >= r.start && date <= r.end) return key;
  }
  return null;
}

function parseThaiDate(text) {
  const m = String(text || '').match(/(\d{1,2})\s+([^\s]+)\s+(\d{4})/);
  if (!m) return null;
  const month = MONTHS[m[2]];
  if (month == null) return null;
  const day = Number(m[1]);
  const y = +m[3] - (m[3].startsWith('25') ? 543 : 0);
  const d = new Date(y, month, day);
  if (d.getFullYear() !== y || d.getMonth() !== month || d.getDate() !== day) return null;
  const iso = [y, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  return isValidCalendarDate(iso) ? iso : null;
}
export function parseHiwpintoExport(data, now = new Date(), options = {}) {
  if (!data || data.source !== 'hiwpinto' || !Array.isArray(data.days)) throw new Error('ข้อมูลไม่ใช่ไฟล์ที่คัดลอกจาก Hiwpinto Sync Helper');
  const range = getHiwpintoWeekRange(options?.week || 'auto', now), entries = [];
  const matchedWeekSet = new Set();
  for (const day of data.days) {
    const rawDate = typeof day?.date === 'string' ? day.date.trim() : '';
    const date = rawDate ? (isValidCalendarDate(rawDate) ? rawDate : null) : parseThaiDate(day?.dateText);
    if (!date || !isValidCalendarDate(date) || date < range.start || date > range.end) continue;
    const weekBucket = classifyHiwpintoWeek(date, now);
    if (weekBucket) matchedWeekSet.add(weekBucket);
    for (const item of day.items || []) {
      const name = cleanHiwpintoName(item.name);
      const nutrition = item.nutrition || {};
      const values = ['calories','protein','carbs','fat'].map(k => Number(nutrition[k]));
      if (!name || values.some(v => !Number.isFinite(v) || v < 0)) continue;
      const [calories, protein, carbs, fat] = values;
      const macroKcal = protein*4 + carbs*4 + fat*9;
      const delta = Math.abs(macroKcal - calories), badEnergy = delta > Math.max(60, calories*.2);
      const rice = /\((?:[^)]*(?:ข้าว|ขาว|ไรซ์|กล้อง|rice|brown)[^)]*)\)/i.test(item.name);
      const riceProfile = riceProfileFromName(item.name);
      const shopNutrition = { calories, protein, carbs, fat };
      const adjustment = calculateRiceAdjustment({
        shopNutrition,
        riceProfile,
        targetRiceGrams: 180,
        includedRice: rice
      });
      if (!adjustment.valid) continue;
      const finalNutrition = adjustment.nutrition;
      const riceWarning = !rice
        ? ''
        : adjustment.estimatedRiceGrams === null
          ? adjustment.warning
          : `${adjustment.warning ? `${adjustment.warning} · ` : ''}ประมาณข้าวเดิม ${Math.round(adjustment.estimatedRiceGrams)} g และเพิ่ม ${Math.round(adjustment.additionalRiceGrams)} g จากคาร์บรวมของร้าน ซึ่งอาจรวมซอส ผัก หรือส่วนผสมอื่น`;
      entries.push({
        name, date, week: weekBucket, includedRice: rice, targetRiceGrams: 180, shopNutrition,
        calories: Math.round(finalNutrition.calories),
        protein: Math.round(finalNutrition.protein * 10) / 10,
        carbs: Math.round(finalNutrition.carbs * 10) / 10,
        fat: Math.round(finalNutrition.fat * 10) / 10,
        warning: [badEnergy ? `พลังงานจาก P/C/F ต่างจากค่าร้าน ${Math.round(delta)} kcal` : '', riceWarning].filter(Boolean).join(' · '),
        record: {
          name, brand:'Hiwpinto', category:'อาหารคลีน/Hiwpinto', unit:'1 กล่อง', gramsPerUnit:null,
          calories: Math.round(finalNutrition.calories),
          protein: Math.round(finalNutrition.protein * 10) / 10,
          carbs: Math.round(finalNutrition.carbs * 10) / 10,
          fat: Math.round(finalNutrition.fat * 10) / 10,
          favorite:false,
          hiwpinto: { shopCalories:calories, shopProtein:protein, shopCarbs:carbs, shopFat:fat, sideCarbs:null,
            includedRice:rice, riceProfile, riceGrams:180,
            kcalWarn: badEnergy ? `Sanity check: P/C/F ให้ ${Math.round(macroKcal)} kcal แต่ร้านระบุ ${calories} kcal` : '' },
          createdAt:new Date()
        }
      });
    }
  }
  const dates = entries.map(e => e.date).sort();
  return {
    ...range,
    matchedStart: dates[0] || null,
    matchedEnd: dates[dates.length - 1] || null,
    matchedWeeks: ['prev', 'current', 'next'].filter(k => matchedWeekSet.has(k)),
    entries
  };
}
const bookmarklet = `javascript:(()=>{const days=[...document.querySelectorAll('.menu-day')].map(d=>({dateText:d.querySelector('h6')?.innerText||'',items:[...d.querySelectorAll('li')].map(li=>{const s=li.querySelector('span'),meta=li.querySelector('.nutrition-meta');const name=[...(s?.childNodes||[])].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim();const t=meta?.innerText||'';const n={calories:t.match(/([\\d.]+)\\s*kcal/i)?.[1],protein:t.match(/P\\s*([\\d.]+)/i)?.[1],carbs:t.match(/C\\s*([\\d.]+)/i)?.[1],fat:t.match(/F\\s*([\\d.]+)/i)?.[1]};return name&&Object.values(n).every(v=>v!=null)?{name,nutrition:Object.fromEntries(Object.entries(n).map(([k,v])=>[k,Number(v)]))}:null}).filter(Boolean)}));navigator.clipboard.writeText(JSON.stringify({source:'hiwpinto',days})).then(()=>alert('คัดลอกเมนูที่มีโภชนาการแล้ว กลับไปวางใน Track Me')).catch(()=>alert('คัดลอกไม่ได้ กรุณาอนุญาต clipboard'));})()`;
export function openHiwpintoSync() {
  const m = openModal(`<div class="flex justify-between items-center mb-3"><h3 class="font-bold text-lg text-slate-800">Sync Data Hiwpinto</h3><button type="button" data-close class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button></div>
    <p class="text-sm text-slate-600">แอปจะไม่เก็บรหัสผ่าน Hiwpinto ของคุณ ใช้งานง่าย ๆ ใน 2 ขั้นตอน: เปิดหน้าบิลสัปดาห์ก่อนหน้า สัปดาห์ปัจจุบัน หรือสัปดาห์ถัดไปใน Hiwpinto แล้วกดปุ่ม Bookmark เพื่อดึงข้อมูล จากนั้นกลับมากดวางที่นี่</p>
    <a class="btn btn-soft inline-flex mt-2" href="https://hiwpinto.com/hippinto/customer-portal/" target="_blank" rel="noopener noreferrer">${iconSvg('external-link', { size: 14 })} เปิด Hiwpinto</a>
    <div class="mt-3 rounded-xl bg-slate-50 p-3 text-sm"><h4 class="font-semibold">การตั้งค่า Bookmark ครั้งแรก</h4><p class="mt-1 text-slate-600">กด “คัดลอก Sync Helper” แล้วสร้าง Bookmark ชื่อ “Sync Hiwpinto” โดยวางโค้ดในช่อง URL ดูขั้นตอนละเอียดใน SETUP.md</p></div>
    <div class="mt-3 rounded-xl bg-white border border-slate-100 p-3 text-sm"><h4 class="font-semibold">การใช้งาน</h4><p class="mt-1 text-slate-600">เปิดบิลสัปดาห์ก่อนหน้า ปัจจุบัน หรือถัดไปใน Hiwpinto → กด Bookmark “Sync Hiwpinto” → กลับมาวางจาก Clipboard แล้วตรวจรายการก่อนนำเข้า</p></div>
    <div class="mt-3">
      <label class="lbl" for="hp-week-mode">ช่วงสัปดาห์ที่ต้องการอ่าน</label>
      <select id="hp-week-mode" class="input mt-1">
        <option value="auto" selected>อัตโนมัติ (สัปดาห์ก่อนหน้า / ปัจจุบัน / ถัดไป)</option>
        <option value="current">เฉพาะสัปดาห์ปัจจุบัน</option>
        <option value="prev">เฉพาะสัปดาห์ก่อนหน้า</option>
        <option value="next">เฉพาะสัปดาห์ถัดไป</option>
      </select>
    </div>
    <div class="mt-3 flex flex-wrap gap-2"><button id="hp-copy-helper" class="btn btn-soft">${iconSvg('copy', { size: 14 })} คัดลอก Sync Helper</button><button id="hp-paste-helper" class="btn btn-soft">${iconSvg('note', { size: 14 })} วางจาก Clipboard</button></div>
    <textarea id="hp-paste" class="input mt-3 min-h-28" placeholder="หรือวาง JSON ที่คัดลอกมา"></textarea>
    <div class="flex justify-end mt-3"><button id="hp-import" class="btn btn-primary">${iconSvg('search', { size: 15 })} ตรวจเมนูที่คัดลอก</button></div><div id="hp-preview" class="mt-3 text-sm"></div>`, {wide:true});
  m.el.querySelector('#hp-copy-helper').onclick=async()=>{try{await navigator.clipboard.writeText(bookmarklet);toast('คัดลอก Sync Helper แล้ว');}catch{toast('คัดลอกไม่ได้ ให้เลือกและคัดลอกข้อความ helper ด้วยตัวเอง','err');}};
  m.el.querySelector('#hp-paste-helper').onclick=async()=>{try{m.el.querySelector('#hp-paste').value=await navigator.clipboard.readText();toast('วางข้อมูลแล้ว');}catch{toast('เบราว์เซอร์ไม่อนุญาต Clipboard — วางในช่องข้อความได้เลย','err');}};
  const inspectImport = async () => {
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const weekMode = m.el.querySelector('#hp-week-mode')?.value || 'auto';
    let parsed;try{parsed=parseHiwpintoExport(JSON.parse(m.el.querySelector('#hp-paste').value), new Date(), { week: weekMode });}catch(e){return toast(e.message||'อ่านข้อมูลไม่สำเร็จ','err');}
    const {start,end,matchedStart,matchedEnd,matchedWeeks,entries}=parsed, out=m.el.querySelector('#hp-preview');
    const modeLabel = WEEK_MODES[parsed.week]?.label || WEEK_MODES.auto.label;
    if(!entries.length){out.innerHTML=`<p class="text-amber-800">ไม่พบเมนูที่มีโภชนาการในช่วง${esc(modeLabel)} (${start}–${end}). ตรวจว่าเลือกบิลสัปดาห์ก่อนหน้า ปัจจุบัน หรือถัดไปก่อนรัน helper</p>`;return;}
    let library=(state.customFoods||[]).map(f=>({id:f.id,...f}));
    if (!isPreviewMode() && uid) {
      try{
        const snap = await getDocs(userCol(uid,'custom_foods'));
        if(!isAuthEpochCurrent(epoch, uid)) return;
        library=snap.docs.map(d=>({id:d.id,...d.data()}));
      }catch(err){
        if(isAuthEpochCurrent(epoch, uid)) toast('อ่านคลังอาหารเพื่อตรวจชื่อซ้ำไม่ได้: '+err.message,'err');
        return;
      }
    }
    const existing=new Set(library.map(f=>cleanHiwpintoName(f.name).toLocaleLowerCase('th')));
    const unique=[],dups=[];
    for(const x of entries){const key=x.name.toLocaleLowerCase('th');if(existing.has(key)){dups.push(x.name);continue;}existing.add(key);unique.push(x);}
    const displayStart = matchedStart || start;
    const displayEnd = matchedEnd || end;
    const weekSummary = matchedWeeks?.length ? ` (${matchedWeeks.map(k => WEEK_MODES[k]?.label).filter(Boolean).join(', ')})` : '';
    out.innerHTML=`<p class="font-semibold">ช่วง ${displayStart}–${displayEnd}${esc(weekSummary)}: พบ ${entries.length} เมนู · ใหม่ ${unique.length} · ซ้ำข้าม ${dups.length}</p><div class="max-h-64 overflow-auto space-y-2 mt-2">${unique.map(x=>`<div class="rounded-lg bg-white border border-slate-100 p-2"><div class="flex flex-wrap items-baseline justify-between gap-1"><b>${esc(x.name)}</b><span class="text-xs text-slate-500">${esc(x.date)}</span></div><div>ร้าน: ${x.shopNutrition.calories} kcal · P ${x.shopNutrition.protein} · C ${x.shopNutrition.carbs} · F ${x.shopNutrition.fat}</div><div>${x.includedRice?`หลังคำนวณข้าวเป้าหมาย ${x.targetRiceGrams} g: `:'ค่าที่นำเข้า: '}${x.calories} kcal · P ${x.protein} · C ${x.carbs} · F ${x.fat}</div><div class="text-amber-700 text-xs">${esc(x.warning||'ค่าพลังงานและสารอาหารจากร้าน')}</div></div>`).join('')||'<p>ไม่มีรายการใหม่</p>'}${dups.length?`<p class="text-xs text-slate-500">ข้ามรายการชื่อซ้ำ: ${dups.map(esc).join(', ')}</p>`:''}</div><button id="hp-confirm-save" class="btn btn-primary mt-3" ${unique.length?'':'disabled'}>${iconSvg('plus', { size: 15 })} เพิ่ม ${unique.length} รายการเข้าคลังอาหาร</button>`;
    out.querySelector('#hp-confirm-save')?.addEventListener('click',async e=>{
      if(guardPreviewWrite('การนำเข้า Hiwpinto '))return;
      if(!isAuthEpochCurrent(epoch, uid)){m.close();return;}
      const btn=e.currentTarget;
      await hiwpintoSubmitLock.run('hp-import', async () => {
        btn.disabled=true;
        try{
          const plan=planSafeImportWrites(unique.map(x=>x.record),{
            prefix:'hwp',
            sourceIdentity:`${displayStart}_${displayEnd}`,
            normalizeRecord:rec=>canonicalImportValue({
              name:cleanHiwpintoName(rec?.name||'').toLocaleLowerCase('th'),
              brand:rec?.brand||'Hiwpinto',
              calories:rec?.calories,
              protein:rec?.protein,
              carbs:rec?.carbs,
              fat:rec?.fat
            }),
            existingDocs:library
          });
          const writes=plan.toWrite.map(entry=>({ ...entry.record, id: entry.id, schemaVersion: '1.0' }));
          for(let start=0;start<writes.length;start+=450){
            if(!isAuthEpochCurrent(epoch,uid))throw new Error('session_changed');
            await recordRepository.createMany(uid,'custom_foods',writes.slice(start,start+450));
          }
          if(!uid || !isAuthEpochCurrent(epoch, uid)){m.close();return;}
          const skipped=plan.toSkipExisting.length+plan.toSkipLegacy.length+plan.collisions.length;
          toast(skipped?`เพิ่ม ${writes.length} เมนู Hiwpinto แล้ว (ข้ามซ้ำ ${skipped})`:`เพิ่ม ${writes.length} เมนู Hiwpinto แล้ว`);
          m.close();
        }catch(err){
          if(isSessionTransitionError(err) || !isAuthEpochCurrent(epoch, uid)){m.close();return;}
          if(btn?.isConnected) btn.disabled=false;
          toast('บันทึกเมนู Hiwpinto ไม่สำเร็จ: '+err.message,'err');
        }
      });
    });
  };
  m.el.querySelector('#hp-import').onclick = inspectImport;
  m.el.querySelector('#hp-week-mode')?.addEventListener('change', () => {
    if (m.el.querySelector('#hp-preview')?.innerHTML && m.el.querySelector('#hp-paste')?.value.trim()) {
      void inspectImport();
    }
  });
}
