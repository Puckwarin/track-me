# Release Notes — Track Me v8.6.1 (Contrast AA, Sticky Form UX, Expense Tabs A11y & Filter Preservation)

- **รุ่นฐาน:** `v8.6.0`
- **ขอบเขตข้อมูล:** ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data

---

## V8.6.1 Summary

### Contrast, Sticky Save & Multi-Day Reminder Copy
- ปรับ `--color-brand-fill` / `--color-blue-700` เป็น `#216CA6` (`5.58:1` บนพื้นขาว) และยกระดับสีข้อความสถานะสีเขียว/แดงให้ผ่านเกณฑ์ WCAG AA
- ย้ายช่องจำนวนเงินและหมวดหมู่ในหน้าการเงินขึ้นเหนือรายการที่ใช้บ่อย และให้ `.tm-sticky-save` ติดด้านล่างเฉพาะเมื่อเริ่มกรอกข้อมูลหรือแก้ไขรายการ
- ปรับข้อความเตือนหลายวันต่อเดือนใน `src/reminderParser.js` เป็น `"พบ 2 วัน (5 และ 20) สร้างแยกเป็น 2 รายการได้เลย"`

### Expense Tabs Accessibility, Mobile Grouping & Filter Preservation
- เชื่อม `role="tabpanel"`, `aria-labelledby`, `aria-controls` และ `tabindex` แบบ roving ครบทั้ง 3 แท็บหลัก แถบย่อยทั้ง 2 ชุด และ Panel ทั้ง 5 ส่วน (`src/expense.js`)
- ย้ายช่อง `"เดือนที่ดู"` ให้อยู่แถวเดียวกับ/ใต้แถบย่อยเพื่อให้แท็บหลักและแถบย่อยอยู่ติดกันบนมือถือและไม่ล้นจอ (`320px`, `375px`)
- เก็บและคืนค่าตัวกรองประวัติที่ผู้ใช้ตั้งเองเมื่อเจาะดูรายการจากภาพรวม/รายงาน/งบแล้วกดย้อนกลับหรือล้างตัวกรองเจาะดู พร้อมรักษาเดือน ช่วงเวลา และโหมดกราฟเดิม

---

## ประวัติรุ่นก่อนหน้า (v8.6.0)

# Track Me v8.6.0 (UX Simplification, Offline Clarity & Accessibility)

- **รุ่นฐาน:** `v8.5.0`
- **ขอบเขตข้อมูล:** ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data

## V8.6.0 Summary

### Offline Clarity & Contrast
- ปรับข้อความหน้าล็อกอินให้ตรงกับพฤติกรรมจริง (`index.html`) และเพิ่ม `#offline-banner` แจ้งสถานะออฟไลน์ก่อนกรอกฟอร์ม (`src/sync.js`, `src/style.css`)
- ปรับ contrast ปุ่ม `#btn-exit-preview` (`.preview-login-btn`) เป็น `var(--color-brand-fill-hover, #216CA6)` คู่ตัวอักษรขาว (`5.58:1`) โดยคง `--color-brand-fill: #287DBF` เดิม

### Calendar Strip, Home Task Menu & Legend
- ย้ายปุ่มลูกศร `←` / `→` กลับขึ้นแถวหัวข้อ `.hx-cal-nav` ให้เหมือนกันทั้งหน้าหลัก อาหาร และออกกำลังกาย เพื่อไม่บีบแถบ 7 วันจนขอบถูกตัด (`src/home.js`, `src/food.js`, `src/workout.js`, `src/home.css`)
- ย่อคำอธิบายปฏิทินหน้าหลักเหลือ 1 บรรทัด (`○ ยังค้าง · ● เสร็จแล้ว`) และแสดงสรุปหมวดหมู่ในบรรทัดย่อยของวันที่เลือก
- รวมปุ่ม `แก้ไข / ย้ายวัน / ลบ` ของแต่ละแถวงานหน้าหลักเป็นเมนู `"⋯"` (`44×44px`, ปิดด้วย `Escape` และคลิกนอกเมนู)

### Finance, Forms, Reminders & Thai Copy
- รวมแท็บหลักหน้าการเงินจาก 5 แท็บเหลือ 3 แท็บ (`บันทึก`, `ภาพรวม`, `งบและเป้าหมาย`) พร้อมตัวสลับย่อยในบริบท (`src/expense.js`, `src/style.css`)
- ฟอร์มการเงินและน้ำหนักแสดงเฉพาะช่องหลัก ซ่อนช่องรองไว้ใน `"เพิ่มรายละเอียด"` (`<details>`) และทำแถบปุ่มบันทึกติดด้านล่างเหนือ `#bottom-nav` บนมือถือ (`src/expense.js`, `src/body.js`, `src/style.css`)
- หน้าการแจ้งเตือนลบการ์ดสรุป 4 ใบที่ซ้ำกับแท็บกรอง และย่อหัวข้อเป็น `"การแจ้งเตือน"` พร้อมป้ายจำนวนข้างหัวข้อ (`src/reminders.js`)
- แจ้งเตือนหลายวันต่อเดือน (เช่น `"ทุกวันที่ 5 และ 20"`): ปุ่มบันทึกหลักยืนยันเพื่อสร้างครบทั้งหลายรายการได้ทันทีเหมือนปุ่มสร้างหลายรายการในกล่องตัวอย่าง (`src/remindLog.js`)
- ปรับข้อความ `"กาง"` / `"หุบ"` ในปุ่มเปิด–ปิดส่วนข้อมูลเป็น `"ดูเพิ่ม"` / `"ซ่อน"` (`src/ui.js`, `src/food.js`, `src/workout.js`, `src/planner.js`, `src/settings.js`, `src/foodHistory.js`)
- ปรับคำย่อ **น้ำตาล** เป็น `S` และ **โซเดียม** เป็น `So` (แทน `Na`) ครบทุกจุดในหน้าอาหาร/ประวัติ/คลังอาหาร/เพิ่มหลายเมนู และรองรับ `S6 / So450` ในตัวแปลรายการอาหารกับข้อความตัวอย่าง (`src/food.js`, `src/foodHistory.js`, `src/foodEditor.js`, `src/foodParser.js`)

---

## ประวัติรุ่นก่อนหน้า (v8.5.0)

# Track Me v8.5.0 (Reliability & Real-World QA)

- **รุ่นฐาน:** `v8.4.1`
- **ขอบเขตข้อมูล:** ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data

---

## V8.5.0 Summary

### WP1 — Silent Error Handling
- `src/sync.js`: แยก error ต่อ key (`keyErrors` Map) กัน snapshot จากแคช/collection อื่นบดบัง error และย้าย `reportSnapshot()` เข้า `finally`
- `src/food.js`: แก้ `updateFoodRecord` ใน flow บันทึกรายการโปรดให้ `await` พร้อมรายงาน `reportRuntimeError` และแจ้ง toast เมื่อเชื่อมรายการไม่สำเร็จ (ลบ import ซ้ำที่ทำให้หน้า Food พังใน browser)
- `src/auth.js`, `src/uiPreferencesSync.js`: รายงาน error ผ่าน `reportRuntimeError` แทนการกลืน rejection เมื่อไม่มี handler

### WP2 — Account Switching & Session Isolation
- `src/sync.js`: ล้าง `keyErrors` ใน `stopAll()`
- `src/workout.js`: เพิ่ม `isAuthEpochCurrent(imgEpoch, imgUid)` guard ให้ `findExerciseImage()`

### WP3 — Offline & Reconnect Reliability
- `src/sync.js`: Event `online` ล้างเฉพาะ transient network errors โดยคง `permission-denied` ไว้
- **Known Architectural Limitation:** `firestoreRecordStore` ใช้ `runTransaction()` สำหรับ `create`, `createMany`, `mutateMany`, `upsert`, `update`, `delete` จึงต้องออนไลน์จึงเขียนผ่าน repository ได้ (คงเดิมเพื่อความปลอดภัยแบบ atomic)

### WP4 & WP5 — Accessibility & Responsive QA
- แก้ `nested-interactive` บนกราฟ SVG ครบทั้ง `chartPrimitives.js`, `overviewCharts.js`, `body.js`, `financeReports.js`, `financeDashboard.js`
- แก้ `aria-prohibited-attr` บน `.tm-drag-handle` (`food.js`, `navigationSettings.js`, `homeWidgetSettings.js`) และ `aria-allowed-role` ใน `donutChart.js`
- ปรับ contrast `.hx-task-row.is-done .hx-task-time` และ touch targets `>= 44px` สำหรับ `.ov-card-link`, `.fin-chart-seg .tm-seg-btn`, `.rep-chart-seg .tm-seg-btn` บนมือถือ
- Chromium 155 Emulation: `consoleErrors = 0`, `overflowX = false` และ `small targets = 0` บนทุกขนาดหน้าจอที่ตรวจ (`320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `844×390`, `1024×768`)

### ข้อจำกัดและ Follow-up ที่ยังค้าง
- ไม่มี `/app/track-me` ในสภาพแวดล้อมนี้ จึงอ้างอิง Git SHA ไม่ได้
- การตรวจ responsive เป็น Browser Responsive Emulation ยังไม่ได้ทดสอบอุปกรณ์จริงหรือ Screen Reader จริง
- `axe-core` เดิมที่ยังเหลือ: `#FFFFFF` บน `--color-brand-fill: #287DBF` (`4.39:1` — คง token เดิมตามข้อกำหนดชุดทดสอบ), `.text-rose-600`, `aria-allowed-role` บนปุ่ม subnav ของ workout, `label-content-name-mismatch`, `page-has-heading-one`
- `firestoreRules.test.js` และ `persistenceIntegration.test.js` ต้องรันบน CI หรือเครื่องที่มี Java 21

---

## ประวัติรุ่นก่อนหน้า (v8.4.1)

# Track Me v8.4.1 (UX, UI & Accessibility Polish)

- **รุ่นฐาน:** `v8.4.0`
- **สถานะ:** **ยังไม่ commit, push, merge หรือ deploy** (ไม่เปลี่ยน Schema, Data Model, Firestore Rules, Composite Indexes หรือ Production Data)

---

## V8.4.1 Summary

### WP1 — Navigation & Popup Lifecycle
- เพิ่ม LIFO `src/overlayStack.js` เชื่อมกับ Modal (`src/util.js`, `src/ui.js`), Bottom Sheet (`src/ui.js`), เมนู `+` (`#quick-sheet`), เมนูเพิ่มเติม (`#more-sheet`) และลิ้นชักแชท (`#ai-chat-drawer`) ให้ปุ่ม Back ปิด Popup บนสุดก่อนเปลี่ยนหน้า
- ปิด Overlay อัตโนมัติเมื่อนำทางใน `showTab()` และใช้ `replaceState` เมื่อนำทางออกจาก Sheet เพื่อกันประวัติค้างและ race condition

### WP2 — Calendar, Multi-day Reminders & Thai Copy
- เปลี่ยนจุดสถานะยังค้างในปฏิทินหน้าหลักจากเส้นประเป็นวงแหวนกลวงขอบทึบ (`○`) คู่จุดทึบ (`●`) พร้อมคำอธิบาย `○ ยังค้าง` / `● เสร็จแล้ว`
- ย้ายปุ่มลูกศรเลื่อนสัปดาห์ (`data-home-cal-shift`) ไปประกบซ้าย–ขวาของแถบวัน `.hx-cal-strip`
- ตัดข้อความ `(พบหลายวัน: ...)` ซ้ำใน `rule.summary` และเพิ่มปุ่มสร้างหลายรายการในคลิกเดียวใน `#rm-preview` (`recordRepository.mutateMany()` + `remindSubmitLock`)
- ปรับข้อความ UI `"วีค"` เป็น `"สัปดาห์"` ใน `src/reminders.js` และ `src/periodStats.js` (คง alias ในตัวแปลภาษา)

### WP3 — Responsive, Landscape & Touch Targets
- ชื่อเทมเพลตออกกำลังกาย (`data-tuse`) ตัดบรรทัดได้ครบไม่ถูกตัดด้วย `…` บนจอ 320px
- เพิ่ม `@media (orientation: landscape) and (max-height: 500px)` ปรับ header, demo/preview banner, bottom nav และ sheet panel ให้กระชับในแนวนอนมือถือ
- ขยาย touch target เป็นอย่างน้อย `44×44px` ในปุ่มซ่อนวอร์มอัพสั้น, `.ov-cat-reset-btn`, `.fin-drill-back-btn` และปุ่มสลับของ Health Snapshot บนมือถือ

### WP4 — Accessibility & Contrast
- ลบ `aria-pressed` ที่ไม่ถูกต้องออกจาก `role="tab"` ใน `src/dashboard.js` และ `src/reports.js`
- ปรับ `buildDonutRing()` (`src/donutChart.js`) เมื่อ `interactive: true` ไม่ให้ focusable element ซ้อนใน `role="img"` หรือ `aria-hidden="true"`
- แก้ Health Snapshot SVG (`src/healthSnapshot.js`, `src/healthSnapshot.test.js`): เปลี่ยน `<svg>` จาก `role="img"` เป็น `role="group"` เมื่อมี interactive hitboxes, ครอบเลเยอร์ตกแต่งด้วย `<g aria-hidden="true">`, ใส่ `aria-hidden="true"` ให้ `.hs-guide` และอัปเดต `src/healthSnapshot.test.js` ให้ตรวจพฤติกรรมที่ถูกต้อง
- ปรับ `.preview-badge` เป็น `var(--color-brand-fill-hover, #216CA6)` คู่ตัวอักษรขาว (`5.58:1`, ผ่าน WCAG 2.2 AA `>= 4.5:1`)

### ผลตรวจรับ Final Acceptance (Chromium 155 + `axe-core`)
- **Back Button & Overlay Lifecycle:** ผ่าน **7/7 กรณี** (เปิด `+` → Back, เปิด Add Task → Back, Popup ซ้อน → Back 2 ครั้ง, ปิดด้วย `×` → Back, เปลี่ยนหน้าขณะ Popup เปิด, Forward หลังปิดด้วย Back และ Forward หลังปิดด้วย `×` + Back) โดย `console error = 0`
- **Responsive & ภาพหน้าจอจริง:** `320×568`, `390×844`, `768×1024`, `844×390` (landscape) — `overflowX: false` ทุกขนาด; Health Snapshot SVG และ Donut Ring **0 violations** จาก `axe-core`

### ข้อจำกัดและ Follow-up ที่ยังค้าง
- `src/firestoreRules.test.js` และ `src/persistenceIntegration.test.js` ต้องรันบน CI หรือเครื่องที่มี Java 21 และยังไม่ได้ทดสอบด้วย screen reader จริง
- **ผล `axe-core` เดิมนอกขอบเขต V8.4.1 (Follow-up):**
  - กราฟอื่นที่ยังใช้ `role="img"` + `tabindex="0" role="button"` (`nested-interactive`): `src/overviewCharts.js`, `src/body.js`, `src/chartPrimitives.js`, `src/financeReports.js`, `src/financeDashboard.js`
  - Contrast: `#FFFFFF` บน `--color-brand-fill: #287DBF` (`4.39:1` — คง token เดิมไว้เพราะชุดทดสอบเดิมบังคับ), `.is-done .hx-task-time` (`3.92:1`), `.text-rose-600` (`4.27:1`)
  - อื่น ๆ: `.tm-drag-handle` ในหน้า Food (`aria-prohibited-attr`), `.tm-donut-legend-item` (`aria-allowed-role`), `label-content-name-mismatch` และ `page-has-heading-one`

---

## ประวัติรุ่นก่อนหน้า (v8.4.0)

## V8.4.0 Summary

### Features & UX/UI Improvements
- **Smart Reminder Parser (`src/reminderParser.js`, `src/remindLog.js`):** รองรับ `"ทุกวันที่ N"`, `"ทุกเดือนวันที่ N"`, `"ทุกเดือน N"` (กันพลาดหน่วยเงิน/เวลา), `"ทุกสิ้นเดือน"` / `"วันสุดท้ายของทุกเดือน"` (`dayOfMonth: 31`), `"วันที่ N"` แบบไม่ระบุเดือน (เลื่อนเป็นเดือนถัดไปเมื่อเลยแล้ว), แจ้งเตือนชัดเจน + ถามยืนยันเมื่อพบหลายวันต่อเดือนที่ยังไม่รองรับ (เช่น `"ทุกวันที่ 5 และ 20"`), และล้างคำค้างท้ายชื่อ (`"เวลา"`, `"วันที่"`)
- **Cross-Device UI Preferences Sync (`src/uiPreferencesSync.js`, `src/navigationSettings.js`, `src/homeWidgetSettings.js`, `src/settings.js`, `src/app.js`):** ซิงค์การตั้งค่าเมนู (`navigation`) และวิดเจ็ตหน้าแรก (`home_widgets`) ข้ามอุปกรณ์ผ่าน Firestore (`users/{uid}/settings/...`) แบบ local-first พร้อมคิวเขียน กัน echo และย้ายค่าที่เคยตั้งบนเครื่องขึ้นบัญชีให้อัตโนมัติครั้งเดียว; อัปเดตป้ายขอบเขตในตั้งค่าเป็น **`บัญชีนี้`** และย้ายปุ่มบันทึก/ยกเลิกของ `#st-nav-customize` ลงแถวเดียวกับปุ่มรีเซตเมนู
- **Home Weekly Calendar & Narrow-Screen QA (`src/home.js`, `src/home.css`, `src/reminders.js`, `src/style.css`, `src/settings.js`):** เปลี่ยนตัวบ่งชี้เป็นจุดวงกลมเส้นประ/ทึบ (คงพื้นหลังเขียวอ่อนเมื่อเสร็จครบทั้งวัน), ตัด legend เหลือ 4 หมวดหลัก, ลบคลาส `.hx-cal-legend-swatch` ที่ไม่ได้ใช้, และเก็บงาน QA จอ 320px (ชื่อแจ้งเตือนไม่ถูกบีบ, ป้าย `"ถึงเกณฑ์เตือน"`/`"ติดตามทั้งหมด"`, หัวการ์ดตกบรรทัด, ซ่อน `.hidden` จริง, ปุ่มโลโก้/กราฟ 44px, ช่อง PIN)

### Bug Fixes & Reliability Improvements
- **Food Calendar & Day Snapshot (`src/food.js`, `src/foodHistoryState.js`):** เพิ่ม `monthReqSeq` + auth-epoch guard กันคำขอเดือนเก่ามาทับ loading/error ของเดือนใหม่ และให้ `applyDaySnapshot()` แจ้ง Calendar listener เฉพาะเมื่อข้อมูลเปลี่ยนจริง
- **Planner & Workout Concurrency (`src/planner.js`):** เรียงคิวเขียน `savePlanner()` พร้อม rebase เมื่อ error, ใช้ functional updater (`p => ...`) ครบทั้ง 7 จุด (รวม modals) และเรียงคิวแยกตาม ID ของ workout status/date
- **Slip OCR & Reports Consistency (`src/slipOcr.js`, `src/reports.js`):** กรองบรรทัดวันครบกำหนด/วันหมดอายุใน date fallback และล็อกช่วงวันที่พร้อมกันคำขอซ้อนทั้ง `generate()` และ `csv()` ในหน้า Reports

### Testing & Known Limitations
- Unit & regression tests ที่ไม่ใช้ Firestore Emulator: **88 ไฟล์ / 713 เทสต์ ผ่านทั้งหมด** (`npm run lock:check`, `eslint src` และ `vite build` ผ่านเรียบร้อย)
- **ข้อจำกัดที่ยังค้าง:** ชุดทดสอบ `src/firestoreRules.test.js` และ `src/persistenceIntegration.test.js` ต้องรันบน CI หรือเครื่องที่มี Java 21 (สภาพแวดล้อมนี้รันไม่ได้) และยังไม่ได้ commit/push/merge/deploy
- รายการเดิมที่บันทึกเป็น `"ทุกวัน"` ในระบบแจ้งเตือนไม่ถูกแก้อัตโนมัติ และชื่อเทมเพลตออกกำลังกายยาว ๆ บนจอ 320px ยังถูกตัดด้วย `…` (ยังใช้งานได้)

---

## ประวัติรุ่นก่อนหน้า (v8.3.0)

## V8.3.0 Summary

### Features & UX/UI Improvements
- **WP1 — Food Monthly Calendar:** เพิ่มปุ่ม `ปฏิทิน` (`#f-open-cal`) และ Modal ปฏิทินอาหารรายเดือน ใช้ดีไซน์เดียวกับ Home/Exercise รองรับเปลี่ยนเดือน/ปี, ปีอธิกสุรทิน, ปุ่ม `วันนี้`, สถิติรายเดือน, ดูตัวอย่างอาหารในวันที่เลือก และกระโดดไปยังวันนั้นได้ทันที
- **WP5–WP7 — Settings & Navigation Polish:** เพิ่มป้ายขอบเขต **`บัญชีนี้`** / **`อุปกรณ์นี้`** ด้วย design tokens กลาง (`.tm-badge-neutral`, `.tm-badge-info`) ในหน้า Settings และปรับข้อความคำอธิบาย Bottom Nav ให้ตรงกับโครงสร้างปัจจุบัน (4 เมนู + ปุ่ม `+`) พร้อมคงพฤติกรรม `วันนี้` และ week navigation ที่สอดคล้องกันทั้ง Home, Food และ Exercise

### Bug Fixes & Reliability Improvements
- **WP2 — Food History Request Race:** เพิ่ม `createFoodHistoryController` (`src/foodHistoryState.js`) แยก in-flight request ตาม session/range, รวม coverage ranges, และกัน stale response หลัง `force` refresh หรือเปลี่ยนบัญชี
- **WP3 — Stale Food Items Guard:** เพิ่ม `createFoodDayGuard` ล้างรายการวันเก่าทันทีเมื่อเปลี่ยนวัน, ตรวจ `UID + Auth Epoch + reqSeq + activeDate` ก่อนนำ snapshot มาใช้, บล็อกการแก้ไข/ลบ/bulk action ระหว่างโหลดหรือ error และแยกสถานะ **กำลังโหลด / โหลดไม่สำเร็จ+ลองใหม่ / ว่าง** ชัดเจน
- **WP4 — Slip OCR Enhancement:** เพิ่ม EMVCo CRC-16 validation, ตรวจภาพมืด/สว่างเกิน/เบลอ/คอนทราสต์ต่ำ, กรองบรรทัดใบเสร็จที่ไม่ใช่ยอดสุทธิและบรรทัดต่อท้ายค่าธรรมเนียม, บังคับ `needsReview` เมื่อ QR ขัดแย้งกับ OCR หรือคุณภาพภาพต่ำ และแสดงป้ายเตือนชัดเจนใน Modal ยืนยันสลิป
- **WP9 & WP11 — Offline/Sync & Error States:** เพิ่ม `onError` ใน `watch()`/`watchFoodRecords()` และล้าง transient network error อัตโนมัติเมื่อกลับมาออนไลน์ โดยคง auth/permission error ไว้

### Testing (ผลจริงในเครื่องนี้)
- Targeted unit & regression tests **13 ไฟล์ / 106 เทสต์ ผ่านทั้งหมด** (รวม WP1–WP3 `src/foodHistoryState.test.js` 9/9, WP4 synthetic OCR E2E corpus `src/slipOcr.test.js` 13/13 — ความแม่นยำ field-level **24/24 (100%)**, false-acceptance **0%**)
- Lockfile check (`npm run lock:check`): ผ่าน (`1236 entries`)
- Privacy check: ไม่มี `IMG_1863_0cf8e204.png` ใน `public/` หรือ `dist/`
- **ข้อจำกัดการทดสอบ:** Firestore Emulator tests (`src/firestoreRules.test.js`, `src/persistenceIntegration.test.js`) ยังไม่ได้รันในรอบนี้เนื่องจากเครื่องนี้ไม่มี Java 21

### Known Limitations
- การทดสอบ Slip OCR วัดจากชุดทดสอบ synthetic/redacted text และ synthetic pixel buffers (ไม่ได้ทดสอบกับภาพถ่ายสลิปจริงผ่าน Tesseract WASM ใน headless browser)
- ข้อมูลอาหารบน Production Firestore และข้อมูลตัวอย่างเดิมใน `src/slipOcr.test.js:42,57,73,74,87` ยังคงเป็นรายการติดตามจาก V8.2.1
- ยังไม่มีการ commit, push, merge หรือ deploy จากสภาพแวดล้อมนี้

---

## ประวัติรุ่นก่อนหน้า (v8.2.1 Emergency Hotfix)

## V8.2.1 — Emergency Hotfix Notes

- **WP1 — Privacy (P0):** ลบภาพสลิปส่วนตัว `public/assets/aistudio/IMG_1863_0cf8e204.png` ออกจาก Public Assets และเปลี่ยนเลขอ้างอิง/ชื่อ/เลขบัญชีจริงในชุดทดสอบ OCR (`src/slipOcr.test.js`) ที่เพิ่มในรอบก่อนเป็นค่าสังเคราะห์; ตรวจสอบภาพอื่นใน `public/assets/aistudio/` แล้วไม่พบภาพสลิปหรือข้อมูลส่วนตัวอื่น
- **WP2 — Onboarding Profile Write Integrity (High):** `src/onboarding.js` รอ `await recordRepository.upsert()` สำเร็จก่อนแก้ไข `state.profile`, เรียก `refreshProfile()` หรือเดินหน้า/บันทึกความคืบหน้า Step 3; เมื่อเขียนล้มเหลวจะ rollback `state.profile` คงอยู่ Step 2 ให้ Retry ได้ทันทีโดยไม่ต้องรีโหลด พร้อมป้องกันการกดซ้ำระหว่างบันทึก
- **WP3 — Shared Legacy Payee Resolver (Medium):** เพิ่ม `resolveExpenseDetail()` ใน `src/expenseLogic.js` ลำดับ **`merchant → payee → title → note → category`** และใช้งานร่วมกันใน `src/reports.js`, `src/financeAnalytics.js` (สำหรับ `src/financeDashboard.js`) และ `src/expense.js` โดยคง HTML escaping และไม่แก้ไขข้อมูลต้นฉบับ
- **WP4 — Expense CSV Export Consistency (Medium):** `src/expense.js` (`exportMonthCsv`) ใช้ `buildExpenseMonthCsvRows()` ร่วมกับ Shared Resolver แทนการใช้ `merchant` อย่างเดียว พร้อมคง RFC-4180 quoting และ formula-injection protection ผ่าน `toCsv()`
- **WP5 — Runtime Telemetry Auth Epoch Binding (Medium):** ผูก session ของ `runtimeErrorMonitor` กับ `UID + Auth Epoch` และส่ง `getAuthEpoch()` จาก `src/auth.js` ทุกจุดเปลี่ยนสถานะ auth/unlock; เมื่อ Epoch เปลี่ยน (รวม Same-UID) จะล้าง queue/recent/seen และกัน queue เก่า flush หรือ requeue ข้ามเซสชัน
- **WP6 — Home Calendar Label Consistency (Low):** ปุ่มกระโดดวันที่ในหน้าต่างปฏิทินภาพรวม (`src/home.js`) แสดง **`ดูวันนี้`** เมื่อเลือกวันนี้ และ **`ดูวันที่นี้`** เมื่อเลือกวันที่อื่น (อดีต/อนาคต)
- **WP7 — Food Data Critical Check:** ปรับ `getFoodRecordsInRange()` (`src/foodService.js`) ให้ decode ทีละรายการไม่ให้เอกสารเสีย 1 รายการทำให้ทั้งช่วงโหลดไม่ได้ และ alias `food_decode` / `food_history` ไปยัง `sync` ใน `runtimeErrorMonitor.js` (ข้อจำกัด: ไม่สามารถเข้าถึงหรือตรวจสอบข้อมูล Production Firestore จริงจากสภาพแวดล้อมนี้ได้)
- **WP8 — Version Sync:** อัปเดตเวอร์ชันเป็น **`8.2.1`** ใน `package.json`, `package-lock.json`, `src/version.js`, `vite.config.js`, `src/uiOverhaul.test.js` และเอกสารที่เกี่ยวข้อง

---

## ประวัติรุ่นก่อนหน้า (v8.2.0 Beta)

0. **v8.2.0 Refinement — ปฏิทินภาพรวม, Bottom Nav ชิดขอบ, รวมศูนย์ตั้งค่าแจ้งเตือน, Slip OCR สลิปดิจิทัล & เสถียรภาพ Dev PWA**
   - **หน้าแรก & ปฏิทินภาพรวม:** แสดงจุดเตือน/ป้ายแจ้งเตือนบนปฏิทินรายวัน พร้อมปุ่ม **`ปฏิทิน`** (`#home-day-cal-btn`) เปิดหน้าต่าง **ปฏิทินภาพรวมรายเดือน** (`#home-mcal-grid`) ดูแจ้งเตือน งาน กิจวัตร และแผนออกกำลังกายทั้งเดือน
   - **แถบเลื่อนสัปดาห์เดียวกันทั้งแอป:** ใช้ `weekNavBarHtml` พร้อมปุ่ม `วันนี้` แบบเดียวกันบนหน้า **อาหาร** (`#f-week-nav-slot`) และ **ออกกำลังกาย** (คู่กับปุ่ม **`ปฏิทิน`** `#w-open-cal`)
   - **แถบนำทางล่างมือถือแบบชิดขอบ (docked flush):** ใช้เมนูจริง 4 ช่องคู่กับปุ่ม `+` ตรงกลาง (`หน้าหลัก`, `อาหาร`, `+`, `การเงิน`, `ออกกำลัง`) แทนปุ่ม `เพิ่มเติม`
   - **รวมศูนย์เครื่องมือแจ้งเตือนไว้ในตั้งค่า:** ย้ายปุ่มล้างแจ้งเตือนบนเครื่องนี้ (`#st-clear-device-notifs`), ปิดแจ้งเตือนค้างรอบนี้ทั้งหมด (`#st-ack-all-due`) และถอด/ล้างอุปกรณ์ Web Push (`#st-clear-push-*`) ไปไว้ที่ **ตั้งค่า → การแจ้งเตือน (`#st-push-card`)** เพียงจุดเดียว
   - **Slip OCR สลิปดิจิทัลทรงสูง:** ไม่บีบความกว้างของสลิปทรงยาว (`maxWidth: 1400`, `maxHeight: 3200`, `minWidth: 1050`), ล้างลายน้ำพื้นอ่อนโดยไม่ใส่ unsharp-mask บนฟอนต์ดิจิทัล, รองรับ `เลขอ้างอิง:` ข้ามบรรทัดที่มีลายน้ำแทรก, คงวงเล็บปิดของชื่อร้านค้า (เช่น `LINE MAN (QR by ttb)`), ดึงธนาคารผู้รับจากชื่อร้าน, แก้ `0OXX` → `0XX`, และกรองข้อความขยะจากกรอบ QR ออกจากบันทึกช่วยจำ (`note`)
   - **เสถียรภาพโหมด dev:** ปิด `VitePWA` `devOptions` เป็นค่าเริ่มต้น (`VITE_PWA_DEV === 'true'`), ล้าง `dev-sw.js`/แคชเก่าอัตโนมัติในโหมด dev (`registerSW()` เฉพาะโปรดักชัน), และเพิ่ม retry 1 ครั้งเมื่อเจอข้อผิดพลาด dynamic import fetch ชั่วคราวใน `makeLazyFeature()`

1. **WP7–WP12 (v8.1.0 Refinement) — ฟอร์มอ่านง่าย, ตั้งค่ากระชับ, แจ้งเตือนชัด & Slip OCR แม่นยำขึ้น**
   - **Typography Scale กลาง:** ปรับขนาดข้อความใน Input/Select/Dropdown (`--text-control` `13px` / มือถือ `14px`) พร้อมคง touch target มือถือ `44px` และ pinch-zoom
   - **ตั้งค่าแบบ Accordion + Unified Drag & Drop:** พับหมวดตั้งค่าเริ่มต้นพร้อมสรุปย่อในหัวข้อ, กางอัตโนมัติเมื่อเปิดแบบระบุจุด (`trackme:focus`), รวมช่องซ่อนโมดูลจุดเดียวพร้อมแถบตัวอย่าง Bottom Nav สดและ Save/Discard, และระบบลากจัดลำดับกลางรองรับเมาส์/สัมผัส (`src/dragReorder.js`)
   - **หน้าแจ้งเตือน & การนำทางที่สะอาดขึ้น:** ถอดปุ่มตั้งค่าซ้ำซ้อนบนหน้าแจ้งเตือน, ซ่อน `#subnav` บนหน้าแจ้งเตือน/ตั้งค่า, และปรับเมนู `+` ให้แสดงเฉพาะหมวดสร้างรายการที่ไม่ซ้ำ Bottom Nav
   - **Slip OCR & Review UI:** ตัดขอบสกรีนช็อต/กลับสีโหมดมืด/ลดลายน้ำ/ปรับเอียง, รองรับอ่าน EMVCo QR ตรวจสอบยอดร่วม (เฉพาะเครื่อง), แยกค่าธรรมเนียมและเลขอ้างอิงออกจากยอดโอน, ดึงชื่อธนาคาร/ผู้โอน/ผู้รับ และแสดงป้ายตรวจสอบใน Modal ยืนยันรายจ่าย

1. **Batch 1 — ความน่าเชื่อถือ การแก้ไขข้อมูล & UX มือถือ**
   - คง pinch-zoom และใช้ฟอนต์ช่องกรอก `16px` บนมือถือ/coarse-pointer เพื่อลดการซูมอัตโนมัติ
   - แก้ไขบันทึกน้ำหนัก/สัดส่วนย้อนหลังด้วย ID เดิม (ไม่ทับ `createdAt` หรือข้อมูลนอน/ก้าว)
   - แก้ไขรอบเดือนย้อนหลังพร้อมตรวจวันที่ทับซ้อนและวันเริ่มซ้ำ
   - แสดงประวัติอาการและผิวทันทีเมื่อเข้าหน้า รวมถึงข้อมูล legacy ที่ไม่ได้ใช้ ID เป็นวันที่

2. **Batch 2 — หน้า Home, การนำทาง & การปรับแต่งเมนู**
   - แถบปฏิทินรายวันหน้า Home แยกงานค้างกับงานที่เสร็จแล้ว (และป้าย `ทั้งวัน`), ถอดปุ่ม Push ท้ายหน้า Home และซ่อนป้าย Synced ในสถานะปกติ
   - ปรับแต่งแท็บนำทางล่าง, คงลำดับเมนูเพิ่มเติมแบบตายตัว, ซ่อน/แสดงโมดูลที่ไม่จำเป็นโดยไม่ลบข้อมูล
   - นำ Pet Daily Care checklist UI ออกจากหน้าสัตว์เลี้ยง (คง helper และข้อมูลเดิมไว้)
   - เพิ่มสวิตช์ซ่อน/แสดงทางเข้าแชท AI โดยไม่ลบความสามารถแชท

3. **Batch 3 — ระบบปุ่มมาตรฐาน & ประสบการณ์อาหาร**
   - ชุดสีปุ่มมาตรฐานทั่วแอป: Primary A3 (`#287DBF`), Secondary, Outline และ Soft Red Destructive D1 (`#FCEBEC` / `#A9434B` / `#E9B8BC`)
   - ปฏิทินประวัติอาหารรายสัปดาห์, จัดอันดับเมนูใช้บ่อยตามจำนวนครั้งและเวลาล่าสุด (แยกตาม `foodId`), ตรวจจับเมนูซ้ำ 3 ตัวเลือกไม่รวมอัตโนมัติ
   - รองรับ **น้ำตาล/โซเดียม** ในการเพิ่มอาหารหลายรายการพร้อมกัน, ลบประวัติอาหารหลายรายการพร้อมกัน (มี confirm และล็อกกันกดซ้ำ) และประสาน OCR/Barcode แบบไม่ล้างร่างเดิม

4. **Batch 4 — ออกกำลังกาย (Workout Experience)**
   - เพิ่มประเภท `cardio` (คง `walk` และแสดงข้อมูลเก่าที่ไม่มีประเภทว่า `ยังไม่ระบุประเภท`) พร้อมตัวกรอง
   - ข้อมูล recovery/soreness แบบ optional และความสัมพันธ์เชิงสังเกตแบบไม่วินิจฉัยโรค (backward compatible)
   - ซ่อน/แสดงปุ่มวอร์มสั้น/คูลดาวน์สั้นโดยไม่ลบข้อมูล, แก้ไข inline ระหว่างฝึกและในประวัติ, แกลเลอรีหลายรูปต่อท่า (กันลบรูปสุดท้าย), สรุปรายสัปดาห์, ส่งออก CSV คอลัมน์ `27..31` และแก้ไข RPE/RIR แบบ in-place

5. **Batch 5 — การเงิน, สัตว์เลี้ยง, รอบเดือน, ร่างกาย & สต๊อก**
   - ปรับปรุง Slip OCR (วันที่ไทย พ.ศ./ISO/จุด, ข้ามบรรทัดค่าธรรมเนียม/เลขอ้างอิง/เลขภาษี, flag ยอดคลุมเครือ, `expenseSubmitLock`) และการจัดหมวดหมู่ไทย/อังกฤษ
   - แยกการ์ดและกราฟประวัติน้ำหนักสัตว์เลี้ยง (รองรับย้อนหลัง ไม่สร้างประวัติเทียม)
   - คาดการณ์วันจบประจำเดือนยืดหยุ่น (ปุ่มลัด `5/7/10` วัน), แสดงส่วนต่าง (delta) เทียบค่าจริงก่อนหน้าในหน้า **ร่างกาย**, และปรับจำนวนสต๊อกโดยตรง (รองรับค่า `0`)

6. **Batch 6 — ความน่าเชื่อถือของการแจ้งเตือน & การเชื่อมรวมระบบ**
   - แยกการแจ้งเตือน **3 ชั้น** ชัดเจน พร้อม nested `preferences` ใน `users/{uid}/settings/push`
   - ตัวประเมิน foreground (`evaluateDueReminders`, `checkAndDispatchForegroundReminders`), UID-scoped dedupe ledger (`trackme_notif_ledger_v1:${uid}`), ยุบรายการเลยกำหนดเป็นสรุปเดียว, ป้องกัน auto-prompt สิทธิ์, รีเฟรชสิทธิ์ตอน `visibilitychange`/`focus`, กล่องวินิจฉัย `#st-notif-diag` และปรับ `period.js` ให้เคารพการตั้งค่าแจ้งเตือน
   - แก้ weekday off-by-1 ในหน้า Home (จันทร์=`0`..อาทิตย์=`6`) และแก้สถานะ `sync.js` ให้แสดง **`กำลังเชื่อมต่อ...`** ก่อนยืนยันจากเซิร์ฟเวอร์ครั้งแรก

---

## ความเข้ากันได้, Breaking Changes & Migration

- **Breaking Changes:** ไม่มี (รักษาความเข้ากันได้ย้อนหลังกับข้อมูลเดิมและ schema เดิมทั้งหมด)
- **Firestore Rules / Indexes / Production Data:** **ไม่มีการเปลี่ยนแปลง** — ผู้ใช้ Production ไม่ต้อง Publish Rules ซ้ำ
- **Data Migration:** **ไม่ต้องดำเนินการ**
- **Dependencies:** ไม่ได้เปลี่ยน dependency versions (`tesseract.js` ยังคงเป็น `^7.0.0`)

---

## ข้อจำกัดที่ทราบ (Known Limitations)

1. **Web Push ขณะปิดเบราว์เซอร์:** บน GitHub Pages รองรับเฉพาะ **Scheduled Daily Push วันละ 1 รอบเวลา `12:15 น. (ICT)`** ผ่าน GitHub Actions เมื่อตั้งค่า secrets ครบเท่านั้น **ไม่รองรับ real-time custom-time background push ขณะปิดเบราว์เซอร์**
2. **คอนทราสต์ปุ่ม Primary A3:** สี `#287DBF` กับตัวอักษรขาวมีอัตราส่วนคอนทราสต์ **`4.40:1`** (รายงานตามจริง; ส่วน hover/active/secondary/outline/D1 ผ่าน `>= 4.5:1`)
3. **AI API Keys:** คีย์ของ Gemini/Groq/OpenRouter และ USDA ถูกเก็บใน `localStorage` ของแต่ละอุปกรณ์และเรียกจากฝั่งเบราว์เซอร์โดยตรง ไม่มี backend proxy
4. **การยืนยันบนอุปกรณ์และสภาพแวดล้อมจริง:** ในเครื่องพัฒนานี้ไม่มี Java 21 และ Playwright/Chromium จึงยังต้องอาศัย CI (GitHub Actions) สำหรับ Firestore Rules/Persistence Emulator และ Manual UAT บนเบราว์เซอร์/อุปกรณ์จริงก่อนขึ้น Production release

---

## รายการตรวจรับสำหรับ Beta UAT (ก่อนปล่อย Stable)

- [ ] ตรวจผล CI บน PR #41 (`lint`, `coverage`, `test:rules`, `test:persistence`, `build`)
- [ ] ทดสอบบนเบราว์เซอร์จริง (iOS Safari / Android Chrome / Desktop):
  - [ ] การพิมพ์ในช่องกรอกมือถือ (ไม่ซูมอัตโนมัติ, ยัง pinch-zoom ได้)
  - [ ] การปรับแท็บนำทางล่าง, ซ่อน/แสดงโมดูล, ลำดับเมนูเพิ่มเติม
  - [ ] หน้า Home ปฏิทินรายวัน, วันจันทร์–อาทิตย์, ป้าย `ทั้งวัน` และสถานะซิงค์
  - [ ] Food: ปฏิทินรายสัปดาห์, ตรวจซ้ำ, multi-add น้ำตาล/โซเดียม, ลบหลายรายการ, OCR/Barcode
  - [ ] Workout: `cardio`, recovery/soreness, แก้ไข inline, แกลเลอรีหลายรูป, CSV `27..31`
  - [ ] Finance/Pet/Period/Body/Inventory: สแกนสลิป, ประวัติน้ำหนักสัตว์เลี้ยง, แก้ไขรอบเดือนและร่างกายย้อนหลัง, ปรับจำนวนสต๊อก `0`
  - [ ] Notifications: Permission states (`default`/`granted`/`denied`), ไม่เด้งขอสิทธิ์อัตโนมัติ, การแจ้งเตือนในแท็บ, ไม่แจ้งซ้ำ และปุ่มทดสอบ

---

## ช่องทางส่ง Feedback

ผู้ทดลองใช้งานสามารถบันทึกข้อเสนอแนะหรือแจ้งปัญหาได้จากในแอปที่ **ตั้งค่า → ส่ง Feedback แอป** (ข้อมูลบันทึกใต้ `users/{uid}/settings/feedback_*`) หรือรายงานผ่านช่องทาง issue/PR ของ repository
