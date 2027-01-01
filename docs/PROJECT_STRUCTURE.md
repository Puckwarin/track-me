# โครงสร้างโปรเจกต์

## โครงสร้างระดับบน

```text
.
├── .github/workflows/       # CI/Pages และงานส่ง Push ตามเวลา
├── docs/                    # คู่มือผู้ใช้, Release Notes, สถาปัตยกรรม, schema, setup และ changelog
├── public/                  # ไอคอนและ Service Worker สำหรับ Push/Share Target
├── scripts/                 # โค้ดงาน server-side ที่รันจาก GitHub Actions
├── src/                     # แอป Vanilla JavaScript และ tests
├── index.html               # login, app shell, tabs และ onboarding root
├── vite.config.js           # Vite, Tailwind, PWA manifest และ Workbox
├── firebase.json            # Rules path และ Firestore Emulator port
├── firestore.rules          # Production rules ใน repository (ต้อง deploy แยก)
├── firestore.rules.migration # Archived test fixture; denies legacy top-level client access
├── package.json             # scripts และ dependencies ของเว็บแอป
└── package-lock.json        # lockfile ที่ CI ใช้กับ npm ci
```

## โมดูลสำคัญใน `src/`

| ไฟล์/กลุ่ม | ความรับผิดชอบ |
|---|---|
| `app.js` | entry point, tab navigation, lazy loading หน้า/ฟีเจอร์เมื่อคลิก (retry 1 ครั้งเมื่อเจอ dynamic import fetch error ชั่วคราว), ล้าง `dev-sw.js` เก่าในโหมด dev (`registerSW()` เฉพาะโปรดักชัน) และ orchestration (รวมตัวฟัง Firestore หลักและ Share Target routing) |
| `auth.js`, `firebase.js`, `preview.js` | Google Authentication, PIN lock, Firebase helpers และโหมดดูตัวอย่างโดยไม่เข้าสู่ระบบ (`PREVIEW_UID = 'preview-guest'`, `guardPreviewWrite()`) |
| `state.js`, `sync.js` | in-memory app state, event bus, Firestore listeners, สถานะ offline/sync และ unit tests ใน `sync.test.js` |
| `schema.js` | sanitizers, collection labels และ document ID สำหรับ backup/restore |
| `util.js`, `overlayStack.js`, `style.css`, `home.css`, `design-tokens.css`, `ui.js`, `inputToolbar.js`, `icons.js`, `version.js`, `foodHistoryState.js` | utilities (รวม `trapFocus`), LIFO overlay stack สำหรับปิด Popup/Sheet/Drawer ด้วยปุ่ม Back (`overlayStack.js`), local calendar date helpers (`localDateStr`, `localMonthStr`, `addDays`), shared styles (รวม Bottom Nav แบบชิดขอบล่างและ compact landscape rules), Home daily calendar styles, Pastel Blue-Primary & global button/badge tokens (Primary A3 `#287DBF`, Secondary, Outline, Soft Red D1, `.tm-badge-neutral`), shared UI components/ticker/week nav (`weekNavBarHtml`)/floating tooltips, แถบเครื่องมือช่วยพิมพ์เหนือคีย์บอร์ด (`#tm-input-toolbar` + `visualViewport` anti-jump), Phosphor Regular inline SVGs ทั้งแอป, เลขเวอร์ชันเว็บแอป (`8.4.1`) และตัวควบคุม race/stale/ปฏิทินของหน้าอาหาร (`foodHistoryState.js`) |
| `navigation.js`, `navigationSettings.js`, `homeWidgetSettings.js`, `uiPreferencesSync.js`, `dragReorder.js` | จัดการแท็บนำทางล่างที่ปรับแต่งได้ (4 เมนู + ปุ่ม `+`), ลำดับเมนู "เพิ่มเติม" แบบตายตัว, ซ่อน/แสดงโมดูลและทางเข้าแชท AI, ปุ่มลัดหน้า Home, การตั้งค่าแสดง/เรียงลำดับวิดเจ็ต, ซิงค์ `navigation`/`home_widgets` ข้ามอุปกรณ์ผ่าน Firestore (`uiPreferencesSync.js`) และตัวช่วยลากจัดลำดับด้วยเมาส์/สัมผัส |
| `food.js`, `food*.js`, `foodsearch.js`, `barcodeScanner.js`, `nutrition.js` | บันทึก/ค้นหาอาหาร (แถบเลื่อนปฏิทินรายสัปดาห์พร้อมปุ่ม `วันนี้`, เมนูใช้บ่อยตาม count+recency แยกตาม `foodId`, ตรวจซ้ำไม่รวมอัตโนมัติ, multi-add น้ำตาล/โซเดียม, ลบหลายรายการพร้อมล็อกกันกดซ้ำ), อ่านบาร์โค้ด (`barcodeScanner.js` พร้อมแคช), สแกนฉลาก OCR ในเครื่อง/AI แบบไม่ล้างร่างเดิม, โภชนาการ และ `runImageBatch` |
| `period.js`, `periodStats.js`, `body.js`, `bodyStats.js`, `zeppParser.js`, `symptoms.js`, `profile.js`, `lab.js`, `labTemplates.js` | สุขภาพ, คำนวณสถิติรอบเดือน (วันจบยืดหยุ่น/ตรวจทับซ้อน) และสัดส่วนแบบ pure (delta เทียบค่าจริงก่อนหน้า, แก้ไขย้อนหลัง), การนอน/ก้าวเดิน (กรอกเอง / นำเข้า Zepp CSV), อาการและผิว (แสดงประวัติรวมข้อมูล legacy), เป้าหมายและผลตรวจ |
| `expense.js`, `expenseLogic.js`, `statementParser.js`, `slipOcr.js` | รายรับ-รายจ่าย, งบ/รายการประจำ, วิเคราะห์จ่ายซ้ำรายเดือน, กฎหมวดหมู่ไทย/อังกฤษ, Statement และ OCR สลิป (รักษาความกว้างสลิปทรงสูง, ตัดขอบ, โหมดมืด, ล้างลายน้ำพื้นอ่อน, QR EMVCo, `เลขอ้างอิง:` ข้ามบรรทัด, คงวงเล็บปิดชื่อร้านค้า, กรองขยะ QR จาก `note`, flag ยอดคลุมเครือ, `expenseSubmitLock`) |
| `care.js`, `inventory.js`, `reminders.js`, `remindLog.js`, `planner.js`, `push.js` | สัตว์เลี้ยง (กราฟน้ำหนักแยกส่วน รองรับย้อนหลัง, อาการน้องหมา, เทมเพลตอาหารเดิม & สแกนซอง; ถอด Daily Care checklist UI ออกแล้ว), สต๊อก (ปรับจำนวนตรงรองรับ `0` และซ่อน/แสดงโมดูล), Weekly Planner, การแจ้งเตือนภาษาธรรมชาติ และระบบแจ้งเตือน 3 ชั้น (`push.js`: preferences, foreground evaluator, UID dedupe ledger, digest และกล่องวินิจฉัย) |
| `workout.js`, `workoutActive.js`, `workoutParser.js`, `workoutPresets.js`, `workoutConstants.js`, `exerciseMedia.js` | แผน/บันทึก workout (เพิ่ม `cardio`, แถบเลื่อนสัปดาห์พร้อมปุ่ม `วันนี้` และ `ปฏิทิน`, recovery/soreness แบบ backward compatible, สรุปรายสัปดาห์, แก้ไข inline, CSV `0..31`), เทมเพลตสำเร็จรูป, ซ่อน/แสดงวอร์ม/คูลดาวน์สั้น, แกลเลอรีหลายรูปต่อท่า (`exerciseMedia.js`) และโหมดจับเวลาพัก |
| `dashboard.js`, `overviewLogic.js`, `overviewCharts.js`, `reports.js`, `weekly.js`, `summary.js`, `home.js` | หน้า **`ประวัติ & รายงาน`** (`overview` รวมฮับเทียบ 6 หมวดหมู่, รายงาน PDF/CSV), การคำนวณสรุป และหน้า Home (แถบปฏิทินรายวันพร้อมจุดเตือนและปุ่ม **`ปฏิทิน`** รายเดือน แยกงานค้าง/เสร็จ, weekday จันทร์=`0`..อาทิตย์=`6`, ป้าย `ทั้งวัน` และ Weekly Planner) |
| `settings.js`, `backup.js`, `migrate.js`, `onboarding.js` | ตั้งค่าแบบ Accordion, คีย์ AI, ศูนย์กลางตั้งค่า/ล้างแจ้งเตือน/จัดการอุปกรณ์ Web Push/วินิจฉัย (`#st-push-card`, `#st-clear-device-notifs`, `#st-ack-all-due`, `#st-clear-push-*`, `#st-notif-diag`), ทางลัดโน้ต/Feedback (`#st-open-feedback`), backup/restore, legacy migration planning helper และ first-run UX |
| `services/aiService.js` | AI provider transport/model selection/retry/cooldown (แยกตามรายโมเดลและ provider)/fallback |
| `services/chatRoles.js` | นิยามโหมดแพตเทิร์น (`LOCAL_ROLE`) + 5 บทบาท AI และการจับคู่ model preset แบบ lightweight สำหรับ UI |
| `services/localAssistant.js`, `services/aiAssistant.js`, `chatWidget.js` | ตัวประมวลผลคำสั่งแพตเทิร์น 0 โทเค็นในเครื่อง, AI Read/Write tools (พร้อม `shouldAttachToolsForTurn`), system prompt, Markdown renderer, หน้าต่างแชทและหน้าต่างโน้ต/Feedback (lazy load เมื่อคลิก Header AI Chat หรือทางลัดในตั้งค่า) |
| `runtimeErrorMonitor.js` | error report ที่จำกัด metadata และปริมาณ |
| `*.test.js` | Vitest tests วางข้างโมดูลที่ทดสอบ (รวม `preview.test.js`, `icons.test.js`, `slipOcr.test.js`, `pwaInstall.test.js` และ `v11Batch1.test.js`–`v11Batch6.test.js`) |

`public/` มี `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` และ `push-sw.js`; `scripts/daily-push.mjs` ใช้ Firebase Admin SDK และ `web-push` จาก dependencies ที่แยกใน `scripts/package.json` และ `scripts/check-lockfile.mjs` ใช้ตรวจสอบความครบถ้วนของ `package-lock.json` (`npm run lock:check`)

## แนวทางตั้งชื่อและเพิ่มโมดูล

- ใช้ JavaScript ES modules และชื่อไฟล์ `lowerCamelCase.js`; tests ใช้ `<module>.test.js`
- Collection Firestore ใช้ `snake_case`; ฟิลด์และตัวแปร JavaScript ใช้ `camelCase`
- UI module ควรรับ root element ผ่าน `mount...()` และเก็บการ render/event ของฟีเจอร์ไว้ในขอบเขตนั้น
- ใช้ `userCol()`/`userDoc()` จาก `firebase.js` เพื่อสร้าง path ใต้ UID ที่ล็อกอิน; อย่าสร้าง path ที่ข้าม ownership boundary
- ใช้ sanitizer/schema และ tests เมื่อเพิ่มหรือเปลี่ยนข้อมูลที่ backup, restore หรือ migration รับเข้า
- กฎโดเมนที่เป็น pure logic ให้แยกเป็นฟังก์ชัน export ที่ไม่ต้องอ่าน DOM เพื่อให้เขียน Vitest tests แบบ deterministic ได้
- งานข้ามฟีเจอร์หรือ infrastructure ควรอยู่ใน `src/services/` เมื่อเป็น service จริง; อย่าสร้าง wrapper ซ้ำให้ฟังก์ชันที่มีเจ้าของชัดเจนอยู่แล้ว
- อัปเดต Firestore Rules, backup/restore, tests และเอกสารที่เกี่ยวข้องพร้อมกันเมื่อเปลี่ยน schema; Rules deployment ต้องแยกอนุมัติจากเว็บ deployment

แอปนี้ไม่ใช้ React, JSX, React hooks หรือ React Testing Library; ให้ทำตามรูปแบบ Vanilla JavaScript ที่มีอยู่จริง
