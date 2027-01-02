import { $, esc, fmtDate, fmtDateTime, toast, confirmDialog } from './util.js';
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
import { createSubmitLock } from './batch.js';
import { guardPreviewWrite, isPreviewMode } from './preview.js';
import { mountNavigationSettings } from './navigationSettings.js';
import { mountHomeWidgetSettings } from './homeWidgetSettings.js';
import { getBottomNavItems, readNavigationPreferences } from './navigation.js';
import { getHomeWidgetConfig, HOME_WIDGET_DEFS } from './home.js';
import { hasDevicePin, saveDevicePin, removeDevicePin } from './local-lock.js';
import { REMIND_OPTIONS, getPeriodRemindDays, setPeriodRemindDays } from './periodStats.js';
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
  sendTestLocalNotification,
  getNotificationPermissionState,
  getNotificationPreferences,
  saveNotificationPreferences,
  getNotificationSchedulerStatus,
  getCurrentBrowserSubscription,
  getRegisteredPushDevices,
  clearCurrentDeviceNotifications,
  clearPushDeviceRegistration,
  syncPeriodRemindToPush
} from './push.js';
import { getPwaInstallState, triggerPwaInstall } from './pwaInstall.js';

let root = null;
let updatePinStateFn = null;
let showPushStatusFn = null;
let updateNfSummaryFn = null;
let refreshDeviceControlsFn = null;
const selectedPushEndpoints = new Set();
let currentBrowserEndpoint = null;
let pushProbePending = false;
const pushClearLock = createSubmitLock();
let remindersFeaturePromise = null;
function loadRemindersFeature() {
  if (!remindersFeaturePromise) {
    remindersFeaturePromise = import('./reminders.js').catch(() => {
      remindersFeaturePromise = null;
      return null;
    });
  }
  return remindersFeaturePromise;
}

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
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('lock', { size: 18, className: 'text-brand' })}<span>ล็อกแอปด้วย PIN</span></h3>
        <span class="tm-badge tm-badge-neutral">อุปกรณ์นี้</span>
      </div>
      <p class="tm-helper">ใช้ PIN 4 หลักล็อกหน้าจอเมื่อให้คนอื่นยืมมือถือ · PIN เก็บเฉพาะอุปกรณ์นี้ และไม่ได้เข้ารหัสข้อมูลในบัญชี</p>
      <div class="grid grid-cols-2 gap-2"><input id="st-pin" type="password" inputmode="numeric" maxlength="4" class="input min-h-[44px] text-center tracking-[.4em] placeholder:tracking-normal" aria-label="PIN 4 หลัก" placeholder="PIN 4 หลัก"><input id="st-pin-confirm" type="password" inputmode="numeric" maxlength="4" class="input min-h-[44px] text-center tracking-[.4em] placeholder:tracking-normal" aria-label="ยืนยัน PIN 4 หลัก" placeholder="ยืนยัน PIN"></div>
      <div class="flex flex-wrap gap-2"><button id="st-pin-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} ตั้ง / เปลี่ยน PIN</button><button id="st-lock-now" class="btn btn-soft">${iconSvg('lock', { size: 15 })} ล็อกตอนนี้</button><button id="st-pin-remove" class="btn btn-ghost">${iconSvg('close', { size: 15 })} ปิด PIN</button></div>
      <p id="st-pin-state" class="tm-helper"></p>
    </div>

    <div class="card lg:col-span-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
      <div class="space-y-1.5 min-w-0">
        <h3 class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('note', { size: 18, className: 'text-brand' })}<span>โน้ตผู้ช่วย &amp; ส่ง Feedback</span></h3>
        <p class="tm-helper">ดู แก้ไข หรือลบโน้ตที่ผู้ช่วย Track Me จดไว้ และส่งความคิดเห็นหรือแจ้งปัญหาเพื่อพัฒนาแอปต่อ</p>
        <p id="st-nf-summary" class="text-xs text-slate-600"></p>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <button type="button" id="st-open-notes" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('note', { size: 14 })} ดูโน้ตทั้งหมด</button>
        <button type="button" id="st-open-feedback" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('chat', { size: 14 })} ส่ง Feedback แอป</button>
      </div>
    </div>

    <section class="card space-y-3 lg:col-span-2" aria-labelledby="st-profile-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="profile">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-profile-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('target', { size: 18, className: 'text-brand' })}<span>เป้าหมายพลังงาน &amp; มื้ออาหาร</span></h3>
            <span class="tm-badge tm-badge-info">บัญชีนี้</span>
            <span id="st-profile-summary" class="tm-badge tm-badge-info"></span>
          </div>
          <p class="tm-helper mt-0.5">คำนวณ BMI / BMR / TDEE และกำหนดมื้ออาหารของฉัน</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="profile" aria-expanded="false" aria-controls="st-profile" aria-label="ดูเพิ่มเป้าหมายพลังงานและมื้ออาหาร" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div class="space-y-3 hidden" id="st-profile"></div>
    </section>

    <section class="card space-y-4 lg:col-span-2" id="st-home-widget-settings" aria-labelledby="st-home-widget-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="home-widgets">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-home-widget-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('compass', { size: 18, className: 'text-brand' })}<span>ปรับแต่งหน้าแรก เมนู และทางลัด</span></h3>
            <span class="tm-badge tm-badge-info">บัญชีนี้</span>
            <span id="st-home-nav-summary" class="tm-badge tm-badge-info"></span>
          </div>
          <p class="tm-helper mt-1">จัดการการ์ดหน้าแรก แถบเมนูด้านล่าง เมนูเพิ่มเติม และทางลัดในหน้าเดียว</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="home-widgets" aria-expanded="false" aria-controls="st-home-and-nav-body" aria-label="ดูเพิ่มปรับแต่งหน้าแรก เมนู และทางลัด" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div id="st-home-and-nav-body" class="space-y-3 hidden">
        <details id="st-acc-hw" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5">
          <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 select-none">
            <span class="flex flex-wrap items-center gap-2 min-w-0">
              <span class="text-sm font-semibold text-slate-800">ส่วนประกอบหน้าแรก</span>
              <span id="st-hw-sub-summary" class="tm-badge tm-badge-info"></span>
            </span>
            ${detailsToggleHtml({ compact: true })}
          </summary>
          <div id="st-home-widget-controls" class="pt-3 border-t border-slate-100 mt-2"></div>
        </details>

        <div id="st-nav-customize" class="space-y-3">
          <details id="st-acc-bottom" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5">
            <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 select-none">
              <span class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="text-sm font-semibold text-slate-800">แถบเมนูด้านล่าง (มือถือ)</span>
                <span id="st-nav-bottom-summary" class="tm-badge tm-badge-info"></span>
              </span>
              ${detailsToggleHtml({ compact: true })}
            </summary>
            <div class="pt-3 border-t border-slate-100 mt-2 space-y-3">
              <p class="tm-helper">เลือกสูงสุด 4 เมนูผ่าน Dropdown · ปุ่มบันทึกด่วน (+) อยู่ตรงกลางแบบคงที่</p>
              <div id="st-nav-bottom-preview" class="nav-preview-bar" aria-label="ตัวอย่างแถบเมนูด้านล่าง"></div>
              <div id="st-nav-bottom-list" class="space-y-2"></div>
              <div>
                <label class="lbl" for="st-nav-landing">หน้าเริ่มต้นเมื่อเปิดแอป</label>
                <select id="st-nav-landing" class="input min-h-[44px]"></select>
              </div>
            </div>
          </details>

          <details id="st-acc-favs" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5">
            <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 select-none">
              <span class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="text-sm font-semibold text-slate-800">ทางลัดบนหน้าหลัก</span>
                <span id="st-nav-fav-summary" class="tm-badge tm-badge-info"></span>
              </span>
              ${detailsToggleHtml({ compact: true })}
            </summary>
            <div class="pt-3 border-t border-slate-100 mt-2 space-y-3">
              <p class="tm-helper">เลือกผ่าน Dropdown เพิ่มทางลัดได้สูงสุด 8 รายการ และสลับลำดับได้</p>
              <div id="st-nav-fav-add-wrap"></div>
              <div id="st-nav-favorites" class="nav-pref-list"></div>
            </div>
          </details>

          <details id="st-acc-more" class="tm-details rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5">
            <summary class="tm-details-summary cursor-pointer min-h-[44px] flex items-center justify-between gap-2 select-none">
              <span class="flex flex-wrap items-center gap-2 min-w-0">
                <span class="text-sm font-semibold text-slate-800">ลำดับเมนู &amp; เปิด/ปิดโมดูล</span>
                <span id="st-nav-more-summary" class="tm-badge tm-badge-info"></span>
              </span>
              ${detailsToggleHtml({ compact: true })}
            </summary>
            <div class="pt-3 border-t border-slate-100 mt-2 space-y-2.5">
              <p class="tm-helper">จัดลำดับครั้งเดียวใช้ร่วมกันทั้ง <b>เว็บ (แถบด้านข้าง)</b>, <b>ปุ่ม + บนมือถือ</b> และ <b>แถบเมนูย่อย</b> · ติ๊กเปิด/ปิดและลากเรียงในแถวเดียว (ข้อมูลเดิมไม่ถูกลบ)</p>
              <div id="st-nav-more-list" class="nav-pref-list"></div>
              <div class="pt-2 border-t border-slate-100">
                <div id="st-nav-chat-control"></div>
              </div>
            </div>
          </details>

          <div class="rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p id="st-nav-dirty-note" class="text-xs text-slate-500">บันทึกเป็นปัจจุบันแล้ว (ซิงค์ข้ามอุปกรณ์เมื่อล็อกอิน)</p>
              <p class="tm-helper" id="st-nav-storage-note">การปรับแต่งเมนูจะไม่เปลี่ยนข้อมูลสุขภาพหรือบัญชี</p>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
              <button type="button" id="st-nav-reset" class="btn btn-danger-soft btn-sm min-h-[40px]">${iconSvg('cycle', { size: 14 })} รีเซ็ตเมนูเป็นค่าเริ่มต้น</button>
              <div class="flex flex-wrap items-center gap-2 ml-auto">
                <button type="button" id="st-nav-discard" class="btn btn-ghost btn-sm min-h-[40px] hidden">ยกเลิก</button>
                <button type="button" id="st-nav-save" class="btn btn-primary btn-sm min-h-[40px]" disabled>${iconSvg('save', { size: 14 })} บันทึกการตั้งค่าเมนู</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="st-push-card" class="card space-y-3 lg:col-span-2" aria-labelledby="st-push-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="push">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-push-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('notifications', { size: 18, className: 'text-brand' })}<span>การแจ้งเตือน</span></h3>
            <span class="tm-badge tm-badge-neutral">บัญชีนี้ + อุปกรณ์นี้</span>
            <span id="st-push-summary" class="tm-badge tm-badge-info"></span>
          </div>
          <p class="tm-helper mt-0.5">ตั้งค่าสิทธิ์ ช่องทาง เวลารายวัน ล้างแจ้งเตือนค้าง และจัดการอุปกรณ์ Push</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="push" aria-expanded="false" aria-controls="st-push-body" aria-label="ดูเพิ่มการแจ้งเตือน" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div id="st-push-body" class="space-y-3 hidden">
        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] text-slate-600 space-y-1 leading-relaxed">
          <p><b>1. ในแอป (In-app):</b> แสดงแถบเตือน กระดิ่ง และปฏิทินหน้าหลักเมื่อเปิดแอป</p>
          <p><b>2. เบราว์เซอร์ (Browser Notification):</b> แจ้งเตือนเมื่อเปิดแท็บแอปไว้และอนุญาตสิทธิ์แล้ว</p>
          <p><b>3. รายวันอัตโนมัติ (Background Push):</b> ส่งสรุปรายวันเวลา <b>12:15 น. ICT</b> ผ่าน GitHub Actions เมื่อตั้งค่า VAPID &amp; Secrets ครบ (ไม่รองรับการส่ง Push แบบเรียลไทม์รายนาทีเมื่อปิดเบราว์เซอร์บน GitHub Pages)</p>
        </div>
        <div id="st-notif-perm-box" class="rounded-xl border border-slate-200 bg-white p-2.5 text-xs space-y-1"></div>
        <label class="flex items-start gap-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 cursor-pointer">
          <input type="checkbox" id="st-push-hide-details" class="mt-0.5 w-4 h-4 accent-brand shrink-0">
          <span><b>ซ่อนรายละเอียดส่วนตัวบนหน้าจอล็อก (แนะนำ)</b><br><span class="text-[11px] text-slate-500">แสดงเฉพาะจำนวนรายการรวมบนแจ้งเตือน เพื่อไม่ให้ข้อมูลรอบเดือน สุขภาพ หรือนัดหมายแสดงบนหน้าจอล็อก</span></span>
        </label>
        <div id="st-notif-prefs" class="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5 text-xs">
          <p class="font-semibold text-slate-700">ช่องทาง &amp; เวลามาตรฐาน (สำหรับรายการไม่ระบุเวลา)</p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label class="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-200 bg-white px-2.5 cursor-pointer">
              <input type="checkbox" id="st-notif-inapp" class="w-4 h-4 accent-brand shrink-0">
              <span>แจ้งเตือนในแอป</span>
            </label>
            <label class="flex items-center gap-2 min-h-[44px] rounded-lg border border-slate-200 bg-white px-2.5 cursor-pointer">
              <input type="checkbox" id="st-notif-browser" class="w-4 h-4 accent-brand shrink-0">
              <span>แจ้งเตือนบนเบราว์เซอร์</span>
            </label>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label for="st-notif-time" class="text-slate-700 font-medium">เวลาแจ้งเตือนรายการทั้งวัน (เวลาเครื่อง)</label>
            <input type="time" id="st-notif-time" class="input !w-auto min-h-[44px] text-xs tabular-nums" value="09:00">
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label for="st-period-days" class="text-slate-700 font-medium">เตือนรอบเดือนล่วงหน้า</label>
            <select id="st-period-days" class="input !w-auto min-h-[44px] text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
          </div>
          <div class="space-y-1.5">
            <p class="text-[11px] font-semibold text-slate-600">หมวดหมู่ที่ต้องการรับแจ้งเตือน</p>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <label class="flex items-center gap-1.5 min-h-[38px] cursor-pointer"><input type="checkbox" data-notif-cat="reminders" class="w-4 h-4 accent-brand"><span>เตือน &amp; นัดหมาย</span></label>
              <label class="flex items-center gap-1.5 min-h-[38px] cursor-pointer"><input type="checkbox" data-notif-cat="period" class="w-4 h-4 accent-brand"><span>รอบเดือน</span></label>
              <label class="flex items-center gap-1.5 min-h-[38px] cursor-pointer"><input type="checkbox" data-notif-cat="inventory" class="w-4 h-4 accent-brand"><span>ของใช้ &amp; สต๊อก</span></label>
              <label class="flex items-center gap-1.5 min-h-[38px] cursor-pointer"><input type="checkbox" data-notif-cat="bills" class="w-4 h-4 accent-brand"><span>บิลประจำ</span></label>
              <label class="flex items-center gap-1.5 min-h-[38px] cursor-pointer"><input type="checkbox" data-notif-cat="workouts" class="w-4 h-4 accent-brand"><span>ออกกำลังกาย</span></label>
            </div>
          </div>
          <div class="flex justify-end">
            <button type="button" id="st-notif-prefs-save" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('save', { size: 14 })} บันทึกการตั้งค่าแจ้งเตือน</button>
          </div>
        </div>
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
        <div id="st-notif-diag" class="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] text-slate-600 space-y-1 tabular-nums"></div>

        <section id="st-device-clear-card" class="space-y-3 pt-2 border-t border-slate-200" aria-labelledby="st-device-clear-title">
          <div>
            <h4 id="st-device-clear-title" class="text-sm font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('trash', { size: 15, className: 'text-rose-600' })}<span>ล้างแจ้งเตือนที่ค้าง &amp; จัดการอุปกรณ์ Push</span></h4>
            <p class="text-[11px] text-slate-500 mt-0.5">แยกระหว่างการล้างบนอุปกรณ์นี้ การรับทราบแจ้งเตือนรอบนี้ของบัญชี และการถอดอุปกรณ์ออกจาก Web Push</p>
          </div>
          <div class="grid gap-2.5 sm:grid-cols-2">
            <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2.5">
              <div class="space-y-1">
                <p class="text-xs font-semibold text-slate-800">บนอุปกรณ์นี้ (Local)</p>
                <p class="text-[11px] text-slate-500">ปิดแจ้งเตือนที่ค้างในเบราว์เซอร์เครื่องนี้ และล้างประวัติแจ้งเตือนเฉพาะเครื่องนี้ โดยไม่กระทบข้อมูลอื่น</p>
              </div>
              <button id="st-clear-device-notifs" type="button" class="btn btn-soft btn-sm min-h-[44px] w-full text-xs">${iconSvg('check-circle', { size: 14 })}<span>ล้างแจ้งเตือนบนเครื่องนี้</span></button>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2.5">
              <div class="space-y-1">
                <p class="text-xs font-semibold text-slate-800">รายการค้างรอบปัจจุบัน (<span id="st-ack-due-count">0</span>)</p>
                <p class="text-[11px] text-slate-500">รับทราบและซ่อนแจ้งเตือนที่ถึงกำหนดตอนนี้ทั้งหมดในบัญชี โดยไม่ลบรายการจริงหรือปิด Web Push</p>
              </div>
              <button id="st-ack-all-due" type="button" class="btn btn-outline btn-sm min-h-[44px] w-full text-xs" disabled>${iconSvg('check', { size: 14 })}<span>ปิดแจ้งเตือนค้างรอบนี้ทั้งหมด</span></button>
            </div>
          </div>
          <div id="st-push-devices-wrap"></div>
        </section>

        <div class="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button type="button" data-page-go="notifications" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('notifications', { size: 14 })}<span>ดูแจ้งเตือนที่ถึงกำหนด</span></button>
          <button type="button" data-page-go="remind" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('remind', { size: 14 })}<span>จัดการรายการเตือน</span></button>
        </div>
      </div>
    </section>

    <section class="card space-y-3 lg:col-span-2" id="st-backup-card" aria-labelledby="st-backup-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="backup">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-backup-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('archive', { size: 18, className: 'text-brand' })}<span>สำรอง &amp; กู้คืนข้อมูล</span></h3>
            <span class="tm-badge tm-badge-info">บัญชีนี้</span>
            <span class="tm-badge tm-badge-neutral">JSON · ไม่รวมคีย์/Push Token</span>
          </div>
          <p class="tm-helper mt-0.5">ส่งออกข้อมูลทั้งบัญชีเป็นไฟล์ JSON หรือนำเข้าจากไฟล์สำรอง</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="backup" aria-expanded="false" aria-controls="st-backup" aria-label="ดูเพิ่มสำรองและกู้คืนข้อมูล" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div class="space-y-3 hidden" id="st-backup"></div>
    </section>

    <section class="card space-y-3 lg:col-span-2" id="st-api-keys" aria-labelledby="st-keys-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="api-keys">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-keys-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('key', { size: 18, className: 'text-brand' })}<span>คีย์เชื่อมต่อ (ตัวเลือก)</span></h3>
            <span class="tm-badge tm-badge-neutral">อุปกรณ์นี้</span>
            <span id="st-keys-summary" class="tm-badge tm-badge-info tabular-nums"></span>
          </div>
          <p class="tm-helper mt-0.5">จัดคีย์ที่นี่เป็นหมวดเดียวกัน · เก็บเฉพาะเบราว์เซอร์อุปกรณ์นี้ ไม่ซิงค์และไม่อยู่ในไฟล์สำรอง</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="api-keys" aria-expanded="false" aria-controls="st-keys-body" aria-label="ดูเพิ่มคีย์เชื่อมต่อ" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div id="st-keys-body" class="space-y-3 hidden">
        <details id="st-keys-details" open class="tm-details rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
          <summary class="tm-details-summary cursor-pointer min-h-[44px] text-xs font-semibold text-slate-700 select-none"><span>เปิดดู / ตั้งค่า API Keys (Gemini, Groq, OpenRouter, USDA)</span>${detailsToggleHtml({ compact: true })}</summary>
          <div class="mt-3 space-y-3">
            <section class="rounded-xl border border-[#E4E8F3] bg-[#FFF9E6] p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800 inline-flex items-center gap-1.5">${iconSvg('wand', { size: 15, className: 'text-slate-800' })}<span>Gemini</span></h4><p class="tm-helper">ใช้ถ่ายรูปอาหาร/ฉลาก สแกนซองอาหารสัตว์เลี้ยง อ่านผลตรวจ และประมาณโภชนาการ · ค้นหาโมเดลที่บัญชีรองรับและสลับอัตโนมัติ (timeout 35 วิ)</p><input type="password" id="st-key" class="input min-h-[44px]" aria-label="Gemini API Key" placeholder="Gemini API Key" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-key-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ Gemini</button><button id="st-key-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-key-status" class="text-xs text-slate-500"></p></section>
            <section class="rounded-xl border border-[#D0DBF7] bg-[#D0DBF7]/35 p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800">Groq AI (สำรอง)</h4><p class="tm-helper">ระบบค้นหารุ่นข้อความ/ภาพที่บัญชีใช้งานได้ แล้วใช้เป็นแหล่งสำรองถัดจาก Gemini</p><input type="password" id="st-groq" class="input min-h-[44px]" aria-label="Groq API Key" placeholder="Groq API Key" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-groq-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ Groq</button><button id="st-groq-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-groq-status" class="text-xs text-slate-500"></p></section>
            <section class="rounded-xl border border-slate-200 bg-white p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800">OpenRouter AI (สำรองแบบเลือกโมเดลฟรี)</h4><p class="tm-helper">ระบบค้นหาโมเดลฟรีที่รองรับเครื่องมืออัตโนมัติ · ขอคีย์ได้ที่ <a class="underline" href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">openrouter.ai</a></p><input type="password" id="st-openrouter" class="input min-h-[44px]" aria-label="OpenRouter API Key" placeholder="OpenRouter API Key (ไม่บังคับ)" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-openrouter-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ OpenRouter</button><button id="st-openrouter-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-openrouter-status" class="text-xs text-slate-500"></p></section>
            <p class="tm-helper">ลำดับสำรอง AI: Gemini → Groq → OpenRouter (เลือกเฉพาะโมเดลฟรี) · ค้นหาโภชนาการ: คลังในเครื่อง → USDA → Open Food Facts → AI · งานอ่านฉลากใช้ OCR ในเครื่องเมื่อโควตา AI เต็ม</p>
            <section class="rounded-xl border border-[#D7EBF6] bg-[#E3F1FB] p-3 space-y-2"><h4 class="font-semibold text-sm text-slate-800 inline-flex items-center gap-1.5">${iconSvg('database', { size: 15, className: 'text-slate-800' })}<span>USDA FoodData Central</span></h4><p class="tm-helper">ค้นหาข้อมูลโภชนาการได้ทันที หรือใส่คีย์ฟรีของตัวเองเพื่อเพิ่มโควตาได้ที่ <a class="underline" href="https://fdc.nal.usda.gov/api-key-signup/" target="_blank" rel="noopener noreferrer">fdc.nal.usda.gov</a></p><input type="password" id="st-usda" class="input min-h-[44px]" aria-label="USDA API Key" placeholder="USDA API Key (เว้นว่างเพื่อใช้ค่าเริ่มต้น)" autocomplete="off"><div class="flex flex-wrap gap-2"><button id="st-usda-save" class="btn btn-primary">${iconSvg('save', { size: 15 })} บันทึกคีย์ USDA</button><button id="st-usda-test" class="btn btn-soft">${iconSvg('zap', { size: 15 })} ทดสอบการเชื่อมต่อ</button></div><p id="st-usda-status" class="text-xs text-slate-500"></p></section>
            <details class="tm-details rounded-xl border border-slate-200 bg-white/80 p-2.5">
              <summary class="tm-details-summary cursor-pointer min-h-[44px] text-xs font-semibold text-slate-600 select-none"><span>รายละเอียดเพิ่มเติมเกี่ยวกับระบบสำรอง AI</span>${detailsToggleHtml({ compact: true })}</summary>
              <p class="mt-2 text-xs text-slate-500 leading-relaxed">Google Search เปิดแยกเป็นลิงก์ · Google Custom Search API ปิดรับผู้ใช้ใหม่ · ChatGPT API ไม่รวมในแผนฟรีจึงไม่เรียกใช้งาน · OpenRouter ใช้เฉพาะโมเดลฟรีและไม่มีการสร้างคีย์ให้แทน</p>
            </details>
          </div>
        </details>
      </div>
    </section>

    <section class="card space-y-3 lg:col-span-2" id="st-sync-log-card" aria-labelledby="st-sync-log-title">
      <header class="flex items-start justify-between gap-3 cursor-pointer" data-st-header="sync-log">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h3 id="st-sync-log-title" class="font-bold text-slate-800 inline-flex items-center gap-2">${iconSvg('cycle', { size: 18, className: 'text-brand' })}<span>ประวัติการซิงค์ข้อมูล (Sync Log)</span></h3>
            <span class="tm-badge tm-badge-neutral">อุปกรณ์นี้</span>
            <span id="st-sync-summary" class="tm-badge tm-badge-info tabular-nums"></span>
          </div>
          <p class="tm-helper mt-0.5">ตรวจสอบประวัติการซิงค์สำเร็จ/ล้มเหลวและสถานะเครือข่าย เพื่อช่วยวินิจฉัยปัญหาการเชื่อมต่อ (เก็บเฉพาะอุปกรณ์นี้)</p>
        </div>
        <button type="button" class="pl-collapse-btn shrink-0" data-st-collapse="sync-log" aria-expanded="false" aria-controls="st-sync-log-body" aria-label="ดูเพิ่มประวัติการซิงค์ข้อมูล" title="ดูเพิ่ม">${iconSvg('chevron-down', { size: 16 })}</button>
      </header>
      <div id="st-sync-log-body" class="space-y-3 hidden">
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
    sumEl.textContent = active.length ? `ตั้งค่าแล้ว ${active.length} คีย์ (${active.join(', ')})` : 'ยังไม่ได้ใส่คีย์เสริม';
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

  const setAccordionOpen = (key, open) => {
    const btn = el.querySelector(`[data-st-collapse="${key}"]`);
    const targetId = btn?.getAttribute('aria-controls');
    const targetEl = targetId ? $('#' + targetId, el) : null;
    if (!btn || !targetEl) return;
    const nextCollapsed = !open;
    const baseLabel = (btn.getAttribute('aria-label') || '').replace(/^(ซ่อน|ดูเพิ่ม|หุบ|กาง)/, '') || 'ส่วนนี้';
    targetEl.classList.toggle('hidden', nextCollapsed);
    btn.setAttribute('aria-expanded', String(!nextCollapsed));
    btn.setAttribute('aria-label', `${nextCollapsed ? 'ดูเพิ่ม' : 'ซ่อน'}${baseLabel}`);
    btn.title = nextCollapsed ? 'ดูเพิ่ม' : 'ซ่อน';
    btn.innerHTML = iconSvg(nextCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 });
  };

  el.querySelectorAll('[data-st-collapse]').forEach(btn => {
    const key = btn.dataset.stCollapse;
    const targetId = btn.getAttribute('aria-controls');
    const targetEl = targetId ? $('#' + targetId, el) : null;
    if (!targetEl) return;
    btn.addEventListener('click', event => {
      event.stopPropagation();
      const nextOpen = targetEl.classList.contains('hidden');
      setAccordionOpen(key, nextOpen);
    });
  });

  el.querySelectorAll('[data-st-header]').forEach(headerEl => {
    headerEl.addEventListener('click', event => {
      if (event.target.closest('button, a, input, select')) return;
      const key = headerEl.dataset.stHeader;
      const btn = el.querySelector(`[data-st-collapse="${key}"]`);
      const targetId = btn?.getAttribute('aria-controls');
      const targetEl = targetId ? $('#' + targetId, el) : null;
      if (!targetEl) return;
      setAccordionOpen(key, targetEl.classList.contains('hidden'));
    });
  });

  const updateAccordionSummaries = () => {
    const profSum = $('#st-profile-summary', el);
    if (profSum) {
      const kcal = Number(state.profile?.calorieGoal || state.profile?.tdee);
      const wt = Number(state.profile?.weight);
      profSum.textContent = kcal > 0
        ? `เป้า ${Math.round(kcal).toLocaleString('th-TH')} kcal`
        : wt > 0 ? `น้ำหนัก ${wt} กก.` : 'ยังไม่ได้ตั้งเป้าหมาย';
    }
    const navSum = $('#st-home-nav-summary', el);
    const hw = getHomeWidgetConfig();
    const shownWidgets = hw.order.filter(id => HOME_WIDGET_DEFS.some(w => w.id === id) && !hw.hidden.has(id)).length;
    const prefs = readNavigationPreferences(state.uid);
    const bottomCount = getBottomNavItems(prefs).length;
    const hiddenCount = Array.isArray(prefs.hiddenModules) ? prefs.hiddenModules.length : 0;
    if (navSum) {
      navSum.textContent = `หน้าแรก ${shownWidgets}/${HOME_WIDGET_DEFS.length} · แถบล่าง ${bottomCount}${hiddenCount ? ` · ซ่อน ${hiddenCount}` : ''}`;
    }
    const hwSub = $('#st-hw-sub-summary', el);
    if (hwSub) hwSub.textContent = `${shownWidgets}/${HOME_WIDGET_DEFS.length} ส่วน`;
  };
  updateAccordionSummaries();
  window.addEventListener('trackme:settings-summary', updateAccordionSummaries);
  window.addEventListener('trackme:navigation-change', updateAccordionSummaries);
  window.addEventListener('trackme:focus', event => {
    if (event.detail?.tab !== 'settings' || !event.detail?.focusId) return;
    const target = document.getElementById(event.detail.focusId);
    if (!target || !el.contains(target)) return;
    const hiddenPanel = target.classList?.contains('hidden')
      ? target
      : target.querySelector?.('.hidden[id]') || target.closest('.hidden[id]');
    const panelId = hiddenPanel?.id;
    const collapseBtn = panelId ? el.querySelector(`[aria-controls="${panelId}"][data-st-collapse]`) : target.querySelector?.('[data-st-collapse]');
    if (collapseBtn?.dataset.stCollapse) {
      setAccordionOpen(collapseBtn.dataset.stCollapse, true);
    }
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

  const permBox = $('#st-notif-perm-box', el);
  const diagBox = $('#st-notif-diag', el);
  const inAppChk = $('#st-notif-inapp', el);
  const browserChk = $('#st-notif-browser', el);
  const timeInput = $('#st-notif-time', el);
  const periodDaysSelect = $('#st-period-days', el);
  const savePrefsBtn = $('#st-notif-prefs-save', el);
  const testBtn = $('#st-push-test', el);
  const ackCountEl = $('#st-ack-due-count', el);
  const ackAllBtn = $('#st-ack-all-due', el);
  const clearDeviceBtn = $('#st-clear-device-notifs', el);
  const pushDevicesWrap = $('#st-push-devices-wrap', el);

  const syncPrefsForm = () => {
    const prefs = getNotificationPreferences();
    const permMeta = getNotificationPermissionState();
    if (inAppChk?.isConnected) inAppChk.checked = prefs.inAppEnabled;
    if (browserChk?.isConnected) {
      browserChk.checked = permMeta.permission === 'granted' && prefs.browserEnabled;
      browserChk.disabled = permMeta.permission !== 'granted';
    }
    if (timeInput?.isConnected) timeInput.value = prefs.preferredTime;
    if (periodDaysSelect?.isConnected) periodDaysSelect.value = String(getPeriodRemindDays());
    el.querySelectorAll('[data-notif-cat]').forEach(chk => {
      const cat = chk.dataset.notifCat;
      if (cat && Object.prototype.hasOwnProperty.call(prefs.categories, cat)) {
        chk.checked = Boolean(prefs.categories[cat]);
      }
    });
  };

  if (periodDaysSelect) {
    periodDaysSelect.addEventListener('change', () => {
      setPeriodRemindDays(periodDaysSelect.value);
      void import('./period.js').then(m => m.checkReminder?.());
      void loadRemindersFeature().then(m => m?.renderReminders?.());
      syncPeriodRemindToPush();
      toast('อัปเดตการเตือนรอบเดือนแล้ว');
    });
  }

  if (savePrefsBtn) {
    savePrefsBtn.addEventListener('click', async () => {
      savePrefsBtn.disabled = true;
      try {
        const categories = {};
        el.querySelectorAll('[data-notif-cat]').forEach(chk => {
          if (chk.dataset.notifCat) categories[chk.dataset.notifCat] = Boolean(chk.checked);
        });
        if (periodDaysSelect?.isConnected) {
          setPeriodRemindDays(periodDaysSelect.value);
          syncPeriodRemindToPush();
        }
        const permMeta = getNotificationPermissionState();
        await saveNotificationPreferences({
          inAppEnabled: Boolean(inAppChk?.checked),
          browserEnabled: permMeta.permission === 'granted' && Boolean(browserChk?.checked),
          preferredTime: timeInput?.value || '09:00',
          categories
        });
        void import('./period.js').then(m => m.checkReminder?.());
        void loadRemindersFeature().then(m => m?.renderReminders?.());
        toast('บันทึกการตั้งค่าแจ้งเตือนแล้ว');
        await showPushStatus();
      } catch (err) {
        toast('บันทึกการตั้งค่าไม่สำเร็จ: ' + (err?.message || 'เกิดข้อผิดพลาด'), 'err');
      } finally {
        savePrefsBtn.disabled = false;
      }
    });
  }

  const showPushStatus = async () => {
    if (!ns?.isConnected) return;
    if (hideDetailsChk?.isConnected) hideDetailsChk.checked = getPushHideDetails();
    syncPrefsForm();
    const st = await getPushStatus();
    if (!ns.isConnected) return;
    const permMeta = st.permissionMeta || getNotificationPermissionState();
    const sched = st.schedulerStatus || getNotificationSchedulerStatus();
    const syncDiag = getSyncDiagnostics();

    if (permBox?.isConnected) {
      const toneCls = permMeta.tone === 'ok'
        ? 'text-emerald-700'
        : permMeta.tone === 'err'
          ? 'text-rose-700'
          : permMeta.tone === 'warn'
            ? 'text-amber-800'
            : 'text-slate-600';
      permBox.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2"><span class="font-semibold text-slate-700">สิทธิ์เบราว์เซอร์</span><span class="font-semibold ${toneCls}">${esc(permMeta.label)}</span></div><p class="text-[11px] text-slate-500 leading-relaxed">${esc(permMeta.hint)}</p>`;
    }

    if (iosGuide) iosGuide.classList.toggle('hidden', !(isIosDevice() && !isStandalonePwa()));
    if (!st.supported) {
      ns.className = 'text-xs text-slate-500';
      ns.textContent = st.needsIosInstall
        ? 'ต้องเพิ่มแอปลงหน้าจอโฮม (Add to Home Screen) ก่อนเปิดรับแจ้งเตือนบน iOS'
        : 'เบราว์เซอร์นี้ไม่รองรับ Web Push Notification (ต้องเปิดผ่าน HTTPS)';
      disableBtn.classList.add('hidden');
    } else if (st.subscribedHere) {
      ns.className = 'text-xs text-green-700 font-medium';
      ns.textContent = `ลงทะเบียนรับ Push รายวัน 12:15 น. บนอุปกรณ์นี้แล้ว (รวม ${st.totalDevices} อุปกรณ์ · ทำงานเมื่อตั้งค่า GitHub Actions ครบ)`;
      enableBtn.innerHTML = `${iconSvg('cycle', { size: 15 })} อัปเดตการรับแจ้งเตือน`;
      disableBtn.classList.remove('hidden');
    } else {
      const permMsg = st.permission === 'denied'
        ? 'ถูกบล็อกในเบราว์เซอร์ (เปิดอนุญาตในการตั้งค่าเบราว์เซอร์ก่อน)'
        : 'ยังไม่ได้ลงทะเบียน Push รายวันบนเครื่องนี้';
      ns.className = st.permission === 'denied' ? 'text-xs text-rose-600' : 'text-xs text-slate-500';
      ns.textContent = `สถานะ Push: ${permMsg}${st.totalDevices ? ` · มีอุปกรณ์อื่นลงทะเบียนไว้ ${st.totalDevices} เครื่อง` : ''}`;
      enableBtn.innerHTML = `${iconSvg('notifications', { size: 15 })} เปิดรับการแจ้งเตือน`;
      disableBtn.classList.toggle('hidden', st.totalDevices === 0);
    }

    const pushSummary = $('#st-push-summary', el);
    if (pushSummary?.isConnected) {
      const summaryParts = [permMeta.label];
      if (st.totalDevices > 0) summaryParts.push(`Push ${st.totalDevices} เครื่อง`);
      pushSummary.textContent = summaryParts.join(' · ');
      pushSummary.className = permMeta.tone === 'ok'
        ? 'tm-badge tm-badge-success'
        : permMeta.tone === 'err'
          ? 'tm-badge tm-badge-error'
          : 'tm-badge tm-badge-warning';
    }

    if (diagBox?.isConnected) {
      const schedLabel = sched.status === 'active'
        ? 'กำลังติดตามเมื่อเปิดแอป'
        : sched.status === 'paused'
          ? 'พักการแจ้งเตือนชั่วคราว'
          : sched.status === 'blocked'
            ? 'ถูกบล็อกสิทธิ์ในเบราว์เซอร์'
            : sched.status === 'error'
              ? 'มีข้อผิดพลาดชั่วคราว'
              : 'พร้อมตรวจสอบ';
      const lastCheckedText = sched.lastCheckedAt ? fmtDateTime(Date.parse(sched.lastCheckedAt)) : 'ยังไม่ตรวจสอบ';
      diagBox.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-1"><span>สถานะตัวเช็กแจ้งเตือน:</span><b class="text-slate-800">${esc(schedLabel)}</b></div>
        <div class="flex flex-wrap items-center justify-between gap-1"><span>ตรวจสอบล่าสุด:</span><span>${esc(lastCheckedText)}</span></div>
        <div class="flex flex-wrap items-center justify-between gap-1"><span>ถึงกำหนด / เลยกำหนด:</span><span>${sched.dueCount || 0} / ${sched.missedCount || 0} รายการ</span></div>
        <div class="flex flex-wrap items-center justify-between gap-1"><span>สถานะซิงค์:</span><span>${esc(syncDiag.isPreview ? 'โหมดตัวอย่าง (ยังไม่ซิงค์)' : syncLineText())}</span></div>
        ${sched.error ? `<p class="text-rose-700 font-medium pt-0.5">${esc(sched.error)}</p>` : ''}`;
    }
    await refreshDeviceControls();
  };

  const renderPushDevicesBox = () => {
    if (!pushDevicesWrap?.isConnected) return;
    if (isPreviewMode() || !state.uid) {
      pushDevicesWrap.innerHTML = '';
      return;
    }
    const pushDevices = typeof getRegisteredPushDevices === 'function' ? getRegisteredPushDevices(currentBrowserEndpoint) : [];
    const validPushEndpoints = new Set(pushDevices.map(d => d.endpoint));
    selectedPushEndpoints.forEach(ep => { if (!validPushEndpoints.has(ep)) selectedPushEndpoints.delete(ep); });
    if (!pushProbePending && pushDevices.length > 0 && typeof getCurrentBrowserSubscription === 'function') {
      pushProbePending = true;
      const probeUid = state.uid;
      const probeEpoch = getAuthEpoch();
      void getCurrentBrowserSubscription()
        .then(sub => {
          pushProbePending = false;
          const ep = sub?.endpoint || null;
          if (ep !== currentBrowserEndpoint && el.isConnected && isAuthEpochCurrent(probeEpoch, probeUid)) {
            currentBrowserEndpoint = ep;
            renderPushDevicesBox();
          }
        })
        .catch(() => { pushProbePending = false; });
    }
    const hasCurrentPush = pushDevices.some(d => d.isCurrentDevice);
    pushDevicesWrap.innerHTML = `<div id="st-push-devices-box" class="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs font-semibold text-slate-800">อุปกรณ์ที่ลงทะเบียนรับ Web Push (${pushDevices.length})</p>
        <div class="flex flex-wrap items-center gap-1.5">
          <button id="st-clear-push-current" type="button" class="btn btn-soft btn-sm min-h-[44px] text-xs" ${hasCurrentPush ? '' : 'disabled'}>ถอดอุปกรณ์นี้</button>
          <button id="st-clear-push-selected" type="button" class="btn btn-outline btn-sm min-h-[44px] text-xs" ${selectedPushEndpoints.size ? '' : 'disabled'}>ล้างที่เลือก (${selectedPushEndpoints.size})</button>
          <button id="st-clear-push-all" type="button" class="btn btn-danger-soft btn-sm min-h-[44px] text-xs" ${pushDevices.length ? '' : 'disabled'}>ล้างทุกอุปกรณ์</button>
        </div>
      </div>
      ${pushDevices.length ? `<div class="space-y-1.5">${pushDevices.map(dev => `
        <label class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 cursor-pointer min-h-[44px]">
          <span class="flex items-center gap-2 min-w-0">
            <input type="checkbox" data-st-push-dev="${esc(dev.endpoint)}" ${selectedPushEndpoints.has(dev.endpoint) ? 'checked' : ''}>
            <span class="min-w-0">
              <b class="text-xs text-slate-800 block truncate">${esc(dev.label)}</b>
              <span class="text-[11px] text-slate-500">${esc(dev.shortId)}${dev.updatedAt ? ` · ${esc(fmtDate(String(dev.updatedAt).slice(0, 10)))}` : ''}</span>
            </span>
          </span>
          ${dev.isCurrentDevice ? '<span class="text-[11px] px-2 py-0.5 rounded-md bg-sky-soft text-brand-dark font-semibold shrink-0">เครื่องนี้</span>' : ''}
        </label>`).join('')}</div>`
      : '<p class="text-xs text-slate-500">ยังไม่มีอุปกรณ์ที่ลงทะเบียนรับ Web Push ในบัญชีนี้</p>'}
      <p class="text-[11px] text-slate-500">หมายเหตุ: การถอดอุปกรณ์จะหยุดรับ Web Push รอบถัดไป แต่ข้อความที่ระบบปฏิบัติการแสดงบนอุปกรณ์อื่นไปแล้วไม่สามารถสั่งลบข้ามเครื่องผ่านมาตรฐาน Web Push ได้</p>
    </div>`;
  };

  const refreshDueCounter = async () => {
    if (!el.isConnected) return;
    if (!state.uid) {
      if (ackCountEl?.isConnected) ackCountEl.textContent = '0';
      if (ackAllBtn?.isConnected) ackAllBtn.disabled = true;
      return;
    }
    const uid = state.uid;
    const epoch = getAuthEpoch();
    try {
      const remMod = await loadRemindersFeature();
      if (!el.isConnected || !isAuthEpochCurrent(epoch, uid) || typeof localStorage === 'undefined') return;
      const count = remMod?.collectReminders ? remMod.collectReminders().length : 0;
      if (ackCountEl?.isConnected) ackCountEl.textContent = String(count);
      if (ackAllBtn?.isConnected) ackAllBtn.disabled = count === 0;
    } catch {
      /* ignore async teardown races */
    }
  };

  const refreshDeviceControls = async () => {
    renderPushDevicesBox();
    await refreshDueCounter();
  };

  showPushStatusFn = showPushStatus;
  refreshDeviceControlsFn = refreshDeviceControls;

  clearDeviceBtn?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'ล้างแจ้งเตือนที่ค้างบนอุปกรณ์นี้?',
      message: 'ระบบจะปิดการแจ้งเตือนที่ยังค้างอยู่ในถาดเบราว์เซอร์ของเครื่องนี้ และรีเซ็ตประวัติการแจ้งเตือนเฉพาะเครื่องนี้ (ไม่ลบข้อมูลบันทึกหรือค่า Push ของบัญชี)',
      confirmText: 'ล้างบนเครื่องนี้',
      cancelText: 'ยกเลิก',
      danger: false
    });
    if (!ok) return;
    await pushClearLock.run('st-clear-device-notifs', async () => {
      clearDeviceBtn.disabled = true;
      try {
        const res = await clearCurrentDeviceNotifications();
        toast(res.closedCount > 0
          ? `ปิดแจ้งเตือนค้าง ${res.closedCount} รายการ และล้างประวัติแจ้งเตือนบนเครื่องนี้แล้ว`
          : 'ล้างประวัติแจ้งเตือนบนเครื่องนี้แล้ว');
        await showPushStatus();
      } catch (err) {
        toast('ล้างแจ้งเตือนบนเครื่องไม่สำเร็จ: ' + (err?.message || 'ไม่ทราบสาเหตุ'), 'err');
      } finally {
        if (clearDeviceBtn.isConnected) clearDeviceBtn.disabled = false;
      }
    });
  });

  ackAllBtn?.addEventListener('click', async () => {
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const remMod = await loadRemindersFeature();
    if (!remMod?.collectReminders || !remMod?.acknowledgeAllPendingReminders) return;
    const activeItems = remMod.collectReminders();
    if (!activeItems.length) {
      toast('ไม่มีรายการแจ้งเตือนค้างอยู่ในรอบนี้');
      await refreshDueCounter();
      return;
    }
    const ok = await confirmDialog({
      title: 'ปิดแจ้งเตือนรายการที่ค้างรอบนี้ทั้งหมด?',
      message: `จะรับทราบและซ่อนแจ้งเตือนที่ถึงกำหนดตอนนี้จำนวน ${activeItems.length} รายการ (ซิงค์ข้ามอุปกรณ์ โดยไม่ลบรายการจริงหรือปิด Web Push)`,
      confirmText: 'ปิดแจ้งเตือนรอบนี้ทั้งหมด',
      cancelText: 'ยกเลิก',
      danger: false
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;

    await pushClearLock.run('st-ack-all-due', async () => {
      ackAllBtn.disabled = true;
      try {
        const res = await remMod.acknowledgeAllPendingReminders();
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (!res?.blockedPreview && !res?.aborted && res?.count > 0) {
          toast(`ปิดแจ้งเตือนที่ค้างรอบนี้แล้ว ${res.count} รายการ`);
        }
        await showPushStatus();
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) {
          toast('ปิดแจ้งเตือนทั้งหมดไม่สำเร็จ: ' + (err?.message || 'ไม่ทราบสาเหตุ'), 'err');
        }
      } finally {
        await refreshDueCounter();
      }
    });
  });

  pushDevicesWrap?.addEventListener('change', e => {
    const chk = e.target.closest('[data-st-push-dev]');
    if (!chk) return;
    const ep = chk.dataset.stPushDev || '';
    if (!ep) return;
    if (chk.checked) selectedPushEndpoints.add(ep);
    else selectedPushEndpoints.delete(ep);
    renderPushDevicesBox();
  });

  pushDevicesWrap?.addEventListener('click', async e => {
    const pushScopeBtn = e.target.closest('#st-clear-push-current, #st-clear-push-selected, #st-clear-push-all');
    if (!pushScopeBtn) return;
    if (guardPreviewWrite('การล้างอุปกรณ์รับ Web Push')) return;
    const scope = pushScopeBtn.id === 'st-clear-push-all'
      ? 'all'
      : pushScopeBtn.id === 'st-clear-push-selected'
        ? 'selected'
        : 'current';
    const pickedEndpoints = scope === 'selected' ? [...selectedPushEndpoints] : [];
    if (scope === 'selected' && !pickedEndpoints.length) {
      toast('กรุณาเลือกอุปกรณ์ที่ต้องการล้างก่อน', 'warn');
      return;
    }
    const title = scope === 'all'
      ? 'ล้างการลงทะเบียน Push ทุกอุปกรณ์?'
      : scope === 'selected'
        ? `ล้างการลงทะเบียน Push ${pickedEndpoints.length} อุปกรณ์?`
        : 'ถอดอุปกรณ์นี้ออกจาก Web Push?';
    const ok = await confirmDialog({
      title,
      message: 'การถอดอุปกรณ์จะหยุดส่ง Web Push ในรอบถัดไปยังอุปกรณ์เหล่านั้น (หมายเหตุ: ข้อความที่ส่งไปแสดงในแถบแจ้งเตือนของอุปกรณ์อื่นแล้ว ไม่สามารถลบย้อนหลังข้ามเครื่องผ่านมาตรฐาน Web Push ได้)',
      confirmText: scope === 'all' ? 'ล้างทุกอุปกรณ์' : 'ยืนยันถอดอุปกรณ์',
      cancelText: 'ยกเลิก',
      danger: scope === 'all'
    });
    if (!ok) return;

    const uid = state.uid;
    const epoch = getAuthEpoch();
    await pushClearLock.run(`st-clear-push:${scope}`, async () => {
      pushScopeBtn.disabled = true;
      try {
        const res = await clearPushDeviceRegistration({ scope, endpoints: pickedEndpoints });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        selectedPushEndpoints.clear();
        if (scope === 'current' || scope === 'all') currentBrowserEndpoint = null;
        toast(res.remainingCount === 0
          ? 'ล้างการลงทะเบียน Push เรียบร้อยแล้ว'
          : `ถอดอุปกรณ์ ${res.removedCount} เครื่องแล้ว (เหลือ ${res.remainingCount} เครื่อง)`);
        await showPushStatus();
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) {
          toast('ล้างอุปกรณ์ Push ไม่สำเร็จ: ' + (err?.message || 'ไม่ทราบสาเหตุ'), 'err');
        }
      } finally {
        if (pushScopeBtn.isConnected) pushScopeBtn.disabled = false;
      }
    });
  });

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

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    try {
      await sendTestLocalNotification();
      toast('ส่งการแจ้งเตือนทดสอบแล้ว (ไม่สร้างรายการจริง)');
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      testBtn.disabled = false;
    }
  });

  const refreshPermOnReturn = () => {
    if (!document.hidden) void showPushStatus();
  };
  document.addEventListener('visibilitychange', refreshPermOnReturn);
  window.addEventListener('focus', refreshPermOnReturn);
  window.addEventListener('trackme:push-change', showPushStatus);
  window.addEventListener('trackme:reminders', refreshDueCounter);
  window.addEventListener('trackme:data-change', refreshDueCounter);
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

    const syncSummaryEl = $('#st-sync-summary', el);
    if (syncSummaryEl) {
      const syncStateLabel = diag.isPreview
        ? 'โหมดตัวอย่าง'
        : diag.error
          ? 'ขัดข้อง'
          : !diag.online
            ? 'ออฟไลน์'
            : 'ปกติ';
      syncSummaryEl.textContent = `${syncStateLabel} · ${logs.length} รายการ`;
    }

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
  selectedPushEndpoints.clear();
  currentBrowserEndpoint = null;
  pushProbePending = false;
  pushClearLock.clear();
  if (!root) return;
  const pinIn = $('#st-pin', root);
  const pinConfirm = $('#st-pin-confirm', root);
  if (pinIn) pinIn.value = '';
  if (pinConfirm) pinConfirm.value = '';
  const nf = $('#st-nf-summary', root);
  if (nf && !state.uid) nf.textContent = '';
  updatePinStateFn?.();
  updateNfSummaryFn?.();
  void refreshDeviceControlsFn?.();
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
  if (typeof refreshDeviceControlsFn === 'function') void refreshDeviceControlsFn();
  if (isPreviewMode()) {
    if (el) el.textContent = 'กำลังใช้งานโหมดดูตัวอย่าง (ไม่ได้เข้าสู่ระบบ · ข้อมูลจำลองชั่วคราว)';
    if (outBtn) outBtn.textContent = 'กลับไปหน้าเข้าสู่ระบบ Google';
    return;
  }
  if (el) el.textContent = state.user ? `${state.user.displayName || ''} ${state.user.email ? '(' + state.user.email + ')' : ''}` : '';
  if (outBtn) outBtn.textContent = 'ออกจากระบบ';
}
