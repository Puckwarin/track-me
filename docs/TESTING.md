# Testing, CI & Runtime Error Reports

## Local requirements

- Node.js 24.12 or newer
- Java 21 or newer for the Firestore Emulator

Install dependencies with `npm ci`, then run:

| Command | Purpose |
|---|---|
| `npm run lock:check` | Checks `package.json` vs `package-lock.json` sync and optional platform packages |
| `npm run lint` | ESLint checks for application source |
| `npm test` | Vitest unit & custom FakeElement UI-handler tests (not Live Browser QA); Emulator suites are skipped unless the Emulator is running |
| `npm run test:coverage` | Unit tests plus text, HTML, and LCOV coverage reports in `coverage/` |
| `npm run test:rules` | Starts the Firestore Emulator and runs Rules integration tests (`src/firestoreRules.test.js`, 7 cases) |
| `npm run test:persistence` | Starts the Firestore Emulator and runs Phase 1 & Phase 2 persistence integration tests (`src/persistenceIntegration.test.js`, 6 cases) |
| `npm run test:emulator` | Starts the Firestore Emulator and runs both `src/firestoreRules.test.js` and `src/persistenceIntegration.test.js` |
| `npm run build` | Builds the production site |

## โหมด Demo Preview

รัน `npm run dev` แล้วเลือก **ดูตัวอย่างโดยไม่เข้าสู่ระบบ** ที่หน้า Login ได้ในโหมด Development เท่านั้น โหมดนี้แสดงข้อมูลสมมติในหน่วยความจำ ไม่เชื่อม Firestore และปิดการบันทึก/แก้ไขข้อมูล; กด **ออกจากตัวอย่าง** เพื่อกลับหน้า Login

Coverage thresholds are 10% statements, 8% branches, 7% functions, and 12% lines. They are regression floors, not a claim that the UI is comprehensively covered. Deterministic logic tests cover local date helpers (`localDateStr`, `localMonthStr`, `addDays` in `src/util.test.js`), parsers (food, workout, reminder, statement, slip OCR, Zepp CSV, multi-week Hiwpinto sync in `src/hiwpinto.test.js`), schema sanitizers & Phase 2 18-collection real-writer round-trip parity / `period_records` input validation / static <=30 top-level key-count audit (`src/schema.test.js`, `src/phase2Validation.test.js`), interactive write reliability, submit locks, rollback & Auth Epoch guards across 11 modules (including Body delete flows) + Period (`src/phase2WriteReliability.test.js`, `src/period.test.js`), backup/restore planning & batched commits (`src/backup.test.js`), Phase 1 batch locking/chunking/deterministic IDs & legacy migration planning helper (`src/batch.test.js`, `src/migrate.test.js`; pure planning only, legacy client reads are denied by migration Rules), account/storage isolation (`src/accountIsolation.test.js`, `src/storageInventory.test.js`), UI-handler integration through custom `FakeElement` harnesses (`src/phase1UiIntegration.test.js`, `src/phase2WriteReliability.test.js`, not a real browser), Firestore snapshot listener lifecycle & offline/pending sync indicators (`src/sync.test.js`), expense rules/budgets/recurrence, monthly overview dashboard aggregation & `localStorage` caching (`src/overviewLogic.test.js`), TDEE calculations, cycle statistics, food validation, nutrition/USDA/OFF/exercise image persistent caches (`src/nutrition.test.js`, `src/foodsearch.test.js`, `src/exerciseMedia.test.js`), local OCR sufficiency threshold, AI per-model & provider fallback/cooldown/model routing, 0-token local assistant & fuzzy food matching (`src/services/localAssistant.test.js`), AI assistant roles/tools/notes/feedback/markdown sanitization/write rollback, runtime monitoring, and onboarding state. Tests do not call paid or live external APIs. On a machine without Java 21 / Firestore Emulator, `src/firestoreRules.test.js` and `src/persistenceIntegration.test.js` are skipped by `npm test`; explicit `test:rules`, `test:persistence`, and `test:emulator` scripts require a running Emulator and fail if its host is not provided to Vitest.

ผลตรวจสอบล่าสุด (`v8.2.0` Beta · Version & Documentation Sync, 2026-12-30):

- `npm run lock:check`: ผ่าน (`1,236` entries, `0 missing optionalDependencies`; เวอร์ชัน `8.2.0`)
- `npm test`: **668 passed | 1 failed | 16 skipped (685)** ในรอบแรก โดยรายการที่ fail มีเพียง `src/uiOverhaul.test.js` ที่ assert เวอร์ชันเดิม `'8.1.0'` — หลังอัปเดตเป็น `'8.2.0'` รันซ้ำ `npx vitest run src/uiOverhaul.test.js` ผ่าน **10/10 tests** (รวม **669 passed | 16 skipped (685)**, **85 passed | 2 skipped (87)** ไฟล์; ข้าม Emulator 2 ไฟล์เนื่องจากเครื่องนี้ไม่มี Java 21)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build`: ผ่าน (`vite v6.4.6`, `287 modules transformed`, **0 warnings**; Entry JS `646.05 kB` / `177.41 kB` gzip, Firestore dynamic chunk `698.58 kB` / `182.43 kB` gzip, CSS `218.78 kB` / `39.63 kB` gzip; `PWA v1.3.0` precache `69 entries`, `3,644.62 KiB`) — ดูรายละเอียดใน [PERFORMANCE.md](PERFORMANCE.md)
- Live dev check (Playwright headless Chromium): เปิดหน้าการแจ้งเตือน (`#btn-bell`) ในโหมด Preview ได้ปกติ (`ERRORS: 0`) และไม่มีการแทรกสคริปต์ `registerDevSW` ในโหมด dev

ผลตรวจสอบก่อนหน้า (`v8.0.0` Beta · V1.1 Batches 1–6 Version & Documentation Prep, 2026-12-29):

- `npm run lock:check`: ผ่าน (`1,236` entries, `0 missing optionalDependencies`; เวอร์ชัน `8.0.0`)
- Targeted unit tests (รอบ version sync + Batch 6): `src/uiOverhaul.test.js`, `src/v11Batch6.test.js` ผ่าน **17/17 tests (`2/2` files)**
- Targeted Firebase/Firestore tests (หลังแก้ import แยก Firestore chunk): `src/runtimeErrorMonitor.test.js`, `src/sync.test.js`, `src/batch.test.js`, `src/accountIsolation.test.js`, `src/auth.test.js`, `src/profile.test.js`, `src/homeWidgetContract.test.js`, `src/v11Batch2.test.js` ผ่าน **65/65 tests (`8/8` files)**
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build`: ผ่าน (`vite v6.4.6`, `286 modules transformed`, **0 warnings**; Entry JS `629.42 kB` / `172.88 kB` gzip, Firestore dynamic chunk `698.58 kB` / `182.43 kB` gzip, CSS `213.29 kB` / `38.79 kB` gzip; `PWA v1.3.0` precache `70 entries`, `3,584.82 KiB`) — ดูการเปรียบเทียบก่อน/หลังใน [PERFORMANCE.md](PERFORMANCE.md)
- Markdown link audit: ไม่พบลิงก์เสียในเอกสารที่สร้างหรือปรับปรุงรอบ `v8.0.0` (`README.md`, `CHANGELOG.md`, `docs/USER_GUIDE.md`, `docs/RELEASE_NOTES_V8.md` และเอกสารหลักใน `docs/`) *(พบเพียงข้อความตัวอย่าง `[...](URL)` ในบันทึกประวัติเดิมของ `docs/CHANGELOG.md`)*
- **ข้อจำกัดสภาพแวดล้อมในเครื่องพัฒนา:** ไม่มี Java 21 (รัน Firestore Rules/Persistence Emulator ไม่ได้) และไม่มี Playwright/Chromium (`npm run test:e2e` รันไม่ได้ในเครื่องนี้) — ต้องยืนยันผ่าน GitHub Actions CI บน PR #41 และ Manual UAT บนเบราว์เซอร์/อุปกรณ์จริงก่อนปล่อย Stable

ผลตรวจสอบก่อนหน้า (`v7.0.0` · Phase 2 Audit Remediation & Hiwpinto Multi-Week Sync, 2026-12-09):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; เวอร์ชันคงที่ `7.0.0`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (Local Workspace, Owner-reported pre-follow-up): **391 passed | 13 skipped (404)** (`57 passed | 2 skipped (59)` files); the 13 Emulator tests were skipped locally because Java 21 is unavailable.
- **Latest CI evidence:** GitHub Actions [run `#238`](https://github.com/Puckwarin/track-me/actions/runs/48303127477) at `20e202058de2fbb571e73e26c10385802634e264`: Coverage `392 passed | 13 skipped (405)` (`57 passed | 2 skipped (59)` files), Rules Emulator `7/7`, Persistence Emulator `6/6`, lint and production build PASS; Pages artifact upload and deploy skipped.
- `npm run build`: ผ่าน (`vite v6.4.6`, `262 modules transformed`; Entry JS `561.60 kB` / `154.26 kB` gzip, Firestore dynamic chunk `698.58 kB` / `182.43 kB` gzip, CSS `175.79 kB` / `33.00 kB` gzip; `PWA v1.3.0` precache `68 entries`, `3096.28 KiB`)
- **รายการที่ยังต้องยืนยันต่อในสภาพแวดล้อมอื่น:**
  1. Phase 2 Emulator suites have passed on CI run #238 (Rules 7/7; Persistence 6/6). Local direct Emulator execution remains unavailable without Java 21; no local Emulator pass is claimed.
  2. Production Rules read-only parity (`QA-P2-03-02` `BLOCKED` รอ snapshot Production Rules ลงวันที่/hash จากเจ้าของหรือสิทธิ์อ่าน Console) และการขออนุมัติแยกก่อน Deploy Rules (`DEC-05`)
  3. Manual Browser QA ด้วยบัญชีทดสอบ 2 บัญชีบน staging/non-production (`Account A → Logout → Account B`, `Preview → Login`, Duplicate Submit / Offline)

ผลตรวจสอบก่อนหน้า (`v7.0.0` · ซิงค์เวอร์ชันและตรวจสอบหลังอัปเดตจาก Phase 1, 2026-12-08):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `7.0.0` ใน `package.json`, `package-lock.json` และ `src/version.js`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **340 tests / 10 skipped** (`54 passed | 2 skipped (56)` files); UI-handler tests ใช้ custom FakeElement harness ไม่ใช่ Live Browser QA; Emulator suites (`src/firestoreRules.test.js` 5 tests และ `src/persistenceIntegration.test.js` 5 tests) ถูก skip ในเครื่องนี้เพราะไม่มี Java Runtime
- `npm run build`: ผ่าน (`vite v6.4.6`, `262 modules transformed`; Entry JS `561.09 kB` minified / `154.19 kB` gzip, Firestore dynamic chunk `698.58 kB` / `182.43 kB` gzip, CSS `175.77 kB` / `32.98 kB` gzip; `PWA v1.3.0` precache `68 entries`, `3,079.45 KiB`)
- **รายการที่ยังต้องยืนยันต่อในสภาพแวดล้อมอื่น:** Emulator suites บนเครื่องที่มี Java 21+ (ใน CI ผ่านครบก่อน bump เวอร์ชันบน PR #38 [run `#230`](https://github.com/Puckwarin/track-me/actions/runs/47859317056)) และ Manual Browser QA ด้วยบัญชีทดสอบ 2 บัญชีบน staging/non-production (`Account A → Logout → Account B`, `Preview → Login`, Duplicate Submit / Offline บน 7 โมดูล)

ผลตรวจสอบก่อนหน้าบน Phase 1 follow-up commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` (`v6.10.2`):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`) และ `npm run test:coverage`: ผ่าน **335 tests / 10 skipped** (`54 passed | 2 skipped (56)` files); UI-handler tests ใช้ custom FakeElement harness ไม่ใช่ Live Browser QA; Emulator suites ถูก skip ในเครื่องนี้เพราะไม่มี Java Runtime
- `npm run build`: ผ่านใน local follow-up validation (`262 modules transformed`; PWA precache 68 entries)
- Historical GitHub Actions run `#196` at head `272d3faf65bc146f9849623520f90c4479e0c66c`: Coverage 322 passed / 10 skipped; Rules Emulator 5/5; Persistence Emulator 5/5; Build passed. Run `#198` at `18141bbe8999f03c67e00d185f338ba0331d621d` also passed the prior P1-R1..R3 remediation.
- Follow-up CI [run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227) at `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` passed Coverage `335/10 skipped`, Rules Emulator `5/5`, Persistence Emulator `5/5`, and Build; Deploy and Pages artifact were skipped. Runs `#196/#198/#199` are historical evidence for earlier commits.
- `npm run test:rules` and `npm run test:persistence` were attempted locally but did not start because Java Runtime is unavailable; no local Emulator pass is claimed.
- **รายการที่ยังต้องยืนยันต่อ:** ทำ Manual Browser QA ด้วยบัญชีทดสอบ 2 บัญชีบน staging/non-production เท่านั้น (`Account A → Logout → Account B`, `Preview → Login`, Duplicate Submit / Offline บน 7 โมดูล); Production data/account ไม่ใช่ test target และห้ามใช้สำหรับ checklist นี้

ผลตรวจสอบก่อนหน้า (v6.10.2 · ซิงค์เวอร์ชันและเอกสารเป็น v6.10.2, 2026-12-04):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.10.2` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **293 tests จาก 49 test files** (`49 passed | 1 skipped (50)` files, `293 passed | 5 skipped (298)` tests); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build`: ผ่าน (`vite v6.4.6`, `260 modules transformed`; Entry JS `540.49 kB` minified / `148.24 kB` gzip, Firestore dynamic chunk `698.58 kB` / `182.43 kB` gzip, CSS `175.74 kB` / `32.97 kB` gzip; `PWA v1.3.0` precache `68 entries`, `3,036.80 KiB`)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์/อุปกรณ์มือถือจริง (iOS Safari / Android Chrome) และบัญชี Firebase Production

ผลตรวจสอบ v6.10.0 (Rest Timer Visual Flash & Audio/Vibration Notification + Mobile Bottom-Nav `+` Centering, 2026-12-03):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.10.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **292 tests จาก 49 test files** (รวม `src/workoutActive.test.js` 9 tests และ `src/uiOverhaul.test.js` 10 tests); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (Vite production build)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบเสียง/การสั่นและเอฟเฟกต์ภาพบนเบราว์เซอร์มือถือจริง (iOS Safari / Android Chrome) และบัญชี Firebase Production

ผลตรวจสอบ v6.9.0 (2026-12-02):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.9.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **291 tests จาก 49 test files** (รวมการขยาย `src/sync.test.js` เป็น 4 tests ตรวจสอบการบันทึก/ล้าง/สร้างรายงาน Sync Log และ `#st-sync-log-card`, ขยาย `src/icons.test.js` เป็น 3 tests ตรวจสอบการแทนที่โลโก้และ Favicon ใหม่, `src/barcodeScanner.test.js` 4 tests, `src/workout.test.js` 7 tests, `src/slipOcr.test.js` 5 tests, `src/expenseLogic.test.js` 7 tests, `src/foodsearch.test.js` 3 tests, `src/nutrition.test.js` 7 tests ตรวจผล `renderScanProgressStatus()` แสดงจำนวนรูปและ `%`, `src/workoutActive.test.js` 8 tests และชุดทดสอบเดิมทั้งหมด); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (Vite production build)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์จริง/มือถือจริง (รวมการแสดงผลโลโก้และไอคอน PWA ใหม่บนหน้าจอโฮม, การบันทึก Sync Log จริงเมื่อเน็ตขาด/ฟื้นฟูในหน้า Settings, การสแกนบาร์โค้ดและฉลากโภชนาการจริงบน iOS Safari / Android Chrome, การอ่านสลิปจริงผ่าน UI, ปฏิทินออกกำลังกาย และเสียงเตือน/สั่นเมื่อตัวนับพักถึง `00:00`) และบัญชี Firebase Production

ผลตรวจสอบ v6.8.0 (2026-12-01):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.8.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **274 tests จาก 48 test files** (รวม `src/inputToolbar.test.js` 6 tests, `src/profile.test.js` 10 tests, `src/foodCalculations.test.js` 11 tests, `src/uiStandardizationPhase3.test.js` 9 tests, `src/remindLog.test.js` 2 tests, `src/overviewCharts.test.js` 4 tests, `src/overviewLogic.test.js` 7 tests, `src/healthSnapshot.test.js` 8 tests, `src/workout.test.js` 5 tests, `src/workoutActive.test.js` 7 tests, `src/sync.test.js` 2 tests, `src/schema.test.js` 10 tests และ `src/uiOverhaul.test.js` 10 tests); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (`tsc`/Vite production build)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์จริง/มือถือจริง และบัญชี Firebase Production

ผลตรวจสอบ v6.4.0 (2026-11-28):

- `npm run lock:check`: ผ่าน (`0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.4.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **229 tests จาก 43 test files** (ขยาย `src/donutChart.test.js`, `src/homeWidgetContract.test.js` และ `src/uiOverhaul.test.js` ตรวจสอบ `measureBottomNavClearance()`, `ensureFocusedElementAboveBottomNav()`, กฎ CSS ระยะกันขอบล่างมือถือ, การติดตาม `state.loaded.todayFood`, การแยกสถานะโหลด/ว่างของวงแหวน, ลำดับเริ่มต้นหน้าแรก `daily-overview` ก่อน `planner`, การย้าย `#home-push-slot` ไปท้ายหน้าแรก, และ `#w-form-core` / `#w-meta-more` ใน `workout.js`); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (`251 modules transformed`; `dist/assets/index-*.js` `284.57 kB` / `86.71 kB` gzip, `vendor-firebase-*.js` `804.93 kB` / `204.65 kB` gzip; `PWA v1.3.0` precache 62 entries, `5,432.49 KiB`)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์จริง/มือถือจริง (รวมระยะเลื่อนเมื่อเปิดคีย์บอร์ดบน iOS/Android) และบัญชี Firebase Production

ผลตรวจสอบ v6.3.0 (2026-11-27):

- `npm run lock:check`: ผ่าน (`0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.3.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **225 tests จาก 43 test files** (รวมการขยาย `src/uiOverhaul.test.js` ตรวจสอบ Scoped Pastel Pink `#tab-period`, กรอบ `.db-section` / `.db-metrics` และเวอร์ชัน `6.3.0`); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (`251 modules transformed`; `dist/assets/index-*.js` `279.70 kB` / `85.43 kB` gzip, `vendor-firebase-*.js` `804.93 kB` / `204.65 kB` gzip; `PWA v1.3.0` precache 62 entries, `5,425.25 KiB`)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์จริง/มือถือจริง และบัญชี Firebase Production

ผลตรวจสอบ v6.2.0 (2026-11-27):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.2.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **214 tests จาก 42 test files** (เพิ่มชุดทดสอบ UI Standardization Phases 1–3: `src/uiStandardizationPhase1.test.js` 6 tests, `src/uiStandardizationPhase2.test.js` 5 tests และ `src/uiStandardizationPhase3.test.js` 9 tests ครอบคลุม Toast Stack, `care.js` optimistic/rollback, `foodHistory.js` copy guard, `getNotifPermissionMeta()`, มาตรฐาน `"หุบ"`/`"กาง"`, Desktop input sizing และ `label[for]`/`aria-label` ร่วมกับชุดทดสอบเดิมทั้งหมด); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากสภาพแวดล้อมนี้ไม่มี `java` สำหรับรัน Firestore Emulator (`npm run test:rules`)
- `npm run build` / Applet compile: ผ่าน (`247 modules transformed`; `dist/assets/index-*.js` `271.45 kB` / `82.84 kB` gzip, `vendor-firebase-*.js` `804.93 kB` / `204.65 kB` gzip; `PWA v1.3.0` precache 61 entries, `5,406.06 KiB`)
- รายการที่ยังไม่ได้ตรวจในสภาพแวดล้อมนี้: `npm run test:rules` (ไม่มี `java`), การทดสอบบนเบราว์เซอร์จริง/มือถือจริง (รวม Toast Stack, Touch Target และ Keyboard Navigation) และบัญชี Firebase Production

ผลตรวจสอบ v6.1.0 (2026-11-26):

- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build` / Applet compile: ผ่าน
- `npm test` (`vitest run`), Firestore Rules Emulator (`npm run test:rules`) และการทดสอบบนเบราว์เซอร์จริง/บัญชี Firebase Production: **ไม่ได้รันทดสอบตามคำขอผู้ใช้**

ผลตรวจสอบ v6.0.0 (อัปเดตล่าสุด 2026-11-25):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `6.0.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **189 tests จาก 38 test files** (เพิ่มการทดสอบคอนทราสต์ `MEAL_PIE_PALETTE` ใน `src/foodCalculations.test.js` 9 tests, Hover Floating Tooltip สำหรับกราฟทั่วไปใน `src/uiWeekStrip.test.js` 5 tests, การหมุนเวียนข้อความให้กำลังใจรายวันใน `src/homeWidgetContract.test.js` 7 tests และตรวจตัวเลือกประเมินเซสชันใน `src/workoutActive.test.js` 5 tests ร่วมกับชุดทดสอบเดิมทั้งหมด); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากไม่ได้เปิด Firestore Emulator ในสภาพแวดล้อมนี้
- `npm run build` / Applet compile: ผ่าน (`246 modules transformed`; `dist/assets/index-*.js` `253.52 kB` / `78.50 kB` gzip, `vendor-firebase-*.js` `804.93 kB` / `204.65 kB` gzip; `PWA v1.3.0` precache 61 entries, `5,346.03 KiB`)
- การทดสอบบนเบราว์เซอร์จริง (รวมถึงตรวจสอบ Layout Desktop/มือถือจริง), บัญชี Firebase Production และ Firestore Rules Emulator (`npm run test:rules`): ยังไม่ได้รันในเครื่องนี้

ผลตรวจสอบ v5.10.0 (2026-11-24):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.10.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **178 tests จาก 36 test files** (เพิ่ม `src/statementParser.test.js` 9 tests, ขยาย `src/services/aiAssistant.test.js` เป็น 14 tests, ขยาย `src/planner.test.js` เป็น 7 tests, ปรับ `src/navigation.test.js` 4 tests ร่วมกับ `src/uiWeekStrip.test.js` 4 tests, `src/donutChart.test.js` 10 tests, `src/foodCalculations.test.js` 8 tests, `src/homeWidgetContract.test.js` 6 tests, `src/schema.test.js` 8 tests, `src/icons.test.js` 2 tests และชุดทดสอบเดิมทั้งหมด); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากไม่ได้เปิด Firestore Emulator ในสภาพแวดล้อมนี้
- `npm run build` / Applet compile: ผ่าน (`dist/assets/index-*.js` ลดเหลือ `241.02 kB` minified / `74.68 kB` gzip และ `vendor-firebase-*.js` `804.93 kB` minified / `204.65 kB` gzip; `PWA v1.3.0` precache 62 entries, `5,313.85 KiB`)
- การทดสอบบนเบราว์เซอร์จริง (รวมถึงตรวจเลย์เอาต์บน Desktop/มือถือจริง), บัญชี Firebase Production และ Firestore Rules Emulator (`npm run test:rules`): ยังไม่ได้รันในเครื่องนี้

ผลตรวจสอบ v5.9.0 (2026-11-23):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.9.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm test` (`vitest run`): ผ่าน **158 tests จาก 34 test files** (รวม `src/foodCalculations.test.js` 8 tests, `src/donutChart.test.js` 6 tests, `src/planner.test.js` 5 tests, `src/homeWidgetContract.test.js` 6 tests, `src/schema.test.js` 8 tests และ `src/icons.test.js` 2 tests ที่ปรับให้ตรงกับ Phosphor Regular); ข้าม **5 Firestore Rules tests** (`src/firestoreRules.test.js`) เนื่องจากไม่ได้เปิด Firestore Emulator ในสภาพแวดล้อมนี้
- `npm run build` / Applet compile: ผ่าน
- การทดสอบบนเบราว์เซอร์จริง/บัญชี Firebase Production และ Firestore Rules Emulator (`npm run test:rules`): ยังไม่ได้รันในเครื่องนี้

ผลตรวจสอบ v5.8.0 (2026-11-22):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.8.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build` / Applet compile: ผ่าน (รายละเอียดผลการ build รอบสุดท้ายดูจากการยืนยันการ build ก่อนส่งงาน)
- `npm test` และ browser tests: **ไม่ได้รันทดสอบตามคำขอผู้ใช้**

ผลตรวจสอบ v5.6.0 (2026-11-21):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.6.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build` / Applet compile: ผ่าน (`vite v6.4.6`, 244 modules transformed; `dist/assets/index-*.js` ขนาด `1,194.88 kB` minified / `318.89 kB` gzip, `dist/assets/index-*.css` ขนาด `138.08 kB` / `26.01 kB` gzip, `dist/assets/food-*.js` ขนาด `137.16 kB` / `36.74 kB` gzip, `dist/assets/foodsearch-*.js` ขนาด `21.92 kB` / `7.70 kB` gzip; `PWA v1.3.0` precache 52 entries, `5257.68 KiB`); Vite ยังแสดงคำเตือนขนาด chunk หลักเกิน 500 kB
- `npm test` และ browser tests: **ไม่ได้รันทดสอบตามคำขอผู้ใช้**

ผลตรวจสอบ v5.5.0 (2026-11-21):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.5.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build` / Applet compile: ผ่าน (`vite v6.4.6`, 244 modules transformed; `dist/assets/index-*.js` ขนาด `1,194.83 kB` minified / `318.83 kB` gzip, `dist/assets/index-*.css` ขนาด `134.53 kB` / `25.36 kB` gzip, `dist/assets/planner-*.js` ขนาด `28.68 kB` / `9.18 kB` gzip; `PWA v1.3.0` precache 52 entries, `5234.03 KiB`); Vite ยังแสดงคำเตือนขนาด chunk หลักเกิน 500 kB
- `npm test` และ browser tests: **ไม่ได้รันทดสอบตามคำขอผู้ใช้** (เพิ่ม unit cases ใน `src/foodCalculations.test.js` ไว้พร้อมสำหรับรันตรวจภายหลัง)

ผลตรวจสอบ v5.4.0 (2026-11-20):

- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.4.0` ใน `package.json` และ `package-lock.json`)
- `npm run lint` (`eslint src`): ผ่าน ไม่มี errors หรือ warnings
- `npm run build` / Applet compile: ผ่าน (`vite v6.4.6`, 244 modules transformed; `dist/assets/index-*.js` ขนาด `1,174.84 kB` minified / `313.89 kB` gzip, `dist/assets/index-*.css` ขนาด `169.47 kB` / `32.09 kB` gzip, `dist/assets/food-*.js` ขนาด `118.38 kB` / `32.85 kB` gzip; `PWA v1.3.0` precache 49 entries, `6562.96 KiB`); Vite ยังแสดงคำเตือนขนาด chunk หลักเกิน 500 kB
- `npm test` และ browser tests: **ไม่ได้รันทดสอบตามคำขอผู้ใช้**

ผลตรวจสอบ v5.3.0 (2026-11-20):

- `npm run lint`: ผ่าน ไม่มี errors หรือ warnings
- `npm test`: ผ่าน 142 tests จาก 31 test files (รวม `src/planner.test.js` 4 tests, `src/foodCalculations.test.js` 4 tests, `src/preview.test.js` 6 tests, `src/icons.test.js` 2 tests และ `src/homeWidgetContract.test.js` 6 tests); ข้าม Firestore Rules 5 tests (`src/firestoreRules.test.js`) เพราะเครื่องที่ตรวจไม่ได้เปิด Emulator
- `npm run lock:check`: ผ่าน (`1,234` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.3.0` และ `@phosphor-icons/core@^2.1.1` ใน `package.json` และ `package-lock.json`)
- `npm run build`: ผ่าน (`vite v6.4.6`, `dist/assets/index-*.js` ขนาด `1,167.67 kB` minified / `312.04 kB` gzip; `PWA v1.3.0` precache 49 entries, `6530.35 KiB`); Vite ยังแสดงคำเตือนขนาด chunk หลักเกิน 500 kB
- การตรวจนี้ครอบคลุม static lint, unit tests และ production build; ไม่ได้รันทดสอบ Google Sign-in, Firestore production หรือ Emulator ในชุดคำสั่งนี้

ผลตรวจสอบ v5.2.0 (2026-11-18):

- `npm run lint`: ผ่าน ไม่มี errors หรือ warnings
- `npm test`: ผ่าน 132 tests จาก 29 test files; ข้าม Firestore Rules 5 tests (`src/firestoreRules.test.js`) เพราะเครื่องที่ตรวจไม่ได้เปิด Emulator
- `npm run lock:check`: ผ่าน (`1,235` entries, `0 missing optionalDependencies`; ซิงค์เวอร์ชัน `5.2.0` และ `lucide@^1.75.0` ใน `package-lock.json`)
- `npm run build`: ผ่าน (`vite v6.4.6`, `dist/assets/index-*.js` ขนาด `1,109.53 kB` minified / `290.77 kB` gzip; `PWA v1.3.0` precache 49 entries, `6452.29 KiB`); Vite ยังแสดงคำเตือนขนาด chunk หลักเกิน 500 kB
- การตรวจนี้ครอบคลุม static lint, unit tests และ production build; ไม่ได้รันทดสอบ Google Sign-in, Firestore production หรือ Emulator ในชุดคำสั่งนี้

ผลตรวจสอบ v5.1.0 candidate (2026-11-18):

- `npm run lint`: ผ่าน ไม่มี errors หรือ warnings
- `npm test`: ผ่าน 132 tests จาก 29 test files; ข้าม Firestore Rules 5 tests เพราะชุดนี้ไม่ได้เปิด Emulator
- `npm run lock:check`: ผ่าน (1,234 entries, ไม่มี optional dependencies ที่ขาด)
- `npm run build`: ผ่าน; Vite ยังแสดงคำเตือนขนาด JavaScript chunk หลักเกิน 500 kB (1,058.86 kB minified) ตามที่บันทึกไว้ในผล build
- Browser layout check: ตรวจที่ 595×545 (mobile), 768×900 (tablet) และ 1280×900 (desktop); ไม่พบ horizontal overflow, sidebar แสดงใน tablet/desktop, การ์ดสรุปว่างถูกซ่อนที่ desktop และ FABs ไม่ทับกัน
- การตรวจหน้าที่ล็อกอินใช้ข้อมูลตัวอย่างเฉพาะใน browser เพื่อดู layout; ไม่ได้ทดสอบการล็อกอินหรือข้อมูล Firebase จริง

ผลตรวจสอบย้อนหลังสำหรับ PR #20 (commit `b83bb97`, 2026-11-18):

- รัน `npm test` ในเครื่อง: ผ่าน 132 tests จาก 29 test files; ข้าม Firestore Rules 5 tests เนื่องจาก environment ไม่มี Java Runtime
- GitHub Actions run `44239422504` สำหรับ PR #20: `npm run test:coverage` ผ่าน 132 tests และ `npm run test:rules` ผ่านครบ 5 tests บน Java 21 + Firestore Emulator
- `npm run lock:check` และ `npm run build` ในเครื่อง: ผ่าน
- `npm run lint` ล่าสุดหลังแก้ warnings: ผ่านโดยไม่มี errors และ warnings; ก่อนแก้พบ `no-unused-vars` 6 รายการใน `src/dashboard.js` ซึ่งลบ imports/helper/ตัวแปรที่ไม่ได้ใช้ออกโดยไม่เปลี่ยน logic
- `src/firestoreRules.test.js` ครอบคลุมสิทธิ์เจ้าของข้อมูล, การปฏิเสธผู้ใช้ที่ไม่ล็อกอิน/ข้ามผู้ใช้/collection ที่ไม่รู้จัก, การตรวจ ownership/type/ขนาดเอกสาร, runtime error logs และ migration rules

ข้อจำกัดการตรวจรับ: ไม่มีบัญชีทดสอบและ credentials ที่อนุญาตให้ใช้ จึงไม่ได้ทดสอบ Google sign-in/sign-out, การอ่าน/เขียนข้อมูลจริงแยกผู้ใช้, CRUD ของ Food/Health/Care/Expenses, การตั้งค่า Home, backup/restore, CSV import/export หรือการแยกข้อมูลระหว่างบัญชี เบราว์เซอร์ตรวจได้เฉพาะหน้าล็อกอินที่ viewport 300×600 (dark mode); ไม่ได้ทดสอบ navigation หลัง authentication, network requests ของ workflow ที่ต้องล็อกอิน หรือ console ระหว่างใช้งานจริง

จากการตรวจ diff ของ PR #20 ไม่พบการเปลี่ยน `firestore.rules`, `firestore.rules.migration`, `firebase.json` หรือ `src/schema.js` ทั้งนี้การตรวจ diff ไม่ได้ทดแทนการทดสอบบนบัญชีจริง

*สถานะ release:* v5.1.0 ใน branch นี้ยังเป็น candidate; ผลตรวจข้างต้นไม่ใช่การอนุมัติ merge หรือการยืนยันว่าเว็บ production ถูก deploy แล้ว การทดสอบ Google Sign-in และ Firestore จริงต้องทำหลังตั้งค่า Firebase ที่ production และได้รับอนุญาตให้ใช้บัญชีทดสอบ

Run a focused test while iterating:

```bash
npm test -- src/onboardingState.test.js src/onboarding.test.js
```

The onboarding tests cover first-sign-in detection, existing-account bypass, saved progress/resume, optional profile skip and validation, permission-denied handling, completion persistence, and mid-flight async session/epoch isolation across account switches, unmounts, and Escape (`src/onboarding.test.js`).

## GitHub Actions

`.github/workflows/build.yml` runs lint, unit tests with coverage, separate Firestore Rules (`npm run test:rules`) and Firestore Persistence (`npm run test:persistence`) Emulator steps, and a production build on pull requests to `main`, pushes to all branches (`"**"`), and manual dispatch. Both Emulator scripts require the host inside Vitest so missing Emulator configuration fails instead of silently skipping; `npm run test:emulator` remains a combined local convenience command. The Pages artifact upload and deploy remain strictly gated on `github.event_name != 'pull_request' && github.ref == 'refs/heads/main'` after all checks pass. This replaces the former second Pages build workflow to avoid duplicate builds. The daily push workflow remains separate.

CI uses Node.js 24 and Java 21, caches npm dependencies and the Firebase Emulator, and uses `npm ci` so lockfile or install failures stop the check clearly. Local `npm run test:rules`, `npm run test:persistence`, and `npm run test:emulator` also require a Java 21+ runtime; they use only the `track-me-rules-test` Emulator project and never production.

## Phase 1 account-session isolation regression coverage

The Phase 1 account-session follow-up adds regression checks for asynchronous work that outlives its originating account session:

- `src/phase1UiIntegration.test.js`: delayed delete confirmations from Account A must not issue Firestore deletes after switching to Account B (Inventory, Lab, Body, and Reminder Log).
- `src/sync.test.js`: a queued Firestore snapshot from Account A must be ignored after switching to Account B; the stale listener is cancelled and does not update application state or sync status.
- Source guards bind relevant writes, confirmations, modal callbacks, backup export, and snapshot callbacks to the UID/Auth Epoch captured by the originating action.

**Verified CI evidence:** GitHub Actions [run #230](https://github.com/Puckwarin/track-me/actions/runs/47859317056), tested head `ac090ff2c068e29ea7c056f79a17cfb5ff244375`:
- Lint: PASS
- Coverage: 54 test files passed, 2 skipped; 340 tests passed, 10 skipped
- Firestore Rules Emulator: 5/5 passed
- Phase 1 Persistence Emulator: 5/5 passed
- Production build: PASS
- Deploy / Pages artifact: SKIPPED for pull request

These automated tests do not replace Live Browser QA with two staging accounts. That QA remains blocked until authorized staging test accounts and staging Firebase config are available; see [STAGING_AUTH_VERIFICATION.md](STAGING_AUTH_VERIFICATION.md). Unit coverage for Firebase staging config validation, Google Sign-In/Sign-Out states, redirect errors, Preview isolation, and stale epoch guards is in `src/auth.test.js`; no Production account or data was used.

---

## Runtime error reporting and privacy

For signed-in users, the app sends a small, bounded set of runtime error reports to `users/{uid}/runtime_error_logs` when monitored errors occur. Reports contain only:

- `category` and `source` from fixed allowlists
- A sanitized error `code` (not the error message)
- `occurredAt` and server-generated `receivedAt` timestamps

The app does not send stack traces, prompts, OCR text, health/expense records, API keys, credentials, or tokens. Source alias `'onboarding-load'` is normalized to allowlisted `'feature-load'` before payload construction, while unrecognized sources/categories are rejected. Reports are suppressed while signed out or in Preview mode, deduplicated for 10 minutes, limited to five per minute per browser session, buffered in memory (up to 20 entries), and flushed in batches of at most 10 while online. Failed batches (or only the failed subset returned from partial batch outcomes) are requeued up to `MAX_RETRY_ATTEMPTS = 3` with exponential backoff (`flushDelayMs * 2^(attempt - 1)`, capped at `60,000` ms) only if the originating user session epoch is still active, tracked with a `WeakSet` in `createRuntimeErrorSink` to avoid duplicate writes, and dropped cleanly after retry exhaustion or user switch/sign-out; monitoring/callback errors are absorbed and logged via `onSinkError` without interrupting app behavior. Client-side limits reduce accidental writes but are not a server-enforced quota.

The dedicated rule in `firestore.rules` permits an authenticated owner to create allowlisted metadata only; reading, updating, and deleting these documents through the app are denied. Reports can be inspected by project administrators in Firebase Console. There is no automatic retention cleanup configured.

The repository change does not deploy Firebase Rules. Until the updated `firestore.rules` is published through the approved Firebase deployment process, runtime reports will be rejected by an older deployed ruleset; normal application features continue to work. Rules tests run against the local Emulator and never production.

## Coverage scope

The app is Vanilla JavaScript; React Testing Library and React Error Boundaries do not apply. Global browser errors, unhandled rejections, API/AI failures, Firebase sync/auth errors, and lazy chunk failures are captured by the lightweight runtime monitor instead.
