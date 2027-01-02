# Changelog — Track Me

บันทึกการเปลี่ยนแปลงและฟีเจอร์ในแต่ละเวอร์ชันของแอป **Track Me**

---
## [v8.6.1] - 2027-01-02 (Contrast AA, Sticky Form UX, Expense Tabs A11y & Filter Preservation)

ต่อยอดจาก **`v8.6.0`** โดย **ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data** และซิงค์เลขเวอร์ชันเป็น **`8.6.1`**

### Contrast, ฟอร์มมือถือ และข้อความแจ้งเตือน
- **ผ่านเกณฑ์ Contrast WCAG AA (`src/design-tokens.css`, `src/style.css`, `src/home.css` และหน้าที่มีข้อความสีเขียว/แดง/ฟ้า):** ปรับ `--color-brand-fill` และ `--color-blue-700` เป็น `#216CA6` (`5.58:1` บนตัวอักษรขาว), hover `#1B5B8D`, active `#154A73` และยกระดับสีข้อความตัวเลข/สถานะในหน้าการเงิน ประวัติ รายงาน และหน้าอื่น ๆ
- **แถบปุ่มบันทึกไม่บังช่องกรอกบนมือถือ (`src/expense.js`, `src/body.js`, `src/style.css`):** ย้ายช่องจำนวนเงินและหมวดหมู่ในหน้าการเงินขึ้นเหนือรายการที่ใช้บ่อย และให้ `.tm-sticky-save` ติดด้านล่างเฉพาะเมื่อเริ่มกรอกข้อมูลหรืออยู่ในโหมดแก้ไข (`.is-sticky-active`)
- **ข้อความแจ้งเตือนหลายวันต่อเดือน (`src/reminderParser.js`):** ปรับข้อความให้ตรงกับความสามารถจริงเป็น `"พบ 2 วัน (5 และ 20) สร้างแยกเป็น 2 รายการได้เลย"`

### แท็บการเงิน (Accessibility, มือถือ และการรักษาบริบท)
- **ARIA ครบทั้งแท็บหลัก แถบย่อย และ Panel (`src/expense.js`):** เพิ่ม `id`, `aria-controls`, `role="tabpanel"`, `aria-labelledby` และ `tabindex` แบบ roving ครบทั้ง 3 แท็บหลัก แถบย่อยทั้ง 2 ชุด และ Panel ทั้ง 5 ส่วน พร้อมปรับตำแหน่งช่อง `"เดือนที่ดู"` ให้แถบหลักและแถบย่อยอยู่ติดกันบนมือถือ
- **คืนค่าตัวกรองประวัติเมื่อเจาะดูรายการ (`src/expense.js`):** บันทึกและคืนค่าตัวกรองประวัติที่ผู้ใช้ตั้งเองเมื่อเจาะดูรายการจากภาพรวม/รายงาน/งบแล้วกดย้อนกลับหรือล้างตัวกรองเจาะดู โดยยังคงเดือน ช่วงเวลา และโหมดกราฟเดิมไว้ (และรีเซ็ตเมื่อเปลี่ยนบัญชีหรือเปลี่ยนเดือน)

### ชุดทดสอบ
- **อัปเดตและขยายการทดสอบ:** เพิ่ม caller ที่ใช้งานจริงของ `confirmDialog` ครบทั้ง 18 ไฟล์ใน `src/uiStandardizationPhase2.test.js`, อัปเดตการตรวจ contrast ใน `src/contrastAccessibility.test.js` และ `src/v11Batch3.test.js`, เพิ่มการทดสอบคืนค่าตัวกรองใน `src/financeReports.test.js` และขยาย `scripts/e2e-qa.test.mjs` ให้ตรวจ Keyboard (`ArrowLeft`, `ArrowRight`, `Home`, `End`) พร้อมจุด Focus จริงบนแถบย่อยทั้ง 2 ชุดและการรักษาบริบทหลังย้อนกลับ

---
## [v8.6.0] - 2027-01-02 (UX Simplification, Offline Clarity & Accessibility)

ต่อยอดจาก **`v8.5.0`** โดย **ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data** และซิงค์เลขเวอร์ชันเป็น **`8.6.0`**

### ความชัดเจนเรื่องออฟไลน์และ Contrast
- **แก้ข้อความหน้าแรกให้ตรงความสามารถจริง (`index.html`, `src/sync.js`, `src/style.css`):** ปรับข้อความหน้าล็อกอินเป็น `"ต้องออนไลน์เพื่อเข้าสู่ระบบและบันทึก/แก้ไขข้อมูล (ดูข้อมูลที่จำไว้ในเครื่องได้เมื่อออฟไลน์)"` และเพิ่มแถบแจ้งสถานะ `#offline-banner` ด้านบนอัตโนมัติเมื่อออฟไลน์ (ซ่อนในโหมดตัวอย่าง) เพื่อให้ผู้ใช้ทราบก่อนกรอกฟอร์ม
- **Contrast ปุ่ม `#btn-exit-preview` (`src/style.css`):** ปรับพื้นหลังและขอบ `.preview-login-btn` เป็น `var(--color-brand-fill-hover, #216CA6)` คู่ตัวอักษรขาว (`5.58:1` ผ่าน WCAG AA) โดยคง design token `--color-brand-fill: #287DBF` เดิมไว้

### แถบปฏิทิน ปฏิทินหน้าหลัก และเมนูงานรายแถว
- **แถบสัปดาห์เต็มความกว้างไม่ถูกบีบ (`src/home.js`, `src/food.js`, `src/workout.js`, `src/home.css`):** ย้ายปุ่มลูกศร `←` / `→` กลับขึ้นไปอยู่ในแถวหัวข้อ `.hx-cal-nav` ให้เหมือนกันทั้ง 3 หน้า (หน้าหลัก อาหาร ออกกำลังกาย) เพื่อให้แถบ 7 วันแสดงเต็มความกว้างโดยไม่ตัดครึ่งวันริมขอบ
- **คำอธิบายปฏิทิน 1 บรรทัด (`src/home.js`):** ย่อ `renderHomeCalendarLegend()` เหลือ `○ ยังค้าง · ● เสร็จแล้ว` และแสดงสรุปหมวดหมู่ (แจ้งเตือน / งาน / ออกกำลัง / ประจำเดือน) ในบรรทัดย่อยเมื่อแตะเลือกวัน
- **เมนูจัดการงานรายแถว `"⋯"` (`src/home.js`, `src/home.css`):** รวมปุ่ม `แก้ไข / ย้ายวัน / ลบ` ของแต่ละแถวเป็นปุ่มเมนู `"⋯"` ขนาด `44×44px` ที่ปิดได้ด้วยการกด `Escape` หรือคลิกนอกเมนู

### ลดความซับซ้อนของการเงิน ฟอร์ม และการแจ้งเตือน
- **การเงิน 5 แท็บ → 3 แท็บ (`src/expense.js`, `src/style.css`):** รวมแท็บหลักเหลือ `บันทึก`, `ภาพรวม`, และ `งบและเป้าหมาย` พร้อมตัวสลับย่อยในบริบท (`บันทึกใหม่ / ประวัติรายการ` และ `สรุปภาพรวม / รายงานวิเคราะห์`) โดยคงฟีเจอร์เดิมและ `data-ex-tab` compatibility ครบถ้วน
- **ฟอร์มยาว & ปุ่มบันทึกติดด้านล่าง (`src/expense.js`, `src/body.js`, `src/style.css`):** แสดงเฉพาะช่องหลักไว้ก่อน (การเงิน: จำนวนเงิน, หมวดหมู่, วันที่ / น้ำหนัก: วันที่, น้ำหนัก) ซ่อนช่องเพิ่มเติมไว้ใน `<details>` ชื่อ `"เพิ่มรายละเอียด"` (เปิดให้อัตโนมัติเมื่อแก้ไขรายการที่มีรายละเอียดเดิม) และทำแถบปุ่มบันทึก `.tm-sticky-save` ติดเหนือ `#bottom-nav` บนมือถือ
- **หน้าการแจ้งเตือน (`src/reminders.js`):** ตัดการ์ดสรุป 4 ใบที่นับซ้ำกับแท็บกรองออก เหลือแท็บกรองพร้อมตัวเลขชุดเดียว และย่อหัวข้อเป็น `"การแจ้งเตือน"` พร้อมป้ายจำนวนข้างหัวข้อ
- **แจ้งเตือนหลายวันต่อเดือน (`src/remindLog.js`):** เมื่อพิมพ์เช่น `"จ่ายค่าเน็ตทุกวันที่ 5 และ 20"` นอกจากปุ่มสร้างหลายรายการในกล่องตัวอย่างแล้ว ปุ่มบันทึกหลักยังถามยืนยันเพื่อสร้างครบทั้ง 2 รายการในครั้งเดียวได้ทันที

### ถ้อยคำภาษาไทยและป้ายโภชนาการ
- **เปลี่ยน `"กาง"` / `"หุบ"` เป็น `"ดูเพิ่ม"` / `"ซ่อน"` (`src/ui.js`, `src/food.js`, `src/workout.js`, `src/planner.js`, `src/settings.js`, `src/foodHistory.js`):** ปรับป้ายและ `aria-label`/`title` สำหรับการเปิด–ปิดส่วนข้อมูลทั้งหมด พร้อมอัปเดต `src/uiStandardizationPhase3.test.js`
- **ป้ายย่อน้ำตาล (`S`) และโซเดียม (`So`) (`src/food.js`, `src/foodHistory.js`, `src/foodEditor.js`, `src/foodParser.js`):** ปรับคำย่อแสดงผลน้ำตาลเป็น `S` และโซเดียมเป็น `So` (แทน `Na`) ครบทุกมุมมองและตารางเพิ่มหลายเมนู พร้อมรองรับ `So` ในตัวแปลข้อความและตัวอย่าง `S6 / So450` (คงรองรับ `Na` เดิมไว้ด้วย)

---
## [v8.5.0] - 2027-01-01 (Reliability & Real-World QA)

ต่อยอดจาก **`v8.4.1`** โดย **ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data** และซิงค์เลขเวอร์ชันเป็น **`8.5.0`**

### WP1 — Silent Error Handling (`src/sync.js`, `src/food.js`, `src/auth.js`, `src/uiPreferencesSync.js`)
- **แยก Error ต่อ Collection ใน `src/sync.js`:** เปลี่ยนจากการล้าง `syncState.error = null` ทุกครั้งที่มี snapshot ใด ๆ เป็นการใช้ `keyErrors` Map เพื่อกันไม่ให้ snapshot จากแคชหรือ collection อื่นมาบดบัง error (`permission-denied` / network) ที่ยังค้างอยู่ พร้อมรัน `reportSnapshot()` ใน `finally` เพื่อให้ `syncState.pending[key]` ถูกต้องเสมอแม้ UI callback จะ throw
- **หยุดกลืน error ในการเขียนข้อมูลอาหาร (`src/food.js`):** แก้ `updateFoodRecord(uid, item.id, { customFoodId: saved.id, ... })` ที่เคย `.catch(() => {})` ให้ `await` พร้อมรายงานผ่าน `reportRuntimeError` และแจ้ง toast เตือนผู้ใช้เมื่อบันทึกรายการโปรดสำเร็จแต่เชื่อมกับรายการวันนี้ไม่สำเร็จ (และลบ import `reportRuntimeError` ซ้ำซ้อน)
- **รายงาน error จาก best-effort signOut และ cloud migration:** `src/auth.js` รายงานความล้มเหลวของ `signOut` ตอนสลับเข้า Preview Mode และ `src/uiPreferencesSync.js` รายงานความล้มเหลวผ่าน `reportRuntimeError` เมื่อไม่มี caller `onError`

### WP2 — Account Switching & Session Isolation (`src/sync.js`, `src/workout.js`)
- **`src/sync.js`:** ล้าง `keyErrors` ใน `stopAll()` เพื่อกัน error ของบัญชีเก่าค้างไปบัญชีใหม่
- **`src/workout.js`:** เพิ่ม `isAuthEpochCurrent(imgEpoch, imgUid)` guard ใน `findExerciseImage(...).then(...)` เพื่อกันคำขอรูปท่าออกกำลังกายที่ตอบช้าข้าม session

### WP3 — Offline & Reconnect Reliability (`src/sync.js`)
- **Reconnect recovery แบบคัดกรอง:** Event `online` ล้างเฉพาะ transient network errors (`/offline|unavailable|network|deadline-exceeded|aborted/`) ใน `keyErrors` โดยยังคง error ด้านสิทธิ์ (`permission-denied`) ไว้
- **ข้อจำกัดเชิงสถาปัตยกรรมที่ตรวจพบจริง (คงเดิมเพื่อความปลอดภัยของข้อมูล):** `src/repositories/firestoreRecordStore.js` ใช้ `runTransaction()` สำหรับ `create`, `createMany`, `mutateMany`, `upsert`, `update`, `delete` ซึ่ง Firestore Web SDK ต้องออนไลน์จึงทำงานได้ (offline writes ผ่าน `recordRepository` จะล้มเหลวทันที แตกต่างจาก `setDoc` และ cache reads) ยังไม่เปลี่ยนเพื่อรักษาความถูกต้องแบบ atomic

### WP4 & WP5 — Accessibility & Responsive QA (`src/chartPrimitives.js`, `src/overviewCharts.js`, `src/body.js`, `src/financeReports.js`, `src/financeDashboard.js`, `src/donutChart.js`, `src/food.js`, `src/navigationSettings.js`, `src/homeWidgetSettings.js`, `src/home.css`, `src/style.css`)
- **แก้ `nested-interactive` ครบทุกกราฟ:** เปลี่ยน `<svg role="img">` ที่ครอบ interactive hitboxes เป็น `role="group"` และซ่อนเลเยอร์ตกแต่งด้วย `<g aria-hidden="true">` ใน `chartPrimitives.js`, `overviewCharts.js`, `body.js`, `financeReports.js` และ `financeDashboard.js` พร้อมอัปเดต `src/uiOverhaul.test.js`
- **แก้ `aria-prohibited-attr` และ `aria-allowed-role`:** เปลี่ยน `aria-label` บน `.tm-drag-handle` `<span>` ที่ไม่มี role เป็น `aria-hidden="true"` (`src/food.js`, `src/navigationSettings.js`, `src/homeWidgetSettings.js`) และย้าย `role="listitem"` ใน `src/donutChart.js` จาก `<button>` ไปยัง wrapper `<div role="listitem">`
- **Contrast & Touch Targets:** ปรับสี `.hx-task-row.is-done .hx-task-time` เป็น `var(--hx-ink)` ใน `src/home.css` (ผ่าน WCAG AA โดยคง design token `--color-brand-fill: #287DBF` เดิม), เพิ่ม `min-height: 44px` ให้ `.ov-card-link` และบังคับ `.fin-chart-seg .tm-seg-btn` / `.rep-chart-seg .tm-seg-btn` สูง `>= 44px` บนจอ `< 768px` ใน `src/style.css`
- **ผลตรวจรับ Chromium 155 + `axe-core` (Emulation):** console errors = 0, `overflowX = false` และ `small targets = 0` ทุกหน้าที่ตรวจได้บน `320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `844×390` (landscape) และ `1024×768`

### WP6 — Tests & Known Issues
- แก้ `src/financeReports.test.js` ที่เคยพังในวันที่ 1 ของเดือน (`2027-01-01` UTC) โดยล็อกเวลาใน `beforeEach`/`afterEach` และเพิ่ม regression tests ใน `src/sync.test.js` กับ `src/uiPreferencesSync.test.js`
- **ข้อจำกัดที่ยังค้าง:** ไม่มี `/app/track-me` ในสภาพแวดล้อมนี้, ยังไม่ได้ทดสอบอุปกรณ์จริง/screen reader จริง และชุดทดสอบ Firestore Emulator (`firestoreRules.test.js`, `persistenceIntegration.test.js`) ต้องใช้ Java 21

---
## [v8.4.1] - 2026-12-31 (UX, UI & Accessibility Polish — ยังไม่ commit/push/merge/deploy)

ต่อยอดจาก **`v8.4.0`** โดย **ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data** และซิงค์เลขเวอร์ชันเป็น **`8.4.1`**

### WP1 — Navigation & Popup Lifecycle (`src/overlayStack.js`, `src/util.js`, `src/ui.js`, `src/app.js`, `src/chatWidget.js`)
- **Back Button ปิด Popup ก่อนเปลี่ยนหน้า:** เพิ่มโมดูล LIFO `src/overlayStack.js` เชื่อมต่อกับ `openModal()` (`src/util.js`, `src/ui.js`), `openBottomSheet()` (`src/ui.js`), เมนูบันทึกด่วน (`#quick-sheet`), เมนูเพิ่มเติม (`#more-sheet`) และลิ้นชักแชท (`#ai-chat-drawer`) ให้ปุ่ม Back ของ Browser/Android ปิด Overlay บนสุดทีละชั้นก่อนเปลี่ยนแท็บ
- **Lifecycle สะอาดไม่ค้าง:** ปิด Overlay ที่เปิดอยู่เมื่อมีการเรียก `showTab()` เพื่อเปลี่ยนหน้า, ใช้ `skipHistoryBack` + `replaceState` ตอนนำทางออกจาก Sheet เพื่อกัน orphan history และกัน race condition จาก `history.back()`, และยกเลิก hide timer เมื่อเปิดซ้ำอย่างรวดเร็ว

### WP2 — Calendar, Multi-day Reminders & Thai Copy (`src/home.js`, `src/home.css`, `src/reminderParser.js`, `src/remindLog.js`, `src/reminders.js`, `src/periodStats.js`)
- **สัญลักษณ์ปฏิทินหน้าหลัก:** เปลี่ยนจุดสถานะ "ยังค้าง" จากวงกลมเส้นประ (`.is-dashed`) เป็นวงแหวนกลวงขอบทึบ (`.is-pending-ring`, `○`) เทียบกับจุดทึบ (`.is-solid`, `●`) เพื่อไม่ให้สับสนกับ loading indicator พร้อมเพิ่มคำอธิบาย `○ ยังค้าง` / `● เสร็จแล้ว` คู่กับ 4 หมวดสี
- **สร้างแจ้งเตือนหลายวันต่อเดือนในคลิกเดียว:** ตัดข้อความ `(พบหลายวัน: ...)` ที่ซ้ำออกจาก `rule.summary` ใน `src/reminderParser.js` และเพิ่มปุ่ม `สร้าง N รายการ (วันที่ ...)` ใน `#rm-preview` (`src/remindLog.js`) ที่สร้างเอกสารแยกตามวันผ่าน `recordRepository.mutateMany()` ภายใต้ `remindSubmitLock` พร้อมแสดง error จริงเมื่อล้มเหลว
- **ภาษาไทยและหัวปฏิทิน:** เปลี่ยนคำแสดงผล `1 วีค` / `2 วีค` ใน `src/reminders.js` และ `src/periodStats.js` เป็น `1 สัปดาห์` / `2 สัปดาห์` (คง regex alias ในตัวแปลภาษาเดิมไว้); ย้ายปุ่มลูกศร `←` / `→` (`data-home-cal-shift`) ไปประกบซ้าย–ขวาของแถบวัน `.hx-cal-strip` (`.hx-cal-strip-row`)

### WP3 — Responsive, Landscape & Touch Targets (`src/workout.js`, `src/style.css`, `src/home.css`)
- **ชื่อเทมเพลตออกกำลังกายไม่ถูกตัด:** เปลี่ยนปุ่ม `data-tuse` ใน `src/workout.js` จาก `truncate` เป็น `break-words whitespace-normal leading-snug` เพื่ออ่านครบทุกคำบนจอ 320px
- **Landscape Mobile Layout:** เพิ่ม `@media (orientation: landscape) and (max-height: 500px)` ใน `src/style.css` ปรับความสูงแถบหัวหน้าจอ, `#demo-banner`, `.preview-banner`, `#bottom-nav` และ `.sheet-panel` ให้กระชับในแนวนอนโดยไม่กระทบแนวตั้ง
- **Touch Targets >= 44×44px:** ขยายปุ่มสลับซ่อน/แสดงชุดวอร์มอัพสั้น (`data-toggle-short-routines`), `.ov-cat-reset-btn` (ปุ่มช่วงเวลา 30/90/180 วัน/ปีนี้ใน Reports), `.fin-drill-back-btn`, และปุ่มสลับซีรีส์/ช่วงเวลาของ Health Snapshot บนมือถือ (`.hs-series-btn`, `.hs-mode-seg .tm-seg-btn`, `.hs-range-seg .tm-seg-btn`)

### WP4 — Accessibility & Contrast (`src/dashboard.js`, `src/reports.js`, `src/donutChart.js`, `src/healthSnapshot.js`, `src/healthSnapshot.test.js`, `src/style.css`)
- **แก้ ARIA ไม่ถูกต้อง:** ลบ `aria-pressed` ออกจากปุ่ม `role="tab"` ใน `src/dashboard.js` (ทั้ง markup และ `syncScopeUI()`) และ `src/reports.js`
- **แก้วงแหวนแคลอรีแบบโต้ตอบ:** ใน `src/donutChart.js` เมื่อ `interactive === true` เปลี่ยน container นอกเป็น `role="group"`, ถอด `aria-hidden="true"` จาก `<svg>` และใส่ `aria-hidden="true"` เฉพาะวง `.hx-ring-track` ที่ตกแต่ง เพื่อไม่ให้ focusable `<circle role="button">` ซ้อนใน `aria-hidden` หรือ `role="img"`
- **แก้ Health Snapshot SVG Accessibility (`src/healthSnapshot.js`, `src/healthSnapshot.test.js`):** เปลี่ยน `<svg>` จาก `role="img"` เป็น `role="group"` เมื่อมี interactive hitboxes (`activeIndices.length > 0`), ครอบเลเยอร์ตกแต่ง (`gridHtml`, `seriesHtml`, `leftAxisHtml`, `rightAxisHtml`, `xLabelsHtml`) ด้วย `<g aria-hidden="true">`, ใส่ `aria-hidden="true"` ให้ `.hs-guide`, และอัปเดต `src/healthSnapshot.test.js` ให้ตรวจสอบ `role="group"`, `not.toContain('role="img"')`, `<g aria-hidden="true">` และ `tabindex="0" role="button"`
- **ปรับ Contrast ป้าย `.preview-badge`:** เปลี่ยนพื้นหลังและขอบเป็น `var(--color-brand-fill-hover, #216CA6)` คู่ตัวอักษรขาว `#FFFFFF` (Contrast `5.58:1` ผ่าน WCAG 2.2 AA `>= 4.5:1`) โดยคง token `--color-brand-fill: #287DBF` เดิมไว้ตามข้อกำหนดชุดทดสอบ A3

### ผลตรวจรับ Final Acceptance (Chromium จริง + `axe-core`)
- **Back Button & Overlay Lifecycle (7/7 ผ่าน):** ทดสอบจริงใน Chromium 155 (Preview Mode, console errors = 0) ครบทั้งเปิด `+` → Back, เปิด Add Task → Back, เปิด Popup ซ้อน → Back 2 ครั้ง, ปิด Popup ด้วย `×` → Back, เปลี่ยนหน้าขณะ Popup เปิดอยู่, Forward หลังปิดด้วย Back และ Forward หลังปิดด้วย `×` + Back ไม่พบ Popup ค้างหรือ orphan history
- **Responsive & ภาพจริง (0 horizontal overflow):** ตรวจจอ `320×568`, `390×844`, `768×1024` และ `844×390` (landscape) — `overflowX: false` ทุกขนาด, Health Snapshot SVG (`role="group"`, `hitCount: 6`, `hitInsideAriaHidden: 0`) และ Donut Ring (`role="group"`, `buttonCount: 3`, `buttonInsideAriaHidden: 0`) ไม่พบ violation จาก `axe-core`
- **ประเด็น `axe-core` เดิมที่ยังค้าง (นอกขอบเขต V8.4.1 / รายงานเป็น Follow-up):** รูปแบบ `role="img"` + `tabindex="0" role="button"` ในไฟล์กราฟอื่น (`src/overviewCharts.js`, `src/body.js`, `src/chartPrimitives.js`, `src/financeReports.js`, `src/financeDashboard.js`), Contrast `#FFFFFF` บน `--color-brand-fill: #287DBF` (`4.39:1`) / `.is-done .hx-task-time` (`3.92:1`) / `.text-rose-600` (`4.27:1`), `.tm-drag-handle` ในหน้า Food (`aria-prohibited-attr`), `.tm-donut-legend-item` (`aria-allowed-role`), `label-content-name-mismatch` และ `page-has-heading-one` (และยังไม่ได้ทดสอบ screen reader จริง / Firestore Emulator ต้องใช้ Java 21)

---
## [v8.4.0] - 2026-12-31 (Smart Reminder Accuracy, Cross-Device UI Sync & Reliability — บันทึกฐานก่อน V8.4.1 / ยังไม่ push/merge/deploy)

ต่อยอดจาก **`v8.3.0`** โดย **ไม่เปลี่ยน Firestore Rules, Composite Indexes หรือ Production Data** และซิงค์เลขเวอร์ชันเป็น **`8.4.0`**

### ตัวตีความประโยคแจ้งเตือนภาษาไทย (`src/reminderParser.js`, `src/remindLog.js`, `src/schema.js`)
- **รอบรายเดือนตามวันที่และวันสิ้นเดือน:** รองรับ `"ทุกวันที่ N"`, `"ทุกเดือนวันที่ N"` และ `"ทุกเดือน N"` (ละคำว่า `"วันที่"` พร้อมกันพลาดกับจำนวนเงิน/เวลา เช่น `"20 บาท"`, `"9 โมง"`) เป็น `rule.kind: 'monthly'` + `rule.dayOfMonth` (เดือนสั้นใช้วันสิ้นเดือน); รองรับ `"ทุกสิ้นเดือน"` และ `"วันสุดท้ายของทุกเดือน"` ด้วย `dayOfMonth: 31` พร้อมตัดคำออกจากชื่อครบ (รายการเดิมที่บันทึกเป็น `"ทุกวัน"` ไม่ถูกแก้อัตโนมัติ)
- **วันที่แบบไม่ระบุเดือน:** `"วันที่ N"` ที่ไม่ระบุเดือน (เช่น `"นัดหมอวันที่ 15"`) จะเลื่อนเป็นเดือนถัดไปอัตโนมัติเมื่อวันที่ของเดือนนี้เลยไปแล้ว
- **แจ้งเตือนหลายวันต่อเดือนที่ยังไม่รองรับ:** ประโยคอย่าง `"ทุกวันที่ 5 และ 20"` จะไม่ถูกตัดทิ้งเงียบ ๆ โดยแสดงคำเตือนสีเหลืองในตัวอย่างก่อนบันทึก, ถามยืนยันผ่าน `confirmDialog()` ก่อนบันทึก, เลือกวันที่ใกล้ที่สุด และแนะนำแยกสร้างเป็นหลายรายการ
- **ล้างคำค้างท้ายชื่อ:** ตัดคำค้างท้ายชื่อเช่น `"เวลา"` และ `"วันที่"` ออกอัตโนมัติ (รองรับคำนำหน้า `"เวลา"` สำหรับ `"บ่าย X โมง"` / `"X โมง"` และ `"วันที่"` สำหรับวันที่ระบุตรง)

### ซิงค์การตั้งค่าเมนู/หน้าแรกข้ามอุปกรณ์ & UI (`src/uiPreferencesSync.js`, `src/navigationSettings.js`, `src/homeWidgetSettings.js`, `src/home.js`, `src/home.css`, `src/settings.js`, `src/app.js`)
- **ซิงค์ข้ามอุปกรณ์ผ่าน Firestore:** เพิ่มโมดูล `src/uiPreferencesSync.js` เพื่อซิงค์ `navigation` และ `home_widgets` ใต้ `users/{uid}/settings/{navigation,home_widgets}` แบบ local-first พร้อมคิวเขียนเรียงลำดับ, กัน echo, `isAuthEpochCurrent` guard, และย้ายค่าที่เคยตั้งบนเครื่องขึ้นบัญชีให้อัตโนมัติครั้งเดียวเมื่อยังไม่มีเอกสารบนคลาวด์; อัปเดตป้ายขอบเขตในตั้งค่าเป็น **`บัญชีนี้`** และรองรับใน `src/schema.js` สำหรับ backup/restore
- **ปุ่มตั้งค่าเมนู:** ย้ายปุ่มบันทึก/ยกเลิกใน `#st-nav-customize` ลงมาอยู่แถวเดียวกับปุ่มรีเซตเมนู
- **ปฏิทินรายสัปดาห์หน้าหลัก:** เปลี่ยนตัวบ่งชี้เป็นจุดวงกลมเส้นประ (ยังไม่เสร็จ) และจุดวงกลมทึบ (เสร็จแล้ว) สำหรับหมวดแจ้งเตือน (มุมขวาบน), งาน และออกกำลังกาย โดยคงจุดทึบสำหรับประจำเดือนและพื้นหลังเขียวอ่อนสำหรับวันที่เสร็จครบทั้งหมด; ตัด legend เหลือ 4 หมวดหลักและลบคลาส `.hx-cal-legend-swatch` ที่ไม่ได้ใช้แล้ว

### ความถูกต้องของข้อมูลและกันคำขอซ้อน (Reliability)
- **`src/food.js`, `src/foodHistoryState.js`:** เพิ่ม `monthReqSeq` และ auth-epoch guard ใน `openFoodCalendarModal()` เพื่อป้องกันคำขอเดือนเก่าที่ช้ากว่ามาทับสถานะ loading/error ของเดือนใหม่; `applyDaySnapshot()` แจ้ง Calendar listener เฉพาะเมื่อข้อมูลวันนั้นเปลี่ยนจริง
- **`src/planner.js`:** เรียงคิวเขียน `savePlanner()` พร้อม rebase เมื่อ error, ปรับ call site ทั้ง 7 จุด (รวม `openRescheduleModal` และ `openRoutinesModal`) เป็น functional updater (`p => ...`) และเรียงคิวแยกตาม ID ของ workout status/date กัน rollback ทับเจตนาใหม่
- **`src/slipOcr.js`:** กรองบรรทัดวันครบกำหนด/วันหมดอายุใน date fallback (รวมกรณีวันที่ขึ้นบรรทัดใหม่ต่อจากป้าย)
- **`src/reports.js`:** ล็อกช่วงวันที่และกันคำขอซ้อนทั้งตอนสร้างรายงาน (`generate()`) และส่งออก CSV (`csv()`) พร้อมแสดงช่วงวันที่ที่สร้างจริงและข้อความเตือนเมื่อเปลี่ยนช่วงวันที่หลังสร้างรายงาน

### QA & จอแคบ (ต่อจากรอบตรวจรับ V8.3.0)
- **`src/reminders.js`, `src/style.css`, `src/settings.js`:** ชื่อรายการแจ้งเตือนไม่ถูกบีบบนจอแคบ, แยกป้าย `"ถึงเกณฑ์เตือน"` กับ `"ติดตามทั้งหมด"`, หัวการ์ดให้ปุ่มตกบรรทัดบนจอแคบ, ซ่อน `.hidden` จริง, ปรับความสูงปุ่มโลโก้และปุ่มกราฟเป็น 44px, และแก้ข้อความตัวอย่างช่อง PIN ไม่ให้เว้นระยะตัวอักษร

---
## [v8.3.0] - 2026-12-30 (Reliable Data + Better Daily Experience — ยังไม่ push/merge/deploy)

ต่อยอดจาก baseline **`v8.2.1` (`41107dbff75b8520cd243d57174b0ec6c9ca439c`)** บน branch `feature/v8.3.0-reliable-data-daily-experience` โดย **ไม่เปลี่ยน Firestore Rules, Schema หรือ Production Data**

### Features & Daily Experience (WP1, WP5–WP7)
- **ปฏิทินอาหารรายเดือน (`src/food.js`, `src/foodHistoryState.js`):** เพิ่มปุ่ม **`ปฏิทิน`** (`#f-open-cal`) และ Modal ปฏิทินอาหารรายเดือนที่ใช้สไตล์ `.hx-mcal-*` ร่วมกับหน้าแรกและออกกำลังกาย รองรับเปลี่ยนเดือน/ปี, วันที่มีจำนวนไม่เท่ากันและปีอธิกสุรทิน, ปุ่ม `วันนี้`, สถิติรายเดือน (วันที่บันทึก/เฉลี่ย kcal/จำนวนรายการ), สถานะโหลด/ผิดพลาด+ลองใหม่ และดูตัวอย่างรายการของวันที่เลือกก่อนกระโดดไปวันนั้น
- **Settings Simplification (`src/settings.js`, `src/design-tokens.css`):** เพิ่มป้ายขอบเขต **`บัญชีนี้`** / **`อุปกรณ์นี้`** (ใช้ `.tm-badge-neutral` และ `.tm-badge-info` จาก design tokens กลาง) ในการ์ด PIN, เป้าหมายพลังงาน, ปรับแต่งหน้าแรก/เมนู, การแจ้งเตือน, สำรองข้อมูล, คีย์เชื่อมต่อ และ Sync Log พร้อมแก้คำอธิบายแถบนำทางล่างที่ยังอ้างอิงช่อง “เพิ่มเติม” เดิมให้ตรงกับ UI ปัจจุบัน (4 เมนู + ปุ่ม `+` คงที่)

### Data Reliability & Race/Stale Guards (WP2, WP3, WP9, WP11)
- **Food History Request Race (`src/foodHistoryState.js`, `src/food.js`):** แยก `createFoodHistoryController` เพื่อจัดการ in-flight request แยกตาม session และช่วงวันที่, merge coverage ranges สำหรับช่วงที่ทับซ้อน, ดึงเฉพาะช่วงที่ยังขาด และกัน stale response หลัง `force: true` หรือหลังเปลี่ยนบัญชี/Auth Epoch
- **Stale Food Items Guard (`src/foodHistoryState.js`, `src/food.js`, `src/foodService.js`, `src/sync.js`):** เพิ่ม `createFoodDayGuard` และพารามิเตอร์ `onError` (backward-compatible) ให้ `watch()`/`watchFoodRecords()` ล้างรายการวันเก่าทันทีเมื่อเปลี่ยนวัน, ตรวจ `UID + Auth Epoch + reqSeq + activeDate` ก่อนรับ snapshot, ป้องกัน edit/delete/bulk action/checkbox ระหว่างกำลังโหลดหรือมีข้อผิดพลาด และแยกสถานะ **กำลังโหลด / โหลดไม่สำเร็จ+ลองใหม่ / ว่าง** ชัดเจน
- **Offline & Sync Recovery (`src/sync.js`):** เมื่อกลับมาออนไลน์ (`online` event) จะล้างเฉพาะ error เครือข่ายชั่วคราว (`offline`, `unavailable`, `network`, `deadline-exceeded`, `aborted`) โดยคง error สิทธิ์/การยืนยันตัวตนไว้ตามเดิม

### Slip OCR Accuracy & Safety (WP4, WP12)
- **`src/slipOcr.js`, `src/expense.js`:** เพิ่มการตรวจ checksum **EMVCo CRC-16/CCITT-FALSE** (`computeEmvCoCrc16`), ตรวจจับภาพมืด/สว่างเกิน/เบลอ/คอนทราสต์ต่ำพร้อมปรับ contrast ภาพสว่างเกิน, กรองบรรทัดที่ไม่ใช่ยอดสุทธิของใบเสร็จ (`ส่วนลด`, `เงินทอน`, `รับเงิน`, `เงินสด`, `ก่อนหักส่วนลด`) และตัวเลขบรรทัดต่อท้ายค่าธรรมเนียม/เงินทอน, บังคับลด `amountConfidence` เป็น `low` เมื่อยอด OCR ขัดแย้งกับ QR (กัน false-acceptance), cross-check `qrRefMismatch`, และส่งคืน `needsReview` + `reviewReasons` เพื่อแสดงป้ายเตือนชัดเจนใน Modal ยืนยันสลิป

---
## [v8.2.1] - 2026-12-30 (Emergency Hotfix)

Hotfix เร่งด่วนต่อยอดจาก **v8.2.0** เพื่อแก้ไขปัญหาความเป็นส่วนตัว ความถูกต้องของการเขียนข้อมูล และความสอดคล้องของรายงาน/Telemetry/UI โดย **ไม่เปลี่ยน Firestore Rules, Schema หรือโครงสร้างข้อมูลเดิม**

### ความเป็นส่วนตัว (WP1 — P0)
- ลบภาพสลิปส่วนตัว `public/assets/aistudio/IMG_1863_0cf8e204.png` ออกจาก Public Assets และเปลี่ยนเลขอ้างอิง/ชื่อ/เลขบัญชีจริงในชุดทดสอบ `src/slipOcr.test.js` (เคสสลิป Kept / LINE MAN ที่เพิ่มในรอบก่อน) เป็นค่าสังเคราะห์
- หมายเหตุ: สภาพแวดล้อมนี้ไม่มี `.git` จึงไม่สามารถตรวจสอบหรือ rewrite Git History/Tag จากที่นี่ได้ (จัดทำแผนสำหรับดำเนินการบนเครื่องโลคัลแทน)

### Onboarding Profile Write Integrity (WP2 — High)
- **`src/onboarding.js`:** เปลี่ยน `handleNext()` เป็น `async` รอ `await recordRepository.upsert(...)` ให้สำเร็จก่อนแก้ไข `state.profile`, เรียก `refreshProfile()` หรือเดินหน้าไป Step 3 และบันทึกความคืบหน้าลง `progressStore`
- ป้องกันการกด Next/Back/Skip/Escape ซ้ำระหว่างกำลังบันทึก (`isSavingProfile`), rollback `state.profile` และคงอยู่ Step 2 เมื่อเกิดข้อผิดพลาดเพื่อให้ Retry ได้ทันทีโดยไม่ต้องรีโหลดหน้า

### Shared Legacy Payee Resolver & Expense CSV Consistency (WP3 & WP4 — Medium)
- **`src/expenseLogic.js`:** เพิ่ม `resolveExpenseDetail(item)` ลำดับ **`merchant → payee → title → note → category`** และ `buildExpenseMonthCsvRows(rows)` แบบไม่แก้ไขข้อมูลต้นฉบับ
- **`src/reports.js`, `src/financeAnalytics.js`, `src/expense.js`:** ใช้ Shared Resolver เดียวกันทั้งรายงาน HTML/CSV, Finance Dashboard (`getTransactionTitle`) และ Expense Month CSV (`exportMonthCsv`) โดยคง HTML escaping (`esc`), การ quote ตาม RFC-4180 และป้องกัน formula injection (`toCsv`)

### Runtime Telemetry Auth Epoch Binding (WP5 — Medium)
- **`src/runtimeErrorMonitor.js`, `src/auth.js`:** ผูก Session Identity กับ `UID + Auth Epoch` เมื่อ Epoch เปลี่ยน (รวมกรณี Same-UID reauth, PIN unlock หรือออกจากระบบแล้วเข้าใหม่) จะเริ่ม Session ใหม่ ล้าง queue/recent/seen และป้องกัน queue เก่า flush หรือ requeue ข้ามเซสชัน

### Home Calendar Label Consistency (WP6 — Low)
- **`src/home.js`:** เพิ่ม `formatHomeCalendarJumpLabel(previewDate, today)` ปรับป้ายปุ่มกระโดดวันที่ในหน้าต่างปฏิทินภาพรวมเป็น **`ดูวันนี้`** เมื่อเลือกวันนี้ และ **`ดูวันที่นี้`** เมื่อเลือกวันที่อื่น (อดีต/อนาคต)

### Food Data Resilience & Telemetry Alias (WP7)
- **`src/foodService.js`, `src/runtimeErrorMonitor.js`:** ปรับ `getFoodRecordsInRange()` ให้ decode รายการอาหารทีละรายการเพื่อไม่ให้เอกสาร legacy ที่เสียเพียงรายการเดียวทำให้ข้อมูลทั้งช่วงโหลดไม่ได้ และ alias `food_decode` / `food_history` ไปยัง allowlisted source `sync` (ไม่ต้องแก้ `firestore.rules`)

---
## [v8.2.0] - 2026-12-30 (Beta)

รุ่นปรับปรุง UX ปฏิทินและการนำทาง รวมศูนย์การจัดการแจ้งเตือนในตั้งค่า ยกระดับความแม่นยำ Slip OCR สำหรับสลิปดิจิทัลทรงสูง และเสริมความเสถียรของการโหลดโมดูลในโหมด dev ต่อยอดจาก **v8.1.0** โดยซิงค์เลขเวอร์ชันใน `package.json`, `package-lock.json`, `src/version.js` และ fallback ใน `vite.config.js` เป็น **`8.2.0`**

### ปฏิทินภาพรวม, หน้าแรก & การนำทาง
- **หน้าแรก (`src/home.js`, `src/home.css`):** แสดงจุดเตือน/ป้ายแจ้งเตือนบนปฏิทินรายวัน, เพิ่มปุ่ม **`ปฏิทิน`** (`#home-day-cal-btn`) เปิดหน้าต่าง **ปฏิทินภาพรวมรายเดือน** (`#home-mcal-grid`) ดูแจ้งเตือน งาน กิจวัตร และแผนออกกำลังกายทั้งเดือน และรวมคำอธิบายสัญลักษณ์สีในแถบเดียว
- **แถบเลื่อนสัปดาห์แบบเดียวกัน (`src/food.js`, `src/workout.js`, `src/ui.js`):** ปรับหัวเลื่อนสัปดาห์ในหน้า **อาหาร** (`#f-week-nav-slot`) และ **ออกกำลังกาย** (คู่ปุ่ม **`ปฏิทิน`** `#w-open-cal`) ให้ใช้ `weekNavBarHtml` พร้อมปุ่ม `วันนี้` รูปแบบเดียวกับหน้าหลัก
- **แถบนำทางล่างมือถือแบบชิดขอบ (`index.html`, `src/style.css`, `src/navigation.js`):** ปรับ Bottom Nav ให้ชิดขอบล่าง (docked flush ไม่ลอย) และใช้เมนูจริง 4 ช่องคู่กับปุ่ม `+` ตรงกลาง (`หน้าหลัก`, `อาหาร`, `+`, `การเงิน`, `ออกกำลัง`) แทนปุ่ม `เพิ่มเติม`

### รวมศูนย์เครื่องมือแจ้งเตือนไว้ในตั้งค่า
- ย้ายเครื่องมือล้างแจ้งเตือนและจัดการอุปกรณ์ Web Push ออกจากหน้า **การแจ้งเตือน** ไปรวมใน **ตั้งค่า → การแจ้งเตือน (`#st-push-card`)**: `#st-clear-device-notifs`, `#st-ack-all-due`, `#st-clear-push-current`, `#st-clear-push-selected` และ `#st-clear-push-all` (คงปุ่มลัดและระบบเตือนรายตัวใน `src/reminders.js`)

### Slip OCR Accuracy (สลิปดิจิทัลทรงสูง)
- **`src/slipOcr.js`:** ปรับขนาด canvas ให้รักษาความกว้างของสลิปทรงยาว (`maxWidth: 1400`, `maxHeight: 3200`, `minWidth: 1050`) ไม่บีบฟอนต์จนเบลอ, ล้างลายน้ำพื้นหลังสีอ่อน (`>= 208 -> 255`) โดยไม่ใส่ unsharp-mask บนสลิปดิจิทัล, รองรับป้าย `เลขอ้างอิง(?:\s*[12])?` ข้ามบรรทัดที่ติดลายน้ำ, คงวงเล็บปิดของชื่อร้านค้า (`balanceTrailingDelimiters`), ดึงธนาคารผู้รับจากชื่อร้าน (`recipientBank`), แก้เลขบัญชี `0OXX` → `0XX`, และกรองข้อความขยะจากกรอบ QR (`isLikelyQrOrArtifactNoise`) ไม่ให้ปนเข้า `note`
- **`src/slipOcr.test.js`:** เพิ่ม regression tests สำหรับสลิป Kept by Krungsri / `LINE MAN (QR by ttb)` ที่มี noise และการล้างลายน้ำบนพื้นหลังสีอ่อน

### เสถียรภาพ Dev PWA & Dynamic Import
- **`vite.config.js`:** ปิด `VitePWA` `devOptions` เป็นค่าเริ่มต้นในโหมด dev (`enabled: process.env.VITE_PWA_DEV === 'true'`) เพื่อป้องกัน `Error: send was called before connect` บน Vite 6 โดยยังคงเปิดใช้ Service Worker ในโปรดักชันตามปกติ
- **`src/app.js`:** ลงทะเบียน `registerSW()` เฉพาะ `import.meta.env.PROD`, ล้าง Service Worker `dev-sw.js`/`sw.js` และแคช `workbox`/`vite-pwa` ที่ค้างในโหมด dev อัตโนมัติ, และเพิ่มการลองโหลดโมดูลใหม่อัตโนมัติ 1 ครั้ง (delay `350ms`) ใน `makeLazyFeature()` เมื่อเจอข้อผิดพลาด dynamic import fetch ชั่วคราว

---
## [v8.1.0] - 2026-12-29 (Beta)

รุ่นปรับละเอียด UX/UI, ลดความซับซ้อนการนำทางและการตั้งค่า และยกระดับความแม่นยำ Slip OCR (WP7–WP13) ต่อยอดจาก **v8.0.0** โดยซิงค์เลขเวอร์ชันใน `package.json`, `package-lock.json`, `src/version.js` และ fallback ใน `vite.config.js` เป็น **`8.1.0`**

### WP7 — Typography & Form Controls
- กำหนด Scale ฟอนต์กลางใน `src/design-tokens.css` (`--text-control: 0.8125rem`, `--text-control-sm: 0.75rem`, `--text-control-mobile: 0.875rem`, `--text-placeholder: 0.78125rem`, `--text-label: 0.75rem`, `--text-helper: 0.75rem`) และเชื่อมเข้ากับ `.input`, `.tm-input`, `.tm-select`, `.tm-label`, `.tm-helper`, `select`, `textarea` ใน `src/style.css`
- ลดขนาดตัวอักษรในช่องกรอกและ Dropdown จากเดิมที่ใหญ่เกินองค์ประกอบอื่น (desktop `14px` → `13px`, mobile `16px` → `14px`) โดยยังรักษา touch target บนมือถือ `min-height: 2.75rem` (`44px`) และคง pinch-zoom ไว้ครบถ้วน

### WP8 — Settings Simplification & Unified Drag & Drop
- แปลงหมวดหนักใน `src/settings.js` (โปรไฟล์/ล็อก, จัดการหน้า Home และเมนู, การแจ้งเตือน & Web Push, สำรองข้อมูล, คีย์ AI และ Sync Log) เป็น Accordion พับเริ่มต้นพร้อมป้ายสรุปย่อใน header และกางอัตโนมัติเมื่อเปิดแบบระบุเป้าหมาย (`trackme:focus`)
- รวมการจัดการซ่อน/แสดงโมดูลไว้ที่ `#st-nav-modules-list` จุดเดียว ตัดช่องซ้ำใน `#st-nav-submenus`, เพิ่มแถบตัวอย่าง Bottom Nav สดพร้อมป้ายช่องคงที่ และเพิ่มโหมดร่าง/บันทึก/ยกเลิกการเปลี่ยนแปลง (`#st-nav-save`, `#st-nav-discard`)
- สร้างระบบ Drag & Drop + Touch/Pointer กลางใน `src/dragReorder.js` (ลากได้จากมือจับ `[data-drag-handle]`) ใช้ร่วมกันทั้ง `homeWidgetSettings.js` และ `navigationSettings.js`

### WP9 — Notification Page Simplification & Device/Alert Clearing
- ถอดปุ่มตั้งค่าแจ้งเตือน/ขอสิทธิ์ซ้ำซ้อนทั้ง 3 จุดออกจาก `src/reminders.js` เหลือหน้า **ตั้งค่า → การแจ้งเตือน (`#st-push-card`)** เป็นศูนย์กลางการตั้งค่าเพียงจุดเดียว (แสดงสถานะเป็นป้ายอ่านอย่างเดียว)
- เพิ่มเครื่องมือจัดการและล้างแจ้งเตือนที่ชัดเจนแยกขอบเขตใน `src/reminders.js` และ `src/push.js`: ล้างแจ้งเตือนค้างและประวัติบนอุปกรณ์นี้ (`#nt-clear-device-notifs`), ปิดแจ้งเตือนรายการค้างรอบนี้ทั้งบัญชี (`#nt-ack-all-due`), และล้างการลงทะเบียน Web Push เฉพาะเครื่องนี้/ที่เลือก/ทุกอุปกรณ์ (`#nt-clear-push-current`, `#nt-clear-push-selected`, `#nt-clear-push-all`) โดยตรวจสอบ UID, AuthEpoch, `confirmDialog` และแจ้งข้อจำกัด Web Push อย่างตรงไปตรงมา

### WP10 & WP11 — Navigation Cleanup & Central `+` Quick Menu Alignment
- ซ่อนและล้าง `#subnav` ทันทีเมื่อเปิดหน้าในกลุ่ม `more` (`notifications`, `settings`) เพื่อไม่ให้แสดงแถบนำทางซ้ำซ้อนใต้ header, พร้อมจัดการ `aria-current="page"` และ history `popstate` สำหรับปุ่มย้อนกลับเบราว์เซอร์
- ลบปุ่มนำทาง `[data-quick="overview"]` ออกจาก `#quick-sheet` และใช้ `getQuickAddItems()` ใน `src/navigation.js` แสดงเฉพาะหมวดสร้างรายการที่ไม่ได้ซ้ำกับแถบนำทางล่าง (เช่น `workout` นำหมวดสุขภาพสอดคล้องกับลำดับ `moreMenuOrder` และเมนูย่อย)

### WP12 — Slip OCR Accuracy & Expense Review UI
- ยกระดับการเตรียมภาพในเครื่องใน `src/slipOcr.js`: ตัดขอบภาพหน้าจอ (`computeContentBoundsFromRgba`), กลับสีอัตโนมัติสำหรับสลิปโหมดมืด (`enhanceSlipImageData`), ปรับคอนทราสต์ + ลดลายน้ำจาง, ปรับเอียงอัตโนมัติเล็กน้อย (`±3.5°`), คมชัดตัวอักษรไทย, ถอดรหัส QR มาตรฐาน EMVCo (`parseEmvCoQrPayload` via `BarcodeDetector`) เพื่อตรวจทานยอดเงิน, และอ่านซ้ำเฉพาะโซนเมื่อรอบแรกไม่มั่นใจโดยตัดโซน QR ด้านล่างออก
- ขยาย `parseSlipText()` ให้ดึง `bank`, `sender`/`senderBank`/`senderAccount`, `recipient`/`recipientBank`/`recipientAccount`, `fee` (แยกออกจาก `amount`), `transactionRef`, วันที่ตามลำดับความสำคัญ, เวลา `AM/PM`, แก้ตัวเลข OCR เพี้ยน (`O`/`l`/`I`/`|`) และแสดงในกล่องตรวจสลิปเดี่ยว/หลายใบของ `src/expense.js` โดยไม่เพิ่มฟิลด์นอกสคีมาลงใน `expense_records`

---
## [v8.0.0] - 2026-12-29 (Beta)

เตรียมปล่อยรุ่น **V8.0.0 Beta** บน branch `feature/product-enhancement-v1-1` (สำหรับ PR #41) รวมงาน **V1.1 Batches 1–6** พร้อมซิงค์หมายเลขเวอร์ชันใน `package.json`, `package-lock.json`, `src/version.js` และ fallback ใน `vite.config.js` จาก `7.0.0` เป็น `8.0.0` (คง dependency `tesseract.js` `^7.0.0` และ `@fontsource/prompt` `^5.3.0` ไว้ตามเดิม)

### Batch 1 — Core Reliability, Data Editing & Mobile UX
- คง pinch-zoom ใน `index.html` และกำหนดขนาดตัวอักษรช่องกรอก `16px` บนมือถือ/coarse-pointer เพื่อลดการซูมอัตโนมัติ (desktop คง `0.875rem`)
- เพิ่มการแก้ไขบันทึกน้ำหนัก/สัดส่วนย้อนหลังด้วย ID เดิมโดยไม่ทับ `createdAt` หรือข้อมูลนอน/ก้าว
- เพิ่มการแก้ไขรอบเดือนย้อนหลังพร้อมตรวจช่วงวันที่ทับซ้อนและวันที่เริ่มต้นซ้ำ (ยกเว้น ID ของตัวเอง)
- แสดงประวัติอาการและผิวทันทีเมื่อ mount และเมื่อกด `resetSymptomsToToday` รวมถึงข้อมูล legacy ที่ไม่ได้ใช้ ID เป็นวันที่

### Batch 2 — Home Dashboard, Navigation & Menu Customization
- ปรับหน้า Home เป็นแถบปฏิทินรายวัน แยกงานค้างกับงานที่เสร็จแล้ว (รวมงานมีเวลา/ไม่ระบุเวลา, Workout และ Routine) และซ่อนป้าย Synced ปกติบน header รวมถึงถอดปุ่ม Push ออกจากท้ายหน้า Home
- เพิ่มการปรับแต่งแท็บนำทางล่าง (เช่น `food` และ `workout`), จำกัดจำนวน/ตัดซ้ำ และรักษาการเข้าถึง **ตั้งค่า** เสมอ
- คงลำดับเมนู **เพิ่มเติม (More Menu)** แยกอิสระจากแท็บนำทางล่างและหน้าที่กำลังเปิดอยู่
- รองรับการซ่อน/แสดงโมดูลที่ไม่จำเป็นโดยไม่ลบข้อมูล (ป้องกันโมดูลจำเป็น), นำ **Pet Daily Care checklist UI** ออกจากหน้าสัตว์เลี้ยง (คง helper และข้อมูลเดิมไว้) และเพิ่มสวิตช์ซ่อน/แสดงทางเข้าแชท AI โดยไม่ลบโค้ดแชท

### Batch 3 — Food Experience & Global Button Design
- รวม design tokens สำหรับปุ่มทั่วแอป (`src/design-tokens.css`, `src/style.css`): Primary A3 (`#287DBF`), Secondary, Outline, Soft Red Destructive D1 (`#FCEBEC` / `#A9434B` / `#E9B8BC`) และสถานะ loading/disabled *(หมายเหตุ: คอนทราสต์ Primary A3 `#287DBF` กับตัวอักษรขาวอยู่ที่ `4.40:1` และบันทึกอย่างตรงไปตรงมา; hover/active/secondary/outline/D1 `>= 4.5:1`)*
- เพิ่มปฏิทินประวัติอาหารรายสัปดาห์ (ก่อนหน้า/ถัดไป/วันนี้, จุดตัวชี้, dedupe ตาม `id`)
- จัดอันดับเมนูใช้บ่อยตามจำนวนครั้งและเวลาล่าสุด (ไม่รวมรายการโปรด และแยกสูตรชื่อเดียวกันเมื่อ `foodId` ต่างกัน)
- ตรวจจับอาหารซ้ำทั้งตรงตัวและคล้ายกันพร้อม 3 ตัวเลือกโดยไม่รวมอัตโนมัติและไม่แก้ประวัติเก่าเงียบๆ
- รองรับการบันทึก **น้ำตาล** และ **โซเดียม** ในการเพิ่มอาหารหลายรายการพร้อมกัน (inline และตาราง 9 คอลัมน์)
- เพิ่มการเลือกหลายรายการเพื่อลบใน `food_records` พร้อมยืนยัน ปุ่มล้าง และล็อกกันกดซ้ำ
- ประสาน fallback ระหว่าง OCR และ Barcode โดยไม่ล้างร่างการสแกนเดิม พร้อมแคชผลบาร์โค้ด

### Batch 4 — Workout Experience & Training Intelligence
- เพิ่มประเภท `cardio` ใน `TYPES`/sanitizer/parser (คง `walk` และแสดงข้อมูลเก่าที่ไม่มีประเภทว่า `ยังไม่ระบุประเภท`) พร้อมตัวกรองประเภท
- รองรับข้อมูล recovery/soreness แบบ optional และความสัมพันธ์แบบไม่วินิจฉัยโรค (non-diagnostic) พร้อมธงสาเหตุไม่เกี่ยวข้อง และคง backward compatibility
- เพิ่มการซ่อน/แสดงปุ่มวอร์มสั้น/คูลดาวน์สั้นใน `localStorage` โดยไม่ลบข้อมูล
- เพิ่มสรุปการออกกำลังกายรายสัปดาห์ที่แยกค่าที่ยังไม่บันทึกออกจาก `0` และส่งออก CSV โดยคงคอลัมน์ `0..26` เดิมแล้วต่อท้าย recovery/soreness ที่คอลัมน์ `27..31`
- เพิ่มการแก้ไขแบบ inline ในหน้าฝึกจริงและประวัติ, จัดการแกลเลอรีหลายรูปต่อท่า (dedupe, ตั้งรูปหลัก, กันลบรูปสุดท้าย), จับคู่ชื่อท่าในคลังแบบไม่สนตัวพิมพ์เล็ก/ใหญ่, แนะนำประเภท/กล้ามเนื้อแบบ conservative และแก้ไข `exerciseFeedback` RPE/RIR แบบ in-place

### Batch 5 — Finance, Pet, Period, Body & Inventory Experience
- ปรับ `slipOcr.js`: รองรับวันที่ไทย พ.ศ./ISO/จุด, ยอดติดสกุลเงิน/เว้นช่องทศนิยม, ข้ามบรรทัดค่าธรรมเนียม/เลขอ้างอิง/เลขภาษี, ให้ความมั่นใจต่ำกับยอดที่คลุมเครือ และกันกดบันทึกซ้ำด้วย `expenseSubmitLock`
- ปรับการแนะนำหมวดหมู่รายรับ-รายจ่ายไทย/อังกฤษ และลด false-match จากคำนำหน้าร้านทั่วไป
- แยกการ์ดประวัติน้ำหนักสัตว์เลี้ยง (`#pet-weight-card`) และกราฟ (`#pet-weight-chart`) ออกจากหน้าแก้โปรไฟล์, ตรวจช่วงน้ำหนัก (`> 0` และ `< 1000` กก.), รองรับเพิ่มย้อนหลังเรียงตามวันที่และไม่สร้างประวัติเทียมให้โปรไฟล์เก่า
- ปรับการคาดการณ์วันจบประจำเดือนแบบยืดหยุ่น (ใช้วันจบจริง → ค่าเฉลี่ยประวัติ → ค่าเริ่มต้น 5 วัน) พร้อมปุ่มลัด `5/7/10` วัน
- เพิ่มการแสดงส่วนต่าง (delta) เทียบข้อมูลตัวเลขจริงก่อนหน้าในหน้า **ร่างกาย** (แยก `null` ออกจาก `0`)
- เพิ่มการปรับจำนวนสต๊อกโดยตรง (รองรับค่า `0`), CTA หน้าว่าง และรองรับการซ่อน/แสดงเมนูสต๊อกผ่านตั้งค่าการนำทาง

### Batch 6 — Notification Reliability & Final Integration
- แยกความเข้าใจการแจ้งเตือนเป็น **3 ชั้น**: (1) In-app Reminder, (2) Browser Notification (เมื่อเปิดแท็บไว้), และ (3) Scheduled Daily Push `12:15 น. ICT` ผ่าน GitHub Actions (ต้องตั้ง VAPID และ `FIREBASE_SERVICE_ACCOUNT` secrets; **ไม่รองรับ real-time custom-time background push ขณะปิดเบราว์เซอร์บน GitHub Pages**)
- เก็บ `preferences` เป็น nested map ใน `users/{uid}/settings/push` (`inAppEnabled`, `browserEnabled`, `preferredTime`, `categories`) โดย **ไม่ต้องเปลี่ยน `firestore.rules`**
- เพิ่ม foreground evaluator (`evaluateDueReminders`, `checkAndDispatchForegroundReminders`), UID-scoped dedupe ledger (`trackme_notif_ledger_v1:${uid}`), ยุบรายการเลยกำหนดหลายรายการเป็นสรุปเดียว, ป้องกันการเด้งขอสิทธิ์อัตโนมัติ (route จาก `reminders.js` ไป `#st-push-card`), รีเฟรชสิทธิ์ตอน `visibilitychange`/`focus`, และกล่องวินิจฉัย `#st-notif-diag`
- ปรับ `sendTestLocalNotification()` ให้ไม่เด้งขอสิทธิ์พร้อม loading lock และ `await savePushSettings` ใน `setPushHideDetails()`
- แก้ weekday off-by-1 ใน `home.js` (`(getDay() + 6) % 7` ให้จันทร์=`0`..อาทิตย์=`6`) และติดป้าย `ทั้งวัน` ให้งานที่ไม่ระบุเวลา
- แก้สถานะซิงค์ใน `sync.js` ให้แสดง `กำลังเชื่อมต่อ...` ก่อนได้รับการยืนยันจากเซิร์ฟเวอร์ครั้งแรก (แทนการขึ้น `ซิงค์แล้ว` เร็วเกินไป)
- ปรับ `period.js` ให้เคารพ `inAppEnabled`, `browserEnabled` และ `categories.period`

### ความเข้ากันได้และการเปลี่ยนแปลงด้านเอกสาร
- **Firestore Rules / Production / Migration:** ไม่มีการเปลี่ยนแปลง Rules, IAM, indexes หรือข้อมูล Production และไม่ต้องทำ data migration
- **เอกสารที่เพิ่ม/ปรับปรุง:** เพิ่ม [USER_GUIDE.md](USER_GUIDE.md) และ [RELEASE_NOTES_V8.md](RELEASE_NOTES_V8.md), ปรับปรุง `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/PROJECT_STRUCTURE.md`, `docs/FIRESTORE_SCHEMA.md`, `docs/SETUP.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md` และ `docs/PERFORMANCE.md`

---
## [Unreleased] - 2026-12-22

### D+E+F V1 continuation (ยังไม่ใช่การรับรอง Functional V1)
- Preview food watcher รองรับหลาย subscription และ disposer แยกต่อผู้ฟัง; reset/init จะยกเลิก watcher เก่าเพื่อป้องกัน callback ค้างจากหน้าจอก่อนหน้า
- CSV export เติม apostrophe ให้ข้อความที่ spreadsheet อาจตีความเป็นสูตรหลัง whitespace/control characters; ค่า numeric ติดลบยังส่งออกตามเดิม
- Food range/live reads, food/custom-food CRUD, daily symptom/skin CRUD และ Reports range reads (อาหาร/อาการ/ออกกำลังกาย) ใช้ V1 Repository พร้อม legacy record decode; UI batch/import paths และ feature modules อื่นยังไม่ได้ย้าย
- Repository บังคับ atomic create/update/delete, เพิ่ม transactional delete และ migration reads; planner routine fallback IDs เป็น deterministic
- Repository แปลง `Date`/Firestore Timestamp เป็น UTC ISO strings ก่อนตรวจและ persist V1 records
- daily symptom/skin create/update/delete ก็ใช้ V1 Repository; เพิ่ม repository replace และ Emulator coverage สำหรับ replace
- Body measurement create และ sleep/steps atomic upsert/delete ย้ายเข้าระบบเดียวกัน; เพิ่ม Emulator coverage สำหรับ merge upsert
- Laboratory create/delete และ scan/paste bulk imports ใช้ Repository; เพิ่ม transactional createMany ที่ตรวจ schema และ duplicate IDs ก่อนเขียนทั้งชุด
- Inventory stock CRUD, scan import และ ingredient blacklist replace ใช้ Repository; direct writes ใน `inventory.js` ถูกถอดออก
- Expense record CRUD และ statement/import bulk creates ใช้ Repository; direct writes ที่เหลือในโมดูลนี้จำกัดอยู่ที่ settings documents
- Workout record/template create/update/delete และ import creates ใช้ Repository; direct persistence calls ใน `workout.js` ถูกถอดออก
- Pet profile, pet food/care CRUD และ pet food scan import ใช้ Repository; Emulator CRUD fixtures เพิ่มครบสาม collection
- Planner settings replace และ workout status/date updates ใช้ Repository; schema/migration settings เพิ่มการรองรับ `altAnchor`
- Push settings ใช้ Repository atomic upsert; เพิ่ม schema/migration coverage ของ subscriptions และ preference fields
- เพิ่ม transaction `mutateMany` สำหรับ combined writes ข้าม V1 collections; Reminder log category moves และ bulk reminder updates ใช้ Repository contract แล้ว
- เพิ่ม unit coverage สำหรับ food service → repository → store; emulator test command ทำ sequential พร้อม 30s timeout เพื่อแยก shared-project tests และรองรับ 405-record fixture; Rules + Persistence Emulator ผ่าน `14/14` หลังตั้งค่า OpenJDK 21 และเปิด localhost port ให้ emulator
- Quality checks ล่าสุด: Unit `478 PASS / 14 SKIPPED / 0 FAIL` (14 skipped คือ Rules/Persistence Emulator tests ที่ต้องเปิด emulator แยก), Emulator `14 PASS / 0 SKIPPED / 0 FAIL`, Lint/Lockfile/Build ผ่าน

## [Unreleased] - 2026-12-09

### Phase 2 Audit Remediation, Write Reliability & Hiwpinto Multi-Week Sync (ยังคงรุ่น `v7.0.0` · รอ Owner Authorization/Acceptance)
- **ซิงค์เมนู Hiwpinto รองรับหลายสัปดาห์ (`src/hiwpinto.js`, `src/hiwpinto.test.js`)**:
  - เพิ่ม `getHiwpintoWeekRange()` และตัวเลือกช่วงสัปดาห์ (`auto` ค่าเริ่มต้นครอบคลุม **สัปดาห์ก่อนหน้า / ปัจจุบัน / ถัดไป**, `prev`, `current`, `next`) ใน `parseHiwpintoExport()` พร้อมส่งกลับ `matchedStart`, `matchedEnd`, `matchedWeeks` และป้ายสัปดาห์ต่อรายการ โดยยังคง backward compatibility เดิมทั้งหมด
  - เพิ่มตัวเลือก `#hp-week-mode` ในหน้าต่าง **Sync Data Hiwpinto** ให้คำนวณพรีวิวใหม่อัตโนมัติเมื่อสลับสัปดาห์ พร้อมแสดงวันที่ของแต่ละเมนูและข้อความแนะนำใน empty state
- **ปรับสัญญาข้อมูล (`SANITIZERS`), Writer Parity & ตรวจขอบเขตประจำเดือน (`src/schema.js`, `src/period.js`, `src/profile.js`, `src/planner.js`, `src/chatWidget.js`, `src/body.js`, `src/inventory.js`, `src/workout.js`, `docs/FIRESTORE_SCHEMA.md`)**:
  - อุดช่องว่าง Parity ของ `SANITIZERS` ครบทั้ง 18 collections: คง `updatedAt` ใน `food_records`/`period_records`/`custom_foods`/`workout_templates`, รองรับ `period_records.end: ''` เป็น `null`, คง `repUnit` ใน `workout_records.performedSets`, ขยายหน้าต่าง `settings/planner` (`doneMap`/`extras` `160` วัน + จัดเรียงวันที่, `icon` `16` ตัวอักษร), แก้ idempotency ของ `settings/expense_rules`, และคง `user_feedback.source` (`manual` / `assistant` / `ui`)
  - ส่งออก payload builders จริงข้ามโมดูล, ลบ `volumeKg` ที่ไม่ได้ใช้ใน `workout.js`, จัดแนว `buildTrackedProductPayload` (`includeNullDismissed = isEdit`) ใน `inventory.js`, และส่งออก `VALID_PERIOD_FLOWS`, `validatePeriodInput()`, `validatePeriodEndUpdate()`, `buildPeriodCreatePayload()` ใน `src/period.js` ผูกกับการบันทึกและอัปเดตวันสิ้นสุดรอบเดือน
- **เสถียรภาพการเขียนข้อมูล, Lock กันกดซ้ำ, Rollback & Epoch Guards (`F-08`: `src/expense.js`, `src/care.js`, `src/inventory.js`, `src/lab.js`, `src/reminders.js`, `src/remindLog.js`, `src/symptoms.js`, `src/workout.js`, `src/food.js`, `src/foodEditor.js`, `src/body.js`, `src/period.js`)**:
  - เพิ่ม submit locks, ปิดปุ่มระหว่างรอเขียน (`disabled`), `await` Firestore writes ก่อนล้างฟอร์ม/ปิด Modal/แสดง toast สำเร็จ, rollback UI state เมื่อเกิด error และตรวจ `isAuthEpochCurrent` ใน 11 modules; เพิ่ม Body measurement และ sleep/steps delete flows ที่เดิมยังใช้ `deleteDoc(...).catch()` โดยไม่ await หรือ lock; คง optimistic/rollback เดิมของ `savePetDailyCare`.
- **ความปลอดภัย Migration Rules & CI Workflow (`F-06`: `firestore.rules.migration`, `.github/workflows/build.yml`)**:
  - เพิ่มคำเตือน `DEPRECATED / DO NOT USE IN PRODUCTION`, คง `runtime_error_logs` create-only parity และ harden legacy top-level matcher เป็น `allow read, write: if false;` ทั้งหมด; ปิดการเข้าถึง legacy Room Code ผ่าน client โดยไม่เปิดช่อง read/delete ข้ามผู้ใช้.
  - ขยาย `.github/workflows/build.yml` ให้รัน checks (`lint`, `test:coverage`, `test:rules`, `test:persistence`, `build`) เมื่อ push ทุก branch (`branches: ["**"]`) โดยยังคง gate การ upload/deploy GitHub Pages ไว้เฉพาะ `refs/heads/main` เท่านั้น
- **ชุดทดสอบ & ผลตรวจ (`CI run #238`)**:
  - Owner-reported pre-follow-up Local Workspace run: `391 passed | 13 skipped (404)`; latest CI run `#238` at tested source commit `20e202058de2fbb571e73e26c10385802634e264`: Coverage `392 passed | 13 skipped (405)`, Rules Emulator `7/7`, Persistence Emulator `6/6`, Lint and Build PASS. Pages artifact upload and deploy were skipped; Local Workspace skips 13 Emulator tests because Java 21 is unavailable. Production Rules were not changed or deployed (`DEC-05`); Owner Acceptance remains pending.

---
## [v7.0.0] - 2026-12-08

### ยกระดับความสมบูรณ์ของข้อมูล การเขียนแบบแบ่งชุด การแยกบัญชี/เซสชัน และอัปเดตเวอร์ชันเป็น `v7.0.0`
- **ความเสถียรของการเขียนข้อมูลและการย้ายข้อมูลเดิม (`src/batch.js`, `src/migrate.js`, `src/backup.js`, `src/util.js`)**:
  - รวมศูนย์การเขียน Firestore แบบแบ่งชุดไม่เกิน `400` operations ต่อ batch (`runBatchedWrite`) พร้อมระบบล็อกกันบันทึกซ้ำผูก token ตามเซสชันและการกู้คืนรายการค้าง
  - ใช้ Deterministic IDs และตรวจสอบข้อมูลปลายทางก่อนย้ายข้อมูลเดิม (`legacy migration`) เพื่อข้ามรายการที่ตรงกันและแจ้ง collision โดยไม่เขียนทับข้อมูลผู้ใช้โดยเงียบ
- **การแยกบัญชีและ Auth Epoch ข้ามโมดูล (`src/sync.js`, `src/storageInventory.js`, `src/food.js`, `src/expense.js`, `src/care.js`, `src/body.js`, `src/workout.js`, `src/period.js`, `src/inventory.js`, `src/lab.js`, `src/remindLog.js`, `src/reminders.js`, `src/settings.js`, `src/profile.js`, `src/foodHistory.js`, `src/push.js`, `src/hiwpinto.js`)**:
  - ผูก snapshot listeners, modal lifecycle, confirmation dialogs, OCR/CSV/AI callbacks และ async writes เข้ากับ `UID` และ `Auth Epoch` เพื่อป้องกันข้อมูลหรือ action จากบัญชีเก่าข้ามไปยังบัญชีใหม่หรือโหมดตัวอย่าง
  - จัดทำทะเบียนคลัง Browser Storage ครบ `27` entries (`src/storageInventory.js`) พร้อมแยกขอบเขตและล้างแคชเฉพาะบัญชีเมื่อออกจากระบบหรือเปลี่ยนผู้ใช้
- **ซิงค์เวอร์ชัน `v7.0.0` (`package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `CHANGELOG.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`, `docs/PERFORMANCE.md`)**:
  - **ผลตรวจในเครื่อง**: `npm run lock:check` (`1,234` entries), `npm run lint` และ `npm run build` (`262 modules transformed`, Entry JS `561.09 kB` / `154.19 kB` gzip, PWA precache `68 entries` / `3,079.45 KiB`) ผ่าน; `npm test` ผ่าน **340 tests จาก 54 files** (`54 passed | 2 skipped (56)` files, ข้าม **10 Emulator tests** ใน `src/firestoreRules.test.js` และ `src/persistenceIntegration.test.js` เนื่องจากไม่มี Java Runtime ในสภาพแวดล้อมนี้; ทั้งนี้การทดสอบบนเบราว์เซอร์จริงแบบ 2 บัญชียังต้องดำเนินการบน staging ต่อไป).

---
## [v6.10.2] - 2026-12-04

### ซิงค์เวอร์ชันเอกสารและ Metadata ของโปรเจกต์เป็น `v6.10.2`
- **ปรับเลขเวอร์ชันให้ตรงกันทุกจุด (`package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`, `docs/PERFORMANCE.md`)**:
  - รวมเลขเวอร์ชันระหว่าง Metadata ในโค้ด (`6.10.0` เดิม) กับแท็กอ้างอิง (`v6.10.1` เดิม) ให้เป็น **`v6.10.2`** เดียวกันทั้งแอปและเอกสาร โดยไม่มีการเปลี่ยนแปลง Business Logic, UI หรือ Firestore Rules.
  - อัปเดตผลทดสอบและขนาด Production Build ล่าสุดใน `docs/TESTING.md` และ `docs/PERFORMANCE.md` ให้ตรงกับผลรันจริง (`npm test`: 293 passed / 5 skipped, `npm run build`: `260 modules`, Entry JS `540.49 kB` / `148.24 kB` gzip, PWA precache `68 entries` / `3,036.80 KiB`).

---
## [v6.10.0] - 2026-12-03

### ยกระดับการแจ้งเตือนตัวจับเวลาพักระหว่างเซต (เสียง/สั่น + เอฟเฟกต์ไฮไลต์เมื่อครบ `00:00`) & ปรับความกระชับ UI มือถือ
- **เอฟเฟกต์ไฮไลต์และแจ้งเตือนตัวจับเวลาพักในแท็บออกกำลังกาย (`src/workoutActive.js`, `src/style.css`, `src/workoutActive.test.js`)**:
  - เพิ่มเอฟเฟกต์ภาพเมื่อนับถอยหลังถึง `00:00`: ข้อความตัวจับเวลา (`.wa-rest-time.is-expired`) กะพริบเปลี่ยนเป็นสีไฮไลต์แดงเข้ม `#B91C3C` (`@keyframes wa-rest-blink`), ปุ่มตัวจับเวลา (`.wa-timer-btn.is-expired`) กระเพื่อมวงแหวนแสงและพื้นหลังชมพูอ่อน (`@keyframes wa-rest-flash-ring`) พร้อมตั้ง `data-rest-state="expired"` และอัปเดต `aria-label` (รองรับ `@media (prefers-reduced-motion: reduce)`).
  - ปรับปรุงระบบเสียงเตือนเบา ๆ และสั่น (`playRestChime()`, `unlockRestAudio()`, `triggerRestCompleteAlert()`): ปลดล็อกเสียงบนเบราว์เซอร์มือถือด้วย silent buffer ตั้งแต่ตอนกดโต้ตอบ, รอ `AudioContext.resume()` ก่อนเล่นโน้ตเมื่อ Context ถูกพัก, นับเวลาอิงนาฬิกาจริง (`restEndAt`) พร้อมตรวจซ้ำเมื่อกลับมาเปิดแท็บ (`visibilitychange`), และส่ง Web Notification เงียบ ๆ เมื่อแท็บอยู่เบื้องหลังและผู้ใช้อนุญาตสิทธิ์ไว้แล้ว.
- **ปรับปรุงความกระชับและปุ่มลอยบนหน้าจอมือถือ (`src/app.js`, `src/style.css`, `src/home.css`, `src/design-tokens.css`, `index.html`)**:
  - ย้ายปุ่ม `+` เข้าไปอยู่ตรงกลางแถบเมนูด้านล่าง (`#bottom-nav`) เพื่อไม่ให้ลอยทับการ์ดมาโครหรือปุ่มใน Weekly Planner, จัดระยะปุ่มเลื่อนขึ้นบน (`#scroll-fabs`), กระชับแบนเนอร์โหมดตัวอย่าง (`#preview-banner`) กับตัวควบคุมใต้ Health Snapshot, และคงขนาดช่องกรอก/Dropdown มือถือให้กะทัดรัด.
- **ซิงค์เวอร์ชัน `v6.10.0` (`package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`)**:
  - **ผลตรวจ**: `npm run lock:check`, `npm run lint`, `npm run build` และ `npm test` ผ่าน **292 tests จาก 49 test files** (ข้าม 5 Firestore Rules tests ใน `src/firestoreRules.test.js` เนื่องจากไม่มี `java` สำหรับ Emulator).

---
## [v6.9.0] - 2026-12-01

### ชุดวอร์มอัพ/คูลดาวน์สั้น 1 คลิก, เสียงเตือน/สั่นเมื่อพักครบเวลา, ปฏิทินออกกำลังกาย, OCR หมายเหตุสลิป, ไอคอนแอปใหม่, สแกนบาร์โค้ด/ฉลากเร็วขึ้น & UI รอประมวลผลรวมศูนย์
- **เพิ่มชุดวอร์มอัพสั้นและคูลดาวน์สั้นก่อน/หลังท่าหลัก (`src/workoutPresets.js`, `src/workout.js`, `src/workout.test.js`)**:
  - เพิ่มคลังท่าสั้น `SHORT_WARMUP_ROUTINES` และ `SHORT_COOLDOWN_ROUTINES` แยกตามประเภทการฝึก (`upper`, `lower`, `walk`, `pilates`, `stretch`, `full`, `other`) ชุดละ 2–3 ท่า (~2–3 นาที พร้อมเวลาต่อท่าและคำแนะนำภาษาไทย)
  - เพิ่มปุ่ม 1 คลิก **`วอร์มสั้น`** (ช่วง 1 ก่อนท่าหลัก) และ **`คูลดาวน์สั้น`** (ช่วง 3 หลังท่าหลัก) ทั้งบนแถบบางตอนพับและในหน้าต่างช่วงที่ยังว่าง พร้อมฟังก์ชัน `buildShortRoutineRows()` และ `appendUniqueRoutineRows()` ที่ดึงรูปจากคลังเดิมอัตโนมัติ, แยกแถวเปล่าออก และกันชื่อท่าซ้ำแบบไม่สนตัวพิมพ์เล็ก-ใหญ่
- **เสียงเตือนเบา ๆ และการสั่นเมื่อเวลาพักถึง `00:00` ในโหมดเริ่มตามแผน (`src/workoutActive.js`, `src/icons.js`, `src/style.css`, `src/workoutActive.test.js`)**:
  - เพิ่มไอคอน Phosphor Regular (`volume-on`, `volume-off`, `vibrate`) ใน `src/icons.js` และปุ่ม **`#wa-rest-alert-btn`** (`.wa-icon-btn`) บนแถบหัวหน้าต่างเริ่มตามแผน สำหรับสลับโหมดแจ้งเตือน **`เสียง + สั่น` → `สั่นเท่านั้น` → `เสียงเบา ๆ` → `ปิดเสียง/สั่น`** (จำค่าใน `localStorage` `trackme_wa_rest_alert`)
  - เพิ่ม `playRestChime()` (เสียง Chime สองโน้ต Sine เบา ๆ) + `unlockRestAudio()` ที่ปลดล็อก `AudioContext` ร่วมล่วงหน้าตั้งแต่ตอนแตะเช็กเซตหรือปรับตัวจับเวลา เพื่อให้เสียงทำงานได้บนเบราว์เซอร์มือถือเมื่อครบเวลาใน `setInterval`, และ `triggerRestCompleteAlert()` ร่วมกับการสั่น `[120, 60, 120]` ms
- **ปฏิทินติดตามวันออกกำลังกาย (`src/workout.js`, `src/style.css`, `src/workout.test.js`)**:
  - เพิ่มการ์ดปฏิทินรายเดือน **`#w-cal-card`** ในแท็บ `ประวัติ & ปฏิทิน` ของหน้าออกกำลังกาย (`.wcal-grid`, `.wcal-day`) ด้วย `buildWorkoutCalendarMonth()`, `renderWorkoutCalendar()` และ `renderWorkoutCalendarSelectedBar()`
  - แสดงเครื่องหมายวันที่ทำจริง (`✓`), วันที่มีแผน (`◌`), วันนี้ และวันที่เลือก พร้อมสรุปรายเดือน (จำนวนวัน/เซสชันที่ทำจริง/ตามแผน, เวลารวม, เซตท่าหลัก) และแถบกดดูรายละเอียดหรือเพิ่ม/แก้ไขรายการของวันที่เลือกได้ทันที
- **อ่าน `บันทึกช่วยจำ / หมายเหตุ` ในสลิปโอนเงินและจัดหมวดหมู่แม่นยำขึ้น (`src/slipOcr.js`, `src/expenseLogic.js`, `src/expense.js`, `src/slipOcr.test.js`, `src/expenseLogic.test.js`)**:
  - เพิ่ม `normalizeThaiText()` รวมสระอำที่ OCR แยกเป็นนิคหิต + สระอา (`จํา` → `จำ`, `นํ้า` → `น้ำ`), รองรับป้ายกำกับหมายเหตุทั้งไทยและอังกฤษเอกพจน์/พหูพจน์ (`บันทึกช่วยจำ`, `หมายเหตุ`, `Notes`, `Memos`, `Remarks`, `Comments`) โดยให้ความสำคัญกับป้ายกำกับหมายเหตุโดยตรง (`STRONG_MEMO_LABEL_RE`) ก่อนหัวข้อทั่วไปอย่าง `รายละเอียด` พร้อมลบตัวอักษรลายน้ำ `Kept by krungsri` และปรับ `parseSlipText()` ให้จับยอดโอนเมื่อบรรทัดบนสลิป K+ ไม่มีคำว่า `ไปยัง`
  - ปรับ `suggestExpenseCategory()` ให้เช็กกฎที่ผู้ใช้สอนไว้และคำสำคัญใน `หมายเหตุ/บันทึกช่วยจำ` (รวมคำอาหาร/เครื่องดื่มทั่วไป เช่น `กิน`, `ปิ่นโต`, `ค่าข้าวเที่ยง`, `Lunch`, `Iced Latte`) ก่อนชื่อผู้รับโอน, เพิ่ม `collectLearnedRulesFromRecord()` เรียนรู้กฎทั้งจากโน้ตและชื่อร้าน, และเพิ่ม `resolveSlipCategory()` ใน Modal ตรวจสลิปเพื่อแนะนำหมวดหมู่อัตโนมัติแบบ Live ขณะแก้ชื่อร้านหรือหมายเหตุ
- **เปลี่ยนไอคอนแอป โลโก้ในแอป และ Favicon ใหม่ (`public/*`, `index.html`, `vite.config.js`, `src/onboarding.js`, `src/icons.js`, `src/style.css`, `src/icons.test.js`)**:
  - แปลงไอคอน **Baby Blue T-Check** จากไฟล์ที่ผู้ใช้ส่งมาเป็นชุดไฟล์ `public/icon-512.png`, `public/icon-192.png`, `public/icon-maskable-512.png`, `public/apple-touch-icon.png`, `public/favicon-32x32.png`, `public/favicon-16x16.png`, `public/favicon.ico` และอัปเดต `public/icon.svg` ให้ตรงตามรูปแนบ
  - แทนที่โลโก้หัวใจเดิมในหน้า Login (`#login-screen`), แถบหัวแอป (`#btn-logo`), หน้าต่างต้อนรับ (`src/onboarding.js`) และไอคอน `brand` ใน `src/icons.js` ให้ใช้โลโก้ T-Check ใหม่ทั้งหมด (`.logo-bubble--brand`, `.logo-bubble-img`)
- **เพิ่มส่วนประวัติการซิงค์ข้อมูล (Sync Log) ในหน้าตั้งค่า (`src/sync.js`, `src/settings.js`, `src/sync.test.js`)**:
  - บันทึกประวัติการซิงค์ข้อมูลสำเร็จ (`ok`, `pending-flushed`, `recovered`), ความล้มเหลวพร้อมรหัสและคำแนะนำภาษาไทย (`describeSyncError()`) และการเปลี่ยนสถานะเครือข่าย `online`/`offline` เก็บใน `localStorage` (`trackme_sync_logs`, สูงสุด `60` รายการ โดยไม่บันทึก Token หรือข้อมูลส่วนตัว)
  - เพิ่มการ์ด **`#st-sync-log-card`** ในแท็บตั้งค่า แสดงสถานะการเชื่อมต่อปัจจุบัน, ตัวกรอง (`ทั้งหมด`, `สำเร็จ`, `ล้มเหลว / ออฟไลน์`), ปุ่ม **`คัดลอก Log`** (`formatSyncLogsReport()`) และปุ่ม **`ล้างประวัติ`** (`clearSyncLogs()`) พร้อมอัปเดตอัตโนมัติแบบเรียลไทม์ผ่าน Event `trackme:sync-log-change`
- **แก้สแกนบาร์โค้ดข้ามเบราว์เซอร์, เร่งความเร็ว OCR ฉลาก & UI ระหว่างรอแบบมีจำนวนและ `%` (`src/barcodeScanner.js`, `src/foodsearch.js`, `src/nutrition.js`, `src/ui.js`, `src/style.css`, `src/expense.js`, `src/food.js`, `src/care.js`, `src/inventory.js`, `src/lab.js`)**:
  - เพิ่ม Pure-JS Canvas 1D Barcode Decoder (`src/barcodeScanner.js`: `decodeEanFromScanline()`, `decodeBarcodeFromImageData()`, `detectBarcodeWithCanvas()`) รองรับ EAN-13, UPC-A และ EAN-8 ทั้งแนวนอน/แนวตั้ง/กลับหัว ทำให้ปุ่มสแกนบาร์โค้ดหน้าอาหารใช้งานได้แม้บนเบราว์เซอร์ที่ไม่มี `window.BarcodeDetector` (เช่น iOS Safari / Firefox), คืนเฟรมให้ UI อัปเดต `%` ระหว่างถอดรหัสผ่าน Canvas, แก้ `getJson(..., { allow404: true })`, ลองค้น UPC-A แบบเติม `0` นำหน้า, ดึงชื่อภาษาไทย `product_name_th` และคำนวณจากต่อหน่วยบริโภคเมื่อไม่มีค่าต่อ 100g พร้อมให้แก้เพิ่มสินค้าเองได้ทันทีเมื่อไม่พบในฐานข้อมูล
  - เร่งความเร็วการอ่านฉลากโภชนาการและลดการค้างใน `src/nutrition.js` ด้วย `prepareOcrCanvas()` (ย่อภาพสูงสุด 1300px + grayscale/contrast), ใช้ Tesseract Worker เดียวร่วมกันผ่านคิวลำดับ (`_ocrWorkerPromise` + `_ocrQueue`), และผูกตัวรายงานความคืบหน้าตั้งแต่ช่วงโหลดชุดภาษา/ตั้งค่า Worker ให้ `runImageBatch()` ต่อเนื่องถึงช่วง OCR
  - เพิ่มตัวช่วยแสดงสถานะรวมศูนย์ **`renderScanProgressStatus()`** (`src/ui.js`) และ `.tm-scan-progress` (`src/style.css`) เพื่อแสดงจำนวนรูปที่อัปโหลด (`x/y รูป`), ตัวเลข `%` แบบ Real-time, ข้อความขั้นตอน และแถบ `<progress>` เหมือนกันทุกจุดที่ประมวลผลรูป/OCR/AI (`#ex-ocr-status`, `#f-scan-status`, `#pet-food-scan-status`, `#inv-photo-status`, `#lab-photo-status`)
- **ปรับโครงสร้าง `CHANGELOG.md` และซิงค์ `v6.9.0`**:
  - ย่อ `CHANGELOG.md` ให้สรุปภาพรวมเฉพาะรุ่นใหญ่ (`v1`–`v6`) โดยเก็บประวัติแยกรุ่นย่อยทั้งหมดไว้ที่ `docs/CHANGELOG.md` เพียงจุดเดียว
  - ซิงค์ `package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/PROJECT_STRUCTURE.md`, `docs/TESTING.md` และ `docs/PERFORMANCE.md` เป็น `6.9.0`
  - **ผลตรวจ**: `npm run lock:check`, `npm test` ผ่าน **291 tests จาก 49 test files** (ข้าม 5 Firestore Rules tests ใน `src/firestoreRules.test.js` เนื่องจากไม่มี `java` สำหรับ Emulator)

---
## [v6.8.0] - 2026-12-01

### ผสาน Meal Migration & Impact Guards กับ Deferred Firestore Loading, กันจอมือถือซูม & แถบเครื่องมือช่วยพิมพ์เหนือคีย์บอร์ด
- **ผสานระบบจัดการและย้ายมื้ออาหารเข้ากับ Deferred Firestore Loading (`src/profile.js`, `src/food.js`, `src/foodCalculations.js`, `src/schema.js`, `src/util.js`)**:
  - กู้คืนฟังก์ชันและ UI ที่ถูกทับช่วงอัปเดต `v6.7.0`: การ์ดสรุปจำนวนประวัติรายมื้อ (`#pf-meal-usage-summary`, `#pf-meal-usage-list`, `summarizeMealCategoryUsage()`), Toast โต้ตอบถามย้ายประวัติเมื่อเปลี่ยนชื่อมื้อ (`actionToast()`, `buildMealRenameToastPayload()`), หน้าต่าง **`จัดระเบียบ / ย้ายมื้อในประวัติอาหาร`** (`openMealOrganizerModal()`), ตรวจชื่อมื้อซ้ำและเชื่อม/ย้ายทั้ง `meal`, `mealId`, `meal_type` อัตโนมัติ (`detectMealRenameConflicts()`, `migrateMealCategoryEntries()`, `autoMigrateMealRenameConflicts()`) และป้ายเตือน/ห้ามลบมื้อที่มีข้อมูลผูกอยู่ (`noticeDialog()`, `confirmDialog()`)
  - เปลี่ยนการเรียก Firestore ใน `src/profile.js` ทั้งหมดให้ใช้ dynamic `import('firebase/firestore')` + `import('./firestore.js')` เพื่อคงการแยก Firestore SDK ออกจาก JavaScript เริ่มต้น
- **คืนค่า `font-size: 16px` บนมือถือ/อุปกรณ์สัมผัส (`src/style.css`, `src/design-tokens.css`)**:
  - แก้หน้าจอขยายอัตโนมัติขณะพิมพ์บน iPhone / iPad Safari (รวม Dropdown `.db-month-select`, `.ov-sub-select` และ `.ai-chat-textarea`) โดยคงขนาด `0.875rem` / `2.5rem` บน Desktop และไม่ปิดการซูมหน้าจอ
- **แถบเครื่องมือช่วยพิมพ์เหนือคีย์บอร์ด (`src/inputToolbar.js`, `src/app.js`, `src/style.css`, `src/inputToolbar.test.js`)**:
  - แสดง `#tm-input-toolbar` ติดขอบบนของคีย์บอร์ดตาม `window.visualViewport` พร้อมปุ่ม `ก่อนหน้า / ถัดไป` (`preventScroll: true`), ชื่อช่องและลำดับ `· x/y`, ปุ่มล้างค่า, ปุ่ม `เสร็จ` และรองรับกด `Escape` บนช่องนอก Modal เพื่อปิดคีย์บอร์ด
  - ซ่อน `#bottom-nav` และ `.scroll-fabs` บนมือถือขณะพิมพ์ พร้อมปรับระยะ `.toast`, `.modal-box`, `.tm-modal-box` และ `.ai-chat-drawer`
- **ปรับหน้าออกกำลังกายให้ใช้ง่ายขึ้น & ลดความหนาขอบบน-ล่างโหมดเริ่มตามแผน (`src/workout.js`, `src/workoutActive.js`, `src/style.css`, `src/workout.test.js`, `src/workoutActive.test.js`)**:
  - **หน้าวางแผน & บันทึก (`src/workout.js`)**: ย้ายช่อง **เลือกเทมเพลต (`#w-tpl`)** ออกจากกรอบพับมาวางคู่กับ **แผนล่าสุด (`#w-last`)** และ **วางแผน / AI (`#w-import-toggle`)** ที่แถบเริ่มไวด้านบน, ย่อช่วง **วอร์มอัพ / คูลดาวน์** ที่ว่างให้เป็นแถบ 1 บรรทัด, เด่นปุ่ม **`เริ่มตามแผน`** ในรายการแผนวันนี้, และรวบปุ่มรอง (`บันทึกเป็นเทมเพลต`, `เติมรูปอัตโนมัติ`, `คัดลอก Template`, `ล้างฟอร์ม`) ไว้ในเมนูพับ `#w-form-tools` เพื่อให้กลุ่มปุ่มหลักท้ายฟอร์มเหลือเฉพาะ **`เริ่มตามแผน`** และ **`บันทึกการออกกำลังกาย`**
  - **โหมดเริ่มตามแผน (`src/workoutActive.js`, `src/style.css`)**: เปิดเต็มความสูงจอบนมือถือ (`100dvh`), ยุบแถบหัวบนเหลือบรรทัดเดียวพร้อมเส้นความคืบหน้า 3px ชิดขอบล่าง (`.wa-header-progress`) และตัวเลข **เวลาฝึกสะสม (`#active-time`)** ขนาดใหญ่สำหรับดูจับเวลาท่าฝึก, ย่อชื่อท่าในการ์ดให้กะทัดรัดและขยายกรอบภาพประกอบท่า `.wa-media-stage` เป็น `clamp(20.5rem, 58dvh, 36rem)` วางขึ้นบนสุดก่อน `#wa-focus-bar` และแท็บช่วงฝึก, และปรับแถบล่าง (`.wa-bottom-bar`) ให้มีปุ่ม **จับเวลาพักขนาดใหญ่ (`#wa-rest-start-quick`, `.wa-timer-btn`)** ที่แตะเริ่ม/หยุด/จับต่อได้ทันที (ตัดปุ่ม `พัก` / `ข้าม` ออก), **Dropdown เวลาพัก (`#wa-rest-select`: `15 / 30 / 45 / 60 / 90 / 120 วิ`)**, **ช่อง `อัตโนมัติ` (`#wa-auto-rest`)** อยู่ข้างกันในแถวเดียว, และปุ่ม **`จบและประเมินผล`** (`จบฝึก` บนมือถือ)
- **ซิงค์เวอร์ชันและผลตรวจ**:
  - ปรับ `package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md` และเอกสารเป็น `6.8.0` (แก้ `package-lock.json` ที่ค้าง `6.6.0` ให้ตรงกัน)
  - `npm run lock:check`, `npm run lint`, `npm run build` และ `npm test` ผ่าน **274 tests จาก 48 test files** (ข้าม 5 Firestore Rules tests ที่ต้องใช้ Emulator)

---
## [v6.7.0] - 2026-12-01

### แยกโหลด Firestore จาก JavaScript เริ่มต้นและกรองข้อมูลสุขภาพวันที่อนาคต
- **ลดงาน JavaScript ก่อนหน้าแรกเริ่มทำงาน (`src/app.js`, `src/firebase.js`, `src/firestore.js`, `src/collections.js`)**:
  - แยกการเริ่ม Firestore และ helper สำหรับ collection/document ออกจาก Firebase Authentication; โหลด Firestore แบบ dynamic เมื่อเริ่มซิงค์ข้อมูลหลังยืนยัน session
  - โหลด `onSnapshot` ของ Sync และการบันทึกการตั้งค่า Push เมื่อถูกเรียกใช้ แทนการดึง Firestore SDK จาก dependency ของหน้าแรก
  - ลงทะเบียน Service Worker หลังโหลดหน้า โดยยังคง pre-cache JavaScript ทุกหน้าเพื่อรองรับการใช้งานออฟไลน์หลัง cache เสร็จ
- **ป้องกันค่าชั่งน้ำหนักอนาคตกลายเป็นค่าล่าสุด (`src/healthSnapshot.js`)**:
  - ตัด measurement ที่วันที่อยู่หลัง `today` ออกจากข้อมูลที่ใช้เลือกค่าล่าสุดและสร้างช่วงกราฟ พร้อมทดสอบกรณีข้อมูลปะปนและกรณีมีเฉพาะข้อมูลอนาคต
- **ซิงค์เวอร์ชันและผลตรวจ**:
  - อัปเดต `package.json`, `package-lock.json`, `src/version.js`, README, เอกสารทดสอบและรายงานประสิทธิภาพเป็น `6.7.0`
  - `npm run lint`, `npm run build` และ `npm test` ผ่าน; ผ่าน 256 tests และข้าม 5 Firestore Rules tests ที่ต้องใช้ Emulator
  - JavaScript entry: `480.95 kB` minified (`130.83 kB` gzip); Firestore SDK dynamic chunk: `698.58 kB` (`182.53 kB` gzip); PWA pre-cache ยังคงครบ 63 รายการ (`5,579.21 KiB`)

---
## [v6.6.0] - 2026-11-29

### Health Snapshot Card, รูปแบบกราฟ, Workout UX & ฮับเทียบหลายหมวดหมู่ในประวัติและรายงาน
- **การ์ด Health Snapshot บนหน้าแรก (`src/healthSnapshot.js`, `src/summary.js`, `src/home.css`, `index.html`, `src/home.js`, `src/style.css`, `src/demo.js`)**:
  - รวมการ์ดสรุป `#summary-grid` เดิมเป็น **`#health-snapshot`** การ์ดเดียว แสดงแถบค่าล่าสุด **น้ำหนัก (กก.) · การนอน (ชม.) · ก้าวเดิน (ก้าว)** ที่กดเข้าหน้าบันทึกได้ทันที และกราฟ SVG แบบ Normalized รวมทั้ง 3 มิติพร้อมปุ่มเปิด-ปิดรายชุดข้อมูล (`.hs-series-btn`), ตัวเลือกช่วง **7 / 14 / 30 วัน** (`.hs-range-seg`), Loading Skeleton, Empty CTA และคงปุ่มคัดลอกสรุป `copySummary()`
- **ป้ายลูกศรเปรียบเทียบกับค่าเฉลี่ยช่วงเวลาก่อนหน้า (`.hs-delta-badge`)**:
  - เปรียบเทียบค่าวันนี้ (หรือค่าล่าสุดในช่วงที่เลือก) กับค่าเฉลี่ยของช่วง 7 / 14 / 30 วันก่อนหน้า พร้อมแสดงลูกศรขึ้น/ลง/คงที่ (`.hs-delta-badge`) และข้อความค่าเฉลี่ยอ้างอิง
- **Interactive Tooltips & สลับรูปแบบกราฟ `ผสม / เส้น / แท่ง` (`src/ui.js`, `src/healthSnapshot.js`, `src/summary.js`, `src/home.css`, `src/style.css`)**:
  - แสดง Tooltip ละเอียดแยกบรรทัดค่าน้ำหนัก การนอน และก้าวเดินผ่าน `data-chart-rows` ทั้งใน Floating Popover (`.tm-chart-float-tip`) และแถบอ่านค่าใต้กราฟ (`.tm-chart-readout`) เมื่อชี้เมาส์, แตะบนมือถือ หรือกด `ArrowLeft`/`ArrowRight` พร้อม `.hs-dot-halo` / `.hs-bar` ไฮไลต์จุดและ Hitbox แบบขยายไม่ทับซ้อน
  - เพิ่มปุ่ม **ผสม / เส้น / แท่ง** (`.hs-mode-seg`, `[data-hs-mode="combo|line|bar"]`) ให้สลับดูกราฟผสม เส้นล้วน หรือแท่งกลุ่มเปรียบเทียบได้ทันที พร้อมปรับ Swatch และจำค่าล่าสุดต่อบัญชีใน `localStorage` (`hs_chart_mode_<uid>`)
- **ปรับหน้าออกกำลังกายให้ดูง่ายและแก้ไขประเมินหลังออกได้ (`src/workout.js`)**:
  - ปรับแถบด้านบนให้ปุ่มเริ่มด่วน (`#w-import-toggle`, `#w-last`) ชัดเจนและลดความเด่นของปุ่มรอง (`#w-fill-images`, `#w-clear`) และปุ่มล่าง (`#w-copy-tpl`, `#w-tpl-save`) เป็น `.btn-ghost` โทนอ่อนแยกจาก `#w-active` / `#w-save`
  - พับช่วง **Warm-up** และ **Cool-down** ที่ยังว่างอัตโนมัติด้วย `computeDefaultCollapsedSections()` (และกางอัตโนมัติเมื่อมีท่าจากการแก้ไข, โหลดเทมเพลต, ทำซ้ำ หรือนำเข้า)
  - ยุบการ์ดท่าออกกำลังกายให้เหลือภาพขนาดกะทัดรัด, **ชื่อท่า** และกริด 3 คอลัมน์ (**น้ำหนัก, เซต, จำนวน**) ส่วนรายละเอียดรอง (**หน่วย, ต่อข้าง, คำอธิบาย/โน้ต, หาภาพ, URL รูป**) พับรวมใน `<details data-row-more>` ที่จำสถานะเปิดระหว่าง re-render (`expandedRowMore`) และคงป้ายโน้ต/ประวัติล่าสุดไว้นอกกรอบพับเมื่อมีข้อมูล
  - แยกสรุปแผนรายวัน (`#w-day-plans`), 7 วันที่ผ่านมา (`#w-week`) และประวัติ (`#w-history`) เป็น 2 บรรทัดชัดเจนแบบ `tabular-nums`
  - เพิ่ม **`#w-eval-more`** (`buildWorkoutEvaluationPayload()`) ใต้ช่องหมายเหตุเมื่อสถานะเป็น `ทำจริงแล้ว` (เปิดอัตโนมัติในโหมดแก้ไขบันทึก) ให้กรอก แก้ไข หรือแตะซ้ำเพื่อล้าง **สถานะการฝึก, ความเหนื่อยหลังฝึก, อาการระหว่าง/หลังฝึก** และ **การฟื้นตัวในวันถัดไป** ได้ทันที พร้อมซิงค์ `sessionRpe` และล้างค่าใน Firestore เมื่อเคลียร์หรือเปลี่ยนเป็นแผน
- **ปรับ UX/UI หน้าประวัติ & รายงาน พร้อมฮับเทียบหลายหมวดหมู่ (`src/overviewLogic.js`, `src/overviewCharts.js`, `src/weekly.js`, `src/dashboard.js`, `src/reports.js`, `src/style.css`)**:
  - เพิ่ม **`#ov-compare-hub`** (`buildMultiCategoryComparisonHtml` + `bindOverviewHub`) เทียบข้อมูลได้พร้อมกันสูงสุด 6 หมวด (**การกิน, การนอน, ก้าวเดิน, ออกกำลังกาย, รายรับ-รายจ่าย, น้ำหนัก & สัดส่วน** รวมถึง **`รอบเอว, สะโพก, รอบอก, รอบแขน, รอบขา`** และเลือกดู **`รายจ่าย / รายรับ / สุทธิ`**) ทั้งในมุมมอง **รายสัปดาห์**, **รายเดือน (รายวัน)** และ **หลายเดือน (3 / 6 / 12 เดือน)**
  - รองรับ 3 รูปแบบการเทียบ: **กราฟรวมเทียบ** (`renderMultiCategoryOverlaySvg` สเกล 0–100% พร้อม `data-chart-rows` แสดงค่าจริงทุกหมวด), **กราฟแยกหมวด** (หน่วยจริง 1–2 คอลัมน์, กราฟแท่งคู่รายรับ-รายจ่าย `renderFinanceGroupedBarSvg`, และไฮไลต์วันที่กินเกินเป้า `>110%` เสมอทุกช่วงเวลา) และ **ตารางเทียบ** (ตรึงคอลัมน์ซ้าย `sticky left-0` พร้อมตัวกรองเฉพาะวันที่มีบันทึกในมุมมอง 1 เดือน) พร้อมบันทึกตัวเลือกหมวดและมุมมองต่อบัญชีใน `localStorage`
  - จัดการ์ดสรุปหน้าประวัติเป็นกริดสมดุล 2 คอลัมน์, เพิ่มลิงก์เจาะเข้าหน้าบันทึกทุกหมวด (`data-page-go`), แยกการ์ด **`สต๊อก & แจ้งเตือน (ณ ปัจจุบัน)`** ไปท้ายหน้า, แก้คำอธิบาย delta น้ำหนัก (`deltaKind`: `'vs_prev' | 'within_period' | 'none'`) ไม่ให้ระบุ `"เทียบเดือนก่อน"` ผิดพลาดในโหมด 1 สัปดาห์, และปรับ `.db-period-bar` ให้วางซ้อนพอดีบนมือถือ
  - ปรับหน้า **รายงาน (`src/reports.js`)**: เพิ่มปุ่มช่วงเวลาด่วน (**30 วัน, 90 วัน, 6 เดือน, ปีนี้, ใช้ช่วงที่ดู** เชื่อมกับช่วงที่เปิดในประวัติ via `sessionStorage`), เพิ่มหมวด **การนอน & ก้าวเดิน** และ **รายรับ-รายจ่าย** ทั้งในพรีวิว PDF และส่งออก CSV, แสดงจำนวนรายการที่พบ, อัปเดตพรีวิวทันทีเมื่อสลับ Checkbox, จัดรายการออกกำลังกายใน PDF เป็นหัวข้อแนวตั้งอ่านง่าย และป้องกันการส่งออก CSV ว่างด้วย Toast เตือน
- **ซิงค์/ย้ายมื้ออาหารอัตโนมัติ (`meal` / `meal_type`), สรุปจำนวนประวัติรายมื้อ, Toast ย้ายข้อมูล & แจ้งเตือนจำนวนรายการก่อนแก้/ลบข้อมูลที่เชื่อมโยงกัน (`src/util.js`, `src/schema.js`, `src/foodCalculations.js`, `src/profile.js`, `src/food.js`, `src/foodHistory.js`, `src/reports.js`, `src/remindLog.js`, `src/expense.js`, `src/workout.js`)**:
  - เพิ่ม `resolveRecordMealName()` (อ่านทั้ง `meal` และ `meal_type` ควบคู่ `mealId`) และอัปเดต `SANITIZERS.food_records` ให้รองรับ `meal_type` สำหรับประวัติเก่าและการนำเข้า/สำรองข้อมูล
  - เพิ่ม **`findMealNameConflicts()`**, **`migrateMealCategoryEntries()`**, **`detectMealRenameConflicts()`** และ **`autoMigrateMealRenameConflicts()`** ใน `src/profile.js` (เรียกอัตโนมัติเมื่อเปิดโปรไฟล์และหน้าอาหาร) เพื่อตรวจจับชื่อมื้อซ้ำซ้อน ความคลาดเคลื่อนของ `mealId` และชื่อมื้อเก่า (เช่น `Lunch → Noon` หรือ `มื้อกลางวัน → มื้อเที่ยง`) พร้อมอัปเดตทั้ง `meal` และ `meal_type` ในประวัติย้อนหลังให้อัตโนมัติ
  - เพิ่ม **`summarizeMealCategoryUsage()`** และแผง **`#pf-meal-usage-summary`** (พร้อมป้าย `[data-meal-count]` ในแต่ละแถวมื้อ) เพื่อแสดงสรุปจำนวนประวัติอาหารของแต่ละมื้อและรายการที่ยังไม่ตรงมื้อก่อนตัดสินใจเปลี่ยนชื่อหรือลบ, และเพิ่ม **`actionToast()`** (`src/util.js`) + **`buildMealRenameToastPayload()`** (`src/profile.js`) แสดง Toast โต้ตอบทันทีเมื่อเปลี่ยนชื่อมื้อเพื่อถามผู้ใช้ว่าต้องการย้ายประวัติอาหารเก่ามาชื่อใหม่พร้อมอธิบายว่าการย้ายจะอัปเดตประวัติเหล่านั้นให้ตรงกัน
  - เพิ่ม **`openMealOrganizerModal()`** (`จัดระเบียบ / ย้ายมื้อในประวัติอาหาร` เข้าได้จาก **อาหาร → เครื่องมือเพิ่มเติม**, แถบเตือน `#f-unmatched-meal-alert`, และ `#pf-orphan-alert` ใน **โปรไฟล์/ตั้งค่า**) สำหรับย้ายรายการที่ค้างใน `มื้ออื่น ๆ` ไปยังมื้อปัจจุบันแบบ Batch
  - เพิ่ม **`noticeDialog()`** (`src/util.js`), **`analyzeMealChangeImpacts()`** (`src/profile.js`), **`buildCustomFoodDeleteImpact()`** (`src/foodCalculations.js`) และ **`findDependentReminders()`** (`src/remindLog.js`): แจ้งยืนยันจำนวนรายการที่ได้รับผลกระทบก่อนเปลี่ยนชื่อ/ลบมื้ออาหาร, แจ้งเตือนชื่อมื้อซ้ำซ้อน, **ห้ามลบมื้ออาหาร** ที่มี `food_records` ผูกอยู่, **ห้ามลบรายการแจ้งเตือน** ที่มีรายการอื่นผูกเงื่อนไข `same_as` / `weekly_except_linked` อยู่ (และอัปเดตเงื่อนไขเชื่อมโยงเมื่อเปลี่ยนชื่อ/ย้ายหมวด), และสรุปผลกระทบก่อนลบเมนูจากคลังอาหาร รายรับ-รายจ่าย และเทมเพลตออกกำลังกาย
- **คืนค่า `font-size: 16px` ช่องกรอก/Dropdown บนมือถือและอุปกรณ์สัมผัส (`src/style.css`, `src/design-tokens.css`, `src/uiStandardizationPhase3.test.js`)**:
  - แก้อาการหน้าจอขยายอัตโนมัติขณะพิมพ์บน iOS / iPadOS Safari ที่กลับมาหลังจากปรับช่องกรอกเป็น `0.875rem` โดยบังคับ `font-size: 16px` และ `min-height: 44px` ผ่าน `@media (max-width: 767px), (hover: none) and (pointer: coarse)` ครอบคลุม `.input`, `.tm-input`, `.tm-select`, `.ai-chat-textarea`, `.db-month-select`, `.ov-sub-select` (ถอด `!important` ที่กดทับออก) และ `<input>`/`<select>`/`<textarea>`/`[contenteditable="true"]` พร้อมคง `font-size: 0.875rem` / `height: 2.5rem` บน Desktop และไม่ล็อกการซูมหน้าจอใน `index.html`
- **แถบเครื่องมือช่วยพิมพ์เหนือคีย์บอร์ด (`src/inputToolbar.js`, `src/app.js`, `src/style.css`, `src/inputToolbar.test.js`)**:
  - เพิ่ม `#tm-input-toolbar` (`mountInputToolbar()`, `isFormToolbarTarget()`, `collectScopeFields()`, `computeKeyboardMetrics()`, `ensureElementVisibleAboveToolbar()`) ที่แสดงอัตโนมัติเมื่อโฟกัสช่องกรอกในฟอร์มหรือ Modal ทั้งบนมือถือและ Desktop (เว้น `#ai-chat-input`) พร้อมปุ่ม **`ก่อนหน้า / ถัดไป`** ภายในฟอร์มเดียวกัน (ใช้ `focus({ preventScroll: true })`), ชื่อช่องที่กำลังพิมพ์ (`· x/y`), ปุ่ม **ล้างช่อง** และปุ่ม **`เสร็จ`** โดยกัน `pointerdown`/`mousedown` ไม่ให้ขโมยโฟกัสจนคีย์บอร์ดยุบ-เด้งกลางทาง
  - เกาะติดตำแหน่งเหนือคีย์บอร์ดจริงผ่าน `window.visualViewport` (`--it-bottom-offset`, `--it-keyboard-h`, `--it-vv-height`, `--it-toolbar-h`), ซ่อน `#bottom-nav`/`.scroll-fabs` บนมือถือขณะพิมพ์, และปรับระยะ `.toast`, `.modal-backdrop`/`.modal-box` และ `.ai-chat-drawer` ให้ช่องกรอกไม่ถูกบังและหน้าจอไม่กระโดด
- **Tests & ซิงค์เวอร์ชัน `v6.6.0`**:
  - เพิ่ม `src/healthSnapshot.test.js` (`7 tests`), `src/overviewCharts.test.js` (`4 tests`), `src/remindLog.test.js` (`2 tests`), `src/inputToolbar.test.js` (`6 tests`), ขยาย `src/overviewLogic.test.js` (`7 tests`), `src/workout.test.js` (`5 tests`), `src/foodCalculations.test.js` (`11 tests`), `src/profile.test.js` (`10 tests`), `src/uiWeekStrip.test.js` และ `src/uxUiOverhaulV65.test.js`, และซิงค์ `6.6.0` ใน `package.json`, `package-lock.json`, `src/version.js` และ `src/uiOverhaul.test.js` โดยไม่เปลี่ยน `firestore.rules`

---
## [v6.5.0] - 2026-11-28

### UX/UI Overhaul Phases A–C: Summary Disclosure, Inline Donut Legend, Accessible `⋯` Swipe Reveal, Inline Sleep/Steps Form, Expense Month Context & Cross-Flow Polish
- **Phase A — Quick Wins (`src/summary.js`, `src/style.css`, `src/home.js`, `src/home.css`, `src/food.js`, `src/care.js`, `src/period.js`, `src/settings.js`)**:
  - ซ่อนการ์ดสรุปที่ยังไม่มีข้อมูล (`.summary-kpi-empty`) ไว้เป็นค่าเริ่มต้นบนทุกขนาดจอ พร้อมปุ่ม `#summary-empty-toggle` สลับระหว่าง `แสดงหมวดที่ยังไม่มีข้อมูล (N)` และ `ซ่อนหมวดที่ยังไม่มีข้อมูล`
  - แสดง Legend สัดส่วนแคลอรี่รายมื้อแบบ inline (`.hx-hero-legend` บนหน้าหลัก และ `#f-meals-legend` บนหน้าอาหาร) เฉพาะเมื่อมีข้อมูลมื้อและมีแคลอรี่ > 0
  - ปรับหน้า **ดูแลสัตว์เลี้ยง** (`care.js`) ให้ใช้หัวข้อ `"สุขภาพและการดูแลสัตว์เลี้ยง"`, `"บันทึกอาการน้อง"` (เป็นกลางไม่จำกัดสายพันธุ์), สีพื้น Pastel Blue และไอคอน Phosphor `remind`; ปรับ `#reminder-banner` (`period.js`) ใช้ไอคอน Phosphor `period` และปุ่มปิด `min-h-[44px]`
  - รวมการ์ดตั้งค่าวิดเจ็ตหน้าแรกและเมนูเป็น **`ปรับแต่งหน้าแรก เมนู และทางลัด` (`#st-home-widget-settings` ครอบ `#st-nav-customize`)** และปรับข้อความใน `#st-vapid-wrap`, `#st-usda`, และ `.tm-details` รายละเอียด AI fallback ให้สั้นอ่านง่าย
- **Phase B — Mobile Ergonomics & Clarity (`src/ui.js`, `src/style.css`, `src/food.js`, `src/workout.js`, `index.html` และไฟล์รายการปัดทั้ง 10 หน้า)**:
  - เพิ่ม `hydrateSwipeRevealButtons()` ใน `bindSwipeRows()` (`src/ui.js`) สร้างปุ่ม **`⋯`** (`.tm-swipe-reveal-btn`, `44×44px`, `data-swipe-reveal`, `aria-label="เปิดเมนูแก้ไขหรือลบ"`, `aria-expanded`) บน `< 1024px` (ซ่อนที่ `>= 1024px`) พร้อมซิงค์สถานะ `aria-expanded` ใน `resetSwipeRow()` และ `finishSwipe()`, และอัปเดต `.tm-swipe-hint` ทั้ง 10 หน้า (`food.js`, `symptoms.js`, `remindLog.js`, `body.js`, `workout.js`, `care.js`, `period.js`, `expense.js`, `inventory.js`, `lab.js`) เป็น `"แตะ ⋯ หรือปัดซ้าย..."`
  - ใน **`src/food.js`** เพิ่มปุ่มทางลัดมือถือ `#f-jump-list` (`ดูรายการวันนี้`) เลื่อนไปยัง `#f-list-card`, ย้าย `#f-swipe-hint` ขึ้นเหนือ `#f-body`, เพิ่มปุ่ม `data-swipe-reveal` ในแถวรายการอาหาร, และเพิ่ม `#fl-meal` `<select>` ใน `editFoodQuantity()` ให้ย้ายมื้อได้ทันทีขณะแก้ปริมาณ
  - ใน **`src/workout.js`** แยกปุ่มรอง (`#w-edit-cancel`, `#w-copy-tpl`, `#w-tpl-save`) ออกจากกลุ่มปุ่มหลัก (`#w-active`, `#w-save`), ปรับคำอธิบายการเชื่อมวันที่ `#w-form-core`, และใช้ไอคอน Phosphor `link`/`workout` ในกรอบรูป/fallback
  - ใน **`index.html`** ปรับปุ่มลอยกลางแถบเมนูล่าง `#btn-quick-add` เป็นไอคอน `plus` (`class="nav-plus"`) และแท็บที่ 4 (`data-nav="care"`) เป็นไอคอน `more` คู่ป้าย `เพิ่มเติม`
- **Phase C — Structural Polish & Cross-Flow (`src/app.js`, `src/expense.js`, `src/body.js`, `src/reminders.js`, `src/remindLog.js`, `src/settings.js`, `src/inventory.js`, `src/dashboard.js`, `src/weekly.js`, `src/period.js`, `src/symptoms.js`, `src/workout.js`, `src/workoutActive.js`, `src/planner.js`)**:
  - **`src/app.js`**: รองรับ `data-focus` บน `[data-page-go]` และ `e.detail?.focus` บน `trackme:goto` สำหรับเลื่อน/โฟกัสไปยังการ์ดเป้าหมายหลังเปลี่ยนหน้า
  - **`src/expense.js`**: เปลี่ยนชื่อแท็บ `"สรุป & งบ & ประจำ"` → `"สรุป & งบประมาณ"` และป้าย `"เดือน"` → `"เดือนที่ดู"`, แสดง `[data-ex-month-badge]` ในหน้าสรุปและประวัติ, เพิ่ม `#ex-date-month-hint` เตือนเมื่อกรอกวันที่คนละเดือนกับเดือนที่ดู, และแทนที่ `📌`/`🔍` ใน UI ด้วยไอคอน Phosphor `pin`/`search`
  - **`src/body.js`**: เพิ่มฟอร์มบันทึกการนอนหลับ & ก้าวเดินโดยตรง **`#bz-inline-card` / `#bz-inline-form`** (`#bz-date`, `#bz-steps`, `#bz-sleep`, `#bz-sleep-slider`, `#bz-bed`, `#bz-wake`, `#bz-note`, `#bz-save`) ใน `#b-panel-sleep` และแยก prefix `bzm-` สำหรับ Modal แก้ไขรายแถวเพื่อไม่ให้เกิด ID ซ้ำ
  - **เชื่อมโยง 3 ทาง & ไอคอน Phosphor (`src/reminders.js`, `src/remindLog.js`, `src/settings.js`, `src/inventory.js`)**: เพิ่ม `iconKey` ควบคู่ `icon` ใน `trackedSources()`, `collectReminders()`, และ `remindersForDate()`; เพิ่มปุ่มลัดเชื่อมถึงกันระหว่าง **`notifications` ↔ `remind` ↔ `settings` (`data-focus="st-push-card"`) ↔ `inventory`**, ล้างอีโมจิออกจากตัวเลือก `KINDS` และ UI Chrome ใน `remindLog.js` และเปลี่ยนป้ายใน `inventory.js` เป็นปุ่มกดไป `remind` (`44px`)
  - **ความกระชับ & เชื่อมโยงหน้า (`src/dashboard.js`, `src/weekly.js`, `src/period.js`, `src/symptoms.js`, `src/workoutActive.js`, `src/planner.js`)**: ลดหัวข้อซ้อนใน `dashboard.js` และตัด `<h3>สรุปช่วงเวลา</h3>` ที่ซ้ำใน `weekly.js` (คงโครงสร้าง 2 ส่วนและ `.db-section`/`.db-metrics` ตามเดิม), เพิ่ม `#c-tap-hint` และปรับ `#c-selected-bar` CTA ใน `period.js` เชื่อมไป `symptoms.js` พร้อมปุ่ม `ปฏิทินรอบเดือน` ใน `symptoms.js`, และแทนที่อีโมจิ UI Chrome ที่เหลือใน `workout.js`, `workoutActive.js` และ `planner.js` (คง `inferRoutineEmoji` ตามเดิม)
- **Tests & ซิงค์เวอร์ชัน `v6.5.0`**:
  - เพิ่ม **`src/uxUiOverhaulV65.test.js`** (8 tests ครอบคลุม Phase A–C รวมถึง unit test สำหรับ `renderSummary()`, `bindSwipeRows()`, `trackedSources()`/`collectReminders()`), ปรับ regex `#w-edit-cancel` ใน `src/uiStandardizationPhase1.test.js` และซิงค์ `6.5.0` ใน `package.json`, `package-lock.json`, `src/version.js` และ `src/uiOverhaul.test.js` โดยไม่เปลี่ยน `firestore.rules`

---
## [v6.4.0] - 2026-11-28

### แก้ระยะกันแถบเมนูล่างมือถือ, สถานะโหลดวงแหวนพลังงานหน้าแรก, ลำดับการ์ดหน้าแรก, ย้ายป้ายแจ้งเตือน & จัดกลุ่มฟอร์มออกกำลังกาย
- **แก้เนื้อหาและช่องกรอกถูกแถบเมนูลอยด้านล่างบังบนมือถือ (`src/ui.js`, `src/app.js`, `src/style.css`)**:
  - เพิ่ม `measureBottomNavClearance()` ใน `src/ui.js` เพื่อวัดความสูงจริงของ `#bottom-nav` รวมปุ่มลอย `.nav-plus` และอัปเดต `--bottom-clearance` / `--mobile-nav-clearance` บน `< 768px` (ใช้กับ `#app-shell`, `.page`, `scroll-padding-bottom`, `scroll-margin-bottom` ของตัวควบคุมอินพุต และระยะยก `.scroll-fabs` พร้อม `visualViewport` listener และ `ResizeObserver` บน `#bottom-nav`) โดยยังคงฟอนต์ช่องกรอกขั้นต่ำ `16px` บนมือถือและพื้นที่กด `>= 44px`
  - เพิ่ม `ensureFocusedElementAboveBottomNav()` ใน `src/ui.js` และผูก `focusin` บน `document` ใน `src/app.js` เพื่อเลื่อนช่องกรอก (`input`, `select`, `textarea`) ที่ถูก `#bottom-nav` บังให้พ้นแถบเมนูล่างอัตโนมัติ (ข้าม checkbox/radio/file/range และช่องภายใน modal, sheet, `#bottom-nav`, `#ai-chat-drawer`)
- **แยกสถานะโหลดออกจาก `0% ยังไม่มีข้อมูล` ในวงแหวนพลังงานหน้าหลัก (`src/app.js`, `src/preview.js`, `src/donutChart.js`, `src/home.js`)**:
  - เพิ่มการติดตามสถานะ `state.loaded.todayFood` ตั้งแต่เริ่มโหลด (`startData()`, `watchToday()`, `on('auth')`) จนถึงเมื่อรับ snapshot แรกจาก `food-today` หรือเข้าโหมด Preview (`hydratePreviewState()`, `syncFoodLiveState()`)
  - เพิ่มพารามิเตอร์ `isLoading` ใน `buildDonutRing()` และ `buildMealDonutParts()` (`src/donutChart.js`) เพื่อแสดงวงแหวน `.hx-ring--loading` (`...` / `กำลังโหลด...`) เพียงอย่างเดียวขณะกำลังโหลด โดยไม่แสดง `"0%"` หรือ `"ยังไม่มีข้อมูล"` ซ้อนทับ และปรับ `buildDailyOverviewHtml()` (`src/home.js`) ให้แสดงข้อความกำลังโหลดและเป้าหมายวันนี้แทนการคำนวณแคลอรี่คงเหลือระหว่างรอข้อมูล
- **จัดลำดับวิดเจ็ตหน้าแรกและลดความเด่นของป้ายสถานะการแจ้งเตือน (`src/home.js`, `src/home.css`)**:
  - ปรับลำดับเริ่มต้นของ `HOME_WIDGET_IDS` และ `HOME_WIDGET_DEFS` เป็น `['shortcuts', 'daily-overview', 'planner', 'summary']` ให้ **สรุปภาพรวมวันนี้** แสดงก่อน **Weekly Planner** โดยยังคงลำดับและการซ่อน/แสดงที่ผู้ใช้ตั้งค่าเองไว้เหมือนเดิม
  - ย้าย `#home-push-slot` ออกจาก `#home-head` ไปวางไว้ที่ท้าย `#home-today` (`.hx-push-foot`) และปรับโทนสีของ `.hx-push` / `.hx-push.is-blocked` ให้กลมกลืนไม่แย่งสายตาจากหัวข้อทักทาย ขณะยังคงการทำงานเปิดแจ้งเตือนและเปิดหน้าต่างตั้งค่าได้ตามเดิม
- **จัดกลุ่มฟอร์มส่วนบนของหน้าออกกำลังกาย (`src/workout.js`)**:
  - แยกฟอร์มส่วนบนในแท็บ **วางแผน & บันทึก** ออกเป็นกลุ่มข้อมูลหลัก (`#w-form-core`: วันที่, สถานะ, ประเภท, เวลา, ความหนัก) และพับกลุ่มข้อมูลเสริม (`#w-meta-more`: เทมเพลต, ชื่อโปรแกรม, กล้ามเนื้อหลัก) ด้วย `<details class="tm-details">` + `detailsToggleHtml({ compact: true })` โดยคงปุ่มยกเลิก, ช่วง **วอร์มอัพ / ท่าหลัก / คูลดาวน์**, และการเปิด `#w-meta-more` อัตโนมัติเมื่อโหลดเทมเพลต แก้ไข ทำซ้ำ หรือนำเข้าตาราง
- **Tests & ซิงค์เวอร์ชัน `v6.4.0`**:
  - ขยาย `src/donutChart.test.js`, `src/homeWidgetContract.test.js` และ `src/uiOverhaul.test.js` ให้ครอบคลุมสถานะโหลดวงแหวน, ลำดับเริ่มต้นวิดเจ็ตหน้าแรก, `measureBottomNavClearance`, `ensureFocusedElementAboveBottomNav`, กฎ CSS ระยะกันขอบล่างมือถือ, `todayFood` loaded tracking, `#home-push-slot.hx-push-foot`, และ `#w-form-core` / `#w-meta-more` พร้อมซิงค์เวอร์ชัน `6.4.0` ใน `package.json`, `package-lock.json` และ `src/version.js`

---
## [v6.3.0] - 2026-11-27

### ยกระดับการมองเห็นธีม Scoped Pastel Pink ประจำเดือน, โครงสร้างหน้าประวัติ & รายงาน และซิงค์เวอร์ชัน `v6.3.0`
- **Scoped Pastel Pink ครบทั้งหน้าใน `#tab-period` (`src/style.css`, `src/period.js`)**:
  - ขยายตัวแปร `--period-*` ภายใต้ `#tab-period` ให้ครอบคลุมพื้นผิวไล่โทนอ่อนของการ์ด (`#tab-period .card`), สีหัวข้อ `.card h2/h3` (`--period-ink`), ป้ายกำกับช่องกรอกและหัววันปฏิทิน (`.period-weekdays`, `--period-muted`), ขอบ `.input`, ปุ่ม `#tab-period .btn-ghost` (ปุ่มเลื่อนเดือน `<` / `>`), หัวตาราง `.period-table-head` และแถวการ์ดมือถือ `.tm-swipe-row.is-soft` โดยจำกัดขอบเขตเฉพาะในแท็บประจำเดือนเท่านั้น
- **โครงสร้าง 2 ส่วนและแถบ KPI สรุปใน `ประวัติ & รายงาน` (`src/dashboard.js`, `src/weekly.js`, `src/style.css`)**:
  - เพิ่มกรอบส่วนที่ชัดเจน `.db-section` และ `.db-section-head` แยกระหว่าง **ส่วนที่ 1 · สรุปช่วงเวลาเดียว (`#db-section-1`)** กับ **ส่วนที่ 2 · แนวโน้มระยะยาวข้ามเดือน (`#db-section-2`)**
  - เพิ่มแถบ KPI สรุปรวม 4 ช่อง (`.db-metrics` / `.db-stat`: น้ำหนักล่าสุด, แคลอรี่เฉลี่ย/วัน, ออกกำลังกายรวม, การเงินสุทธิ) เหนือกราฟแนวโน้มทั้ง 4 ช่องใน `dashboard.js` และปรับพื้นหลังช่องสถิติอาหารใน `weekly.js` เป็นโทน `#F4F9FE` ให้แยกจากพื้นการ์ดขาวชัดเจนขึ้น
- **ซิงค์เวอร์ชัน `v6.3.0` & Tests (`package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `docs/*`)**:
  - อัปเดตเวอร์ชันเป็น `6.3.0` และเพิ่มการตรวจสอบคลาส Scoped Period (`period-table-head`, `#tab-period .card`), กรอบ `.db-section` / `.db-metrics` และความสอดคล้องของเวอร์ชัน `6.3.0` ใน `src/uiOverhaul.test.js`

---
## [v6.2.0] - 2026-11-27

### UI Standardization (Phases 1–3), Dynamic Toast Stack, Optimistic UI & Copy Guard, Desktop Input Unification & Accessibility Hardening
- **Dynamic Toast Stack (`src/util.js`, `src/ui.js`, `src/style.css`)**:
  - รวม `toast()` ของ `src/ui.js` ให้ชี้ไปที่ฟังก์ชันกลางใน `src/util.js` พร้อมจัดการคิว live toast (`liveToasts`, `TOAST_MAX_VISIBLE = 4`, `TOAST_STACK_GAP = 8`, `TOAST_DURATION_MS = 3200`)
  - คำนวณ `--toast-offset` แบบ bottom-up จากความสูงจริงของแต่ละ `.toast` (รายการใหม่ล่าสุดอยู่ล่างสุดเสมอ), ปรับตำแหน่งที่เหลือลงทันทีเมื่อรายการใดปิดหรือครบเวลา, คง `z-[130]` และรองรับโทน `warn` (`bg-amber-600`)
- **Optimistic UI & Double-Submit Guard (`src/care.js`, `src/foodHistory.js`)**:
  - **`savePetDailyCare()` (`src/care.js`)**: อัปเดต `state.petCare`, วาด `#pet-care-actions` / `#pet-care-timeline` และแสดง `toast()` ทันทีก่อน `await` (`addDoc` / `updateDoc`), แทนที่ `tempId` ด้วย `saved.id` เมื่อสำเร็จ และ rollback `state.petCare` พร้อมแสดง error toast เมื่อล้มเหลว โดยคง `pendingPetCare` ป้องกันการกดซ้ำพร้อมกัน
  - **Double-submit copy guard (`src/foodHistory.js`)**: เพิ่ม lock `isCopying` และ `setCopyBusy()` ปิดการใช้งานปุ่ม `[data-copy-meal-idx], [data-copy-item-idx]` พร้อมข้อความ `"กำลังบันทึก..."` ระหว่าง `await batch.commit()` และคืนสถานะเดิมหากเกิดข้อผิดพลาด (คง bulk import ใน `body.js` และ background migration ใน `app.js`/`profile.js` ตามเดิม)
- **มาตรฐาน `<details><summary>`, ปุ่มหุบ/กาง `"หุบ"`/`"กาง"` & Notification Permission UI (`src/ui.js`, `src/style.css`, `src/planner.js`, `src/home.js`, `src/settings.js`, `src/dashboard.js`, `src/foodHistory.js`, `src/care.js`, `src/expense.js`, `src/inventory.js`, `src/lab.js`, `src/remindLog.js`, `src/workout.js`, `src/reminders.js`)**:
  - เพิ่ม `detailsToggleHtml()` ใน `src/ui.js` และคลาส `.tm-details` / `.tm-details-summary` / `.tm-details-state` ใน `src/style.css` (ซ่อน marker เดิมของเบราว์เซอร์, พื้นที่กด `min-height: 44px`, สลับข้อความ `"หุบ"`/`"กาง"` และไอคอน `chevron-up`/`chevron-down` ตาม `[open]`) พร้อมปรับปุ่ม `.pl-collapse-btn` และปุ่มพับใน `foodHistory.js` ให้ใช้คำและ `aria-expanded`/`aria-label` สอดคล้องกัน
  - เพิ่ม `getNotifPermissionMeta()` ใน `src/reminders.js` แยกหน้าตาปุ่ม `#nt-notif-perm` ทั้ง 4 สถานะ (`granted`, `denied`, `default`, `unsupported`) และแจ้งเตือนคำแนะนำเมื่อสิทธิ์ถูกบล็อกในเบราว์เซอร์
- **มาตรฐานช่องกรอกบน Desktop, ลบอีโมจิค้นหา & Accessibility (`src/style.css`, `src/chatWidget.js`, `src/expense.js`, `src/lab.js`, `src/remindLog.js`, `src/reports.js`, `src/food.js`, `src/workout.js`, `src/body.js`, `src/inventory.js`, `src/reminders.js`, `src/care.js`)**:
  - จัดความสูงมาตรฐานช่องกรอกและ Dropdown บน `@media (min-width: 768px)` เป็น `height: 2.5rem; min-height: 2.5rem` (คง `textarea` สูงอัตโนมัติ) พร้อมลบคลาส `md:!py-*` ที่ย่อช่องกรอกบน Desktop ออกทั้งหมด และคงฟอนต์ขั้นต่ำ `16px` บนมือถือโดยไม่ปิดการซูม
  - ลบ `"🔍"` ออกจาก search placeholder ใน `chatWidget.js`, `expense.js`, `lab.js` และ `remindLog.js`
  - เติม `for=` / `id=` และ `aria-label` ที่ขาดในฟอร์ม/Modal/ตัวกรองของ `reports.js`, `food.js`, `workout.js`, `body.js`, `inventory.js`, `lab.js`, `remindLog.js`, `reminders.js` และ `care.js`
- **ความครอบคลุม Phase 1–2, Tests & ซิงค์เวอร์ชัน `v6.2.0`**:
  - คงมาตรฐาน Phase 1–2 (`weekNavBarHtml`, `buildWeekStripRange`, `confirmDialog()`, `.tm-row-action-btn` บน Desktop และไอคอน `src/icons.js`) พร้อมเพิ่มชุดทดสอบ **`src/uiStandardizationPhase3.test.js`** ร่วมกับ `Phase1` และ `Phase2` tests และซิงค์เวอร์ชัน `package.json`, `package-lock.json`, `src/version.js` และเอกสารภาษาไทยเป็น `6.2.0` โดยไม่เปลี่ยน `firestore.rules`
- **ปรับปรุงระบบสี Token, Scoped Pastel Pink ประจำเดือน, Active Workout, ประวัติ & รายงาน & Shared Charts**:
  - **Tokens, Bell Badge & Scoped Pastel Pink (`src/design-tokens.css`, `src/style.css`, `src/app.js`, `src/period.js`)**: เพิ่ม `--color-danger-solid` / `.tm-btn-danger` และ `.tm-btn-danger-soft`, ปรับ `.bell-badge` เป็นหน่วย `px` คงที่ (`20px`) พร้อม `.is-multi` และ `aria-label` บน `#btn-bell`, และจำกัดชุดสี Pastel Pink (`--period-*`) เฉพาะใน `#tab-period` (รวมไอคอนหัวข้อ `.card h2/h3`, Legend, `.period-selected-bar`, `.btn-pink` และ `.period-end-chip`) ไม่ให้สีน้ำเงินหลักทับหรือรั่วออกนอกแท็บ
  - **Active Workout (`src/workoutActive.js`, `src/icons.js`, `src/style.css`)**: ปรับรายการท่าและสรุปผลเป็น 1 คอลัมน์อ่านง่ายพร้อมโหมด **`โฟกัสทีละท่า` / `ดูทั้งหมด`**, ปุ่มกดไว **`เสร็จเซตที่ X`** (`data-next-set`), แถบจับเวลาพักติดขอบล่าง **`#wa-rest-dock`** (ตั้งค่าเวลาพัก 30/60/90 วิ, พักอัตโนมัติ, `-15`/`+15 วิ`, พักชั่วคราว/ข้าม และแจ้งเตือนเสียง/สั่นเมื่อครบเวลา) และเปลี่ยนปุ่มย้อนกลับเป็นไอคอน `arrow-left`
  - **ประวัติ & รายงาน & Shared Chart Primitives (`src/chartPrimitives.js`, `src/overviewLogic.js`, `src/dashboard.js`, `src/weekly.js`, `src/reports.js`, `src/summary.js`, `src/body.js`, `src/care.js`, `src/lab.js`, `src/chatWidget.js`)**: สร้าง `chartPrimitives.js` (`getChartPalette`, `lineChartSvg`, `barChartSvg`, `sparklineSvg`) รองรับ `role="img"` / `aria-label` และ CSS tokens ใน `dashboard.js`, `weekly.js`, `body.js`, `care.js` และ `lab.js`; แยกส่วนสรุปช่วงเวลาเดียว vs แนวโน้มระยะยาวข้ามเดือนและจำค่า `activeMonthCount` ใน `dashboard.js`; รวม `aggregateMonthlyOverview()`, `summarizeFinanceRange()` (ไม่นับรายการ `transfer` เป็นรายจ่าย) และ `summarizePeriodMetrics()` ให้ `dashboard.js`, `weekly.js` และ `summary.js` ใช้ร่วมกัน; จัดวาง `weekly.js` ให้มี 5 หมวดสอดคล้องกันทั้งรายสัปดาห์/รายเดือน พร้อมป้าย `ณ ปัจจุบัน` สำหรับสต๊อก/แจ้งเตือนและส่วน `ข้อสังเกต` รวมถึงเปลี่ยนป้ายหมวดแบบอ่านอย่างเดียวใน `chatWidget.js` เป็น `.tm-badge`

---
## [v6.1.0] - 2026-11-26

### Cross-Device UX/UI Polish (P1–P3), Validation & Schema Hardening (Set 1), CSS Layering/Touch Targets/Contrast (Set 2) & Modal/Calendar/Escape UX Fixes (Set 3)
- **P1 — การนำทางบนมือถือ, ทางลัดหน้าหลัก & กฎแสดงคำแนะนำปัดซ้าย (`index.html`, `src/app.js`, `src/home.js`, `src/home.css`, `src/style.css`, `src/symptoms.js`, `src/expense.js`, `src/care.js`, `src/inventory.js`, `src/remindLog.js`, `src/workout.js`, `src/period.js`, `src/body.js`)**:
  - **ทางเข้า `ประวัติ & รายงาน` บนมือถือ & Active State ของ `#bottom-nav`**: เพิ่มปุ่มทางลัด **`ประวัติ & รายงาน`** (`overview`) ใน `#quick-sheet` (เมนู `+`) และบนหน้าหลัก, พร้อมปรับปุ่ม **`ออกกำลัง`** บน `#bottom-nav` ให้ใช้ `data-nav="health"` (`data-tab="workout"`) เพื่อให้ปุ่มติดสถานะ `is-active` ต่อเนื่องเมื่อเปิด **ประจำเดือน**, **อาการ & ผิว** และ **น้ำหนัก** เช่นเดียวกับปุ่ม **ดูแล**
  - **ทางลัดปักหมุดหน้าหลัก (`#home-shortcuts`)**: เปิดการแสดงผล `#home-shortcuts` ทั้งบน Desktop และ Mobile เมื่อผู้ใช้ตั้งค่าเลือกทางลัดไว้ และซ่อนเฉพาะเมื่อไม่ได้เลือกทางลัดใด ๆ
  - **CSS Cascade ของ `.tm-swipe-hint` & Mobile Typography**: ย้าย `.tm-swipe-hint.hidden { display: none; }` ไว้หลัง `.tm-swipe-hint` เพื่อให้ซ่อนเมื่อไม่มีรายการและซ่อนอัตโนมัติที่ `>= 1024px`, ถอด `maximum-scale=1` ใน `index.html` เพื่อคง pinch-to-zoom, และปรับ `.input` เป็น `16px` (`2.75rem`) บนมือถือ / `0.875rem` บนคอมพิวเตอร์
- **P2 — Touch Targets `>= 44px`, Responsive Grids & Form Accessibility (`src/expense.js`, `src/care.js`, `src/inventory.js`, `src/reports.js`, `src/hiwpinto.js`, `src/reminders.js`, `src/remindLog.js`, `src/foodHistory.js`, `src/workoutActive.js`, `src/period.js`, `src/body.js`, `src/symptoms.js`)**:
  - ขยายความสูงและพื้นที่กดขั้นต่ำ `>= 44px` (`min-h-[44px]` / `min-w-[44px]`) ให้ปุ่ม ชิป ลิงก์ปิดแท็บ/Modal และตัวควบคุมแท็บย่อย, เพิ่ม `label[for]` ในหน้าการเงิน/ดูแล/ของใช้ และจัดสัดส่วนคอลัมน์บน Desktop (`lg:grid-cols-5`, `lg:grid-cols-2`) ให้ใช้พื้นที่สมดุล
- **P3 — ฟอร์ม ผลตรวจ ตั้งค่า, สี Brand & Immediate Recovery Feedback (`src/lab.js`, `src/foodEditor.js`, `src/food.js`, `src/chatWidget.js`, `src/settings.js`, `src/profile.js`, `src/backup.js`, `src/workout.js`, `src/style.css`)**:
  - เปลี่ยน checkbox ที่ยังเหลือคลาส `accent-violet-*` ใน `foodEditor.js`, `food.js` และ `chatWidget.js` เป็น `accent-brand` ภายใต้ชุดสี Pastel Blue-Primary เดียวกันทั้งแอป
  - เพิ่ม `label[for]` / `aria-label`, ปรับปุ่ม ชิป และตัวเลือก Checkbox/Radio เป็น `>= 44px` ใน `lab.js` (รวมหน้าต่างตรวจค่าที่ AI อ่านได้, ชุดกรอกเร็ว และวางข้อความหลายบรรทัด), `settings.js`, `profile.js`, `backup.js` และ `workout.js` (พรีวิวนำเข้า + แถวท่าออกกำลังกาย) พร้อมเพิ่ม `.tm-swipe-hint` ใน `#lb-list` ของ `lab.js`
  - **Immediate Optimistic Feedback สำหรับ "การฟื้นตัวในวันถัดไป" (`src/workout.js`, `src/style.css`)**: เพิ่ม `setRecoveryFeedback()`, `.pl-feedback-pill`, `.pl-feedback-flash`, สถานะ `savingRecoveryIds` และ `toast()` พร้อมอัปเดต DOM ทันทีและ rollback เมื่อ `updateDoc()` ล้มเหลว ทั้งในการ์ดประจำวันและในแท็บ **ประวัติ & แผน**
- **ชุด 1 — Validation & `schema.js` Hardening (`src/schema.js`, `src/foodValidation.js`, `src/foodEditor.js`, `src/food.js`, `src/lab.js`, `src/profile.js`, `src/expense.js`, `src/care.js`, `src/inventory.js`, `src/workout.js`, `src/period.js`, `src/symptoms.js`, `src/body.js`, `src/remindLog.js`)**:
  - ตรวจความถูกต้องของวันที่ตามปฏิทินจริง (`validCalendarDate` / `isValidCalendarDate`) และช่วงตัวเลข/จำนวนเงิน/สัดส่วน across `schema.js` (รวม `food_records`, `period_records`, `body_records`, `pet_*`, `lab_records`, `expense_records`, `settings` เช่น `planner`, `expense_*`, `assistant_note`, `user_feedback`, `profile`) และเสริมการตรวจสอบค่าก่อนบันทึกในฟอร์มทุกหมวด
- **ชุด 2 — CSS Layering, Unified Navy Backdrops, Touch Targets `44px`, Contrast & Accessibility (`src/design-tokens.css`, `src/style.css`, `src/period.js`, `src/symptoms.js`, `src/expense.js`)**:
  - รวม `.icon-btn` และลบกฎซ้ำใน `design-tokens.css`/`style.css`; ปรับ Backdrop `.tm-modal-backdrop`/`.tm-sheet-backdrop` เป็นโทน Navy `rgb(25 73 113 / ...)` และปรับ `.tm-select` chevron เป็น `#4A90D4`
  - จัดเรียง `z-index` ให้ถูกต้อง (`.ai-chat-drawer` `75` < `.tm-chart-float-tip` `80` < `.modal-backdrop`/`.tm-modal-backdrop` `85` < `#app-lock` `120` < `.toast` `130`), จำกัด `.modal-box.is-flush` เฉพาะ `@media (min-width: 641px)` เพื่อคง `94dvh` บนมือถือ, และบังคับ `min-height: 44px` เป็นหน่วย `px` บน `<= 767px` ให้คงที่แม้ root `font-size` เป็น `14px`/`13.5px`
  - เพิ่มคอนทราสต์ปฏิทินประจำเดือน (`.cal-period` `#5E1727` bold บน `#F898A4`, `.cal-period .cal-dot` `#5E1727`, และ `.cal-sel` `#194971`) และเพิ่ม `label[for]`/`aria-label` บนฟอร์มและ Modal ของ `period.js`, `symptoms.js` และ `expense.js`
- **ชุด 3 — UX/Logic & Modal Fixes (`src/chatWidget.js`, `src/util.js`, `src/ui.js`, `src/app.js`, `src/period.js`, `src/symptoms.js`)**:
  - แก้ `openNotesAndFeedbackModal()` ใน `src/chatWidget.js` จากการรับ object `{ el, close, box }` มาอ้างอิง DOM โดยตรงเป็นใช้ `modal.box` (พร้อม `onClose` ล้าง listener และเพิ่ม `aria-label` ทุกช่อง)
  - ปรับ `Escape` handler ใน `util.js`, `ui.js`, `app.js` (`#quick-sheet`) และ `chatWidget.js` ให้ปิดเฉพาะ Modal บนสุด (`stopImmediatePropagation()`) ไม่ปิด Drawer หรือ Sheet ข้างใต้พร้อมกัน
  - ปรับ `[data-c-clear-sel]` ใน `src/period.js` ให้รีเซ็ตวันที่ใน `symptoms.js` กลับเป็นวันนี้พร้อมกัน และแก้ `trackme:show-symptoms` ใน `src/symptoms.js` ให้สลับไปยังแท็บ `targetTab` ที่ส่งมา (`symptoms` หรือ `skin`) ได้ตรง
- **ปรับขนาดช่องกรอก/Dropdown บนมือถือ, หน้าอาหาร, กล่องหน้าหลักครบ 4 ส่วน & มาตรฐานปุ่มทั้งระบบ (`index.html`, `src/style.css`, `src/design-tokens.css`, `src/food.js`, `src/foodEditor.js`, `src/foodHistory.js`, `src/foodsearch.js`, `src/hiwpinto.js`, `src/home.js`, `src/homeWidgetSettings.js`, `src/homeWidgetContract.test.js`, `src/app.js`, `src/workout.js`, `src/workoutActive.js`, `src/body.js`, `src/period.js`, `src/care.js`, `src/inventory.js`, `src/lab.js`, `src/expense.js`, `src/planner.js`, `src/summary.js`, `src/remindLog.js`, `src/reminders.js`, `src/settings.js`, `src/chatWidget.js`)**:
  - **ความสูงช่องกรอก & Dropdown บนมือถือ (`<= 767px`)**: ปรับ `input`, `select`, ช่องวันที่/เวลา และ `.tm-input`/`.tm-select` ให้สูง `44px` (`min-height: 44px`, padding บน-ล่าง `10px`, ฟอนต์ `16px`) เท่ากับ `.btn` มาตรฐาน (ส่วน `textarea` ใช้ `min-height: 44px` แบบขยายความสูงอัตโนมัติ) และย้ายคลาส `!py-1`/`!py-1.5` เป็น `md:!py-*` เพื่อไม่บีบช่องกรอกบนมือถือ
  - **หน้าอาหาร (`src/food.js`, `src/style.css`)**: ตั้งค่าตั้งต้นช่องจำนวนหน่วย (`#f-qty`) เป็น `1` (หรือ `defaultQtyFor(preset)` เมื่อเลือกเมนู/พรีเซ็ต) ทั้งตอนเปิดหน้า ล้าง/รีเซ็ตฟอร์ม ล้างชื่อเมนู และเมื่อเว้นว่าง; เปลี่ยนไอคอนปุ่มบันทึกมื้อ (`#f-save`, `#fl-save`, `#qb-save`) เป็น `check` และ `#hp-save` เป็น `save`; ย้ายตัวเลข `kcal` และสารอาหารในส่วนหัวแต่ละมื้อ (`.tm-meal-group-head`) ลงบรรทัดที่ 2 เพื่อให้ปุ่ม **`+ เพิ่ม`** และปุ่มหุบ/กาง `.pl-collapse-btn` วางคู่กันด้านขวาพอดี
  - **กล่องหน้าหลักในหน้าตั้งค่า (`src/home.js`, `src/homeWidgetSettings.js`, `src/app.js`, `src/homeWidgetContract.test.js`)**: เพิ่มกล่อง **`ทางลัดปักหมุด`** (`shortcuts`) และ **`สรุปภาพรวมวันนี้`** (`daily-overview`) เข้าใน `HOME_WIDGET_IDS` ร่วมกับ **`แผนสัปดาห์ (Planner)`** (`planner`) และ **`สรุปเดือนนี้ & การแจ้งเตือน`** (`summary`) ให้ครบทั้ง 4 กล่องที่มีจริงบน `#tab-home` พร้อมข้อความบอกจำนวนทางลัดที่ปักหมุดและจัดลำดับ/เปิด-ปิดได้ทั้งหมด
  - **มาตรฐาน UI & ปุ่มทั้งระบบ**: รวมคลาส `.tm-modal-close` (`44×44px`) สำหรับปุ่มปิดป๊อปอัพทุกโมดูล, ใช้ `.btn-sm min-h-[44px]` แทนการใส่ `!py-* !px-* text-xs` เฉพาะจุด, ใช้ `.pl-collapse-btn` (`chevron-up`/`chevron-down` ขนาด `16`) ในหัวข้อช่วงท่าของ `workout.js` และปรับ `foodHistory.js` ให้ใช้ขนาด `16` เท่ากัน, ปรับ `#b-save` ใน `body.js` กับ `#pet-food-save` / `#inv-blacklist-save` ให้ใช้ `.btn-primary` + ไอคอนบันทึก/ยืนยันมาตรฐาน, เปลี่ยนปุ่มบันทึกหลักที่เคยใช้ไอคอน `+` หรือไม่มีไอคอน (`body.js`, `period.js`, `care.js`, `inventory.js`, `lab.js`, `remindLog.js`, `expense.js`, `settings.js`, `chatWidget.js`, `workout.js`) ให้ใช้ `check`/`save`/`send` และแทนที่อีโมจิหน้าหัวข้อหรือปุ่มด้วยไอคอน SVG ใน `src/icons.js`
- **Weekly Planner บน Desktop, Badge กระดิ่ง, ปุ่มแจ้งเตือนหน้าหลัก & ติดตั้งแอป PWA (`src/planner.js`, `src/style.css`, `src/home.js`, `src/home.css`, `src/pwaInstall.js`, `src/app.js`, `src/settings.js`, `src/push.js`, `vite.config.js`)**:
  - **Weekly Planner บนคอมพิวเตอร์ (`src/planner.js`, `src/style.css`)**: เปิดลูกศร `<` / `>` (`[data-pl-week-shift]`, ฟังก์ชัน `shiftDateByWeeks()`) ร่วมกับปุ่ม **`วันนี้`** และรองรับการเลื่อนแนวนอนบน `.pl-week-board` ในหน้าจอ `>= 1024px` (พร้อมป้ายบอก `สัปดาห์นี้` / `สัปดาห์อื่น` และ feedback เมื่อเปลี่ยนสัปดาห์) โดยคงตาราง 7 คอลัมน์ จันทร์–อาทิตย์ และการลากวางเดิม (ส่วนมือถือยังคงแสดงเฉพาะปุ่ม **`วันนี้`** คู่แถบเลื่อนวันที่)
  - **Badge แจ้งเตือนไอคอนกระดิ่ง (`src/style.css`)**: ปรับ `.bell-badge` จากพื้นสีเหลืองอ่อนเป็น `#C81E42` ตัวเลขสีขาว `#FFFFFF` ขอบขาว `2px` และเงาเล็กน้อยเพื่อให้ตัดกับหัวเว็บและอ่านจำนวนแจ้งเตือนค้างได้ชัดเจน
  - **ปุ่มสถานะรับแจ้งเตือนหน้าหลัก (`src/home.js`, `src/home.css`)**: แยก visual state ของ `#home-push-slot` ชัดเจน 3 สถานะ — เปิดอยู่ (`.is-on`: พื้นเขียวมิ้นต์ `#E4F4F0`, จุดเขียว, ไอคอน `check-circle`, ข้อความ `"เปิดแจ้งเตือนอยู่"`), ปิดอยู่ (`.is-off`: กรอบเส้นประพื้นขาว, จุดเทา, ข้อความ `"ปิดอยู่ · เปิดแจ้งเตือน"`), และถูกบล็อก (`.is-blocked`: พื้นชมพูอ่อน, ไอคอน `alert`, ข้อความ `"แจ้งเตือนถูกปิดกั้น"`) พร้อมเปิดหน้าต่างแนะนำการติดตั้งบน iOS เมื่อกดเปิดแจ้งเตือนใน Safari ที่ยังไม่ได้เพิ่มลงหน้าจอโฮม
  - **ฟีเจอร์ "ติดตั้งเป็นแอป" (`src/pwaInstall.js`, `src/app.js`, `src/settings.js`, `src/push.js`, `vite.config.js`, `src/pwaInstall.test.js`)**: ดัก `beforeinstallprompt` และ `appinstalled` ตั้งแต่เริ่มโหลดแอปใน `src/app.js` แทนการรอเปิดหน้าตั้งค่า, เพิ่มการตรวจ iPadOS, in-app browser และ `devOptions` + icon `maskable` ใน `vite.config.js`, แสดงสถานะ `#st-pwa-state` ในหน้าตั้งค่า และเปิดป๊อปอัปแนะนำขั้นตอนการติดตั้งเฉพาะอุปกรณ์ (`openPwaInstallGuideModal()`) เมื่อเบราว์เซอร์ไม่ส่ง prompt อัตโนมัติ (ไม่กดแล้วเงียบ)
- **อัปเดตเวอร์ชัน & เอกสารเป็น v6.1.0**: ซิงค์ `package.json`, `package-lock.json`, `src/version.js`, `README.md`, `CHANGELOG.md` และ `docs/*` โดยไม่เปลี่ยน `firestore.rules`

---
## [v6.0.0] - 2026-11-24

### Workout UX Upgrade, Active Mode Enhancements, Session Evaluation, Next-Day Recovery & Complete Reporting
- **ประเมินรายท่าเฉพาะท่าหลัก (`src/workoutActive.js`, `src/workoutConstants.js`, `src/workoutActive.test.js`)**:
  - เพิ่ม `getMainExerciseIndices()` และใช้ `isMainWorkoutSection()` ใน `buildExerciseFeedbackSummary()` เพื่อประเมิน RPE / RIR เฉพาะรายการที่อยู่ในช่วง **ท่าหลัก (`section === 'main'`)** เท่านั้น ไม่นำท่า `warmup` และ `cooldown` มาสร้างการ์ดประเมินหรือบันทึกลง `exerciseFeedback` พร้อมคงข้อความแนะนำเมื่อรอบนั้นไม่มีท่าหลัก
- **ล้างช่องกรอกใน "วางแผน & บันทึก" ทุกครั้งที่เข้าหรือกลับมา & ปรับปรุงหน้าออกกำลังกาย (`src/workout.js`, `src/exerciseMedia.js`, `src/ui.js`)**:
  - ปรับ `mountWorkout()`, `setWorkoutTab('plan')` และ `resetToToday()` ให้เรียก `clearForm()` ทุกครั้งเมื่อเข้าแท็บออกกำลังกายหรือสลับกลับมายังแท็บ **วางแผน & บันทึก** และปรับปุ่ม **`เริ่ม`** / **`เริ่มตามแผน`** ให้เรียก `launchActiveWorkoutSession()` โดยตรงไม่เขียนทับช่องกรอกในฟอร์ม
  - **เติมลิงก์รูป/GIF อัตโนมัติ**: เพิ่ม `findExistingExerciseImage()` และ `getCachedExerciseImage()` (`src/exerciseMedia.js`) เพื่อดึง `imageUrl` จากประวัติที่บันทึก เทมเพลต หรือแคช `trackme_eximg_v1` มาเติมให้ทันทีเมื่อกรอกชื่อท่าที่ตรงกัน (ทั้งในฟอร์มวางแผนและรายการนำเข้า) โดยไม่ทับค่าเมื่อผู้ใช้แก้หรือเคลียร์ช่องลิงก์เอง (`WeakSet`)
  - **หุบ-กางกลุ่มท่า / ปุ่มยกเลิก / ช่อง URL / ปุ่มวันนี้**: เพิ่มปุ่มหุบและกาง (`collapsedSections`) ในกลุ่ม **วอร์มอัพ**, **ท่าหลัก** และ **คูลดาวน์**, ย้ายปุ่ม **`ยกเลิก`** (`#w-edit-cancel`, `#w-tpl-edit-cancel`) ไปด้านซ้ายมือด้วยโทนสี Rose (`bg-rose-50 text-rose-700 border-rose-300`), คงเฉพาะช่อง **`รูป/GIF ประกอบท่า`** (ถอดช่อง `refTitle`/`refUrl` ออกจากฟอร์มและพรีวิวนำเข้าโดยยังคงอ่าน/แสดง badge เดิมได้) และปรับปุ่ม **`วันนี้`** บนหน้าออกกำลังกายให้ไม่มีลูกศรเลื่อนสัปดาห์ (`showArrows: false` ใน `weekNavBarHtml()`)
- **โหมด "เริ่มตามแผน" (`src/workoutActive.js`, `src/style.css`, `src/util.js`)**:
  - **นับเวลาพักครบ 0**: เปลี่ยนข้อความ `"พักครบแล้ว ✓"` เป็นสีแดงและกะพริบ (`.wa-rest-time.is-expired`, รองรับ `prefers-reduced-motion`) และคืนสถานะปกติเมื่อเริ่มนับใหม่หรือหยุด
  - **ขยายหน้าต่างบนคอมพิวเตอร์ & ย้ายคำอธิบายท่า**: เพิ่ม `.wa-modal-box` (`boxClass`) และขนาดตัวอักษร/รูป/ปุ่มบนหน้าจอ `>= 1024px` (คงเลย์เอาต์ 2 คอลัมน์ `lg:grid-cols-2`), และย้ายคำอธิบายท่า (`r.note`) ไปต่อท้ายบรรทัดน้ำหนัก/เซต-ครั้งเพื่อให้ห่อบรรทัดกระชับขึ้น
  - **ซ่อนท่าที่เช็กครบแล้ว**: เมื่อเช็กเซตครบทุกเซตในท่าหนึ่ง การ์ดท่านั้นจะถูกซ่อนทันทีโดยยังเก็บ checkbox ที่ติ๊กไว้ใน DOM สำหรับคำนวณผลหลังฝึก และมีปุ่ม **`แสดงท่าที่เสร็จแล้ว (X)`** (`#wa-toggle-done-cards`) ให้กดดูย้อนหลังได้
- **หัวข้อประเมินหลังออกกำลังกาย & การฟื้นตัวในวันถัดไป (`src/workoutActive.js`, `src/workout.js`, `src/workoutConstants.js`, `src/schema.js`)**:
  - เปลี่ยนหัวข้อประเมินเซสชันเป็น **สถานะการฝึก** (`completionStatus`: `ทำครบ` / `ทำบางส่วน`), **ความเหนื่อย** (`effortLevel`: `4-5 ค่อนข้างสบาย` ถึง `8-10 หนักมาก/ใกล้หมดแรง` พร้อม map เป็น `sessionRpe`), และ **อาการระหว่างหรือหลังฝึก** (`postSymptom`: `ปกติ`, `คอหรือบ่าตึง`, `แขนหรือขาล้ามาก`, `ปวดหรือมีอาการผิดปกติ`) โดยยังคงรองรับข้อมูล `feeling`/`sessionRpe` เดิม
  - เพิ่มหัวข้อ **การฟื้นตัวในวันถัดไป** (`nextDayRecovery`: `ฟื้นตัวดี`, `ยังล้าเล็กน้อย`, `ล้าหรือปวดหลายวัน`) ใต้การ์ดประจำวันเมื่อวันที่เลือกเป็นวันถัดจากวันที่มีบันทึกออกกำลังกายสำเร็จ (`getNextDayRecoveryTargets()`) รวมถึงแก้ไขย้อนหลังได้ในการ์ด **ประวัติ & แผน** โดยบันทึก `nextDayRecovery` และ `nextDayRecoveryDate` ลงเอกสาร `workout_records` ของวันออกกำลังกายนั้นโดยตรง
- **แท็บ `"ประวัติ & แผน"`, นับเซตท่าหลัก, `"x นาที รวม"` และรายงานทุกหน้า (`src/reports.js`, `src/weekly.js`, `src/dashboard.js`, `src/overviewLogic.js`, `src/summary.js`, `src/planner.js`, `src/services/aiAssistant.js`, `src/services/localAssistant.js`, `src/preview.js`, `src/demo.js`)**:
  - เปลี่ยนชื่อแท็บเป็น **`"ประวัติ & แผน"`**, นับ **"ทำจริง x เซต"** จากเฉพาะท่าหลัก (`countMainCompletedSets()`), แสดง **`"x นาที รวม"`** (`computeWorkoutTotalMinutes()`), ขยาย `summarizeWorkoutCollection()` (`byCompletion`, `byEffort`, `bySymptom`, `byRecovery`), เพิ่มคอลัมน์ CSV ที่ 22–26 ใน `buildWorkoutCsvRows()` (`27` คอลัมน์ทั้งหมดโดยคงคอลัมน์เดิม `0..21`), และส่งต่อฟิลด์ประเมินใหม่กับการฟื้นตัวในวันถัดไปไปยังรายงาน HTML/PDF (`reports.js`), สรุปรายสัปดาห์/เดือน (`weekly.js`), Weekly Planner (`planner.js`), AI Assistant `getWorkouts` / Offline Assistant และ `preview.js`
- **ปุ่ม `"วันนี้"`, คอนทราสต์กราฟแคลอรี่, Hover Tooltip ทุกกราฟ, มาโคร 2×2 Desktop, กำลังใจรายวัน, หุบ/กางอาหาร & ปรับหัวข้อประเมินหลังฝึก (`2026-11-25`)**:
  - **ปุ่ม `"วันนี้"` (`src/planner.js`, `src/food.js`)**: ปรับ `weekNavBarHtml()` บนหน้าหลักและหน้าอาหารให้ใช้ `showArrows: false` ไม่มีลูกศรเลื่อนซ้าย-ขวา เหมือนหน้าออกกำลังกาย
  - **กราฟแคลอรี่ & Floating Hover Tooltip (`src/foodCalculations.js`, `src/home.css`, `src/ui.js`)**: ปรับ `MEAL_PIE_PALETTE` (`#194971`, `#4A90D4`, `#2C6BA8`, `#63A4DE`, `#123552`, `#5B9AD6`, `#3B759F`) และ `--hx-track` (`#D6E4F3`) ให้ตัดกับพื้นขาวชัดเจนขึ้น และปรับ `bindChartInspector()` ให้แสดง `.tm-chart-float-tip` เมื่อนำเมาส์ไปชี้ทุกกราฟในระบบ (กราฟวงแหวน, กราฟแท่ง, กราฟเส้น, แท่งเทียน และ sparklines) พร้อมซ่อนอัตโนมัติเมื่อเลื่อนออกไปยังพื้นที่ว่าง
  - **กล่องสารอาหารรวม Desktop (`src/home.css`)**: จัดเรียง 4 กล่อง (**โปรตีน**, **คาร์บ**, **ไขมัน**, **น้ำตาล · โซเดียม**) บนหน้าจอ `>= 1024px` เป็น **2 แถว × 2 คอลัมน์** ทั้งหน้าหลักและหน้าอาหาร
  - **ข้อความให้กำลังใจรายวัน (`src/home.js`)**: ขยายคลัง `DAILY_ENCOURAGEMENTS` เป็น 28 ข้อความเชิงบวกและใช้ hash mixing ตามวันที่ (`dailyEncouragementForDate`) เพื่อให้ข้อความหมุนเวียนเปลี่ยนทุกวันโดยคงที่ตลอดวันเดิม
  - **หุบ/กางแต่ละมื้อและประวัติอาหาร (`src/food.js`, `src/foodHistory.js`, `src/style.css`)**: เพิ่มปุ่มหุบ/กางรายมื้อ (`collapsedMeals`) ใน **"รายการอาหารของวัน"** และเพิ่มการหุบ/กางทั้งระดับ **วันที่** และ **มื้ออาหาร** (พร้อมปุ่ม `หุบทุกวัน`/`กางทุกวัน` และคง `scrollTop`) ใน **"ประวัติอาหาร"** รองรับโหมด 7 วัน, 30 วัน, เฉพาะวัน และค้นหา
  - **หัวข้อประเมินผลหลังออกกำลังกาย (`src/workoutActive.js`)**: ถอดช่องกรอก `#wa-reflection-note` ออกจากส่วน **ประเมินผลหลังออกกำลังกาย** ให้เหลือเฉพาะ 3 หัวข้อ (**สถานะการฝึก**, **ความเหนื่อย**, **อาการระหว่างหรือหลังฝึก**) ตามรายการตัวเลือกที่กำหนด (ยังคงรองรับฟิลด์ `reflectionNote` ย้อนหลังใน `buildSessionReflectPayload()` และรายงาน)

---
## [v5.10.0] - 2026-11-24

### Top-Level "ประวัติ & รายงาน", Full-Width Desktop Layout, `statementParser` Tests, AI `[DATA_START]`/`[DATA_END]` Guard, Instant Planner Feedback & Bundle Splitting
- **เมนูหลัก & รวมมุมมอง `"ประวัติ & รายงาน"` (`src/categories.js`, `src/navigationSettings.js`, `src/app.js`, `src/dashboard.js`, `src/weekly.js`, `src/reports.js`, `index.html`, `src/navigation.test.js`)**:
  - เปลี่ยนชื่อ `"แดชบอร์ด"` เป็น **`"ประวัติ & รายงาน"`** และย้ายออกจากกลุ่มเมนูย่อย `สุขภาพ` ขึ้นมาเป็นเมนูระดับหลักต่อจาก **`หน้าหลัก`** เพื่อให้เข้าถึงข้อมูลรวมหลายหมวด (สุขภาพ อาหาร ออกกำลังกาย น้ำหนัก และการเงิน) ได้ตรงโดยไม่ปะปนกับเครื่องมือบันทึกรายวันในหมวดสุขภาพ
  - รวมหน้า **ภาพรวม** (`src/dashboard.js`) และ **สรุป** (`src/weekly.js`) เข้าไว้ในแท็บ **`ประวัติ & รายงาน`** ภายใต้แถบสลับมุมมอง **`ภาพรวม & สรุป`** / **`รายงาน (PDF / CSV)`** โดยคงกราฟรายเดือนและปฏิทินสรุปรายสัปดาห์/เดือนพร้อมตัดการ์ด KPI ที่ซ้ำกันออก
- **ปลดล็อกเลย์เอาต์เต็มหน้าจอบน Desktop / Tablet (`src/style.css`, `src/body.js`, `src/symptoms.js`, `src/expense.js`)**:
  - ถอดข้อจำกัด `max-width` ของ `.db-page`, `#reminder-banner` และ `.preview-banner-inner` พร้อมเพิ่ม `.db-charts-grid` (2 คอลัมน์ตั้งแต่ `>= 768px`), ขยายสัดส่วน 2 คอลัมน์ใน `src/body.js` (`lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,1fr)]`) และ `src/symptoms.js` (`lg:col-span-3`), และถอด `max-w-2xl` ในฟอร์มบันทึกของ `src/expense.js`
- **เทสต์ถาวร `src/statementParser.test.js` (`9 tests`)**:
  - ทดสอบฟังก์ชัน `parseStatementLine` และ `parseStatementText` ครอบคลุมการแปลงปี พ.ศ. 2 หลัก (`67`→`2024`, `69`→`2026`), ปฏิทินที่ไม่มีจริง (`31/02/69`, `29/02/68`, `31/04/69`), ขีดจำกัดวันที่อนาคต >7 วัน, การแยกประเภทรายการเติมเงิน `TrueWallet` / `TrueMoney Wallet` / `Rabbit LinePay` เป็น `income` (ไม่นับเป็น `expense`), โอนบัญชีตัวเองเป็น `transfer` และการลบเลขบัญชี/ยอดคงเหลือ
- **ชั้นป้องกัน `[DATA_START]` / `[DATA_END]` ใน `src/services/aiAssistant.js` & `src/services/aiAssistant.test.js`**:
  - คง `sanitizeDataText()` ทุกจุดเดิมพร้อมตัด tag ปลอม `[DATA_START]` / `[DATA_END]` / `[/DATA_*]`, เพิ่ม `wrapDataBoundary()` และ `formatToolOutcomeForModel()` ครอบข้อมูลจาก Firestore ที่ส่งเข้า Gemini, Groq และ OpenRouter ด้วย `[DATA_START]` ... `[DATA_END]` และอัปเดต `buildSystemPrompt()` โดยคง flow การกดปุ่ม **`ยืนยันบันทึก`** ใน `src/chatWidget.js` ไว้ครบถ้วน
- **Toast / Visual Feedback ทันที & Double-Tap Lock ใน Weekly Planner (`src/planner.js`, `src/planner.test.js`, `src/style.css`)**:
  - เพิ่ม Pure helpers `formatPlannerToast()` และ `validateRoutineDraft()` (ทดสอบใน `src/planner.test.js`), เพิ่มสถานะ `#pl-feedback-slot` (`.pl-feedback-pill`), แอนิเมชัน `.pl-feedback-flash` และ `withBusyLock()` (`.pl-task-busy` / `disabled`) เมื่อกดเลือกวัน เลื่อนสัปดาห์ กด `"วันนี้"` เช็กสถานะงาน (ทั้งออกกำลังกายและกิจวัตร) ย้ายวัน ลบ หรือบันทึก รวมถึงตรวจผล `savePlanner()` ใน `#rt-save` เพื่อไม่แสดงสำเร็จเมื่อเกิด rollback
- **ลดขนาด Initial Entry Bundle (`vite.config.js`, `src/app.js`, `src/periodStats.js`, `src/bodyStats.js`, `src/period.js`, `src/body.js`, `src/push.js`, `src/inventory.js`, `src/remindLog.js`, `src/reminders.js`, `src/expense.js`, `src/summary.js`, `src/profile.js`, `src/workout.js`, `src/reports.js`)**:
  - แยก Pure stats (`periodStats.js`, `bodyStats.js`), เปลี่ยน `period.js`, `symptoms.js`, `body.js`, `reminders.js`, `onboarding.js` และ `slipOcr.js` เป็น dynamic `import()`, และแยก `vendor-firebase` ผ่าน Rollup `manualChunks` ทำให้ `index-*.js` ลดจาก `1,208.83 kB` (`323.26 kB` gzip) เหลือ `241.02 kB` (`74.68 kB` gzip)

### 4-Tile Macro Cards (`น้ำตาล · โซเดียม`), Target-Relative Donut Scale, Streamlined Food Summary, Planner Modal Upgrades & Button-Matched Input Typography
- **หน้า Home & สรุปภาพรวม (`src/home.js`, `src/home.css`, `src/donutChart.js`, `src/donutChart.test.js`)**:
  - รวมกล่อง **น้ำตาล** และ **โซเดียม** เป็น 1 กล่อง (`.hx-macro.is-sugar-sodium`) ในรูปแบบเดียวกับตัวอย่าง: หัวข้อ `"น้ำตาล · โซเดียม"`, ค่า `${น้ำตาล}g · ${โซเดียม}mg` (หรือ `—` เมื่อยังไม่มีข้อมูล) และหมายเหตุ `"เฉพาะรายการที่ระบุ"` พร้อมเปลี่ยนสีเตือน `.is-over` เมื่อเกินเกณฑ์ (`36g` / `2,300mg`) รวมเป็น 4 กล่องมาโคร (2x2 บนมือถือ `< 640px`, 4 ช่องเรียงแถวเดียวบน `640px–1023px`, เรียงแนวตั้งข้างวงแหวนบน Desktop `>= 1024px`)
  - `src/donutChart.js` (`mealSlicesToSegments(slices, targetKcal)`) คำนวณสัดส่วนมุมวงแหวนเทียบเป้าหมายแคลอรี่ (`targetKcal`) และย่อทุกส่วนตามสัดส่วนเมื่อกินเกินเป้าหมาย พร้อม Unit Tests เพิ่มเติมใน `src/donutChart.test.js`
- **หน้าอาหาร (`src/food.js`, `src/home.css`)**:
  - ปรับกล่องมาโครบนการ์ด `#f-summary-hero` ให้ใช้ 4 กล่องชุดเดียวกับหน้า Home (`โปรตีน`, `คาร์บ`, `ไขมัน`, และ `น้ำตาล · โซเดียม`)
  - ตัดส่วนรายการสัดส่วน % รายมื้อ (`#f-meals`), แถบ Legend รายมื้อ (`#f-meals-pie-legend`) และข้อความคำแนะนำใต้กราฟ (`#f-pie-readout-slot` โดยส่ง `{ showReadout: false }` ให้ `bindChartInspector`) ออกจากส่วนบนของหน้าอาหาร (คง Floating Tooltip เมื่อชี้หรือแตะส่วนของวงแหวนไว้เหมือนหน้าหลัก)
  - ย้ายกรอบ **คำแนะนำโภชนาการ (`#f-advice`)** เข้ามาไว้ใต้เส้นขีดของการ์ดแคลอรี่รวมวันนี้ แสดงเฉพาะรายการข้อแนะนำแบบจุดภายในกรอบโดยไม่มีหัวข้อด้านบน
  - ย้ายช่องกรอกชื่อเมนู (`#f-name`) ลงมาไว้ด้านล่าง **รายการโปรดด่วน (`#f-fav-strip`)**
  - กู้คืนการแสดง **โปรตีนรวมของแต่ละมื้อ (`P ...g`)** บนส่วนหัวกลุ่มมื้ออาหารในรายการอาหารของวันบนทุกขนาดหน้าจอ
- **Weekly Planner Modals (`src/planner.js`)**:
  - ป๊อปอัพเพิ่ม/แก้ไขกิจกรรม (`openRoutinesModal`): เปลี่ยนหัวข้อเป็น `"จัดการ & แก้ไข"`, ปุ่มเลือกชุดวันทุกปุ่ม (`จ พ ศ อา`, `อ พฤ ส`, `ทุกวัน`, `จ–ศ`, `ส–อา`) กดซ้ำเพื่อล้างวันที่เลือกได้ทั้งหมด, และเปลี่ยนปุ่มด้านล่างฟอร์มเป็น `"ยกเลิก"` และ `"บันทึก"`
  - ป๊อปอัพย้ายวัน (`openRescheduleModal`): เปลี่ยนหัวข้อเป็น `"จัดการ & ย้ายวัน"`, ปุ่มยืนยันเป็น `"ย้ายวัน"`, ปุ่มสลับสถานะเป็น `"ทำเสร็จ"` / `"ยังไม่ทำ"`, และปุ่ม `"แก้ไข"` / `"ลบ"` ใช้สไตล์ `.tm-food-action-btn` / `.tm-food-action-btn.is-del` เดียวกับคลังอาหาร
- **ขนาดตัวหนังสือและความสูงช่องกรอก/Dropdown เท่าปุ่ม (`src/style.css`, `index.html`)**:
  - `index.html` เพิ่ม `maximum-scale=1` ใน viewport meta เพื่อกันเบราว์เซอร์มือถือซูมอัตโนมัติ
  - `src/style.css` ปรับตัวหนังสือของ `.input`, `<select>`, `<input>`, `<textarea>` และ `::-webkit-date-and-time-value` เป็น `0.75rem` พร้อมความสูงขั้นต่ำ `2.5rem` (`:where(...)` specificity = 0 เพื่อไม่ทับคลาส Tailwind) และยกเลิกกฎบังคับ `16px` บนมือถือเพื่อให้ขนาดตัวอักษรและช่องกรอกสม่ำเสมอกับปุ่มทั้งแอป
- **เมนูย่อยบนมือถือ & การเข้าถึงหน้าการเงิน (`src/app.js`, `src/style.css`, `src/expense.js`, `src/summary.js`, `src/home.css`)**:
  - กู้คืนสไตล์ `.hx-cat`, `.hx-cat-icon`, `.hx-cat-label` และ `.sub-tile` ใน `#subnav` โดยนำกรอบนอกที่ครอบรวมไอคอนกับชื่อเมนูออก เหลือเฉพาะกรอบครอบไอคอน (`.hx-cat-icon` ขนาด `2.35rem × 2.35rem`, ไอคอน `18px`, ป้าย `.68rem`) พร้อมย่อ `.sub-chip`, `.tm-seg`/`.tm-seg-btn`, `.db-range`, `.db-refresh` และ `.wa-sec-tab` บนหน้าจอมือถือ (`<= 767px`)
  - ปรับ `.tm-seg--3` และ `.tm-seg--4` ที่ความกว้าง `< 640px` เป็นแถว Flex เลื่อนแนวนอนไม่ห่อบรรทัด (`overflow-x: auto`) และเปลี่ยนคอนเทนเนอร์แท็บใน `src/expense.js` จาก `min-w-[260px]` เป็น `w-full sm:w-auto sm:flex-1` เพื่อกันล้นขอบหน้าจอมือถือ
  - คืนทางเข้าหน้า **การเงิน (`expense`)** บนมือถือโดยแสดงเมนู **`รายรับ-รายจ่าย`** ใน `#subnav` ใต้หมวด **`ดูแล`** (พร้อมไฮไลต์ปุ่ม **`ดูแล`** บน `#bottom-nav` เมื่ออยู่ที่หน้า `expense` โดยไม่กระทบแถบเมนูด้านข้างของ Desktop) และปรับการ์ดสรุปใน `#summary-grid` (`src/summary.js`, `src/home.css`) รวมถึงการ์ด **การเงินเดือนนี้** ให้กดเปิดไปหน้านั้นได้ทันที (`data-page-go`)
- **แถบปฏิทินรายสัปดาห์แบบเลื่อนซ้าย-ขวา & ปุ่ม `"วันนี้"` เหมือนกันทั้ง 3 หน้า (`src/ui.js`, `src/planner.js`, `src/food.js`, `src/workout.js`, `src/style.css`, `src/uiWeekStrip.test.js`)**:
  - สกัด Helper กลาง `buildWeekStripRange()`, `centerStripPill()` และ `weekNavBarHtml()` ใน `src/ui.js` เพื่อรวมแถบวันที่แบบเลื่อนซ้าย-ขวาต่อเนื่องหลายสัปดาห์ (`.tm-week-strip` / `.tm-day-pill`) และปุ่มนำทางสัปดาห์ `.pl-week-nav` ให้เป็นชุดเดียวกันทั้งหน้าหลัก (`Home` Weekly Planner), หน้าอาหาร (`Food`) และหน้าออกกำลังกาย (`Workout`) โดยไม่กระทบข้อมูล/แผนของวันหรือสัปดาห์อื่น และคงกระดาน 7 วันบน Desktop ของหน้าหลักไว้ตามเดิม
  - ตั้งค่าเริ่มต้นให้วันที่ปัจจุบันอยู่ตรงกลางแถบปฏิทินเสมอเมื่อเข้าหน้าหลัก อาหาร หรือออกกำลังกาย และจัดกึ่งกลางแนวนอนอย่างปลอดภัยโดยไม่ดึง scroll แนวตั้งของหน้า
  - เปลี่ยนป้ายปุ่ม `"สัปดาห์นี้"` / `"กลับสัปดาห์นี้"` เป็น **`"วันนี้"`** (`aria-label="กลับไปวันนี้"`, `title="กลับไปวันนี้"`) ในรูปแบบ ตำแหน่งมุมขวาบนเหนือแถบวันที่ และพฤติกรรมเลื่อนกลับมาจัดกึ่งกลางวันที่ปัจจุบันเหมือนกันทั้ง 3 หน้า
- **อัปเดตเวอร์ชันเป็น v5.10.0**: ซิงค์ `package.json`, `package-lock.json`, `src/version.js` และเอกสารโดยไม่เปลี่ยน `firestore.rules`

---
## [v5.9.0] - 2026-11-23

### Unified 5-Macro Home/Food Summary, Streamlined Food Entry, Home Widget Drag & Drop, Meal Rename Sync & App-wide UI Consistency
- **หน้า Home & สรุปภาพรวม (`src/home.js`, `src/home.css`, `src/summary.js`, `src/style.css`)**:
  - การ์ด **สรุปภาพรวมวันนี้** เพิ่มกล่อง **น้ำตาล (`is-sugar`)** และ **โซเดียม (`is-sodium`)** เป็น 5 กล่องมาโคร ให้โครงสร้างและตัวชี้วัดตรงกับหน้าอาหาร พร้อมสถานะ `.is-over` เมื่อเกินเกณฑ์
  - ลบกรอบสีไฮไลท์ออกจากป้าย `"สัปดาห์นี้"` บน Weekly Planner (`.pl-week-nav-label.is-current` โปร่งใส) และเปลี่ยนปุ่ม `"กางดู"` (`#home-planner-open`) ให้ใช้สไตล์ `.pl-collapse-btn` เดียวกับปุ่มหุบ/ยุบ
  - ใน `#summary-section` (`src/summary.js`) การ์ด **การเงินเดือนนี้** เปลี่ยนคำว่า `"สุทธิ"` เป็น `"ยอดรวม"` และขึ้นบรรทัดใหม่อย่างชัดเจน (รวมถึงข้อความคัดลอกสรุป)
- **หน้าอาหาร, ตัวแก้ไขเมนู, ประวัติ และคลังอาหาร (`src/food.js`, `src/foodCalculations.js`, `src/foodEditor.js`, `src/foodHistory.js`, `src/style.css`)**:
  - ยกเลิกแท็บแยก `"สรุปโภชนาการ"` (`#f-view-*`) และจัดวางการ์ด `.hx-hero` ด้านบนคู่กับกล่อง **คำแนะนำจากเกณฑ์ที่ตั้งไว้ (`#f-advice`)** แบบ 2 คอลัมน์บน Desktop (`lg`) และเรียงแนวตั้งบน Mobile
  - เพิ่มแถบ **รายการโปรดด่วน (`.tm-fav-strip` / `#f-fav-strip`)** แสดงสูงสุด 5 รายการบนหน้าจอ `< 1024px` และสูงสุด 10 รายการบน Desktop เพื่อคลิกเลือกเมนูได้ทันที
  - อนุมานโหมดหน่วย/กรัมอัตโนมัติใน `inferFoodInputMode()` และ `foodQuantityFromInput()` (`src/foodCalculations.js`) แทนตัวเลือก `#f-qty-mode` พร้อมอัปเดต Unit Tests (`src/foodCalculations.test.js`)
  - กระชับฟอร์มบันทึกอาหาร: นำช่องกรอกสารอาหารด้วยตนเอง (`#f-cal`..`#f-sodium`), ปุ่มล้างฟอร์ม (`#f-clear`), ปุ่มบันทึกลงคลังจากฟอร์ม (`#f-save-lib`), ปุ่มคัดลอกมื้อ (`#f-copy-meal`) และการสแกนรูปจานอาหารออก คงไว้เฉพาะปุ่ม **บาร์โค้ด** และ **ฉลากโภชนาการ** แยกชัดเจน
  - `foodEditor.js`: ตัดช่อง `% ที่กินได้` (`#e-edible`) ออกจาก UI (ยังคงรักษาค่า `edibleFraction` เดิมในข้อมูลเมื่อไม่ถูกแก้ไข), เปลี่ยนตัวเลือกเมนูโปรดเป็นปุ่มดาว, และปรับป้ายเป็น `"คาร์บ (g)"`
  - `foodHistory.js`: เปลี่ยนตัวกรองเป็น `#fh-range` + แถบ 7 วันเลื่อนได้ `#fh-week-strip` พร้อมค้นหาอัตโนมัติ (debounce) แทน `#fh-from`/`#fh-to`/`#fh-go`
  - `openLibrary` (`src/food.js`): ตัดตัวกรองวันที่ออก, เพิ่มระยะห่างด้านขวาให้ `#lib-add-meal`, และปิดปุ่ม `#lib-delete-selected` เมื่อเลือกหมวดหมู่สำหรับลบแบบกลุ่ม
- **ตั้งค่า, โปรไฟล์ & ความสม่ำเสมอทั้งแอป (`src/homeWidgetSettings.js`, `src/profile.js`, `src/settings.js`, `src/period.js`, `src/body.js`, `src/inventory.js`, `src/care.js`, `src/expense.js`, `src/lab.js`, `src/services/aiAssistant.js`)**:
  - `homeWidgetSettings.js`: เพิ่มการจัดลำดับวิดเจ็ตด้วย **Drag & Drop** (HTML5 Drag & Drop + Pointer/Touch Fallback `.tm-drag-ghost`) คู่กับปุ่มลูกศรขึ้น/ลงเดิม
  - `profile.js`: เมื่อผู้ใช้เปลี่ยนชื่อมื้ออาหารและกดบันทึก ระบบจะซิงค์ชื่อมื้อใหม่ไปยัง `state.todayFood` ทันทีและอัปเดต `food_records` ใน Firestore ที่ตรงกับ `mealId` หรือชื่อมื้อเดิมเป็นชุด (`writeBatch` ชุดละ 450 เอกสาร)
  - `settings.js`: ปรับหัวข้อและคำอธิบายการ์ด **การแจ้งเตือน** (`#st-push-card`), นำส่วนเตือนรอบเดือน `#st-remind` และส่วนย้ายข้อมูล Room Code `#st-migrate` ออกจาก UI หน้าตั้งค่า (โดยไม่ลบไฟล์ `src/migrate.js` เพื่อความปลอดภัยย้อนหลัง), และเพิ่มปุ่มพับ `.pl-collapse-btn` ในส่วน **เมนูและทางลัด**, **ปรับแต่งหน้าแรก** และ **เป้าหมายพลังงาน & มื้ออาหาร**
  - มาตรฐานทั้งแอป: ปรับคำว่า `"คาร์โบไฮเดรต"` ใน UI และ AI Assistant เป็น `"คาร์บ"` (คง regex OCR ฉลากใน `src/nutrition.js` ไว้), ปรับปุ่มปิด Modal ทุกหน้าเป็นพื้นที่กดขั้นต่ำ `44px`, ปรับข้อความปุ่ม CTA ให้สั้นกระชับ (เช่น `"บันทึก"`, `"ยกเลิก"`, `"บันทึกที่เลือก"`), และใช้ `.tm-row-action-btn` สำหรับปุ่มจัดการในตาราง Desktop
- **อัปเดตเวอร์ชันเป็น v5.9.0**: ซิงค์ `package.json`, `package-lock.json`, `src/version.js` และเอกสารโดยไม่เปลี่ยน `firestore.rules`

---
## [v5.7.0] - หมายเหตุประวัติเวอร์ชัน
- ไม่พบ tag หรือ release `v5.7.0` แยกใน repository; การเปลี่ยนแปลงช่วงดังกล่าวถูกควบรวมเป็นฐานของ **v5.8.0** ด้านล่าง

---
## [v5.8.0] - 2026-11-22

### Weekly Planner Rescheduling & 7-Day Board, Streamlined Home/Summary, Regular Icons & Pastel Blue-Primary Theme
- **Shared DonutChart & Collision-Detected Tooltips (`src/donutChart.js`, `src/ui.js`, `src/foodCalculations.js`, `src/home.js`, `src/food.js`, `src/home.css`, `src/style.css`)**:
  - ใช้ `donutChart` ตัวเดียวกันทั้งหน้าหลัก (`Daily Overview`) และหน้าอาหาร (`#f-meals-pie`) ให้ความหนาของวงแหวน ตัวเลขเปอร์เซ็นต์ตรงกลาง ขอบ/ระยะห่าง และแอนิเมชันเหมือนกัน 100% พร้อมคำนวณโปรตีนรายมื้อ (`protein`) ใน `buildMealCaloriePieData()`
  - เพิ่ม Floating Tooltip (`.tm-chart-float-tip`) และ `computeTooltipPosition()` ใน `src/ui.js` ที่มี Collision Detection ตรวจจับขอบจอ (Clamp ซ้าย–ขวา และ Flip บน/ล่างอัตโนมัติ) พร้อมรองรับตัวเลือก `{ showReadout: false }` เพื่อซ่อนกล่องคำแนะนำใต้กราฟบนหน้าหลักโดยยังคง Tooltip แบบ Hover/Tap/Focus ได้ครบถ้วน (หน้าอาหารยังคงแสดง Legend และ Readout ด้านล่าง)
- **หน้า Home, Daily Overview & Horizontal Summary (`index.html`, `src/home.js`, `src/home.css`, `src/homeWidgetSettings.js`, `src/summary.js`)**:
  - การ์ด **สรุปภาพรวมวันนี้** ใช้ฟังก์ชัน `dailyEncouragementForDate(today)` แสดงข้อความให้กำลังใจรายวันแบบคงที่ตลอดวัน, ตัดปุ่ม `%` รายมื้อ กล่องคำแนะนำใต้กราฟ และกล่องสถานะ 4 ช่องออก, และย้ายกล่อง **โปรตีน / คาร์บ / ไขมัน** มาวางแทนที่ (เรียงแนวตั้งข้าง Donut บน Desktop `>= 1024px` และเรียงแนวนอน 3 คอลัมน์ใต้วงแหวนบนหน้าจอ `< 1024px`)
  - ตัดส่วนที่ซ้ำซ้อนออกจากหน้า Home (`หมวดหมู่`, `วันนี้`, `ใกล้ถึงกำหนด`, `การเงินเดือนนี้`) เหลือเฉพาะ `Weekly Planner` และ `Daily Overview` พร้อมปรับ `HOME_WIDGET_IDS` และหน้าตั้งค่าวิดเจ็ตหน้าแรก (`src/homeWidgetSettings.js`)
  - ย้าย `#summary-section` มาวางแนวนอนเต็มความกว้างใต้ `#home-today` (4 คอลัมน์บน `>= 768px`, 2 คอลัมน์บนมือถือ) แยก **สัดส่วน**, **การนอน** และ **ก้าวเดิน** เป็น 3 การ์ดอิสระ และตัดการ์ด **โภชนาการวันนี้** กับ **สต๊อก & แจ้งเตือน** ออก
- **Weekly Planner รายสัปดาห์ จันทร์–อาทิตย์ & การผูกวันเฉพาะสัปดาห์ (`src/planner.js`, `src/schema.js`, `scripts/daily-push.mjs`, `src/style.css`, `src/home.css`)**:
  - **ส่วนหัวการ์ด Weekly Planner**: ตัดปุ่ม `รอบ A/B`, `A↔B` และ `จัดการ` (`#pl-plan-menu`) ออก และย้ายปุ่มหุบ/ยุบ (`.pl-collapse-btn`, `[data-pl-collapse]`) ไปที่มุมขวาบนของการ์ดทั้ง Mobile และ Desktop
  - **Reschedule Tasks (`moveRoutineOccurrence`, `skipRoutineOccurrence`)**: ย้ายงานประจำหรืองานวันเดียว รวมถึงแผนออกกำลังกาย ผ่าน Drag & Drop บน Desktop หรือ Modal ย้ายวัน โดยคงชื่องานและสถานะเสร็จสิ้น (`doneMap`/`status`) ไม่กระทบสัปดาห์อื่น
  - **หน้าต่างจัดการงาน & กิจกรรม (`openRoutinesModal`)**: ตัดช่อง `เวลา (ไม่บังคับ)` ออก, ปุ่ม `ทุกวัน` กดซ้ำเมื่อเลือกครบ 7 วันจะล้างวันที่เลือกทั้งหมดทันที, ผูกการเพิ่ม/แก้ไข/ลบวันในสัปดาห์เฉพาะสัปดาห์ที่เลือกผ่านฟิลด์ `weekStart` (และจัดการข้อมูลต่อเนื่องเดิมในสัปดาห์นั้นผ่าน `skips`/`doneMap` เพื่อไม่กระทบสัปดาห์อื่น), และเพิ่ม `flex: 0 0 auto` บน `.tm-swipe-list--cards > .tm-swipe-row` เพื่อแก้การ์ดงานด้านล่างบีบซ้อนหรือถูกตัด
- **รายการอาหารและประวัติการวางแผนทุกหมวดหมู่ (`src/ui.js`, `src/style.css` ฯลฯ)**: ซ่อนปุ่มแก้ไข/ลบในแถวบนหน้าจอ `< 1024px` เพื่อคงการปัดซ้าย/ขวา (`bindSwipeRows`) และแสดงปุ่มแก้ไข/ลบในแถว/ตารางบนหน้าจอ `>= 1024px`
- **Phosphor Regular Icons, Pastel Blue-Primary Theme & Unified Logo (`src/icons.js`, `src/design-tokens.css`, `public/icon*.png`, `public/icon.svg`, `index.html`)**:
  - ปรับไอคอนทั้งหมดใน `src/icons.js` เป็น **Phosphor Regular** (`regular` SVG / `.ph-regular`), ใช้ชุดสี **Pastel Blue-Primary** (`#EAF3FD`, `#CBE5FC`, `#4A90D4`) และปรับสีโลโก้ทุกจุดให้เหมือนโลโก้หน้าล็อกอิน (`#e1f5fe`, `#b3e5fc`, `#03a9f4`)
- **อัปเดตเวอร์ชันเป็น v5.8.0**: ซิงค์ `package.json`, `package-lock.json`, `src/version.js` และเอกสารทั้งหมดโดยไม่เปลี่ยน `firestore.rules`

---
## [v5.6.0] - 2026-11-21

### Food Mobile + Desktop UX/UI Unification
- **แนวทางร่วมกันในหมวดอาหาร (`src/food.js`, `src/foodEditor.js`, `src/foodsearch.js`, `src/foodHistory.js`, `src/style.css`, `src/util.js`)**:
  - ใช้ Brand Palette และพื้นผิว Neutral เดียวกันทั้งส่วนอาหาร (พื้นการ์ดขาว `#FFFFFF`, พื้นรอง `#F4F8FD`, แถบความคืบหน้า `.tm-progress-track` `#E4E8F3` และ `.tm-progress-fill` `#1F4A74`) ไม่แยกสีพื้นหลังตามมื้ออาหารหรือหมวดอาหาร และใช้ไอคอน Phosphor Duotone รูปแบบเดียวกัน
  - กำหนดความสูงขั้นต่ำ `44px` (`min-h-[44px]`) สำหรับปุ่ม ช่องกรอก ตัวเลือกวันที่ ตัวเลือกโหมดหน่วย และปุ่มจัดการใน `#tab-food` และหน้าต่างย่อยของหมวดอาหาร
  - เพิ่ม `onClose` callback ใน `openModal()` (`src/util.js`) เพื่อเคลียร์ Object URL รูปพรีวิวชั่วคราวทันทีเมื่อปิดหน้าต่างทุกช่องทาง โดยไม่บันทึกรูปลง Firestore
- **หน้าอาหารหลัก (`src/food.js`, `src/style.css`)**:
  - **การ์ดสรุปด้านบน**: บน Desktop (`>= 1024px`) จัดวางแคลอรี่รวม, แถบความคืบหน้า, `#f-macro-strip` และกราฟวงกลมรายมื้อ `#f-meals-pie` แบบ 2 คอลัมน์คู่กัน และปรับ `#f-stats` ในมุมมอง **สรุปโภชนาการ** เป็น 5 คอลัมน์บน Desktop พร้อมแถบความคืบหน้าโทนเดียว
  - **บันทึกและรายการอาหาร (`.tm-food-log-grid`)**: Desktop จัดวางฟอร์มบันทึกด้านซ้ายและรายการอาหารของวันด้านขวาแบบ 2 คอลัมน์; หัวข้อแต่ละมื้อใช้พื้น Neutral พร้อมปุ่ม `+ เพิ่ม` เฉพาะมื้อ (`data-add-meal`); บน Mobile คงการปัดซ้าย/ขวาและการลากย้ายมื้อ (`[data-drag-handle]`) ส่วน Desktop (`>= 768px`) ปิดท่าปัดแนวนอนและแสดงปุ่ม `★ โปรด` (`[data-fav-log]`), `แก้ไข` (`[data-edit-log]`) และ `ลบ` (`[data-del]`) ชัดเจนในแถวทันที
- **หน้าต่างสแกนอาหาร, คลังอาหาร, เพิ่ม/แก้ไขเมนู, ค้นหาออนไลน์ และประวัติอาหาร**:
  - **ผลสแกนอาหาร (`src/food.js`)**: ใช้พื้นหลัง Neutral เดียวกันทุกชนิดและแสดงชนิดเป็นป้าย Badge ขนาดเล็ก (`บาร์โค้ด` / `ฉลากโภชนาการ` / `จานอาหาร`); แสดงภาพตัวอย่างจาก `URL.createObjectURL` เฉพาะฝั่ง Client แบบ Split View (ซ้าย/บนเป็นภาพตัวอย่าง, ขวา/ล่างเป็นกลุ่มข้อมูลและสารอาหารที่แก้ไขได้) และล้าง URL ทันทีเมื่อปิด
  - **เพิ่ม/แก้ไขเมนู (`src/foodEditor.js`)**: ใช้ Modal `size: 'xl'` จัด 2 คอลัมน์บน Desktop แยกกลุ่มข้อมูลอาหาร/หน่วยบริโภค กับกลุ่มพลังงาน/สารอาหาร, ข้อความอธิบาย `basis` แบบกะทัดรัด, ไฮไลต์สีเตือนเฉพาะช่องจำเป็นที่ขาดเมื่อสแกน (`calories` และ `unit`) โดยคง logic `toNum`, `validateFoodPreset`, การแปลงต่อ 100 กรัม (`#e-convert`), `edibleFraction` และการบันทึกเดิม
  - **คลังอาหาร (`openLibrary` ใน `src/food.js`)**: แสดงเป็นการ์ดบน Mobile และตาราง 6 คอลัมน์บน Desktop (`>= 768px`) พร้อมปุ่มเลือก โปรด แก้ไข และลบขนาดกดสะดวก `>= 44px`
  - **ค้นหาโภชนาการ (`src/foodsearch.js`)**: ช่องค้นหาเต็มความกว้างบน Mobile, ป้ายบอกแหล่ง (`คลังในเครื่อง`, `USDA`, `Open Food Facts`, `AI`), และจัด 2 คอลัมน์บน Desktop คู่กับแผงคำนวณปริมาณ `#os-calc` ด้านขวา
  - **ประวัติอาหาร (`src/foodHistory.js`)**: ตัวกรองบรรทัดเดียวบน Desktop, จัดกลุ่มผลลัพธ์ตามวันที่และมื้อ (`MEAL_ORDER`) แสดงค่าพลังงานและ P/C/F ครบถ้วน และเพิ่มปุ่ม **คัดลอกมื้อนี้** / **ใช้เมนูนี้** ลงวันที่กำลังบันทึกด้วย `writeBatch`
- **อัปเดตเวอร์ชันเป็น v5.6.0**: ซิงค์เลขเวอร์ชันใน `package.json`, `package-lock.json`, `src/version.js` และเอกสาร; ไม่เปลี่ยน Firestore Rules หรือ schema

---
## [v5.5.0] - 2026-11-21

### Cool Sky Blue, Periwinkle, Cream & Navy Palette
- **ยกเลิกตัวเลือกธีม**: ถอดตัวเลือกธีมจากหน้าตั้งค่าและเลิกโหลดตัวเปลี่ยนธีม; แอปใช้ชุดสีหลักเดียวผ่าน semantic tokens พร้อมคงสีสถานะ Success / Warning / Error และสีแยกความหมายรายรับ-รายจ่าย
- **ยกเลิกสีประจำหมวดหมู่**: นำ `cat` และคลาสสีหมวดออกจากข้อมูลเมนู ทางลัด และแผ่นบันทึกด่วน; ไอคอน Navigation ใช้ Deep/Midnight Navy (`#1F4A74` / `#194971`) และสถานะ Active ใช้ Pastel Cyan Sky (`#C1E4F3`)
- **ปรับโทนสีทั้งแอปเป็นชุดสี Cool Sky Blue, Periwinkle, Cream & Navy 11 สี (`#D7EBF6`, `#E9F1FC`, `#D0DBF7`, `#E4E8F3`, `#1F4A74`, `#194971`, `#E3F1FB`, `#A8D0EF`, `#C1E4F3`, `#FFF9E6`, `#99C3E4`)**:
  - **Design Tokens & Styles (`index.html`, `src/design-tokens.css`, `src/style.css`, `src/home.css`, `src/workout.js`)**: ปรับ `theme-color` และพื้นหลังหลักเป็น `#E9F1FC` (Ice Blue), พื้นผิวรอง/ฮีโร่เป็น `#E3F1FB` (Airy Sky), เส้นคั่น/แถบแท็บ/ช่องว่างกราฟเป็น `#E4E8F3` (Periwinkle Mist), การ์ดขาว `#FFFFFF`, สีแบรนด์หลัก/ปุ่มหลัก/วัน Active/Slider/FAB เป็น `#1F4A74` (Deep Ocean Navy), ตัวอักษรและไอคอนหลักเป็น `#194971` (Midnight Navy), จุดโฟกัส/Weekly Planner hero/ฟองโลโก้/แท็บไขมันเป็น `#FFF9E6` (Warm Butter Cream), ปุ่ม Sky/วงแหวน Focus/แถบความคืบหน้าเป็น `#A8D0EF`–`#99C3E4`, เมนูที่เลือก/คาร์บ/ทางลัดเป็น `#C1E4F3`–`#D7EBF6` และแท็บโปรตีน/แผ่นน้ำหนักเป็น `#D0DBF7` (Soft Periwinkle)
  - **กราฟและภาพประกอบ (`src/foodCalculations.js`, `src/food.js`, `src/dashboard.js`, `src/weekly.js`, `src/body.js`, `src/lab.js`, `src/care.js`, `src/onboarding.js`, `src/settings.js`)**: ปรับพาเลต Pie chart อาหาร (`#1F4A74`, `#A8D0EF`, `#D0DBF7`, `#FFF9E6`, `#99C3E4`, `#C1E4F3`, `#D7EBF6`) พร้อมปรับสีตัวอักษรอัตโนมัติ (`#FFFFFF` บนน้ำเงินเข้ม / `#194971` บนสีอ่อน), กราฟแนวโน้ม/รายสัปดาห์/รายเดือน/แท่งเทียนการนอนและก้าวเดิน/ผลแล็บ/น้ำหนักสัตว์เลี้ยง, ภาพประกอบ Onboarding และการ์ด API Keys ในหน้าตั้งค่าให้สอดคล้องกันทั้งแอป
- **ปรับหน้าอาหาร**: ปุ่มเครื่องมือเพิ่มเติมทั้ง 4 ปุ่มใช้พื้นขาว ขอบ Neutral และไอคอน Navy; สี Hover เป็น Powder Sky (`#D7EBF6`) โดยคง ID/Event Listener เดิม และปิดเมนู `<details id="f-tools-menu">` อัตโนมัติหลังกดคำสั่งหรือคลิกนอกเมนู; หัวมื้ออาหารใช้โทนเย็นสม่ำเสมอพร้อมไอคอนแยกตามมื้อ, คง `MEAL_ORDER` และชื่อมื้อกำหนดเอง; แท็บบันทึก/สรุปใช้ราง `#E4E8F3` และ Active `#C1E4F3` โดยคง Radio Inputs และเงื่อนไข `:has()` เดิม
- **ปรับปรุงปุ่ม `+`, โลโก้ชมพู `#F5B5C1`, ปุ่มแชทหัวหน้า, ท่าปัดแก้ไข/ลบ และตัวเลือกหน่วย/กรัม (`src/icons.js`, `src/style.css`, `src/food.js`, `src/foodCalculations.js`, `public/icon.svg`, `public/icon-192.png`, `public/icon-512.png`, `index.html`, `vite.config.js`)**:
  - เปลี่ยนไอคอน `plus` จาก `plus-duotone` (ที่มีกรอบสี่เหลี่ยมจางด้านใน) เป็น `plus-bold` เพื่อไม่ให้มีกรอบสี่เหลี่ยมอ่อนซ้อนหลังเครื่องหมาย `+`
  - เปลี่ยนพื้นหลัง `.logo-bubble` เป็น `#F5B5C1` ขอบ `#EB9FAE` ไอคอนหัวใจ `#194971` และสร้างโลโก้แอป `public/icon.svg`, `public/icon-192.png`, `public/icon-512.png` โทนเดียวกันพร้อมอัปเดต `index.html` และ `vite.config.js`
  - ปรับปุ่ม Chat AI หัวหน้า `.ai-chat-header-btn` ให้ใช้พื้นหลัง ขอบ สีไอคอน และ hover state ชุดเดียวกับ `.icon-btn` ทั่วไป (กระดิ่ง/ตั้งค่า) และคง `.is-active` เด่นชัดด้วย Mint/Primary tokens
  - ย้าย `draggable="true"` จากแถว `.tm-swipe-row` ไปยัง `[data-drag-handle]` เฉพาะจุด เพื่อไม่ให้การลากเมาส์ปัดซ้าย/ขวาบนเว็บชนกับ HTML5 Drag & Drop และกันไม่ให้ `pointerdown` แย่งคลิกปุ่ม `.tm-swipe-actions` (`แก้ไข`/`ลบ`) พร้อมปรับ `z-index` เมื่อเปิดเมนูฝั่งซ้าย
  - เปลี่ยน `foodQuantityFromInput()` ให้รับโหมดหน่วยชัดเจน (`#f-qty-mode`: `หน่วย` / `กรัม (g)`) แทนการเดาจากขนาดตัวเลข เพื่อไม่ให้กรอก `50 g` ของเมนู `100 g` แล้วคูณเป็น `5,000 g` โดยคงการคำนวณเมนูรายชิ้น (`1 ชิ้น`, `1 ฟอง`) และการแก้จำนวนรายการเดิม พร้อมเพิ่ม unit tests ใน `src/foodCalculations.test.js`
- **ปรับ Layout หน้า Home แยก Mobile / Desktop (`index.html`, `src/home.css`)**:
  - **Mobile (`< 768px`)**: คงการเรียงแนวตั้งของ `#home-widgets` การ์ดเต็มความกว้าง อ่านและเลื่อนดูได้สะดวก พร้อม Quick Access Grid ปรับคอลัมน์ตามขนาดจอ (`3` คอลัมน์ที่ `<= 359px`, `4` คอลัมน์ที่ `360px–639px`, `auto-fill` ที่ `>= 640px`)
  - **Desktop (`>= 1024px`) & Wide (`>= 1280px`)**: จำกัดความกว้างหน้า `#tab-home` ที่ `74rem` ไม่ให้การ์ดยืดโล่งเกินไป, เพิ่มพื้นที่และขนาดตัวอักษร/วงแหวนของ `Daily Overview` (`hx-hero`), ปรับ `#home-widgets` เป็น Grid 2 คอลัมน์ที่จัดคู่ `กิจกรรม & บันทึกล่าสุด` กับ `แจ้งเตือนที่ต้องดูแล` เคียงกันเมื่ออยู่ติดกันและไม่ถูกซ่อน (คงลำดับ Widget, การซ่อน/แสดง, ทางลัดที่ปักหมุด และระบบตั้งค่าเดิมชุดเดียวร่วมกันทั้ง Mobile/Desktop), และจัดวาง `#summary-section` เป็น 4 คอลัมน์ที่ `768px–1279px` ก่อนยึดด้านขวาแบบ Sticky ที่ `>= 1280px`
- **ปรับ Navigation แยก Desktop / Mobile (`index.html`, `src/app.js`, `src/style.css`)**:
  - **Desktop / Web (`>= 768px`)**: Sidebar แสดงหมวดหมู่หลักทั้งหมดตลอดเวลาพร้อมชื่อและไอคอน (`หน้าหลัก`, `อาหาร`, `สุขภาพ`, `การเงิน`, `ดูแล`), หมวดที่มีเมนูย่อย (`สุขภาพ`, `ดูแล`) สามารถกดขยาย/ยุบได้ด้วย `<details>` และซิงค์รายการกับ `navigation.js` (order/hiddenTabs), ถอดปุ่ม `#desktop-quick-add` (`+`) ออกจาก Navigation เพื่อให้เพิ่มข้อมูลผ่านปุ่มในหน้าของแต่ละหมวดโดยตรง และซ่อน `#subnav` ซ้ำซ้อนบน Desktop
  - **Mobile (`< 768px`)**: แถบเมนูด้านล่างใช้ 5 ตำแหน่ง ได้แก่ **หน้าหลัก (`home`)**, **อาหาร (`food`)**, ปุ่มกลางเปลี่ยนจาก `+` เป็น **โลโก้แอป (`nav-plus--logo`)** เพื่อเปิด Bottom Sheet `#quick-sheet`, **ออกกำลัง (`workout`)** และ **ดูแล (`care`)** โดยยังคง `#subnav` สำหรับสลับหน้าย่อยในกลุ่มสุขภาพ/ดูแล
- **ปรับปรุง Home: Daily Overview, Weekly Planner และ Daily Activity (`src/home.js`, `src/planner.js`, `src/home.css`)**:
  - **Daily Overview**: แสดงสถานะเป้าหมายและวงแหวนเมื่อยังไม่ได้ตั้งเป้าพลังงานเป็น `—` พร้อมลิงก์ไปตั้งค่า, แสดงเวลาล่าสุดของ **นอนล่าสุด** และ **น้ำหนักล่าสุด** (`ล่าสุด · วันนี้ / เมื่อวาน / วันที่`) ให้แยกจากข้อมูลวันนี้ชัดเจน และปรับข้อความเมื่อพลังงานเกินเป้าให้เป็นกลาง ไม่แนะนำให้ขยับร่างกายเพื่อชดเชยการกิน
  - **Weekly Planner**: แก้ปัญหา `mountPlanner()` ผูก Event Listener ซ้ำเมื่อ `renderHome()` รีเฟรชหลายครั้งด้วย `WeakSet`, เพิ่มปุ่มย่อ/กางเป็นแถบกะทัดรัดบน Mobile และจัดเลย์เอาต์ 2 คอลัมน์ภายใน `.pl-card` บน Desktop (`>= 1024px`) เพื่อไม่ให้การ์ดยืดเต็มจอเกินไป พร้อมคงกิจกรรมประจำวัน แผนออกกำลังกาย และสลับสัปดาห์ A/B เดิม
  - **Daily Activity**: แก้ `.hx-tl-title` และ `.hx-tl-sub` ให้ขึ้นบรรทัดใหม่ได้เต็มรายละเอียดไม่ถูกตัดด้วย ellipsis, ปรับแนวเส้น timeline ให้ตรงศูนย์กลางจุด, จำกัดความกว้างการ์ดบน Desktop เมื่อแสดงเดี่ยว, และคำนวณ `ทำแล้ว X/Y` เฉพาะรายการที่ทำได้จริง (มื้ออาหารและออกกำลังกาย) แยกจากจำนวนแจ้งเตือน (`· เตือน N`) โดยคงสถานะ `ทำแล้ว` / `กำลังจะถึง` / `รอทำ`
- **อัปเดตเวอร์ชันเป็น v5.5.0** ในแอป, package manifests และเอกสาร; ไม่มีการเปลี่ยน Firestore schema หรือ business logic

## [v5.4.0] - 2026-11-20

### Unified Segmented Tabs, Food Pie Chart & Swipe/DnD, Compact Mobile Typography & "สรุป" View Unification
- **ระบบสลับแท็บมาตรฐานเดียวกับหน้ารายรับ-รายจ่าย (`.tm-seg` / `.tm-seg-btn`) ทั้ง 4 ธีม (`src/style.css`, ทุกหน้าฟีเจอร์)**:
  - เพิ่มคลาส `.tm-seg` (`.tm-seg--2`, `.tm-seg--3`, `.tm-seg--4`, `.tm-seg--scroll`) และ `.tm-seg-btn` รองรับครบทั้ง Baby Blue, Pastel, Cozy และ Dark mode พร้อม `min-height: 44px` บนมือถือ
  - ปรับตัวสลับมุมมอง/หมวดย่อยใน `dashboard.js`, `weekly.js`, `food.js`, `body.js`, `symptoms.js`, `period.js`, `care.js`, `inventory.js`, `workout.js` และ `expense.js` ให้ใช้รูปแบบเดียวกัน พร้อมซิงค์ deep-link ผ่าน `trackme:focus` ใน `src/app.js` เพื่อให้การเปิดหน้าหรือกดแก้ไขจากรายการประวัติ/แจ้งเตือนสลับไปยังแท็บที่เกี่ยวข้องอัตโนมัติ
- **ปรับปรุงหน้าอาหาร (`src/food.js`, `src/foodCalculations.js`, `src/icons.js`, `src/style.css`)**:
  - ตัดปุ่ม `เมื่อวาน` / `วันนี้` / `พรุ่งนี้` (ใช้แถบ 7 วันและช่องเลือกวันที่แทน), ตัดปุ่ม `− 100 / + 100 kcal` และ `− 50 g / + 50 g` รวมถึงแถบแนวนอน `"พลังงานแต่ละมื้อ"` ออก
  - แทนที่กราฟมื้ออาหารด้วย **SVG Pie Chart** (`buildMealCaloriePieData`, `buildMealPieSvg`) แสดงสัดส่วนแคลอรี่แยกตามมื้อ (`เช้า / กลางวัน / เย็น / ของว่าง`)
  - ปรับรายการอาหารของวัน (`#f-body`) เป็นการ์ดแบ่งตามมื้อ: เพิ่มเช็กบ็อกซ์ **"เลือกทั้งมื้อ"** (`[data-meal-sel]`), รองรับ **Drag & Drop** (เมาส์และสัมผัส via `[data-drag-handle]` + `#f-drag-targets`) ย้ายมื้อได้ทันที, **ปัดซ้าย** เพื่อแสดงปุ่ม `แก้ไข`/`ลบ` (ถอดปุ่มแก้ไขและถังขยะคงที่ออก), และ **ปัดขวา** เพื่อบันทึก/สลับ **รายการโปรด**
  - ปรับคำแนะนำโภชนาการ (`buildFoodAdvice`) ให้ประเมินจากหลายปัจจัยจริง (สัดส่วนพลังงานต่อเป้าหมาย, โปรตีน, ไขมัน และสมดุลคาร์บ/น้ำตาล) แทนข้อความแง่ดีคงที่
- **ย่อหน้ายาวบนมือถือด้วย Section Tabs**:
  - `src/body.js`: แยก `น้ำหนัก & สัดส่วน` | `นอน & ก้าวเดิน (Zepp)` (คง `#b-snapshot` ด้านบน) และปรับแท็บกราฟสัดส่วน/การนอนเป็น `.tm-seg`
  - `src/symptoms.js`: คงแถบวันที่ `#s-date` ร่วมกันด้านบน และแยกแท็บ `อาการทั่วไป` | `บันทึกผิว`
  - `src/period.js`: แยก `บันทึก & ปฏิทิน` | `สถิติ & ประวัติ`
  - `src/care.js`: คงสรุปโปรไฟล์ `#pet-profile` ด้านบน และแยก `ดูแล & อาหาร` | `อาการน้อง` | `ผลตรวจ / ผลเลือด` (โหลด `lab.js` อัตโนมัติเมื่อเปิดแท็บผลตรวจ)
  - `src/inventory.js`: คงสรุปสต๊อก `#inventory-summary` ด้านบน และแยก `สต๊อก & ซื้อของ` | `เพิ่ม / สแกน` | `ส่วนผสมที่เลี่ยง`
  - `src/workout.js`: แยก `วางแผน & บันทึก` | `ประวัติ & 7 วัน` | `เทมเพลต` พร้อมอัปเดตตัวกรองสถานะประวัติ `#w-hist-status-tabs` เป็น `.tm-seg`
  - `src/expense.js`: คงแถบเดือน `#ex-month` ร่วมกันด้านบน, แยก `บันทึก & นำเข้า` | `สรุป & งบ & ประจำ` | `ประวัติ`, และปรับ `[data-ex-type]` เป็น `.tm-seg`
- **ปรับขนาดฟอนต์บนมือถือให้อ่านกระชับ (`src/style.css`, `src/home.css`)**:
  - ปรับขนาดตัวอักษร root และหัวข้อการ์ด/ตัวเลขสถิติบนหน้าจอแคบ (`<= 767px`, `<= 639px`, `<= 380px`) โดยคงขนาด `16px` ของ `<input>/<select>/<textarea>` เพื่อกัน iOS auto-zoom และคง `min-height: 44px` ของปุ่มกด
- **เปลี่ยนชื่อ `"สรุปสัปดาห์"` เป็น `"สรุป"` และลดความซ้ำซ้อน (`src/categories.js`, `src/dashboard.js`, `src/weekly.js`, `src/app.js`)**:
  - เปลี่ยนชื่อ `SUBTABS.weekly.label` เป็น `"สรุป"`, ตัดปุ่มนำทางซ้ำซ้อน (`แดชบอร์ดภาพรวม`, `รายงาน`) ออกจาก `weekly.js` และซ่อนตัวควบคุมเฉพาะภาพรวม (`.db-overview-only`: ช่วง 3/6/12 เดือน, รีเฟรช, แถบทักทาย) เมื่อดูมุมมอง `สรุป` โดยใช้แถบ `.tm-seg` ด้านบนของ `dashboard.js` ร่วมกัน
- **อัปเดตเวอร์ชันและเอกสารเป็น v5.4.0**: อัปเดต `package.json`, `package-lock.json`, `src/version.js` และเอกสารใน `README.md`, `CHANGELOG.md`, `docs/*` โดยไม่เปลี่ยน Firestore Rules หรือรูปแบบไฟล์สำรอง

---
## [v5.3.0] - 2026-11-20

### Top Planner Checklist, 4-Tab Nav, Phosphor Duotone & Food Library Sync
- **ย้าย Weekly Planner ขึ้นบนสุดของหน้าหลัก, ปรับให้กระชับและเปลี่ยนคำเป็น "กิจกรรม" (`src/home.js`, `src/planner.js`, `src/preview.js`, `src/style.css`, `src/planner.test.js`)**:
  - เปลี่ยนลำดับวิดเจ็ตเริ่มต้น `HOME_WIDGET_IDS` ให้ **`planner`** อยู่ลำดับแรกถัดจากคำทักทาย (`['planner', 'daily-overview', 'quick-access', 'daily-activity', 'reminders']`) พร้อมเปิดกางรายการทันที (`plannerExpanded = true`) และปรับการรองรับ Dark mode สำหรับพื้นหลัง/ป้ายของ Planner
  - ปรับหัวข้อการ์ดเป็น **Weekly Planner**, เปลี่ยนแถบเลือกวันเป็นแถบวันที่เลื่อนซ้าย-ขวาได้ (`#pl-day-strip`, ตัดปุ่มสัปดาห์นี้/สัปดาห์หน้า และปุ่มสลับรายวัน/7 วันออก), ยุบปุ่มจัดการเป็นเมนูดรอปดาวน์ **วางแผน** (`กิจกรรม`, `ออกกำลังกาย`, `นัดหมาย`), ตัดการ์ดสรุปท้ายการ์ด, และเปลี่ยนคำว่า "กิจวัตร" เป็น "กิจกรรม" ทั่วทั้ง Planner
  - ปรับหน้าต่าง **เพิ่มกิจกรรม** (`openRoutinesModal`): ตัด `ROUTINE_PRESETS` และช่อง `#rt-time` (`เวลา (ไม่บังคับ)`, คงค่าเดิมที่บันทึกไว้เมื่อแก้ไขรายการเก่า), แสดงรายการล่าสุดที่ใช้งานบ่อยแบบเลือกเติมชื่อได้ทันที (`getFrequentRecentRoutines`), ปรับป้าย **รูปแบบ** และตัวเลือก **วันเดียว**, และซ่อนตารางเลือกวัน `#rt-days` เมื่อเลือกพรีเซ็ต (`จ พ ศ อา`, `อ พฤ ส`, `ทุกวัน`, `จ–ศ`, `ส–อา`) พร้อมคงปุ่ม `เลือกวันเอง`
- **ปรับเมนูหลักเหลือ 4 แท็บ + แตะโลโก้กลับหน้าหลัก และปรับแท็บหมวดหมู่ย่อย (`index.html`, `src/categories.js`, `src/app.js`, `src/style.css`)**:
  - ปรับแถบนำทางหลัก (`#bottom-nav` และ `#desktop-nav`) เป็น **อาหาร (`food`)**, **สุขภาพ (`health`)**, **+**, **การเงิน (`expense`)** และ **ดูแล (`care`)** โดยตัดแท็บหน้าหลัก/เพิ่มเติมออก และให้คลิกโลโก้ **Track Me** (`#btn-logo`) เพื่อกลับหน้าหลัก
  - ปรับ `renderSubnav()` สำหรับกลุ่ม `health` และ `care` ให้แสดงเป็นการ์ดไอคอนทรงเดียวกับ **หมวดหมู่** บนหน้าแรก (`.subnav--tiles`, `.subnav-tiles`, `.sub-tile` ร่วมกับ `.hx-cat`) รองรับครบทั้ง 4 ธีม
- **ซิงค์รายการที่เลือกไว้เมื่อแก้ไขข้อมูลในคลังอาหาร (`src/food.js`, `src/foodCalculations.js`, `src/schema.js`, `src/foodCalculations.test.js`)**:
  - บันทึก `customFoodId` (optional) เมื่อเพิ่มจากคลังอาหารและรองรับใน `SANITIZERS.food_records`; เมื่อแก้ไขรายการใน `custom_foods` ระบบจะอัปเดตฟอร์มอาหารที่กำลังเลือกอยู่ (โดยคงปริมาณที่ผู้ใช้กรอก) และอัปเดต `food_records` ที่ตรงกันในวันที่เปิดอยู่โดยอัตโนมัติ (รองรับทั้ง Preview Mode และ Firestore รวมถึงรายการเดิมที่จับคู่ด้วยชื่อและหน่วย)
- **ผสานการปรับปรุงเพิ่มเติมจากสาขา `ui/by-claude` โดยคงฟีเจอร์ v5.3.0 ครบถ้วน (`src/app.js`, `src/style.css`, `src/overview.js`, `src/preview.js`, `src/preview.test.js`)**:
  - เพิ่มตัวฟังเหตุการณ์ `trackme:goto` ใน `src/app.js`, ปุ่มทางลัด `#ov-go-weekly` / `#ov-go-report` ใน `src/overview.js`, และแอนิเมชันย่อ/ซ่อน `.scroll-fabs.is-hidden` ใน `src/style.css`
  - ปรับข้อมูล `expense_budget` รายหมวดหมู่และกฎจัดหมวดอัตโนมัติ `expense_rule` ใน `src/preview.js` ให้ตรงกับ `src/schema.js` และ `src/expense.js` พร้อมเพิ่มการทดสอบใน `src/preview.test.js`
- **ใช้ Phosphor Duotone ทั่วทั้งแอปแบบออฟไลน์ 100% (`src/icons.js`, `src/home.js`, `src/app.js`, `src/homeWidgetSettings.js`, `src/navigationSettings.js`, `index.html`, `src/home.css`, `src/style.css`, `src/icons.test.js`)**:
  - เปลี่ยนไอคอนทั้งหมดทั้งเมนู หมวดหมู่ การ์ดทางลัด แผ่น `+` และ UI ทั่วแอปมาใช้ `@phosphor-icons/core` รุ่น **Duotone** แบบ tree-shaken inline SVG ใน `src/icons.js` (ถอด `src/fluentEmoji.js`, `lucide` และ `@fortawesome/fontawesome-free` ออก)
- **อัปเดตเวอร์ชันและเอกสารเป็น v5.3.0**:
  - อัปเดต `package.json`, `package-lock.json` (`@phosphor-icons/core@^2.1.1`), `src/version.js`, `vite.config.js` และเอกสารทั้งหมด (`README.md`, `CHANGELOG.md`, `docs/*`) โดยไม่เปลี่ยน Firestore Rules หรือรูปแบบไฟล์สำรอง (เพิ่มเพียง optional `customFoodId` ใน `food_records`)

---
## [v5.2.0] - 2026-11-18

### 4-Theme System, Lucide Icons, Accessibility & UI Enhancements
- **แยกธีมแอปเป็น 4 รูปแบบชัดเจน (`src/theme.js`, `src/settings.js`, `src/design-tokens.css`, `src/style.css`, `index.html`)**:
  - **Baby Blue (`baby-blue`, ค่าเริ่มต้น)**: โทนฟ้าอ่อนตัดพื้นหลัง `#F4F8FC` (Ice Mist) และตัวอักษร slate คอนทราสต์สูง (ยังคง map ค่า `'minimal'` เดิมจาก `localStorage` มาที่ `'baby-blue'` อัตโนมัติ)
  - **Pastel (`pastel`)**: โทนชมพูพาสเทล (`#FCF6FB` / `#C87FA8`) พร้อมคอนทราสต์ตัวอักษรที่อ่านง่ายบนพื้นหลังอ่อน
  - **Cozy (`cozy`)**: คืนโทนน้ำตาลครีมอบอุ่นตามเดิม (`#FAF6F0` / `#FFFDF9` / `#8B5E3C` / `#3E2F26`) ครอบคลุมการ์ด, เมนู, Combobox, Slider, Chat Drawer และป้ายเวอร์ชัน
  - **Dark mode (`dark`)**: พื้นหลังโทนน้ำเงินเข้ม (`#0F1622`) พร้อมปรับ contrast ของการ์ด ชิป และส่วนควบคุมทั้งหมด
- **เปลี่ยนไอคอนทั้งแอปเป็น Lucide Inline SVG (`src/icons.js`, `package.json`, `package-lock.json`, ทุกโมดูลฟีเจอร์)**:
  - ใช้ชุดไอคอนกลาง `src/icons.js` (`iconSvg`, `iconBubble`) จาก `lucide` v1.75.0 แบบ tree-shaken inline SVG ทำงานออฟไลน์ 100% แทน FontAwesome icon tags ทั่วทั้งแอป (รวมถึงหน้าอาหาร สุขภาพ ร่างกาย ประจำเดือน สัตว์เลี้ยง ของใช้ ผลแล็บ รายจ่าย แพลนเนอร์ สรุป แจ้งเตือน สำรอง/ย้ายข้อมูล โปรไฟล์ ตั้งค่า Navigation และ Widget settings)
  - ใช้ SVG illustration ในเครื่องสำหรับหน้าเข้าสู่ระบบ, ล็อก PIN (`index.html`), และ Onboarding (`src/onboarding.js`) แทน emoji หลัก และลบ placeholder OG image ใน `index.html`
- **แสดงเลขเวอร์ชันบนเว็บแอป (`src/version.js`, `vite.config.js`, `index.html`, `src/app.js`, `src/settings.js`, `src/style.css`)**:
  - ดึงเวอร์ชันจาก `package.json` ผ่าน `__APP_VERSION__` ใน `vite.config.js` (fallback ใน `src/version.js` เป็น `5.2.0`) แสดงในหน้าเข้าสู่ระบบ, แถบนำทางด้านซ้าย (Desktop) และในหน้า **ตั้งค่า** (`.tm-app-version-pill`)
- **ยกระดับ Accessibility และ Micro-interactions (`src/util.js`, `src/ui.js`, `src/app.js`, `src/onboarding.js`, `src/chatWidget.js`, `src/home.js`, `src/food.js`, `src/body.js`, `src/expense.js`)**:
  - เพิ่ม `trapFocus()` พร้อมปิดด้วย `Escape`, คืน focus ให้ปุ่มที่เปิดหน้าต่างเมื่อปิด, และกำหนด `role="dialog"`, `aria-modal="true"`, `aria-labelledby` ให้ `openModal()`, `openBottomSheet()`, Onboarding dialog, AI Chat Drawer และ Quick Menu
  - เพิ่มตัวนับเลขแบบนุ่มนวล `animateNumberTicker()` (เคารพ `prefers-reduced-motion`), ขอบการ์ดเรืองแสง `.card-shine` ในการ์ดสรุปหน้าหลัก, ช่องค้นหาอาหารแบบ Combobox พร้อม keyboard navigation (`#f-name-listbox`), แถบเลือกวัน 7 วัน `.tm-day-pill` ในหน้าอาหาร, และตัวเลื่อนชั่วโมงนอน `.tm-slider` ในหน้าร่างกาย
- **ลดความรกของปุ่มนำทางและปุ่มลอย (`index.html`, `src/style.css`, `src/app.js`, `src/chatWidget.js`)**:
  - ย้ายปุ่ม **AI Chat** (`#ai-chat-fab`) ไปไว้บน Header ขวาบนข้างปุ่มแจ้งเตือน/ตั้งค่า (รองรับครบทั้ง 4 ธีมและสถานะเปิด/ปิด)
  - ฝังปุ่ม **+** (`#btn-quick-add`) ไว้ตรงกลาง Bottom Nav บนมือถือ (`[หน้าหลัก] [อาหาร] [+] [สุขภาพ] [ดูแล]`) และเพิ่มปุ่ม **+ บันทึกด่วน** (`#desktop-quick-add`) ในแถบเมนูซ้ายบน Desktop
  - ยุบปุ่มเลื่อน `↑`/`↓` เหลือ **ปุ่มเดียวอัตโนมัติ (`#fab-scroll`)** ที่สลับทิศตามตำแหน่งหน้า ซ่อนอัตโนมัติเมื่อหยุดเลื่อนและซ่อนทั้งหมดเมื่อหน้าสั้นจนเลื่อนไม่ได้
- **โหมดดูตัวอย่างโดยไม่เข้าสู่ระบบ (`src/preview.js`, `src/auth.js`, `src/app.js`, `index.html`, `src/preview.test.js`)**:
  - เพิ่มปุ่ม **ดูตัวอย่างก่อนใช้งาน (`#btn-preview`)** บนหน้าล็อกอินเพื่อจำลองการใช้งานแอปด้วยชุดข้อมูลตัวอย่างในหน่วยความจำ 18 หมวดหมู่ (`PREVIEW_UID = 'preview-guest'`) พร้อมแถบแจ้งเตือน `#preview-banner` และปุ่มออกที่ล้างแคชชั่วคราวใน `localStorage` (`clearPreviewStorage()`) อัตโนมัติ
  - เพิ่ม `guardPreviewWrite()` ป้องกันการเขียน/ซิงค์ข้อมูลจริงไปยัง Firebase ระหว่างดูตัวอย่าง พร้อมรองรับการทดลองเพิ่ม/แก้ไข/ลบรายการอาหารและคลังอาหารในหน่วยความจำชั่วคราว
- **ผสานเลย์เอาต์หน้า Home, แดชบอร์ดตอบสนองทุกจอ และการพับข้อมูลหน้าอาหาร/รายจ่าย/ออกกำลังกาย (`src/home.js`, `src/home.css`, `src/dashboard.js`, `src/weekly.js`, `src/categories.js`, `src/navigation.js`, `src/food.js`, `src/expense.js`, `src/workout.js`, `src/style.css`, `index.html`)**:
  - **หน้า Home (`src/home.js`, `src/home.css`)**: ปรับเลย์เอาต์แบบ Calm Wellness (`.hx-*`) รองรับครบทั้ง 4 ธีม (`Baby Blue`, `Pastel`, `Cozy`, `Dark mode`) และจัดลำดับวิดเจ็ตเริ่มต้นเป็น `daily-overview`, `quick-access`, `daily-activity`, `planner`, `reminders`
  - **แดชบอร์ดและกลุ่มสุขภาพ (`src/dashboard.js`, `src/weekly.js`, `src/categories.js`, `src/navigation.js`, `src/app.js`)**: ใช้ `src/dashboard.js` เป็นแดชบอร์ดตอบสนองทุกขนาดจอ (`.db-*`) พร้อมปุ่มสลับมุมมอง `[data-page-go]` (`overview`, `weekly`, `report`) และจัดเมนูย่อยกลุ่มสุขภาพให้กระชับ 5 แท็บ (`overview`, `workout`, `period`, `symptoms`, `body`) โดยยังคงเข้าถึง `weekly` และ `report` จากทางลัดได้
  - **หน้าอาหาร รายจ่าย และออกกำลังกาย (`src/food.js`, `src/expense.js`, `src/workout.js`)**: เพิ่มตัวสลับมุมมอง **บันทึกอาหาร / สรุปโภชนาการ** และพับเครื่องมือเสริมใน `<details>` (กดช่องมื้ออาหารจากสรุปจะสลับกลับหน้าบันทึกให้ทันที), พับช่องเสริมร้านค้า/หมายเหตุและประวัติเกิน 5 รายการในหน้ารายจ่าย, พับประวัติเกิน 5 รายการในหน้าออกกำลังกาย, และเพิ่มขอบจางด้านขวาให้ `.subnav` บนมือถือ
- **ไม่เปลี่ยน Firestore schema/Rules หรือรูปแบบไฟล์สำรอง**; อัปเดต `package.json`, `package-lock.json` (`lucide@^1.75.0` และเวอร์ชัน `5.2.0`), `src/version.js`, `vite.config.js` และเอกสารทั้งหมดให้ตรงกับพฤติกรรมปัจจุบัน

---
## [v5.1.0] - 2026-11-18

### Responsive Layout, Dashboard Refinements & Sticky Navigation
- **แก้ตำแหน่ง subnav และ scroll target ตามความสูง header จริง** (`src/app.js`, `src/style.css`, `src/design-tokens.css`): วัด header และ desktop navigation ด้วย `ResizeObserver` และอัปเดต CSS variables เมื่อขนาดหน้าจอเปลี่ยน
- **ปรับ layout สำหรับ tablet/desktop** (`index.html`, `src/food.js`, `src/workout.js`, `src/body.js`): หน้า Home, อาหาร, ออกกำลังกาย และร่างกายใช้ sidebar ที่ breakpoint 768px พร้อมขยาย sidebar บน desktop
- **จัดกลุ่มปุ่มลอยบน desktop**: เว้นพื้นที่ให้ quick-add และจัดปุ่มเลื่อน/ผู้ช่วย AI เรียงแนวตั้ง โดยไม่พึ่งความสูง bottom navigation ที่ไม่มีบน desktop
- **ลดความรกของสรุป Home** (`src/summary.js`, `src/style.css`): ซ่อนการ์ดที่ยังไม่มีข้อมูลเมื่อแสดงเป็น sidebar บนหน้าจอใหญ่
- **เพิ่ม contrast ของเมนู desktop ที่เลือกอยู่** ด้วย inset border ที่มองเห็นชัดขึ้น
- **ไม่เปลี่ยน Firestore schema/Rules หรือรูปแบบไฟล์สำรอง**; ปรับเอกสารและ package version เป็น v5.1.0

---
## [v5.0.0]

### Major UI/UX Redesign & Integration QA
- **ปรับโฉม UI และระบบนำทาง (`src/design-tokens.css`, `src/style.css`, `src/navigation.js`, `src/navigationSettings.js`, `src/ui.js`)**:
  - เพิ่ม Design System กลางและส่วนประกอบ UI ที่นำกลับมาใช้ซ้ำ พร้อมปรับรูปแบบปุ่ม การ์ด และองค์ประกอบหน้าจอให้สอดคล้องกัน
  - ปรับการนำทางหลักและการตั้งค่าการนำทางสำหรับหน้าจอมือถือ
- **ยกระดับ Home และการปรับแต่ง Widget (`src/home.js`, `src/homeWidgetSettings.js`, `src/homeWidgetContract.test.js`)**:
  - ปรับหน้า Home และการจัดวางวิดเจ็ต พร้อมเพิ่มการตั้งค่าและปุ่มลัดที่ผู้ใช้ปรับแต่งได้
  - เพิ่ม contract tests สำหรับพฤติกรรมการตั้งค่าวิดเจ็ตหน้า Home
- **ปรับปรุงหน้าฟีเจอร์และการทำงานร่วมกันของโมดูล**:
  - ปรับหน้ารายงาน ภาพรวม อาหาร ออกกำลังกาย การเตือน สัตว์เลี้ยง การเงิน และส่วนอื่น ๆ ให้สอดคล้องกับ UI ใหม่ โดยคงโครงสร้างข้อมูลและกฎ Firestore เดิม
- **เก็บกวาดโค้ดและ Lint (`src/dashboard.js`)**:
  - ลบ imports/helper/ตัวแปรที่ไม่ได้ใช้งาน 6 จุด; `npm run lint` ผ่านโดยไม่มี warnings
  - เพิ่ม tests สำหรับ navigation และยืนยัน workflow ผ่าน CI; ไม่ได้เปลี่ยน Firestore Rules, Firebase configuration หรือ schema ใน PR นี้

---
## [v4.8.0] - 2026-11-17

### Lazy Loading, แคชแดชบอร์ดรายเดือน, ทำความสะอาดโค้ด & Unit Tests
- **Lazy Loading หน้าและโมดูลที่ยังไม่ได้เปิดใช้งาน (`src/app.js`, `src/home.js`, `src/care.js`, `src/inventory.js`, `src/settings.js`, `src/chatWidget.js`)**:
  - แยกโหลดแบบ dynamic import เฉพาะเมื่อผู้ใช้คลิกเปิด/สลับเข้าเมนูสำหรับ **รายจ่าย (`expense.js`)**, **แชท AI (`chatWidget.js`)**, **สัตว์เลี้ยง (`care.js`)**, **ของใช้ (`inventory.js`)**, **ผลแล็บ (`lab.js`)** และ **แพลนเนอร์ (`planner.js`)** รวมถึง `food.js`, `weekly.js`, `remindLog.js`, `settings.js` (ร่วมกับ `overview.js`, `reports.js`, `workout.js` ที่แยกอยู่แล้ว)
  - คงการอัปเดตการ์ดสรุปหน้า Home, กระดิ่งแจ้งเตือน, สรุปจำนวนผลแล็บ และ Share Target (`?shared-slip` โหลด `expense.js` เฉพาะเมื่อเปิดจาก Share Target) ให้ทำงานครบถ้วน; ลดขนาด JavaScript entry หลักเหลือ **`1,035.97 kB`** minified (**`273.19 kB`** gzip) จาก `1,326.07 kB` (`345.60 kB` gzip) ใน v4.1.0
- **แคชยอดสรุปรายเดือนหน้าแดชบอร์ดใน `localStorage` (`src/overviewLogic.js`, `src/overview.js`, `src/foodService.js`)**:
  - เพิ่มระบบแคชข้อมูลอาหารช่วงเดือนที่ย่อฟิลด์แล้วและยอดสรุปรายเดือนลง `trackme_overview_cache_v1` (TTL 24 ชม., จำกัดสูงสุด 6 รายการแบบตัดเก่าสุดอัตโนมัติ) เพื่อลดการอ่าน Firestore ซ้ำทุกครั้งที่เปิดแอป
  - แสดงเวลาที่แคชใน `#ov-cache-info`, รองรับ fallback จากแคชเดิมเมื่อออฟไลน์/ดึงไม่สำเร็จ, คงปุ่ม `🔄 รีเฟรช`, และล้างแคชของผู้ใช้ (`clearOverviewCacheForUid`) อัตโนมัติเมื่อเพิ่ม/แก้ไข/ลบรายการอาหาร
- **ทำความสะอาดโค้ด & เอกสาร (`src/food.js`, `src/foodsearch.js`, `src/period.js`, `src/profile.js`, `src/statementParser.js`, `docs/CHANGELOG.md`)**:
  - ลบตัวแปรและ import ที่ไม่ใช้งานออกทั้งหมดจน `eslint src` ผ่านด้วย 0 errors / 0 warnings, ยืนยันว่า `src/dashboard.js` ถูกลบออกตั้งแต่ v4.7.0 (แทนที่ด้วย `src/overview.js`), และแก้ไขแถวตาราง v4.5.0/v4.4.0 ที่ติดกัน (`||`) ใน `docs/CHANGELOG.md`
- **Unit Tests สำหรับ Backup, Restore, Sync & Overview Cache (`src/backup.js`, `src/sync.js`, `src/backup.test.js`, `src/sync.test.js`, `src/overviewLogic.test.js`)**:
  - Export ฟังก์ชันหลักใน `backup.js` (`collectBackupData`, `buildBackupPayload`, `buildRestorePlan`, `markExistingRestoreItems`, `filterRestoreRows`, `commitRestoreRows`) และเพิ่ม environment guards ใน `sync.js` เพื่อทดสอบแบบ deterministic โดยไม่กระทบ UI จริง
  - เพิ่ม `src/backup.test.js` (5 tests: ข้าม `settings/push`, แตก/รวม `expense_month`, Timestamp ISO, validate ไฟล์/ขนาด/ข้อมูลเสีย, filter `skip`/`overwrite`, batch 400 ops), `src/sync.test.js` (2 tests: `watch`, unsub listener เดิม, `lastSync` กับ `fromCache`/`hasPendingWrites`, `stopAll`, error report, สถานะออฟไลน์), และเทสต์แคชแดชบอร์ดใน `src/overviewLogic.test.js`

---
## [v4.7.0] - 2026-11-17

### ลดการเรียก AI & เพิ่มระบบแคชในเครื่อง (5 กลุ่ม)
- **แคชโภชนาการต่อ 100 กรัม (`src/nutrition.js`, `src/foodsearch.js`)**:
  - บันทึกผล `lookupPer100g` / `lookupPer100gWithProvider` ลง `localStorage` (`trackme_nutrition_v1`, TTL 30 วัน, สูงสุด 300 รายการแบบตัดรายการเก่าสุดอัตโนมัติ) พร้อมคืน `provider: 'cache'` และแสดงป้าย `แคช AI ในเครื่อง` เมื่อค้นหาอาหารเดิมซ้ำ
- **OCR ฉลากในเครื่องก่อน AI + Warm Worker (`src/nutrition.js`, `src/food.js`)**:
  - เพิ่ม `isLocalNutritionSufficient()` ยอมรับผล OCR จาก `tesseract.js` เมื่ออ่านค่าหลัก (`calories`, `protein`, `carbs`, `fat`) ได้อย่างน้อย 3 จาก 4 ค่าโดยไม่ต้องส่งต่อไปยัง AI และคง warm OCR worker ไว้ 60 วินาทีเพื่อลดเวลาโหลดซ้ำ
- **จับคู่ชื่ออาหารแบบ Fuzzy กับคลังในเครื่อง (`src/services/aiAssistant.js`, `src/services/localAssistant.js`)**:
  - เพิ่ม `normalizeFoodName()` ตัดหน่วยน้ำหนัก/ปริมาตรท้ายชื่อ (`150g`, `120 กรัม`, `250 มล.`, `100 ก.`) ก่อนจับคู่กับคลังอาหารของฉันทั้งในโหมดแพตเทิร์น 0 โทเค็น และ `addFoodLog`
- **แคชรูปท่าออกกำลังกาย & ผลค้นหาอาหาร (`src/exerciseMedia.js`, `src/foodsearch.js`)**:
  - แคชผลจับคู่รูปท่าออกกำลังกายใน `trackme_eximg_v1` (สูงสุด 300 รายการ) และแคชผลค้นหา `searchUsda`, `searchOff`, `barcodeOff` ใน `trackme_foodsearch_v1` (TTL 7 วัน, สูงสุด 60 รายการ โดย `searchUsda` ใช้คีย์ภาษาอังกฤษที่แปลแล้วผ่าน `usdaCacheKey`)
- **กู้คืนแดชบอร์ดภาพรวมรายเดือน (`src/overview.js`, `src/overviewLogic.js`, `src/categories.js`, `src/app.js`, `index.html`)**:
  - เพิ่มแท็บ **📈 แดชบอร์ด (`overview`)** กลับมาเป็นแท็บแรกของกลุ่ม **สุขภาพ** แสดง KPI และกราฟเปรียบเทียบ **น้ำหนักเฉลี่ย, แคลอรี่เฉลี่ย/วันที่บันทึก, การออกกำลังกาย และค่าใช้จ่ายรายเดือน** ย้อนหลัง **3 / 6 / 12 เดือน** พร้อมตารางสรุปและปุ่มรีเฟรช
- **ความเรียบร้อยของโค้ด, เอกสาร & Tests**:
  - เก็บกวาดปุ่ม/โค้ดสแกนภาพ Zepp ที่ตัดออกแล้วใน `src/body.js`, อัปเดต `package-lock.json` และเอกสาร (`README.md`, `CHANGELOG.md`, `docs/*`) ให้ตรงกับเวอร์ชันปัจจุบัน พร้อมเพิ่ม Unit Tests (`src/nutrition.test.js`, `src/foodsearch.test.js`, `src/exerciseMedia.test.js`, `src/overviewLogic.test.js`, `src/services/localAssistant.test.js`)

---
## [v4.6.0] - 2026-11-16

### ลดการใช้โทเค็น AI (0-Token Patterns, Templates & Zepp CSV 3 รูปแบบ)
- **ผู้ช่วยแพตเทิร์น 0 โทเค็น & ลด Context (`src/services/localAssistant.js`, `src/services/chatRoles.js`, `src/services/aiAssistant.js`, `src/chatWidget.js`)**:
  - เพิ่มโหมด **⚡ แพตเทิร์น (0 โทเค็น)** และตัวเลือกใช้แพตเทิร์นในเครื่องก่อนเรียก AI สำหรับจดรายรับ-รายจ่าย ปรับสต๊อก บันทึกอาหารจากคลัง ตั้งเตือน จดโน้ต ส่ง Feedback และเช็กสรุปข้อมูลโดยไม่เรียก AI
  - ปรับ `HISTORY_LIMIT = 12`, ทำ prompt ให้กระชับ, และเพิ่ม `shouldAttachToolsForTurn()` เพื่อแนบ Tool declarations เฉพาะบทบาทโค้ช/วางแผน หรือข้อความที่เกี่ยวกับข้อมูล Track Me เท่านั้น
- **นำเข้า Zepp CSV 3 รูปแบบไม่ใช้ AI (`src/zeppParser.js`, `src/body.js`, `src/zeppParser.test.js`)**:
  - รองรับไฟล์ Sleep Stage รายนาที (`date,time,stage,hr,respiratory_rate`), สรุปการนอนรายวัน (`date,deepSleepTime,...`), และกิจกรรม/ก้าวเดิน (`date,steps,distance,runDistance,calories`) พร้อมรวมข้อมูลวันเดียวกันในเบราว์เซอร์ และตัดปุ่มสแกนภาพหน้าจอ Zepp ด้วย AI ออก (คงป้ายแสดงผลข้อมูลเดิม `zepp_ai`)
- **เทมเพลต 0 โทเค็นในฟีเจอร์หลัก (`src/workoutPresets.js`, `src/labTemplates.js`, `src/reminders.js`, `src/food.js`)**:
  - เพิ่มเทมเพลตออกกำลังกายสำเร็จรูป 5 ชุด (`workoutPresets.js`), ชุดเทมเพลตผลตรวจสุขภาพ & วางหลายบรรทัด (`labTemplates.js`), การตั้งเตือนแบบพิมพ์เองด้วยแพตเทิร์น 0 โทเค็น (`reminders.js`), และให้ปุ่มสแกนอาหารลองอ่านบาร์โค้ด/OCR ฉลากในเครื่องก่อนเรียก AI

---
## [v4.5.0] - 2026-11-16

### แดชบอร์ดภาพรวมรายเดือน (Dashboard Overview)
- **หน้าแดชบอร์ดใหม่ (`src/dashboard.js`, `src/categories.js`, `src/app.js`, `index.html`)**:
  - เพิ่มแท็บ **📈 แดชบอร์ด** เป็นเมนูแรกของกลุ่มสุขภาพ แสดงเปรียบเทียบ 4 มิติพร้อมกันในหน้าเดียว: **น้ำหนัก**, **แคลอรี่เฉลี่ย/วัน**, **จำนวนครั้งออกกำลังกาย**, และ **ค่าใช้จ่ายรายเดือน**
  - การ์ดสรุปด้านบน 4 ใบ: น้ำหนักล่าสุด (พร้อมเปลี่ยนแปลงจากเดือนแรก), แคลอรี่เฉลี่ย/วัน, จำนวนครั้งออกกำลังกายรวม, และค่าใช้จ่ายสุทธิ (รายรับลบรายจ่าย)
  - 4 กราฟ SVG (2 เส้น + 2 แท่ง) ในตาราง 2×2 พร้อมตารางเปรียบเทียบตัวเลขรายเดือน
  - ปุ่มเลือกช่วงเวลา 3/6/12 เดือน และปุ่มรีเฟรชข้อมูล
  - โมดูลโหลดแบบ lazy-load เมื่อกดเข้าแท็บเท่านั้น (chunk แยก ~11 KB)
  - ดึงข้อมูลจาก Firestore (อาหาร/ออกกำลังกาย) และหน่วยความจำ (น้ำหนัก/ค่าใช้จ่าย) ที่มีอยู่แล้ว ไม่ต้องเปลี่ยน Firestore Rules

---
## [v4.4.0] - 2026-11-16

### ความน่าเชื่อถือของข้อมูล & วันที่ตามเวลาท้องถิ่น (Reliability & Timezone Fixes)
- **ยืนยันผลการเขียน Firestore ของ AI Assistant (`src/services/aiAssistant.js`, `src/chatWidget.js`)**:
  - ปรับ `executeConfirmedAction()` และ `undoAssistantAction()` ให้ `await` คำสั่งเขียน/ลบ Firestore โดยรองรับการรอซิงค์เมื่อออฟไลน์ (`navigator.onLine === false`) และ rollback state ในหน่วยความจำ/แจ้งเตือน error ชัดเจนหากบันทึกไม่สำเร็จ
- **คำนวณวันที่ตามปฏิทินท้องถิ่นแทน UTC (`src/util.js`, `src/summary.js`, `src/weekly.js`, `src/reminders.js`, `src/inventory.js`, `src/care.js`, `src/schema.js`, `src/planner.js`, `src/workout.js`, `src/reminderParser.js`)**:
  - เพิ่ม `localDateStr`, `localMonthStr`, `addDays` ใน `src/util.js` พร้อม unit tests (`src/util.test.js`) และเปลี่ยนจุดที่ใช้ `.toISOString().slice(0, 10)` / `.slice(0, 7)` ให้ใช้วันที่ท้องถิ่นทั้งหมด เพื่อป้องกันปัญหาวันที่คลาดเคลื่อนข้ามวันในช่วง 00:00–06:59 น. (UTC+7)
- **รวม `expense_records` ใน `COLLECTIONS` (`src/firebase.js`)**:
  - เพิ่ม `'expense_records'` ในรายชื่อ collection มาตรฐานของ `src/firebase.js`

### ระบบ AI Service, Cooldown & ความเสถียร
- **แยก Cooldown รายโมเดล (`src/services/aiService.js`, `src/nutrition.js`, `src/services/aiAssistant.js`)**:
  - เปลี่ยนจากการล็อกทั้ง Provider เมื่อโมเดลเดียวติดโควตา HTTP 429 เป็นการบันทึก cooldown แยกตามโมเดล (`getModelCooldownMs`, `rememberModelCooldown`, `clearModelCooldown`) เพื่อให้ระบบยังคงลองโมเดลสำรองอื่นใน Gemini / Groq / OpenRouter ที่ยังใช้งานได้ ก่อนข้ามไปยัง Provider ถัดไป (และคงสถานะ cooldown ของโมเดลที่เต็มไว้แม้โมเดลสำรองใน Provider เดียวกันจะตอบสำเร็จ)
  - ขยาย `GROQ_VISION_MODEL_RE` / `GROQ_NON_TEXT_MODEL_RE` ให้รองรับโมเดลภาพ Groq ตระกูล `llama-4-scout` และ `llama-4-maverick` รวมถึงปรับปุ่มทดสอบการเชื่อมต่อใน `src/nutrition.js`
- **ตรวจความครบถ้วนของ Lockfile (`scripts/check-lockfile.mjs`, `package.json`)**:
  - เพิ่มสคริปต์ `npm run lock:check` (`validateLockfile`) ตรวจสอบว่า `package-lock.json` ตรงกับ `package.json` และไม่ขาด optional platform packages (`@tailwindcss/oxide-*`, `@esbuild/*`, `lightningcss-*`, `@rollup/rollup-*`) จากการรัน `npm install` บน Linux container
- **ปรับชื่อ Workflow, UI และเอกสาร Daily Push ให้ตรงกับเวลา `12:15 น.` (`.github/workflows/daily-push.yml`, `src/settings.js`, `src/home.js`, `src/reminders.js`, `src/onboarding.js`, `src/push.js`, `README.md`, `docs/SETUP.md`, `docs/DEPLOYMENT.md`)**:
  - คง cron schedule เดิม (`15 5 * * *` = 12:15 น. เวลาประเทศไทย UTC+7) และปรับชื่อ workflow เป็น `Daily Push Notifications (12:15 ICT)` พร้อมปรับข้อความแจ้งเวลาในหน้าตั้งค่า, หน้า Home, หน้าแจ้งเตือน, Onboarding, ข้อความทดสอบ Push และคู่มือให้ตรงกันทั้งหมด

### สัตว์เลี้ยง, กิจวัตร, โน้ต/Feedback & การนอน/ก้าวเดิน (Zepp)
- **บันทึกอาการน้องหมา (`src/care.js`, `src/schema.js`, `src/remindLog.js`, `src/reminders.js`)**:
  - เพิ่มการ์ด **🐶 บันทึกอาการน้องหมา** สำหรับจดอาการรายวัน (`pet_care_records` แบบ `recordKind: 'symptom'`) ครอบคลุมระดับ 0–3 ของ `appetite`, `energy`, `stool`, `vomit`, `skin`, `cough`, อุณหภูมิ °C (`value`) และหมายเหตุ พร้อมแก้ไข ลบ และล้างฟอร์มอัตโนมัติ โดยไม่ปะปนกับระบบแจ้งเตือน
- **AI Assistant จดโน้ต & เก็บ Feedback (`src/services/aiAssistant.js`, `src/chatWidget.js`, `src/settings.js`, `src/state.js`, `src/app.js`, `src/schema.js`)**:
  - เพิ่ม Read Tool `getNotes` และ Write Tools `saveNote`, `submitFeedback` เชื่อมกับ Firestore ภายใต้ `settings/note_*` (`kind: 'assistant_note'`) และ `settings/feedback_*` (`kind: 'user_feedback'`) รวมถึง `getBodyAndWellness` ที่สรุปข้อมูลการนอน/ก้าวเดินและอาการสัตว์เลี้ยงเพิ่มให้ผู้ช่วยวิเคราะห์
  - เพิ่มปุ่ม `📝` บนหัวหน้าต่างแชทและในหน้าตั้งค่าเพื่อเปิดหน้าต่างดู เพิ่ม แก้ไข ลบโน้ต และส่ง/ดูประวัติ Feedback ของผู้ใช้โดยตรง
- **กิจวัตรประจำวันแบบไม่ทำซ้ำ (`src/planner.js`, `src/schema.js`)**:
  - เพิ่มกิจวัตรแบบวันเดียวไม่ทำซ้ำ (`weekPattern: 'once'`, `date: 'YYYY-MM-DD'`) พร้อมปุ่ม **+ กิจวัตรวันเดียว (ไม่ซ้ำ)** ใน Planner
- **ติดตามการนอนหลับ & ก้าวเดิน รองรับแอป Zepp (`src/zeppParser.js`, `src/body.js`, `src/nutrition.js`, `src/categories.js`, `src/summary.js`, `src/weekly.js`, `src/schema.js`)**:
  - เพิ่มการจัดเก็บข้อมูลการนอนและก้าวเดินลง `body_records` (`zepp_YYYY-MM-DD`) รองรับ 3 ช่องทาง: กรอกเอง, นำเข้าไฟล์ Zepp CSV Export หลายไฟล์พร้อมกัน (`ACTIVITY` + `SLEEP` รวมตามวันที่ผ่าน `parseZeppCsv`/`mergeZeppDayRecords` + หน้าต่างยืนยัน), และสแกนภาพหน้าจอแอป Zepp ด้วย AI Vision (`readZeppScreenshot` + หน้าต่างยืนยัน)
  - เพิ่มกราฟแนวโน้มการนอนและก้าวเดิน (7 วัน / 30 วัน) ในหน้า `ร่างกาย` (`น้ำหนัก · นอน/ก้าว`) และแสดงสรุปใน Home Summary, สรุปรายสัปดาห์/รายเดือน และ `aiAssistant`

---
## [v4.3.0] - 2026-11-15

### การเงิน, Statement & การวิเคราะห์รายจ่ายประจำ
- **จัดลำดับเมนูแท็บดูแล (`src/categories.js`)**:
  - ย้าย **รายรับ-รายจ่าย (`expense`)** เป็นเมนูแรกของกลุ่มแท็บ **ดูแล (`GROUPS.care`)**
- **อัปเกรดกล่องรอตรวจ Statement & ระบบเรียนรู้หมวดอัตโนมัติ (`src/expense.js`, `src/expenseLogic.js`)**:
  - เพิ่มปุ่ม **ล้างกล่องรอตรวจ (`#ex-pending-clear`)** และปุ่มลบรายรายการ (`[data-pending-remove]`) เพื่อเคลียร์รายการที่ซ้ำหรือไม่ต้องการนำเข้าได้ทันที
  - ทำให้ช่อง **ผู้รับเงิน / ร้านค้า / ที่มา** และ **หมายเหตุ** ในกล่องรอตรวจ Statement แก้ไขได้โดยตรงเพื่อให้อ่านย้อนหลังได้เข้าใจง่ายขึ้น
  - นำ checkbox `จำกฎนี้สำหรับครั้งถัดไป` ออก และปรับให้ระบบเรียนรู้กฎหมวดหมู่จากรายการรายจ่ายที่บันทึก (Manual / สแกนสลิป / นำเข้า Statement) รวมถึงวิเคราะห์หมวดจากประวัติย้อนหลัง (`suggestExpenseCategory`) ให้อัตโนมัติ
- **วิเคราะห์รายจ่ายประจำอัตโนมัติทุกเดือน (`src/expenseLogic.js`, `src/expense.js`)**:
  - เพิ่ม `detectRecurringExpenses` และ `estimateMonthlyRecurringTotal` เพื่อวิเคราะห์รายการรายจ่ายที่มีชื่อร้าน/ผู้รับเงินซ้ำข้ามเดือนตั้งแต่ 2 เดือนขึ้นไป (แยกจากรายการที่ซื้อถี่แปรผัน) แสดงยอดเฉลี่ยต่อเดือน ช่วงวันที่พบ รอบถัดไป ประมาณการค่าใช้จ่ายประจำต่อเดือนรวม และปุ่ม **+ ตั้งเป็นประจำ** ใน 1 คลิก

### ประมวลผลรูปภาพแบบครบชุดทุกเมนู (`i/N`, `%` และ Popup ตรวจยืนยัน)
- **ตัวช่วยประมวลผลหลายภาพ (`src/nutrition.js`, `src/slipOcr.js`)**:
  - เพิ่ม `runImageBatch` และ `formatImageProgress` แสดงจำนวนรูปที่อัปโหลด ลำดับที่กำลังทำ (`i/N`) และเปอร์เซ็นต์ (`0–100%`) รวมถึงอัปเดตข้อความคืบหน้าในการสแกนสลิปให้แสดงจำนวนรูปและเปอร์เซ็นต์แบบเดียวกัน
- **อัปเกรดทุกฟีเจอร์สแกนรูปภาพ (`src/food.js`, `src/inventory.js`, `src/lab.js`, `src/care.js`)**:
  - เปิดรองรับการเลือก **หลายรูปพร้อมกัน (`multiple`)** ครบทุกเมนู: อาหาร/ฉลาก/บาร์โค้ด (`#f-scan`), ของใช้ & สต๊อก (`#inv-photo`), ใบผลตรวจ/ผลเลือด (`#lb-photo`), และซองอาหารสัตว์เลี้ยง (`#pet-food-scan`)
  - หลังประมวลผลเสร็จ (ทั้ง 1 รูปและหลายรูป) ระบบจะเปิด **Popup ตรวจสอบ แก้ไข และยืนยันผลก่อนบันทึก** ทุกเมนู

### ปรับปรุง UX/UI และความต่อเนื่องในการใช้งาน
- **ทุกหน้าจอรีเซ็ตเป็นวันปัจจุบันอัตโนมัติเมื่อเข้าเมนู (`src/app.js`, `src/food.js`, `src/workout.js`, `src/weekly.js`, `src/body.js`, `src/symptoms.js`, `src/period.js`, `src/lab.js`, `src/care.js`, `src/expense.js`, `src/reports.js`, `src/planner.js`)**:
  - เมื่อสลับเข้าแท็บต่าง ๆ ระบบจะตั้งวันที่/สัปดาห์/เดือนกลับเป็นวันปัจจุบันให้อัตโนมัติ (ยกเว้นการกดเลือกวันที่จากปฏิทินหน้าประจำเดือนเพื่อดู/กรอกอาการวันนั้น จะยังคงวันที่ที่เลือกไว้ให้)
- **ล้างฟอร์มและสถานะอัตโนมัติหลังทำงานเสร็จ (`src/food.js`, `src/workout.js`, `src/body.js`, `src/period.js`, `src/lab.js`, `src/care.js`, `src/inventory.js`, `src/expense.js`)**:
  - เคลียร์ช่องกรอกฟอร์ม บันทึกหมายเหตุ ตัวอย่างนำเข้า (Preview) และข้อความสถานะการสแกน/OCR อัตโนมัติทันทีหลังบันทึกหรืออัปเดตสำเร็จ พร้อมแจ้งเตือนยืนยันผล
- **กิจวัตรประจำวัน: แสดง 10 รายการล่าสุดไม่ซ้ำ + อิโมจิอัตโนมัติ (`src/planner.js`, `src/schema.js`)**:
  - เพิ่ม `inferRoutineEmoji` จับคู่อิโมจิให้สอดคล้องกับชื่อกิจวัตรทั้งภาษาไทย/อังกฤษ และแสดงผลแบบเรียลไทม์ในหน้าต่างจัดการกิจวัตร
  - แสดงการ์ด **กิจวัตรที่ทำล่าสุด (สูงสุด 10 รายการ ไม่ซ้ำชื่อ)** พร้อมบันทึกประวัติ `recentDone` ใน `settings/planner` และปุ่มลัดแตะเพื่อเติมชื่อซ้ำได้เร็วขึ้น

### ออกกำลังกาย (Inline Template Editor & Post-Workout RPE/RIR)
- **แก้ไขแผนผ่านหน้า Preview ทันที & UX/UI ใหม่ (`src/workout.js`)**:
  - เปลี่ยนกล่อง Preview ของ **แปลงเป็น Template** ให้แก้ไขชื่อแผน กล้ามเนื้อ ระยะเวลา ประเภท วันที่ สถานะ ชื่อท่า น้ำหนัก/เซต/ครั้ง คำอธิบาย และลิงก์ภาพ/อ้างอิงได้โดยตรงในหน้า Preview พร้อมปุ่ม **▶ เริ่มตามแผนทันที**, **💾 บันทึกเป็นเทมเพลต**, **📅 บันทึกแผน/ผล** และปรับการจัดวางการ์ดท่าให้อ่านง่ายบนมือถือ
- **ประเมินความรู้สึกหลังออกกำลังกาย & RPE/RIR รายท่า (`src/workoutActive.js`, `src/workout.js`, `src/schema.js`, `src/style.css`)**:
  - เพิ่ม Step 2 หลังจบ Active Workout ให้บันทึก **ความรู้สึกหลังออก** (`feeling`), **ความหนักโดยรวม** (`sessionRpe` 1–10), **ความเหนื่อยรายท่า (`RPE 5–10`)**, และ **จำนวนครั้งที่คาดว่าทำได้อีก (`RIR 0–4+`)** พร้อมคำนวณคำแนะนำสำหรับครั้งถัดไป (`suggestNextProgression`: เพิ่มน้ำหนัก/คงเดิม/พักฟื้น) และแสดงผลในประวัติและคำแนะนำก่อนเริ่มรอบใหม่

### ผู้ช่วยแชท AI (Concise Responses & Progression Awareness)
- **ตอบกระชับ เข้าใจง่าย & วิเคราะห์ความก้าวหน้าการออกกำลังกาย (`src/services/chatRoles.js`, `src/services/aiAssistant.js`)**:
  - ปรับคำสั่งระบบและบทบาททั้ง 5 ให้สรุปคำตอบหลักสั้นกระชับ (1–2 ประโยค + ข้อย่อยสั้น ๆ) หลีกเลี่ยงคำเกริ่นยาว
  - เพิ่มข้อมูล `feeling`, `sessionRpe` และ `exerciseFeedback` (`rpe`, `rir`, `nextAction`) ใน tool `getWorkouts` เพื่อให้โหมดโค้ชช่วยแนะนำการปรับโหลดรอบถัดไปได้ตรงจุด

---
## [v4.2.0] - 2026-11-15

### ผู้ช่วยแชท AI (AI Chat Assistant Expansion)
- **เปิดกว้างคุยได้ทุกหัวข้อ & 5 บทบาทเฉพาะทาง (`src/services/chatRoles.js`, `src/services/aiAssistant.js`, `src/services/aiService.js`)**:
  - ปรับ `buildSystemPrompt` ให้สนทนาเรื่องทั่วไปได้อิสระ (ความรู้ทั่วไป ร่างข้อความ แปลภาษา ระดมสมอง) ควบคู่กับการเรียกเครื่องมือของ Track Me เฉพาะเมื่อจำเป็น พร้อมขยายหน้าต่างสนทนาต่อเนื่องเป็น **20 ข้อความ** (`HISTORY_LIMIT = 20`)
  - เพิ่มแถบสลับ **5 บทบาท** และจับคู่โมเดลอัตโนมัติ: `คุยทั่วไป` (`gemini-4-hydrogen`), `โค้ชสุขภาพ` / `วางแผน & เงิน` (`gemini-4-argon`), `วิเคราะห์ลึก` (`gemini-4-carbon`) และ `ตอบไว` (`gemini-3.1-flash-lite`) พร้อม fallback ไปยัง `gemini-4-hydrogen` / `Groq` / `OpenRouter` เมื่อคีย์ไม่มีสิทธิ์หรือเกิดข้อจำกัด และงดส่งพารามิเตอร์ที่ตระกูล `gemini-4-*` ไม่รองรับ (`temperature`, `thinkingBudget`)
  - เพิ่ม Read Tools ใหม่ 2 ตัว: `getWorkouts` (ประวัติออกกำลังกายและเทมเพลต) และ `getBodyAndWellness` (น้ำหนัก/สัดส่วน รอบเดือน อาการ และผลตรวจสุขภาพ) พร้อมกรอบ `wrapUntrustedToolData` และ `sanitizeDataText`
- **Chat UI/UX & Markdown (`src/chatWidget.js`, `src/style.css`)**:
  - รองรับแสดงผล Markdown (หัวข้อ ตัวหนา/เอียง รายการข้อย่อย โค้ดบล็อก) แบบ Escape HTML ก่อนจัดรูปแบบเพื่อความปลอดภัย (XSS-safe)
  - เปลี่ยนเป็นช่องพิมพ์หลายบรรทัดขยายความสูงอัตโนมัติ, เพิ่มปุ่ม **หยุดการตอบ (`#ai-chat-stop`)**, ช่องตั้งคำสั่งบุคลิก/หัวข้อเพิ่มเติม, Quick Prompts ตามบทบาท และบันทึกประวัติแชท/บทบาทใน `localStorage` ข้ามการรีเฟรช รองรับครบ 3 ธีม (`Cozy`, `Pastel`, `Dark`)
  - เพิ่ม Unit Tests ใน `src/services/aiService.test.js` และ `src/services/aiAssistant.test.js`

### ออกกำลังกาย (Workout Hub & Active Workout)
- **อัปเกรดตัวแปลงแผนออกกำลังกายและกรอบภาพ (`src/workoutParser.js`, `src/workout.js`, `src/workoutActive.js`, `src/nutrition.js`, `src/schema.js`)**:
  - รองรับทั้งข้อความดิบ (มี/ไม่มีเลขลำดับ), Markdown/TSV table และปุ่มจัดโครงสร้างด้วย AI (`formatWorkoutPlanWithAi`) ให้เป็นรูปแบบมาตรฐาน 3 ส่วน (`1. Warm-up`, `2. Main Workout`, `3. Cool-down`) พร้อมค่าเริ่มต้นแบบ Beginner-Friendly และปุ่มเปิดโหมดเริ่มตามแผนทันที
  - แยก `imageUrl` กับ `refUrl` พร้อมตรวจจับลิงก์ภาพที่ไม่สมบูรณ์ (`imageHint`), แสดงภาพประกอบในกรอบ `object-contain` พร้อม `referrerpolicy="no-referrer"` และการแตะเพื่อขยายดู, เพิ่มตัวจับเวลาพัก `30 / 60 / 90` วินาทีในโหมด Active Workout และรองรับ `durationMin` ใน `workout_templates`

## [v4.1.0] - 2026-11-15

### การเงินและความน่าเชื่อถือ
- เพิ่มการเรียนรู้หมวดรายจ่ายจากรายการ manual ที่มีร้านค้า และใช้กฎร่วมกับ Statement import โดยไม่เรียนรู้จากรายรับหรือการโอน
- เพิ่มงบรายเดือนแยกตามหมวด พร้อม progress และสถานะเตือนเมื่อใช้ถึง 80% หรือเกินงบ
- เพิ่มรายการรายจ่ายประจำแบบรายเดือน/รายปี; เมื่อถึงกำหนดผู้ใช้ยืนยันก่อนสร้างรายการ และระบบไม่สร้างหลายรอบย้อนหลังอัตโนมัติ
- เพิ่มการคำนวณงบ/รอบถัดไปที่ทดสอบได้ และ backup/restore sanitizers สำหรับกฎ งบ และรายการประจำ
- ตรวจยืนยันว่า `aiService.test.js` ไม่มี skipped tests; 5 skips ในชุดทดสอบปกติเป็น Firestore Rules tests ที่ต้องใช้ Emulator
- อัปเดตเอกสารและ metadata เป็น v4.1.0; ไม่รวมการแยก Firebase listeners หรือการปรับขนาด bundle ในรุ่นนี้

## [v4.0.0] - 2026-11-15

### อัปเดตใหญ่
- ลด JavaScript entry หลักด้วย lazy loading สำหรับ OCR, AI Assistant, รายงานสุขภาพ และโหมดออกกำลังกายจริง; ดูตัวเลขก่อน/หลังใน `docs/PERFORMANCE.md`
- เพิ่มการกู้คืนเมื่อ dynamic chunk เก่าหายหลัง deploy โดยรีเฟรชอัตโนมัติแบบจำกัดจำนวนครั้ง และคง precache ของทุก chunk สำหรับ offline
- แยกความรับผิดชอบอาหารเป็น catalog, calculations, validation, Firestore service, parser และ UI โมดูลย่อย พร้อม tests และ `docs/FOOD_MODULES.md`
- เพิ่ม Firestore ownership/type validation และ write-only runtime error rules พร้อม Emulator tests; Rules ต้องเผยแพร่แยกจากเว็บ
- เพิ่ม Vitest tests สำหรับ parsers, schema sanitizers, TDEE, cycle stats, AI, onboarding และ runtime error monitoring; เพิ่ม ESLint, coverage floors และ GitHub Actions checks ก่อน deploy Pages
- เพิ่ม runtime error reports แบบ minimal metadata, client-side deduplication/rate limit/batching; ไม่ส่งข้อความ/stack หรือข้อมูลสุขภาพ/การเงิน
- เพิ่ม onboarding 5 ขั้นสำหรับบัญชีใหม่ พร้อม progress ที่กลับมาทำต่อได้บนอุปกรณ์เดิม; ผู้ใช้เดิมไม่ถูกบังคับ, โปรไฟล์/AI/แจ้งเตือนเลือกข้ามได้ และขอสิทธิ์แจ้งเตือนหลังผู้ใช้กดเท่านั้น
- เพิ่มเอกสารสถาปัตยกรรม, โครงสร้างโปรเจกต์ และขั้นตอน deployment; อัปเดต schema, testing, setup และ AI service docs

## [v3.2.0] - 2026-11-15

### AI Service Centralization
- รวม API transport, model discovery/selection, error normalization, timeout, bounded retry, request deduplication, cooldown และ provider fallback ไว้ใน `src/services/aiService.js`
- ย้าย Nutrition และ AI Assistant ให้ใช้ service กลาง โดยคง prompts, schemas และรูปแบบผลลัพธ์ของแต่ละฟีเจอร์
- หยุดลองโมเดลซ้ำภายใน provider เมื่อโควตาเต็ม แล้วข้ามไป provider ถัดไปตามลำดับ Gemini → Groq → OpenRouter
- เพิ่ม Vitest tests สำหรับ quota/cooldown, fallback, model selection, retry delay, cancellation, deduplication และ invalid credentials
- เพิ่มคู่มือ `docs/AI_SERVICE.md`; คีย์ยังใช้ client-side storage ตามเดิม ไม่มีการย้าย backend หรือ production configuration

## [v3.1.0] - 2026-11-15

### ไฟล์	การเปลี่ยนแปลง
- src/expense.js	เพิ่มช่องวาง Statement และกล่องรอตรวจ
- src/statementParser.js	สร้าง Parser สำหรับ Statement ธนาคารไทย
- src/schema.js	รองรับประเภทรายการโอนระหว่างบัญชี
- src/expense.js	เพิ่มระบบตรวจรายการซ้ำและจำกฎหมวดหมู่

### ฟีเจอร์ที่เพิ่ม
- อ่าน Statement หลายบรรทัดในเบราว์เซอร์
- ตัดยอดคงเหลือและเลขบัญชีออกจากข้อมูลที่นำไปใช้ พร้อมล้างข้อความต้นฉบับหลังประมวลผล
- ตรวจรายการซ้ำด้วยยอดเงินและเวลาคลาดเคลื่อนไม่เกิน 15 นาที
- แนะนำหมวดหมู่ DLT และ AIS
- แก้หมวดหมู่และเลือกรายการก่อนนำเข้า
- บันทึกกฎหมวดหมู่สำหรับครั้งต่อไป
- รายการรอตรวจยังไม่รวมในสรุปและกราฟรายจ่าย

## [v3.0.0] - 2026-11-14

### ความน่าเชื่อถือของข้อมูล & ความปลอดภัย (Reliability & Security Hardening)
- **ย้ายระบบรายรับ-รายจ่ายสู่ `expense_records` (1 รายการ = 1 เอกสาร) (`firestore.rules`, `src/schema.js`, `src/expense.js`, `src/app.js`, `src/services/aiAssistant.js`)**:
  - เปลี่ยนจากเอกสารเดี่ยวต่อเดือน `settings/exp_YYYY-MM` เป็น collection `expense_records` เพื่อป้องกันข้อมูลทับกันเมื่อบันทึกพร้อมกันหลายอุปกรณ์หรือซิงค์หลังออฟไลน์ และปลดล็อกเพดานขนาดเอกสาร 1 MB
  - เพิ่ม **ระบบย้ายข้อมูลอัตโนมัติแบบ Idempotent** เมื่อเปิดแอปและออนไลน์ (ใช้รหัสเอกสารเดิมของแต่ละรายการ ป้องกันรายการซ้ำ และไม่ลบเอกสารเดิมจนกว่าจะเขียนชุดใหม่สำเร็จ) รวมถึงแตกข้อมูลจากไฟล์สำรอง JSON เวอร์ชันเก่าให้อัตโนมัติระหว่างกู้คืน
  - เพิ่มปุ่ม **ส่งออก CSV** ประจำเดือนในหน้ารายรับ-รายจ่าย (รองรับตัวกรองค้นหาและหมวดหมู่)
- **ป้องกัน Prompt Injection และระบบยืนยันก่อนเขียนของ AI Assistant (`src/services/aiAssistant.js`, `src/chatWidget.js`, `src/style.css`)**:
  - ล้างอักขระควบคุมและใส่กรอบ `untrustedDataNotice` รอบข้อมูลจาก Read Tool ทุกตัว พร้อมคำสั่งระบบให้โมเดลปฏิบัติต่อชื่อสินค้า ร้านค้า หมายเหตุ และข้อความ OCR เป็นข้อมูลดิบเท่านั้น
  - จำกัดขอบเขตค่าตัวเลขทุก Write Tool (`addExpense <= 500,000 บาท`, `addFoodLog <= 10,000 kcal`, `|updateInventory| <= 500 หน่วย`)
  - เพิ่ม **การ์ดรอยืนยันก่อนบันทึก (`✅ ยืนยันบันทึก` / `❌ ยกเลิก` และปุ่มยืนยันทั้งหมด)** เมื่อแก้ไขข้อมูลหลายรายการพร้อมกัน หรือเป็นรายการยอดสูง (`รายจ่าย >= 1,000 บาท`, `ปรับสต๊อก >= 20 หน่วย`, `อาหาร >= 2,000 kcal`)
- **ความเป็นส่วนตัว Push Notification & Backup (`src/push.js`, `src/settings.js`, `scripts/daily-push.mjs`, `public/push-sw.js`, `src/backup.js`, `docs/SETUP.md`)**:
  - เพิ่มตัวเลือก **🔒 ซ่อนรายละเอียดส่วนตัวบนหน้าจอล็อก (ค่าเริ่มต้นเปิด)** ในหน้าตั้งค่า เพื่อแสดงเฉพาะจำนวนรายการรวมบนแจ้งเตือน (ไม่โชว์คำเรื่องรอบเดือน สุขภาพ หรือนัดหมายบนหน้าจอล็อก)
  - ตัด `settings/push` (Push endpoint & keys) ออกจากการส่งออกและกู้คืนในไฟล์ Backup JSON ทั้งหมด
  - เพิ่มคู่มือกำหนดสิทธิ์ **Custom IAM Role ขั้นต่ำ (Least-Privilege)** สำหรับ `FIREBASE_SERVICE_ACCOUNT` ใน `docs/SETUP.md`

---

## [v2.10.0] - 2026-11-14

### เพิ่มฟีเจอร์ (Added)
- **AI Chat Assistant & Client-Side Function Calling (`src/services/aiAssistant.js`, `src/chatWidget.js`)**:
  - เพิ่ม **Floating AI Chat Widget** มุมขวาล่าง (จัดตำแหน่งเหนือปุ่มเลื่อนบน/ล่าง ไม่ทับซ้อนกัน) รองรับการใช้งานบนมือถือแบบเต็มจอ/ครึ่งจอ พร้อม **Quick Prompts** แตะใช้งานทันที และรองรับทั้ง 3 ธีม (**Cozy / Pastel / Dark**)
  - ทำงานแบบ **Client-Side Function Calling 100%** ด้วย API Key จาก `localStorage` ที่มีอยู่แล้วในหน้าตั้งค่า (รองรับทั้ง **Gemini `functionDeclarations`** และ **Groq OpenAI-compatible `tools`** พร้อมสลับสำรองอัตโนมัติ)
  - **Read Tools (ค้นหาข้อมูล)**: `getExpenses` (สรุปรายรับ-รายจ่ายแยกหมวดตามช่วงวัน), `getInventory` (รายการสต๊อกและของใกล้หมด), `getNutritionSummary` (สรุปแคลอรี่และ P/C/F เทียบเป้าหมาย), `getRemindersAndPlanner` (ตาราง Weekly Planner รวมสลับสัปดาห์ A/B และนัดเตือน)
  - **Write Tools (จดบันทึกและอัปเดต)**: `addExpense` (รองรับวันที่ภาษาธรรมชาติ เช่น วันนี้/เมื่อวาน), `addFoodLog` (ดึงจากคลังในเครื่องหรือประมาณโภชนาการให้อัตโนมัติ), `updateInventory` (เพิ่ม/ตัดสต๊อกตามชื่อสินค้า), `addReminder` (สร้างนัดเตือนพร้อมเวลาและเตือนล่วงหน้า)
  - **Safety, Undo & Privacy**: แสดงการ์ดยืนยันพร้อมปุ่ม **ยกเลิก/ลบรายการนี้** ในแชททุกครั้งที่มีการเขียน/แก้ไขข้อมูลใน Firestore และจำกัดข้อมูลที่ส่งให้ AI เฉพาะผลลัพธ์จาก Tool ที่ถูกเรียกใช้ (ไม่มีการส่งข้อมูลที่ไม่เกี่ยวข้องหรือเก็บรูปภาพลงฐานข้อมูล)

---

## [v2.9.0] - 2026-11-14

### เพิ่มฟีเจอร์ & ปรับปรุง UX บนมือถือ (Added & Mobile-First UX)
- **ของใช้และสต๊อก (`src/inventory.js`, `src/nutrition.js`)**:
  - เพิ่มปุ่มบวก/ลบขนาดใหญ่ **44×44 px (`−` / `+`)** กดด้วยนิ้วโป้งสะดวกบนมือถือ พร้อมอัปเดตจำนวนสต๊อกทันที
  - รองรับการเลือกรูปภาพ **หลายรูปพร้อมกัน (`multiple`)** เพื่อสแกนวันหมดอายุและสภาพของใช้หลายรายการรวดเดียวในหน้าต่างตรวจสอบก่อนบันทึก
  - ปรับขนาดภาพอัตโนมัติให้กระชับ (`maxDim=1024`) เพื่อประมวลผลเร็วขึ้น และแสดงข้อความสถานะเป็น **สีเขียวชัดเจน** เมื่อประมวลผลเสร็จสมบูรณ์
- **รายรับ-รายจ่าย & สแกนสลิปหลายใบ (`src/expense.js`, `src/slipOcr.js`)**:
  - รองรับการอัปโหลดและสแกนสลิป **หลายใบพร้อมกัน** โดยใช้ Worker `tesseract.js` (`tha+eng`) ร่วมกันและยังคงกฎล้างรูป/Canvas ออกจากหน่วยความจำทันที (ไม่อัปโหลดรูปลงฐานข้อมูล)
  - เพิ่มหน้าต่างตรวจสอบและแก้ไขรายการสลิปเป็นชุดก่อนบันทึกทั้งหมด และแสดงสถานะ **สีเขียว** เมื่ออ่านสลิปครบทุกใบ
- **ระบบแจ้งเตือนภาษาธรรมชาติอัจฉริยะ (`src/reminderParser.js`, `src/remindLog.js`, `src/reminders.js`, `scripts/daily-push.mjs`)**:
  - ช่องพิมพ์คำสั่งเตือนภาษาไทยช่องเดียวพร้อม **Live Parsed Preview** และปุ่มปรับแก้/ให้ AI ช่วยแยกข้อความเพิ่มเติม (ไม่บังคับ)
  - รองรับเงื่อนไขซับซ้อน เช่น *วันเสาร์ที่สามของเดือน + ล่วงหน้า*, *ปีหน้า + ล่วงหน้าหลายสัปดาห์*, **เชื่อมวันเดียวกับรายการอื่น (`same_as`)** (เช่น วันเดียวกับอาบน้ำน้องหมา), และ **รายสัปดาห์ยกเว้นวันที่มีนัดเชื่อมโยง (`weekly_except_linked`)** (เช่น ทุกวันเสาร์ที่ไม่ได้พาน้องหมาไปอาบน้ำ) โดยระบบ Daily Push 08:00 น. คำนวณกฎเหล่านี้อัตโนมัติด้วย
- **คลังอาหาร & การบันทึกอาหาร (`src/food.js`, `src/foodsearch.js`, `src/nutrition.js`)**:
  - **สแกนอาหารปุ่มเดียวครบวงจร (`📷 สแกนอาหาร / ฉลาก / บาร์โค้ด`)**: ตรวจจับบาร์โค้ด (`BarcodeDetector` → Open Food Facts) ก่อน และส่งวิเคราะห์ภาพจานอาหาร/ฉลากในคำขอเดียว พร้อมแถบสถานะ **สีเขียว** เมื่อเสร็จ
  - **ค้นหาโภชนาการอัตโนมัติล้วน**: นำตัวเลือกแหล่งค้นหา ลิงก์ภายนอก และปุ่มแยกออก ให้ระบบไล่ค้นหา **คลังในเครื่อง → USDA → Open Food Facts → AI (Groq → Gemini)** อัตโนมัติทันทีที่กดค้นหา พร้อมแถบสถานะสีเขียวเมื่อพบผลลัพธ์
  - **คลังอาหารของฉัน**: นำปุ่มคืนเมนูเริ่มต้นที่ซ่อนไว้และปุ่มเพิ่มหลายเมนูในหน้าต่างคลังออก (ยังคงปุ่ม **⚡ เพิ่มหลายเมนูพร้อมกัน** หลักไว้ครบ) พร้อมเพิ่มช่องติ๊กเลือกหลายเมนูเพื่อ **เพิ่มลงมื้ออาหารที่เลือกในคลิกเดียว**
  - **ตารางรายการอาหารประจำวัน**: จัดความกว้างคอลัมน์ให้ชื่อเมนูยาวแสดง `...` (ellipsis) ไม่ล้นจอแนวนอนบนมือถือ พร้อมช่องติ๊กเลือกหลายรายการเพื่อ **ย้ายมื้อพร้อมกัน (`writeBatch`)**
- **หน้าสรุปภาพรวม & รายงานสัปดาห์/เดือน (`index.html`, `src/summary.js`, `src/weekly.js`)**:
  - รวมข้อมูลสำคัญครบทุกมิติไว้ในการ์ด **📊 สรุปภาพรวมทั้งหมด** บนหน้า Home (รอบเดือน, สัดส่วนร่างกายล่าสุด, โภชนาการวันนี้, การเงินเดือนนี้, ออกกำลังกายสัปดาห์นี้, สต๊อกของใช้ทั้งหมด/ใกล้หมด/ใกล้หมดอายุ, และรายการแจ้งเตือนเลยกำหนด/กำลังติดตาม) พร้อมแคชออฟไลน์และปุ่มคัดลอกสรุป
  - เพิ่มการ์ด **การเงิน** และ **ของใช้ & แจ้งเตือน** ลงในมุมมอง **สรุปรายสัปดาห์** และ **สรุปรายเดือน**
- **Weekly Planner กิจวัตรสลับสัปดาห์ A / B (`src/planner.js`, `src/schema.js`, `scripts/daily-push.mjs`)**:
  - รองรับกิจวัตรแบบ **สัปดาห์เว้นสัปดาห์อัตโนมัติ (Week A / Week B)** พร้อมป้ายแสดงรอบสัปดาห์ปัจจุบัน ปุ่มสลับ `A ↔ B`, ปุ่มเลื่อนดูสัปดาห์ก่อนหน้า/ถัดไป, และปุ่ม **🔄 สร้างคู่สลับ A ↔ B** ในคลิกเดียว (สร้าง Week A ในวันที่เลือกและ Week B ในวันสลับที่เหลือให้อัตโนมัติ) โดยสคริปต์ Daily Push 08:00 น. จะส่งแจ้งเตือนตรงตามรอบสัปดาห์ A/B
- **ปุ่มลอยเลื่อนขึ้น-ลงบนทุกหน้า (`index.html`, `src/style.css`, `src/app.js`)**:
  - เพิ่มปุ่มลอย `↑` (บนสุด) และ `↓` (ล่างสุด) เหนือแถบเมนูด้านล่างสำหรับเลื่อนหน้าจอมือถืออย่างรวดเร็ว รองรับทั้ง 3 ธีม และซ่อนอัตโนมัติเมื่อพิมพ์เอกสาร

---

## [v2.8.0] - 2026-11-14

### เพิ่มฟีเจอร์ (Added)
- **เพิ่มอาหารหลายเมนูพร้อมกัน (Bulk / Quick Add Food) พร้อม Live Preview (`src/foodParser.js`, `src/food.js`)**:
  - เพิ่มปุ่ม **⚡ เพิ่มหลายเมนูพร้อมกัน** ในหน้าบันทึกมื้ออาหาร สำหรับวางข้อความหลายบรรทัดเพื่อบันทึกลงมื้ออาหารที่เลือกได้ทันทีโดยไม่เรียก AI (พร้อมตัวเลือกบันทึกลงคลังอาหารของฉันด้วย) และอัปเกรดหน้า **เพิ่มหลายเมนูเข้าคลัง** ให้ใช้ตัวแปลงเดียวกัน
  - รองรับรูปแบบสรุปบรรทัดเดียว `[ชื่อเมนูและปริมาณ] [ตัวเลข] kcal / P[โปรตีน] / C[คาร์บ] / F[ไขมัน]` (เช่น `ยำวุ้นเส้นหมูสับ 1 จาน 280 kcal / P17 / C32 / F10`), รูปแบบคัดลอกจากตาราง Excel / Google Sheets / Markdown 2–6 คอลัมน์ (เช่น `ไก่ป๊อปสไปซี่ 1 ที่ ⇥ 380 ⇥ 20 g ⇥ 35 g ⇥ 18 g`) ควบคู่กับรูปแบบ 7 คอลัมน์ Tab / `|` เดิม
  - รองรับเลขทศนิยม (`0.5 จาน`, `1.5 ทัพพี`, `200 กรัม`), เมนูที่ไม่มีหน่วย (`อเมริกาโน่เย็น 15 kcal / P0 / C3 / F0`), `kcal` หรือ `แคล`, รูปแบบ `P17g C32g F10g` / `p17/c32/f10` (ไม่สนตัวพิมพ์เล็ก-ใหญ่), และกำหนดค่ามาโครที่ไม่ได้ระบุเป็น `0` อัตโนมัติ
  - แสดงตาราง **Live Preview** แบบเรียลไทม์ (ชื่อเมนู, ปริมาณ, kcal, P, C, F และยอดรวม) พร้อมแจ้งเตือนบรรทัดที่รูปแบบไม่ถูกต้องก่อนบันทึก

### ปรับปรุง & แก้ไข (Improved / Fixed)
- **ระบบ AI Service Multi-model Fallback & Groq JSON Mode (`src/nutrition.js`, `src/settings.js`)**:
  - **Gemini Model Fallback Loop**: อัปเดตลำดับโมเดลเป็น `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` พร้อม Timeout 35 วินาทีต่อโมเดล และปรับให้วนสลับไปโมเดลถัดไปอัตโนมัติทั้งกรณี Timeout และ HTTP 429 (Quota/Rate Limit)
  - **Groq JSON Mode**: ปรับปรุง `llama-3.3-70b-versatile` / `llama-3.1-8b-instant` ให้ส่งข้อความกำกับ JSON Mode อย่างถูกต้อง รองรับการกู้คืนผลลัพธ์จาก `failed_generation` และสลับสำรองเมื่อเกิด Error เพื่อลดปัญหา JSON validation failed
- **ลำดับการค้นหาโภชนาการอัตโนมัติ (`src/foodsearch.js`)**:
  - ปรับการค้นหาโหมดอัตโนมัติให้ไล่ตามลำดับ: **คลังอาหารในเครื่อง (Local DB) → USDA → Open Food Facts → AI (`Groq` → `Gemini` Fallback Loop)** เป็นลำดับสุดท้าย (รองรับทั้งเมนูที่มีหน่วยเป็นกรัมและเมนูต่อหน่วยบริโภค พร้อมปุ่มค้นหาต่อในแหล่งถัดไป)

---

## [v2.7.1] - 2026-11-14

### แก้ไขปัญหา AI ค้นหาโภชนาการและวิเคราะห์ภาพ (`src/nutrition.js`, `src/settings.js`)
- **อัปเดตโมเดล Gemini (`gemini-2.5-flash` / `gemini-2.5-flash-lite`)**:
  - เปลี่ยนมาใช้ `gemini-2.5-flash` และ `gemini-2.5-flash-lite` เพื่อความเสถียรและตอบสนองรวดเร็วขึ้น
  - เพิ่ม `thinkingConfig: { thinkingBudget: 0 }` ใน `generationConfig` สำหรับโมเดลตระกูล Gemini 2.5 เพื่อให้ตอบกลับทันทีโดยไม่เสียเวลาคิดนาน
  - ขยาย Timeout จาก `20000` ms (20 วินาที) เป็น `35000` ms (35 วินาที) เพื่อลดโอกาสหมดเวลาเมื่อเซิร์ฟเวอร์ตอบสนองช้า
- **อัปเดตโมเดล Groq (แก้ Error โมเดล `llama-4-scout` ถูกถอดออก)**:
  - งานค้นหาข้อความ / JSON: เปลี่ยนมาใช้ `llama-3.3-70b-versatile` และ fallback ไป `llama-3.1-8b-instant`
  - งานวิเคราะห์รูปภาพ (Vision): เปลี่ยนมาใช้ `llama-3.2-11b-vision-preview` และ `llama-3.2-90b-vision-preview` พร้อมค้นหาโมเดล Vision ที่เปิดใช้งานในบัญชีโดยอัตโนมัติ และขยาย Timeout เป็น 35 วินาที
- **ปุ่ม "ทดสอบการเชื่อมต่อ" ในหน้าตั้งค่า**: อัปเดตการยิงทดสอบของทั้ง Gemini (`gemini-2.5-flash` / `2.5-flash-lite`) และ Groq (`llama-3.3-70b-versatile` พร้อมรายงานสถานะโมเดลข้อความและโมเดลภาพ) ให้ตรงกับโมเดลล่าสุด

---

## [v2.7.0] - 2026-11-14

### เพิ่มฟีเจอร์ (Added)
- **นำเข้าตารางออกกำลังกายจากข้อความ (Smart Paste / Quick Import)** ในเมนู **ออกกำลังกาย (Workout)**:
  - เพิ่มปุ่ม **📋 วางข้อความเพื่อนำเข้า (Quick Import)** ด้านบนฟอร์มกรอกท่า พร้อมปุ่มใส่ตัวอย่าง และหน้าแสดงตัวอย่าง (Preview) ก่อนนำเข้าลงฟอร์ม (เลือกแทนที่หรือเพิ่มต่อท้ายรายการเดิมได้)
  - เพิ่มตัวแปลงข้อความในเครื่อง 100% รองรับทั้ง Plain Text และ Markdown Links (`[ชื่อบทความ](URL)`):
    - แยก **ส่วนหัวโปรแกรม**: ชื่อโปรแกรม, กลุ่มกล้ามเนื้อ, ระยะเวลารวม (เช่น `ประมาณ 20–30 นาที`), และแนะนำประเภทการฝึกอัตโนมัติ
    - แยก **หมวดหมู่**: `1. Warm-up`, `2. Main Workout`, `3. Cool-down` (รวมข้อความต่อท้ายหมวด เช่น `— ยืนทั้งหมด`)
    - แยก **รายละเอียดแต่ละท่า**: ลิงก์/ชื่อบทความอ้างอิงที่อยู่เหนือเลขลำดับท่า, ชื่อท่า, น้ำหนัก/เซต/ครั้ง/เวลา (`60 วินาที`, `45–60 วินาที`, `2 kg`, `2 × 10 ครั้ง`, `ไม่ถือดัมเบล`), และคำอธิบายท่าทางภาษาไทย
  - เพิ่มช่องกรอก **ชื่อโปรแกรม** และ **กลุ่มกล้ามเนื้อ** ในฟอร์มบันทึกและเทมเพลต
  - แสดง **ลิงก์อ้างอิง (Reference Link)** ในการ์ดท่าออกกำลังกายทั้งในฟอร์มแก้ไข, ประวัติ & แผนที่บันทึก, และโหมดเริ่มฝึกตามแผน (Active Workout) — หากมี URL คลิกเปิดแท็บใหม่ได้ทันที หากมีเฉพาะชื่อบทความจะมีป้ายอ้างอิงพร้อมปุ่ม **🔍 ค้นหา** และ **✏️ เพิ่ม URL**
  - อัปเดต `src/schema.js` ให้รองรับฟิลด์ `title`, `muscleGroup`, `refTitle`, `refUrl` และเพิ่มความยาวคำอธิบายท่าในการซิงค์และสำรองข้อมูล

### แก้ไข & ปรับปรุง (Fixed / CI-CD)
- **GitHub Pages & Build CI (`.github/workflows/pages.yml`, `.github/workflows/build.yml`)**:
  - สร้าง `package-lock.json` ให้ตรงกับ `package.json` (รวม `tesseract.js`) เพื่อแก้ปัญหา `npm ci` ล้มเหลว
  - เปลี่ยน `concurrency.cancel-in-progress: false` ใน `pages.yml` เพื่อไม่ให้ 2 commit ที่ push ไล่เลี่ยกันชนและยกเลิกการ deploy
  - เพิ่มคำสั่งสำรอง `npm ci --no-audit --no-fund || npm install --no-audit --no-fund` และปรับ Node.js เป็นเวอร์ชัน `22`
- **Daily Web Push (`scripts/daily-push.mjs`, `.github/workflows/daily-push.yml`)**:
  - เปลี่ยนจากการคิวรี `collectionGroup('settings')` เป็นการอ่านผ่าน `users` → `settings/push` เพื่อไม่ให้ติดเงื่อนไขต้องสร้าง Collection Group Index ด้วยมือใน Firestore
  - เติม `mailto:` ให้อัตโนมัติหาก Secret `VAPID_SUBJECT` เป็นอีเมลเปล่า และรองรับ `\n` ใน `FIREBASE_SERVICE_ACCOUNT`

---

## [v2.6.0] - 2026-11-14

### เพิ่มฟีเจอร์ (Added)
- **Weekly Planner & กิจวัตร (หน้า Home)**: สลับดูสัปดาห์นี้ / สัปดาห์ถัดไป, โหมดรายวัน / ดูทั้ง 7 วัน, เช็กติ๊กตารางออกกำลังกาย + กิจวัตรประจำสัปดาห์ (Recurring Tasks) และแสดงแถบเตือนนัดหมายของวันนั้นด้านบนโดยไม่ปะปนกับงานประจำ
- **รายรับ-รายจ่าย & สแกนสลิปอัตโนมัติในเครื่อง (`src/expense.js`, `src/slipOcr.js`)**:
  - อ่านภาพสลิปด้วย `tesseract.js` (`tha+eng`) ในเบราว์เซอร์เท่านั้น แล้วล้างรูปออกจากหน่วยความจำทันที (ไม่อัปโหลดหรือเก็บรูปลง Firebase)
  - รองรับ **PWA Web Share Target** ใน `vite.config.js` และ `public/push-sw.js` สำหรับแชร์รูปสลิปจากแกลเลอรีมือถือเข้าแอปโดยตรง
  - หน้าต่างตรวจสอบยอด/วันที่/เวลา/ร้านค้า/หมวดหมู่ก่อนบันทึก พร้อมสรุปรายรับ-รายจ่ายและสัดส่วนรายเดือน
- **กราฟสัดส่วนร่างกายหลายมิติ**: สลับดูแนวโน้มได้ทั้ง น้ำหนัก, รอบเอว, สะโพก, รอบแขน, รอบขา, รอบอก
- **ระบบค้นหา & ตัวกรองทุกหน้าประวัติ**: ค้นหาตามชื่ออาหาร, ชื่อท่าออกกำลังกาย, รายการเตือน และกรองดูเฉพาะ **ค่าเลือดผิดปกติ (Abnormal)** ในผลตรวจสัตว์เลี้ยง
- **แจ้งเตือนอัตโนมัติ 08:00 น. แม้ปิดแอป**: ใช้ Web Push (VAPID) ร่วมกับ GitHub Actions ส่งสรุป Planner และนัดหมายพร้อมเวลาจริงฟรี

---

## [v2.5.0]

- นำ OpenRouter ออก และเพิ่มปุ่ม **ทดสอบการเชื่อมต่อคีย์** ครบทั้ง Gemini, Groq, USDA
- เพิ่มปุ่มบันทึกลงคลังอาหารจากผลถ่ายรูปจานอาหารและหน้าค้นหาโภชนาการ
- รวม **บันทึกแจ้งเตือน** (สัตว์เลี้ยง / เปลี่ยนของ / พ.ร.บ. / ภาษี / ประกัน) พร้อมตั้งเตือนล่วงหน้า 1 วัน–2 เดือนทั้งแบบรายตัวและหลายรายการพร้อมกัน
- แก้บัคตัวเลขกระดิ่งแจ้งเตือนค้าง และบัคเมนูของใช้/สต๊อกกลับไปสัตว์เลี้ยง
- ย้ายผลตรวจเข้าในแท็บสัตว์เลี้ยง พร้อม AI สแกนใบผลเลือดหลายรายการและซองอาหารสัตว์เลี้ยง
- Workout เพิ่มวางแผนรายสัปดาห์ จ–อา, แก้ไขบันทึกเดิม และแก้ไขเทมเพลต
- ปรับ UI อาการ & ผิว, เพิ่มรอบแขน/รอบขา, ตั้งเตือนรอบเดือนในหน้าแจ้งเตือน, และธีม **Cozy / Pastel / Dark mode**

---

## [v2.0.0 – v2.4.0]

- **v2.4.0**: ปรับปรุงการกำหนดค่าและความน่าเชื่อถือของโมเดล AI (Gemini `gemini-4-hydrogen` / `gemini-3.1-flash-lite`)
- **v2.3.0**: แยกโหมดจัดแผนกับโหมดออกกำลังกายจริง, จับคู่ภาพตัวอย่างท่า, และแยกคู่มือ Bookmark Hiwpinto
- **v2.2.0**: Sync Helper นำเข้าเมนู Hiwpinto, ค้นหาอาหารแบบไล่ลำดับ (คลังในเครื่อง → USDA → Open Food Facts), OCR ฉลากในเครื่อง, และโหมด Active Workout พร้อมตัวจับเวลาพัก
- **v2.0.0 – v2.1.0**: Redesign UX/UI ใหม่แบบ Cozy & Minimal Pastel, ฟอร์มบันทึกมื้ออาหาร และกราฟสรุปรายเดือน

---

## [v1.0.0 – v1.6.0]

- **v1.5.0 – v1.6.0**: กรอกอาหารเป็นกรัม, สรุปรายสัปดาห์/รายเดือน, เป้าโปรตีน/ไขมันขั้นต่ำ, ผลตรวจสัตว์เลี้ยง (`lab_records`), และคำนวณพลังงานออกกำลังกาย
- **v1.3.0 – v1.4.0**: ออกกำลังกายและเทมเพลต, เป้าหมาย BMI/BMR/TDEE, สัตว์เลี้ยง/สกินแคร์/สต๊อก, ค้นหาหลายแหล่งพร้อมกัน
- **v1.0.0 – v1.2.0**: เริ่มต้นบันทึกอาหาร/แคลอรี่, ประจำเดือน, น้ำหนักและสัดส่วน, Google Sign-in + Firestore Rules, PWA ออฟไลน์, สำรอง/กู้คืน JSON และย้ายข้อมูลจาก Room Code เดิม
