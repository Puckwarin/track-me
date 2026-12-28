import { $, esc, fmtDateTime, toast, confirmDialog } from './util.js';
import { APP_VERSION_LABEL } from './version.js';
import { iconSvg } from './icons.js';
import { detailsToggleHtml } from './ui.js';
import {
  clearSyncLogs,
  formatSyncLogsReport,
  getSyncDiagnostics,
  getSyncLogs,
  syncLineText
} from './sync.js';
import {
  getGeminiKey, setGeminiKey, getGroqKey, setGroqKey, getOpenRouterKey, setOpenRouterKey,
  testGeminiConnection, testGroqConnection, testOpenRouterConnection, explainGeminiError
} from './nutrition.js';
import { getUsdaKey, setUsdaKey, testUsdaConnection } from './foodsearch.js';
import { mountProfile } from './profile.js';
import { mountBackup, resetBackupState } from './backup.js';
import { signOutUser, lockCurrentApp, exitPreviewMode } from './auth.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { mountNavigationSettings } from './navigationSettings.js';
import { mountHomeWidgetSettings } from './homeWidgetSettings.js';
import { hasDevicePin, saveDevicePin, removeDevicePin } from './local-lock.js';
import {
  hasEnvVapidKey,
  getVapidPublicKey,
  setVapidPublicKey,
  isIosDevice,
  isStandalonePwa,
  getPushStatus,
  getPushHideDetails,
  setPushHideDetails,
  enablePushNotifications,
  disablePushForThisDevice,
  sendTestLocalNotification
} from './push.js';
import { getPwaInstallState, triggerPwaInstall } from './pwaInstall.js';

let root = null;
let updatePinStateFn = null;
let showPushStatusFn = null;
let updateNfSummaryFn = null;

export function mountSettings(el) {
  root = el;
  el.innerHTML = `
  <div class="lg:col-span-3 grid grid-cols-1 lg:grid-cols-2 gap-6">
    <div class="card flex flex-col justify-between gap-3">
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('user', { size: 18, className: 'text-brand' })}<span>บัญชี</span></h3>
          <span class="tm-app-version-pill" aria-label="เวอร์ชันเว็บแอป">${APP_VERSION_LABEL}</span>
        </div>
        <p id="st-user" class="text-sm text-slate-600"></p>
      </div>
      <div><button id="st-out" class="btn btn-ghost">ออกจากระบบ</button></div>
    </div>

    <div class="card space-y-3">
      <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('lock', { size: 18, className: 'text-brand' })}<span>ล็อกแอปด้วย PIN</span></h3>
      <p class="text-xs text-slate-500">ใช้ PIN 4 หลักล็อกหน้าจอเมื่อให้คนอื่นยืมมือถือ · PIN เก็บเฉพาะอุปกรณ์นี้ และไม่ได้เข้ารหัสข้อมูลในบัญชี</p>
      <div class="grid grid-cols-2 gap-2"><input id="st-pin" type="password" inputmode="numeric" maxlength="4" class="input min-h-[44px] text-center tracking-[.4em]" aria-label="PIN 4 หลัก" placeholder="PIN 4 หลัก"><input id="st-pin-confirm" type="password" inputmode="numeric" maxlength="4" class="input min-h-[44px] text-center tracking-[.4em]" aria-label="ยืนยัน PIN 4 หลัก" placeholder="ยืนยัน PIN"></div>
      <div class="flex flex-wrap gap-2"><button id="st-pin-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} ตั้ง / เปลี่ยน PIN</button><button id="st-lock-now" class="btn btn-soft">${iconSvg('lock', { size: 15 })} ล็อกตอนนี้</button><button id="st-pin-remove" class="btn btn-ghost">${iconSvg('close', { size: 15 })} ปิด PIN</button></div>
      <p id="st-pin-state" class="text-xs text-slate-500"></p>
    </div>

    <section class="card space-y-3 lg:col-span-2" aria-labelledby="st-profile-title">
      <header class="flex items-start justify-between gap-3">
        <div>
          <h3 id="st-profile-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('target', { size: 18, className: 'text-brand' })}<span>เป้าหมายพลังงาน &amp; มื้ออาหาร</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">คำนวณ BMI / BMR / TDEE และกำหนดมื้ออาหารของฉัน</p>
        </div>
        <button type="button" class="pl-collapse-btn" data-st-collapse="profile" aria-expanded="true" aria-controls="st-profile" aria-label="หุบเป้าหมายพลังงานและมื้ออาหาร" title="หุบ">${iconSvg('chevron-up', { size: 16 })}</button>
      </header>
      <div class="space-y-3" id="st-profile"></div>
    </section>

    <section class="card space-y-4 lg:col-span-2" id="st-home-widget-settings" aria-labelledby="st-home-widget-title">
      <header class="flex items-start justify-between gap-3">
        <div>
          <h3 id="st-home-widget-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('compass', { size: 18, className: 'text-brand' })}<span>ปรับแต่งหน้าแรก เมนู และทางลัด</span></h3>
          <p class="text-xs text-slate-500 mt-1">เลือกส่วนที่แสดงบนหน้าแรก ปักหมุดทางลัด และจัดลำดับเมนูย่อย (เก็บเฉพาะอุปกรณ์นี้)</p>
        </div>
        <button type="button" class="pl-collapse-btn" data-st-collapse="home-widgets" aria-expanded="true" aria-controls="st-home-and-nav-body" aria-label="หุบปรับแต่งหน้าแรก เมนู และทางลัด" title="หุบ">${iconSvg('chevron-up', { size: 16 })}</button>
      </header>
      <div id="st-home-and-nav-body" class="space-y-5">
        <div id="st-home-widget-controls"></div>
        <hr class="border-slate-200">
        <div id="st-nav-customize" class="space-y-5">
          <div><label class="lbl" for="st-nav-landing">หน้าเริ่มต้นเมื่อเปิดแอป</label><select id="st-nav-landing" class="input"></select></div>

          <section class="space-y-2" aria-labelledby="st-nav-bottom-title">
            <div>
              <h4 id="st-nav-bottom-title" class="text-sm font-semibold text-slate-700">แถบเมนูด้านล่าง (มือถือ)</h4>
              <p class="text-xs text-slate-500">เลือกได้สูงสุด 4 เมนู และจัดลำดับได้ ปุ่มบันทึกด่วน (+) และปุ่ม “เพิ่มเติม” (เข้าถึงการตั้งค่าได้เสมอ) จะแสดงตลอด</p>
            </div>
            <div id="st-nav-bottom-preview" class="nav-preview-bar" aria-label="ตัวอย่างแถบเมนูด้านล่าง"></div>
            <div id="st-nav-bottom-list" class="nav-pref-list"></div>
          </section>

          <section class="space-y-2" aria-labelledby="st-nav-more-title">
            <div>
              <h4 id="st-nav-more-title" class="text-sm font-semibold text-slate-700">ลำดับเมนูเพิ่มเติม (More Menu)</h4>
              <p class="text-xs text-slate-500">ลากวางหรือกดปุ่มลูกศรเพื่อจัดลำดับ ลำดับนี้คงที่ในทุกหน้าและแยกจากแถบเมนูด้านล่าง</p>
            </div>
            <div id="st-nav-more-list" class="nav-pref-list"></div>
          </section>

          <section class="space-y-2" aria-labelledby="st-nav-modules-title">
            <div>
              <h4 id="st-nav-modules-title" class="text-sm font-semibold text-slate-700">การแสดงผลโมดูล</h4>
              <p class="text-xs text-slate-500">ซ่อนโมดูลที่ไม่ได้ใช้เพื่อให้เมนูโล่งขึ้น ข้อมูลเดิมจะไม่ถูกลบและเปิดกลับมาได้ทุกเมื่อ</p>
            </div>
            <div id="st-nav-modules-list" class="nav-pref-list"></div>
          </section>

          <section class="space-y-2" aria-labelledby="st-nav-chat-title">
            <h4 id="st-nav-chat-title" class="text-sm font-semibold text-slate-700">ปุ่มผู้ช่วยแชท (AI Assistant)</h4>
            <div id="st-nav-chat-control"></div>
          </section>

          <div><h4 class="text-sm font-semibold text-slate-700 mb-1">ทางลัดบนหน้าหลัก</h4><p class="text-xs text-slate-500 mb-2">เลือกได้สูงสุด 8 รายการ และใช้ปุ่มลูกศรจัดลำดับได้</p><div id="st-nav-favorites" class="nav-pref-list"></div></div>
          <div><h4 class="text-sm font-semibold text-slate-700 mb-1">ลำดับเมนูย่อยตามหมวด</h4><p class="text-xs text-slate-500 mb-2">ปรับลำดับรายการภายในแต่ละกลุ่มสำหรับแถบเมนูด้านข้างบนเดสก์ท็อป</p><div id="st-nav-submenus" class="space-y-4"></div></div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button type="button" id="st-nav-reset" class="btn btn-ghost text-sm">รีเซ็ตเมนูเป็นค่าเริ่มต้น</button>
            <p class="text-xs text-slate-500" id="st-nav-storage-note">การปรับแต่งเมนูจะไม่เปลี่ยนข้อมูลสุขภาพหรือบัญชี</p>
          </div>
        </div>
      </div>
    </section>

    <div id="st-push-card" class="card space-y-3">
      <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('notifications', { size: 18, className: 'text-brand' })}<span>การแจ้งเตือน</span></h3>
      <p class="text-xs text-slate-500">รับการแจ้งเตือน Planner, ตารางนัด และรอบเดือนทุกวันเวลา 12:15 น. แม้ไม่ได้เปิดแอปค้างไว้</p>
      <label class="flex items-start gap-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 cursor-pointer">
        <input type="checkbox" id="st-push-hide-details" class="mt-0.5 w-4 h-4 accent-brand shrink-0">
        <span><b>ซ่อนรายละเอียดส่วนตัวบนหน้าจอล็อก (แนะนำ)</b><br><span class="text-[11px] text-slate-500">แสดงเฉพาะจำนวนรายการรวมบนแจ้งเตือน เพื่อไม่ให้ข้อมูลรอบเดือน สุขภาพ หรือนัดหมายแสดงบนหน้าจอล็อก</span></span>
      </label>
      <div id="st-ios-guide" class="hidden rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
        <b>สำหรับ iPhone / iPad (iOS 16.4+):</b> กรุณากดปุ่ม <b>แชร์ (Share)</b> → <b>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</b> แล้วเปิดแอปจากไอคอนบนหน้าจอก่อนจึงจะกดเปิดรับการแจ้งเตือนได้
      </div>
      <div id="st-vapid-wrap" class="hidden space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
        <label class="lbl !mb-0" for="st-vapid">คีย์ระบบแจ้งเตือน (สำหรับผู้ดูแลระบบ)</label>
        <p class="text-[11px] text-slate-500">ใช้เฉพาะกรณีที่เซิร์ฟเวอร์ยังไม่ได้ตั้งค่าคีย์แจ้งเตือนไว้ล่วงหน้า</p>
        <div class="flex gap-2">
          <input id="st-vapid" class="input min-h-[44px] text-xs flex-1" placeholder="วาง VAPID Public Key">
          <button type="button" id="st-vapid-save" class="btn btn-soft btn-sm min-h-[44px] whitespace-nowrap">${iconSvg('save', { size: 14 })} บันทึกคีย์</button>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" id="st-push-enable" class="btn btn-primary">${iconSvg('notifications', { size: 15 })} เปิดรับการแจ้งเตือน</button>
        <button type="button" id="st-push-disable" class="btn btn-ghost hidden">${iconSvg('close', { size: 15 })} ปิดเครื่องนี้</button>
        <button type="button" id="st-push-test" class="btn btn-soft">${iconSvg('notifications', { size: 15 })} ทดสอบแจ้งเตือน</button>
        <button type="button" id="st-pwa-install" class="btn btn-soft">${iconSvg('smartphone', { size: 15 })} <span>ติดตั้งเป็นแอป</span></button>
      </div>
      <p id="st-notif-state" class="text-xs text-slate-500"></p>
      <p id="st-pwa-state" class="text-xs text-slate-500"></p>
      <div class="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
        <button type="button" data-page-go="notifications" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('notifications', { size: 14 })}<span>ดูแจ้งเตือนที่ถึงกำหนด</span></button>
        <button type="button" data-page-go="remind" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('remind', { size: 14 })}<span>จัดการรายการเตือน</span></button>
      </div>
    </div>

    <div class="card space-y-3" id="st-backup"></div>

    <div class="card lg:col-span-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
      <div class="space-y-1.5 min-w-0">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('note', { size: 18, className: 'text-brand' })}<span>โน้ตผู้ช่วย &amp; ส่ง Feedback</span></h3>
        <p class="text-xs text-slate-500">ดู แก้ไข หรือลบโน้ตที่ผู้ช่วย Track Me จดไว้ และส่งความคิดเห็นหรือแจ้งปัญหาเพื่อพัฒนาแอปต่อ</p>
        <p id="st-nf-summary" class="text-xs text-slate-600"></p>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <button type="button" id="st-open-notes" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('note', { size: 14 })} ดูโน้ตทั้งหมด</button>
        <button type="button" id="st-open-feedback" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('chat', { size: 14 })} ส่ง Feedback แอป</button>
      </div>
    </div>

    <div class="card space-y-3 lg:col-span-2" id="st-api-keys">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('key', { size: 18, className: 'text-brand' })}<span>คีย์เชื่อมต่อ (ตัวเลือก)</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">จัดคีย์ที่นี่เป็นหมวดเดียวกัน · เก็บเฉพาะเบราว์เซอร์อุปกรณ์นี้ ไม่ซิงค์และไม่อยู่ในไฟล์สำรอง</p>
        </div>
        <span id="st-keys-summary" class="text-xs text-slate-600 tabular-nums"></span>
      </header>
      <details id="st-keys-details" class="tm-details rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
        <summary class="tm-details-summary cursor-pointer min-h-[44px] text-xs font-semibold text-slate-700 select-none"><span>เปิดดู / ตั้งค่า API Keys (Gemini, Groq, OpenRouter, USDA)</span>${detailsToggleHtml({ compact: true })}</summary>
        <div class="mt-3 space-y-3">
          <section class="rounded-xl border border-[#E4E8F3] bg-[#FFF9E6] p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800 inline-flex items-center gap-1.5">${iconSvg('wand', { size: 15, className: 'text-slate-800' })}<span>Gemini</span></h4><p class="text-xs text-slate-500">ใช้ถ่ายรูปอาหาร/ฉลาก สแกนซองอาหารสัตว์เลี้ยง อ่านผลตรวจ และประมาณโภชนาการ · ค้นหาโมเดลที่บัญชีรองรับและสลับอัตโนมัติ (timeout 35 วิ)</p><input type="password" id="st-key" class="input min-h-[44px]" aria-label="Gemini API Key" placeholder="Gemini API Key" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-key-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ Gemini</button><button id="st-key-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-key-status" class="text-xs text-slate-500"></p></section>
          <section class="rounded-xl border border-[#D0DBF7] bg-[#D0DBF7]/35 p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800">Groq AI (สำรอง)</h4><p class="text-xs text-slate-500">ระบบค้นหารุ่นข้อความ/ภาพที่บัญชีใช้งานได้ แล้วใช้เป็นแหล่งสำรองถัดจาก Gemini</p><input type="password" id="st-groq" class="input min-h-[44px]" aria-label="Groq API Key" placeholder="Groq API Key" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-groq-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ Groq</button><button id="st-groq-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-groq-status" class="text-xs text-slate-500"></p></section>
          <section class="rounded-xl border border-slate-200 bg-white p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800">OpenRouter AI (สำรองแบบเลือกโมเดลฟรี)</h4><p class="text-xs text-slate-500">ระบบค้นหาโมเดลฟรีที่รองรับเครื่องมืออัตโนมัติ · ขอคีย์ได้ที่ <a class="underline" href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">openrouter.ai</a></p><input type="password" id="st-openrouter" class="input min-h-[44px]" aria-label="OpenRouter API Key" placeholder="OpenRouter API Key (ไม่บังคับ)" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-openrouter-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ OpenRouter</button><button id="st-openrouter-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-openrouter-status" class="text-xs text-slate-500"></p></section>
          <p class="text-xs text-slate-600">ลำดับสำรอง AI: Gemini → Groq → OpenRouter (เลือกเฉพาะโมเดลฟรี) · ค้นหาโภชนาการ: คลังในเครื่อง → USDA → Open Food Facts → AI · งานอ่านฉลากใช้ OCR ในเครื่องเมื่อโควตา AI เต็ม</p>
          <section class="rounded-xl border border-[#D7EBF6] bg-[#E3F1FB] p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800 inline-flex items-center gap-1.5">${iconSvg('database', { size: 15, className: 'text-slate-800' })}<span>USDA FoodData Central</span></h4><p class="text-xs text-slate-500">ค้นหาข้อมูลโภชนาการได้ทันที หรือใส่คีย์ฟรีของตัวเองเพื่อเพิ่มโควตาได้ที่ <a class="underline" href="https://fdc.nal.usda.gov/api-key-signup/" target="_blank" rel="noopener noreferrer">fdc.nal.usda.gov</a></p><input type="password" id="st-usda" class="input min-h-[44px]" aria-label="USDA API Key" placeholder="USDA API Key (เว้นว่างเพื่อใช้ค่าเริ่มต้น)" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-usda-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ USDA</button><button id="st-usda-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-usda-status" class="text-xs text-slate-500"></p></section>
          <details class="tm-details rounded-xl border border-slate-200 bg-white/80 p-2.5">
            <summary class="tm-details-summary cursor-pointer min-h-[44px] text-xs font-semibold text-slate-600 select-none"><span>รายละเอียดเพิ่มเติมเกี่ยวกับระบบสำรอง AI</span>${detailsToggleHtml({ compact: true })}</summary>
            <p class="mt-2 text-xs text-slate-500 leading-relaxed">Google Search เปิดแยกเป็นลิงก์ · Google Custom Search API ปิดรับผู้ใช้ใหม่ · ChatGPT API ไม่รวมในแผนฟรีจึงไม่เรียกใช้งาน · OpenRouter ใช้เฉพาะโมเดลฟรีและไม่มีการสร้างคีย์ให้แทน</p>
          </details>
        </div>
      </details>
    </div>

    <section class="card space-y-3 lg:col-span-2" id="st-sync-log-card" aria-labelledby="st-sync-log-title">
      <header class="flex items-start justify-between gap-3">
        <div>
          <h3 id="st-sync-log-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('cycle', { size: 18, className: 'text-brand' })}<span>ประวัติการซิงค์ข้อมูล (Sync Log)</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">ตรวจสอบประวัติการซิงค์สำเร็จ/ล้มเหลวและสถานะเครือข่าย เพื่อช่วยวินิจฉัยปัญหาการเชื่อมต่อ (เก็บเฉพาะอุปกรณ์นี้)</p>
        </div>
        <button type="button" class="pl-collapse-btn" data-st-collapse="sync-log" aria-expanded="true" aria-controls="st-sync-log-body" aria-label="หุบประวัติการซิงค์ข้อมูล" title="หุบ">${iconSvg('chevron-up', { size: 16 })}</button>
      </header>
      <div id="st-sync-log-body" class="space-y-3">
        <div id="st-sync-status-bar" class="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"></div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="กรองประวัติการซิงค์">
            <button type="button" class="chip min-h-[44px] is-active" data-sync-filter="all" role="tab" aria-selected="true">ทั้งหมด (<span id="st-sync-count-all">0</span>)</button>
            <button type="button" class="chip min-h-[44px]" data-sync-filter="success" role="tab" aria-selected="false">สำเร็จ (<span id="st-sync-count-ok">0</span>)</button>
            <button type="button" class="chip min-h-[44px]" data-sync-filter="error" role="tab" aria-selected="false">ล้มเหลว / ออฟไลน์ (<span id="st-sync-count-err">0</span>)</button>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="st-sync-copy" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('copy', { size: 14 })}<span>คัดลอก Log</span></button>
            <button type="button" id="st-sync-clear" class="btn btn-ghost btn-sm min-h-[44px]">${iconSvg('trash', { size: 14 })}<span>ล้างประวัติ</span></button>
          </div>
        </div>
        <div id="st-sync-log-list" class="space-y-2 max-h-72 overflow-y-auto pr-0.5" aria-live="polite"></div>
      </div>
    </section>
  </div>`;
  const updateKeysSummary = () => {
    const sumEl = $('#st-keys-summary', el);
    if (!sumEl) return;
    const active = [
      getGeminiKey() ? 'Gemini' : '',
      getGroqKey() ? 'Groq' : '',
      getOpenRouterKey() ? 'OpenRouter' : '',
      getUsdaKey() ? 'USDA' : ''
    ].filter(Boolean);
    sumEl.textContent = active.length ? `ตั้งค่าแล้ว: ${active.join(', ')}` : 'ยังไม่ได้ใส่คีย์เสริม (ใช้ฟีเจอร์ในเครื่องฟรีได้)';
  };
  updateKeysSummary();
  $('#st-key', el).value = getGeminiKey();
  $('#st-key-save', el).addEventListener('click', () => { setGeminiKey($('#st-key', el).value); $('#st-key-status', el).textContent = ''; updateKeysSummary(); toast('บันทึกคีย์ Gemini แล้ว'); });
  $('#st-key-test', el).addEventListener('click', async () => {
    const val = $('#st-key', el).value.trim();
    if (val) { setGeminiKey(val); updateKeysSummary(); }
    const st = $('#st-key-status', el), btn = $('#st-key-test', el);
    btn.disabled = true; st.className = 'text-xs text-slate-500'; st.textContent = 'กำลังทดสอบโมเดล Gemini...';
    try {
      const res = await testGeminiConnection();
      st.className = 'text-xs text-green-700';
      st.textContent = `เชื่อมต่อสำเร็จ (ใช้โมเดล ${res.model})`;
    } catch (e) {
      st.className = 'text-xs text-rose-600';
      st.textContent = explainGeminiError(e);
    } finally { btn.disabled = false; }
  });
  $('#st-groq', el).value = getGroqKey();
  $('#st-groq-save', el).addEventListener('click', () => { setGroqKey($('#st-groq', el).value); $('#st-groq-status', el).textContent = ''; updateKeysSummary(); toast('บันทึกคีย์ Groq แล้ว'); });
  $('#st-groq-test', el).addEventListener('click', async () => {
    const val = $('#st-groq', el).value.trim();
    if (val) { setGroqKey(val); updateKeysSummary(); }
    const st = $('#st-groq-status', el), btn = $('#st-groq-test', el);
    btn.disabled = true; st.className = 'text-xs text-slate-500'; st.textContent = 'กำลังทดสอบการเชื่อมต่อ Groq...';
    try {
      const res = await testGroqConnection();
      st.className = 'text-xs text-green-700';
      st.textContent = `เชื่อมต่อสำเร็จ (ข้อความ: ${res.model}${res.visionModel ? ` · ภาพ: ${res.visionModel}` : ' · บัญชีนี้ไม่มีโมเดลภาพ'})`;
    } catch (e) {
      st.className = 'text-xs text-rose-600';
      st.textContent = e.message === 'NO_KEY' ? 'ยังไม่ได้ใส่ Groq API Key' : (e.invalidKey ? 'คีย์ Groq ไม่ถูกต้องหรือไม่มีสิทธิ์: ' + e.message : 'เชื่อมต่อ Groq ไม่สำเร็จ: ' + e.message);
    } finally { btn.disabled = false; }
  });
  $('#st-openrouter', el).value = getOpenRouterKey();
  $('#st-openrouter-save', el).addEventListener('click', () => { setOpenRouterKey($('#st-openrouter', el).value); $('#st-openrouter-status', el).textContent = ''; updateKeysSummary(); toast('บันทึกคีย์ OpenRouter แล้ว'); });
  $('#st-openrouter-test', el).addEventListener('click', async () => {
    const val = $('#st-openrouter', el).value.trim();
    if (val) { setOpenRouterKey(val); updateKeysSummary(); }
    const st = $('#st-openrouter-status', el), btn = $('#st-openrouter-test', el);
    btn.disabled = true; st.className = 'text-xs text-slate-500'; st.textContent = 'กำลังค้นหาโมเดลฟรีและทดสอบ OpenRouter...';
    try {
      const res = await testOpenRouterConnection();
      st.className = 'text-xs text-green-700';
      st.textContent = `เชื่อมต่อสำเร็จ (โมเดล ${res.model})`;
    } catch (e) {
      st.className = 'text-xs text-rose-600';
      st.textContent = e.message === 'NO_KEY' ? 'ยังไม่ได้ใส่ OpenRouter API Key' : (e.invalidKey ? 'คีย์ OpenRouter ไม่ถูกต้อง: ' + e.message : e.message || 'เชื่อมต่อ OpenRouter ไม่สำเร็จ');
    } finally { btn.disabled = false; }
  });
  $('#st-out', el).addEventListener('click', () => {
    if (isPreviewMode()) exitPreviewMode();
    else void signOutUser();
  });
  $('#st-usda', el).value = getUsdaKey();
  $('#st-usda-save', el).addEventListener('click', () => { setUsdaKey($('#st-usda', el).value); $('#st-usda-status', el).textContent = ''; updateKeysSummary(); toast('บันทึกคีย์ USDA แล้ว'); });
  $('#st-usda-test', el).addEventListener('click', async () => {
    const val = $('#st-usda', el).value.trim();
    if (val) { setUsdaKey(val); updateKeysSummary(); }
    const st = $('#st-usda-status', el), btn = $('#st-usda-test', el);
    btn.disabled = true; st.className = 'text-xs text-slate-500'; st.textContent = 'กำลังทดสอบการเชื่อมต่อ USDA...';
    try {
      const res = await testUsdaConnection();
      st.className = 'text-xs text-green-700';
      st.textContent = `เชื่อมต่อสำเร็จ (พบฐานข้อมูล ${res.totalHits.toLocaleString()} รายการ)`;
    } catch (e) {
      st.className = 'text-xs text-rose-600';
      st.textContent = e.message || 'เชื่อมต่อ USDA ไม่สำเร็จ';
    } finally { btn.disabled = false; }
  });
  mountProfile($('#st-profile', el));
  mountNavigationSettings($('#st-nav-customize', el));
  mountHomeWidgetSettings($('#st-home-widget-controls', el));
  const pinState = $('#st-pin-state', el), updatePinState = () => {
    if (isPreviewMode()) {
      pinState.textContent = 'โหมดดูตัวอย่าง: ต้องเข้าสู่ระบบ Google ก่อนตั้งค่า PIN';
      $('#st-lock-now', el).disabled = true;
      $('#st-pin-remove', el).disabled = true;
      return;
    }
    if (!state.uid) {
      pinState.textContent = 'ยังไม่ได้เข้าสู่ระบบ';
      $('#st-lock-now', el).disabled = true;
      $('#st-pin-remove', el).disabled = true;
      return;
    }
    const active = hasDevicePin(state.uid);
    pinState.textContent = active ? 'เปิดใช้ PIN บนอุปกรณ์นี้แล้ว' : 'ยังไม่ได้ตั้ง PIN';
    $('#st-lock-now', el).disabled = !active;
    $('#st-pin-remove', el).disabled = !active;
  };
  updatePinStateFn = updatePinState;
  $('#st-pin-save', el).addEventListener('click', async () => {
    if (guardPreviewWrite('การตั้งค่า PIN ')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const pin = $('#st-pin', el).value, confirmPin = $('#st-pin-confirm', el).value;
    if (!/^\d{4}$/.test(pin)) return toast('PIN ต้องเป็นตัวเลข 4 หลัก', 'err');
    if (pin !== confirmPin) return toast('PIN ทั้งสองช่องไม่ตรงกัน', 'err');
    try { await saveDevicePin(uid, pin); if (!isAuthEpochCurrent(epoch, uid)) return; $('#st-pin', el).value = ''; $('#st-pin-confirm', el).value = ''; updatePinState(); toast('ตั้ง PIN บนอุปกรณ์นี้แล้ว'); }
    catch (error) { if (isAuthEpochCurrent(epoch, uid)) toast('ตั้ง PIN ไม่สำเร็จ: ' + error.message, 'err'); }
  });
  $('#st-lock-now', el).addEventListener('click', lockCurrentApp);
  $('#st-pin-remove', el).addEventListener('click', async () => {
    if (guardPreviewWrite('การปิด PIN ')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const ok = await confirmDialog({
      title: 'ปิด PIN บนอุปกรณ์นี้?',
      message: 'ปิด PIN บนอุปกรณ์นี้?',
      confirmText: 'ปิด PIN',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    removeDevicePin(uid);
    updatePinState();
    toast('ปิด PIN แล้ว');
  });
  updatePinState();
  el.querySelectorAll('[data-st-collapse]').forEach(btn => {
    const targetId = btn.getAttribute('aria-controls');
    const targetEl = targetId ? $('#' + targetId, el) : null;
    if (!targetEl) return;
    const baseLabel = (btn.getAttribute('aria-label') || '').replace(/^(หุบ|กาง)/, '') || 'ส่วนนี้';
    btn.addEventListener('click', () => {
      const nextCollapsed = !targetEl.classList.contains('hidden');
      targetEl.classList.toggle('hidden', nextCollapsed);
      btn.setAttribute('aria-expanded', String(!nextCollapsed));
      btn.setAttribute('aria-label', `${nextCollapsed ? 'กาง' : 'หุบ'}${baseLabel}`);
      btn.title = nextCollapsed ? 'กาง' : 'หุบ';
      btn.innerHTML = iconSvg(nextCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 });
    });
  });

  const ns = $('#st-notif-state', el);
  const enableBtn = $('#st-push-enable', el);
  const disableBtn = $('#st-push-disable', el);
  const vapidWrap = $('#st-vapid-wrap', el);
  const vapidInput = $('#st-vapid', el);
  const iosGuide = $('#st-ios-guide', el);
  const installBtn = $('#st-pwa-install', el);
  const pwaStateEl = $('#st-pwa-state', el);

  const updateInstallBtn = () => {
    if (!installBtn?.isConnected) return;
    const pwa = getPwaInstallState();
    installBtn.classList.toggle('hidden', !pwa.showButton);
    installBtn.classList.toggle('btn-primary', pwa.canPrompt);
    installBtn.classList.toggle('btn-soft', !pwa.canPrompt);
    installBtn.innerHTML = `${iconSvg('smartphone', { size: 15 })} <span>${pwa.buttonLabel}</span>`;
    if (pwaStateEl?.isConnected) {
      pwaStateEl.textContent = pwa.statusText;
      pwaStateEl.className = pwa.alreadyInstalled
        ? 'text-xs text-green-700 font-medium'
        : 'text-xs text-slate-500';
    }
  };
  installBtn.addEventListener('click', async () => {
    installBtn.disabled = true;
    try {
      await triggerPwaInstall();
    } finally {
      installBtn.disabled = false;
      updateInstallBtn();
    }
  });
  window.addEventListener('trackme:install-ready', updateInstallBtn);
  updateInstallBtn();

  if (vapidInput) vapidInput.value = hasEnvVapidKey() ? '' : getVapidPublicKey();
  if (vapidWrap) vapidWrap.classList.toggle('hidden', hasEnvVapidKey());
  $('#st-vapid-save', el).addEventListener('click', () => {
    setVapidPublicKey(vapidInput.value);
    toast('บันทึก VAPID Public Key แล้ว');
    showPushStatus();
  });

  const hideDetailsChk = $('#st-push-hide-details', el);
  if (hideDetailsChk) {
    hideDetailsChk.checked = getPushHideDetails();
    hideDetailsChk.addEventListener('change', async () => {
      try {
        await setPushHideDetails(hideDetailsChk.checked);
        toast(hideDetailsChk.checked ? 'เปิดโหมดซ่อนรายละเอียดบนหน้าจอล็อกแล้ว' : 'เปิดแสดงรายละเอียดบนแจ้งเตือนแล้ว');
      } catch (err) {
        hideDetailsChk.checked = getPushHideDetails();
        toast('บันทึกไม่สำเร็จ: ' + err.message, 'err');
      }
    });
  }

  const showPushStatus = async () => {
    if (!ns?.isConnected) return;
    if (hideDetailsChk?.isConnected) hideDetailsChk.checked = getPushHideDetails();
    const st = await getPushStatus();
    if (!ns.isConnected) return;
    if (iosGuide) iosGuide.classList.toggle('hidden', !(isIosDevice() && !isStandalonePwa()));
    if (!st.supported) {
      ns.className = 'text-xs text-slate-500';
      ns.textContent = st.needsIosInstall
        ? 'ต้องเพิ่มแอปลงหน้าจอโฮม (Add to Home Screen) ก่อนเปิดรับแจ้งเตือนบน iOS'
        : 'เบราว์เซอร์นี้ไม่รองรับ Web Push Notification (ต้องเปิดผ่าน HTTPS)';
      disableBtn.classList.add('hidden');
      return;
    }
    if (st.subscribedHere) {
      ns.className = 'text-xs text-green-700 font-medium';
      ns.textContent = `เปิดรับแจ้งเตือน 12:15 น. บนอุปกรณ์นี้แล้ว (ลงทะเบียนรวม ${st.totalDevices} อุปกรณ์)`;
      enableBtn.innerHTML = `${iconSvg('cycle', { size: 15 })} อัปเดตการรับแจ้งเตือน`;
      disableBtn.classList.remove('hidden');
    } else {
      const permMsg = st.permission === 'denied' ? 'ถูกบล็อกในเบราว์เซอร์ (เปิดอนุญาตใน Settings ก่อน)' : 'ยังไม่ได้เปิดรับแจ้งเตือนบนเครื่องนี้';
      ns.className = st.permission === 'denied' ? 'text-xs text-rose-600' : 'text-xs text-slate-500';
      ns.textContent = `สถานะ: ${permMsg}${st.totalDevices ? ` · มีอุปกรณ์อื่นลงทะเบียนไว้ ${st.totalDevices} เครื่อง` : ''}`;
      enableBtn.innerHTML = `${iconSvg('notifications', { size: 15 })} เปิดรับการแจ้งเตือน`;
      disableBtn.classList.toggle('hidden', st.totalDevices === 0);
    }
  };

  showPushStatusFn = showPushStatus;

  enableBtn.addEventListener('click', async () => {
    enableBtn.disabled = true;
    try {
      const customKey = !hasEnvVapidKey() ? vapidInput?.value.trim() : '';
      await enablePushNotifications(customKey);
      toast('เปิดรับการแจ้งเตือน 12:15 น. เรียบร้อยแล้ว 🔔');
      await showPushStatus();
    } catch (err) {
      if (vapidWrap && err.message.includes('VAPID')) vapidWrap.classList.remove('hidden');
      toast(err.message, 'err');
      await showPushStatus();
    } finally {
      enableBtn.disabled = false;
    }
  });

  disableBtn.addEventListener('click', async () => {
    disableBtn.disabled = true;
    try {
      await disablePushForThisDevice();
      toast('ปิดรับการแจ้งเตือนสำหรับเครื่องนี้แล้ว');
      await showPushStatus();
    } catch (err) {
      toast('ดำเนินการไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      disableBtn.disabled = false;
    }
  });

  $('#st-push-test', el).addEventListener('click', async () => {
    try {
      await sendTestLocalNotification();
      toast('ส่งการแจ้งเตือนทดสอบแล้ว');
    } catch (err) {
      toast(err.message, 'err');
    }
  });

  window.addEventListener('trackme:push-change', showPushStatus);
  showPushStatus();

  const nfSummary = $('#st-nf-summary', el);
  const updateNfSummary = () => {
    if (!nfSummary?.isConnected) return;
    const nc = (state.assistantNotes || []).length;
    const fc = (state.userFeedback || []).length;
    nfSummary.textContent = `โน้ตที่จดไว้ ${nc} รายการ · Feedback ที่ส่งแล้ว ${fc} รายการ`;
  };
  updateNfSummaryFn = updateNfSummary;
  const openNotesModalLazy = async initialTab => {
    try {
      const { openNotesAndFeedbackModal } = await import('./chatWidget.js');
      openNotesAndFeedbackModal(initialTab);
    } catch (err) {
      toast('เปิดหน้าต่างโน้ตไม่สำเร็จ: ' + (err?.message || 'โหลดโมดูลไม่ได้'), 'err');
    }
  };
  $('#st-open-notes', el)?.addEventListener('click', () => void openNotesModalLazy('notes'));
  $('#st-open-feedback', el)?.addEventListener('click', () => void openNotesModalLazy('feedback'));
  window.addEventListener('trackme:notes-change', updateNfSummary);
  updateNfSummary();

  let syncFilter = 'all';
  const syncStatusBar = $('#st-sync-status-bar', el);
  const syncLogList = $('#st-sync-log-list', el);
  const renderSyncLogSection = () => {
    if (!syncLogList?.isConnected) return;
    const logs = getSyncLogs();
    const diag = getSyncDiagnostics();
    const okCount = logs.filter(item => item.status === 'success').length;
    const errCount = logs.filter(item => item.status !== 'success').length;
    const cAll = $('#st-sync-count-all', el);
    const cOk = $('#st-sync-count-ok', el);
    const cErr = $('#st-sync-count-err', el);
    if (cAll) cAll.textContent = String(logs.length);
    if (cOk) cOk.textContent = String(okCount);
    if (cErr) cErr.textContent = String(errCount);

    if (syncStatusBar) {
      const dotClass = diag.isPreview
        ? 'bg-amber-400'
        : diag.error
          ? 'bg-rose-500'
          : !diag.online
            ? 'bg-slate-400'
            : diag.pendingKeys.length
              ? 'bg-amber-400 animate-pulse'
              : 'bg-emerald-500';
      const stateTitle = diag.isPreview
        ? 'โหมดดูตัวอย่าง'
        : diag.error
          ? `ขัดข้อง (${diag.error})`
          : !diag.online
            ? 'ออฟไลน์'
            : diag.pendingKeys.length
              ? `กำลังซิงค์ (${diag.pendingKeys.length} หมวด)`
              : 'เชื่อมต่อปกติ';
      syncStatusBar.innerHTML = `<div class="flex items-center gap-2 min-w-0"><span class="w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}"></span><span class="font-semibold text-slate-800 shrink-0">${esc(stateTitle)}</span><span class="text-slate-500 truncate">${esc(syncLineText())}</span></div><span class="shrink-0 tabular-nums text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-0.5">การเชื่อมต่อที่เปิดอยู่ ${diag.activeListeners} รายการ</span>`;
    }

    el.querySelectorAll('[data-sync-filter]').forEach(btn => {
      const on = btn.dataset.syncFilter === syncFilter;
      btn.classList.toggle('is-active', on);
      btn.classList.toggle('bg-sky-soft', on);
      btn.classList.toggle('text-brand-dark', on);
      btn.classList.toggle('font-semibold', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    const filtered = logs.filter(item => {
      if (syncFilter === 'success') return item.status === 'success';
      if (syncFilter === 'error') return item.status !== 'success';
      return true;
    });

    const copyBtn = $('#st-sync-copy', el);
    const clearBtn = $('#st-sync-clear', el);
    if (copyBtn) copyBtn.disabled = logs.length === 0;
    if (clearBtn) clearBtn.disabled = logs.length === 0;

    if (!filtered.length) {
      const emptyMsg = logs.length
        ? 'ไม่มีรายการในตัวกรองนี้'
        : 'ยังไม่มีประวัติการซิงค์ในอุปกรณ์นี้ — ระบบจะบันทึกอัตโนมัติเมื่อซิงค์สำเร็จหรือพบปัญหาการเชื่อมต่อ';
      syncLogList.innerHTML = `<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-5 text-center text-xs text-slate-500">${esc(emptyMsg)}</div>`;
      return;
    }

    syncLogList.innerHTML = filtered.map(item => {
      const isOk = item.status === 'success';
      const isOffline = item.status === 'offline';
      const boxCls = isOk
        ? 'border-emerald-200/80 bg-emerald-50/40'
        : isOffline
          ? 'border-amber-200 bg-amber-50/50'
          : 'border-rose-200 bg-rose-50/60';
      const badgeCls = isOk
        ? 'bg-emerald-100 text-emerald-800'
        : isOffline
          ? 'bg-amber-100 text-amber-900'
          : 'bg-rose-100 text-rose-800';
      const badgeText = isOk ? 'สำเร็จ' : isOffline ? 'ออฟไลน์' : 'ล้มเหลว';
      const iconName = isOk ? 'check-circle' : 'alert';
      const iconColor = isOk ? 'text-emerald-600' : isOffline ? 'text-amber-600' : 'text-rose-600';
      const countBadge = item.count !== null ? `<span class="tabular-nums text-[11px] text-slate-500">${item.count} รายการ</span>` : '';
      const codePill = item.code && item.code !== 'ok'
        ? `<code class="text-[11px] px-1.5 py-0.5 rounded bg-white/80 border border-slate-200 text-slate-700">${esc(item.code)}</code>`
        : '';
      return `<article class="rounded-xl border ${boxCls} px-3 py-2.5 text-xs space-y-1">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            ${iconSvg(iconName, { size: 15, className: `${iconColor} shrink-0` })}
            <span class="font-semibold text-slate-800 truncate">${esc(item.label)}</span>
            <span class="rounded-md px-1.5 py-0.5 text-[11px] font-semibold shrink-0 ${badgeCls}">${badgeText}</span>
            ${codePill}
            ${countBadge}
          </div>
          <time class="text-[11px] text-slate-500 tabular-nums shrink-0">${esc(fmtDateTime(item.ts))}</time>
        </div>
        ${item.detail ? `<p class="text-slate-600 pl-5 leading-relaxed">${esc(item.detail)}</p>` : ''}
      </article>`;
    }).join('');
  };

  el.querySelectorAll('[data-sync-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      syncFilter = btn.dataset.syncFilter || 'all';
      renderSyncLogSection();
    });
  });
  $('#st-sync-copy', el)?.addEventListener('click', async () => {
    const text = formatSyncLogsReport(getSyncLogs(), getSyncDiagnostics());
    try {
      await navigator.clipboard.writeText(text);
      toast('คัดลอกประวัติการซิงค์แล้ว');
    } catch {
      toast('คัดลอกไม่สำเร็จ (เบราว์เซอร์ไม่อนุญาต Clipboard)', 'err');
    }
  });
  $('#st-sync-clear', el)?.addEventListener('click', () => {
    clearSyncLogs();
    toast('ล้างประวัติการซิงค์แล้ว');
  });
  window.addEventListener('trackme:sync-log-change', renderSyncLogSection);
  window.addEventListener('online', renderSyncLogSection);
  window.addEventListener('offline', renderSyncLogSection);
  renderSyncLogSection();

  mountBackup($('#st-backup', el));
  refreshAccount();
}

export function resetSettingsState() {
  resetBackupState();
  if (!root) return;
  const pinIn = $('#st-pin', root);
  const pinConfirm = $('#st-pin-confirm', root);
  if (pinIn) pinIn.value = '';
  if (pinConfirm) pinConfirm.value = '';
  const nf = $('#st-nf-summary', root);
  if (nf && !state.uid) nf.textContent = '';
  updatePinStateFn?.();
  updateNfSummaryFn?.();
  refreshAccount();
}

registerAccountResetHook(resetSettingsState);

export function refreshAccount() {
  const el = root ? $('#st-user', root) : $('#st-user');
  const outBtn = root ? $('#st-out', root) : $('#st-out');
  const pinIn = root ? $('#st-pin', root) : $('#st-pin');
  const pinConfirm = root ? $('#st-pin-confirm', root) : $('#st-pin-confirm');
  if (pinIn) pinIn.value = '';
  if (pinConfirm) pinConfirm.value = '';
  updatePinStateFn?.();
  updateNfSummaryFn?.();
  if (typeof showPushStatusFn === 'function') void showPushStatusFn();
  if (isPreviewMode()) {
    if (el) el.textContent = 'กำลังใช้งานโหมดดูตัวอย่าง (ไม่ได้เข้าสู่ระบบ · ข้อมูลจำลองชั่วคราว)';
    if (outBtn) outBtn.textContent = 'กลับไปหน้าเข้าสู่ระบบ Google';
    return;
  }
  if (el) el.textContent = state.user ? `${state.user.displayName || ''} ${state.user.email ? '(' + state.user.email + ')' : ''}` : '';
  if (outBtn) outBtn.textContent = 'ออกจากระบบ';
}
