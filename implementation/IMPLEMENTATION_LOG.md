# IMPLEMENTATION LOG — Track Me Remediation Program

บันทึกหลักฐานและการตรวจสอบตามจริงเท่านั้น — **ไม่สร้างหรือสมมติข้อมูล Git commit hashes, Git revision IDs, ผลการทดสอบที่ไม่ได้รัน, หรือการเข้าถึง Firebase Console ที่ไม่ได้เกิดขึ้นจริง**

---

## Current Gate Status

- **Track Me V1 D+E+F Continuation:** `IMPLEMENTED — PARTIAL; NOT V1 ACCEPTED` (2026-12-22; starting HEAD `1b66e101a2ddea18a8b2613ee56b99b57845685f`; previous implementation commit `f59febf8abec9214e11cc35ccb46f836763480da`). Preview watcher lifecycle/disposers, CSV formula-text neutralization, atomic repository mutation requirements, deterministic planner IDs, Food/custom-food CRUD/range/live integration, daily symptom/skin CRUD, and Reports range reads were implemented. Synthetic valid migration fixtures exist across all 18 collections, with additional per-collection edge/invalid cases still incomplete. Rules + Persistence Emulator includes repository CRUD/replace, duplicate create, concurrent update and cross-account tests; its command runs sequentially with a 30s timeout because both emulator test files share a project and one fixture writes 405 records. Latest local suite: 475 passed / 14 skipped / 0 failed; the 14 skipped cases are Rules/Persistence Emulator tests when `FIRESTORE_EMULATOR_HOST` is unset in the ordinary unit command. Emulator run: 14 passed / 0 skipped / 0 failed. Lint, lockfile and production build passed. OpenJDK 21 was installed/updated with Homebrew and localhost binding enabled for emulator execution. Other feature modules, UI batch/import paths and core end-to-end/browser QA remain incomplete.

- **Phase 0 Documentation Preparation:** Completed (`2026-12-04`)
- **Phase 0 Documentation Revision 1:** Completed (`2026-12-05`)
- **Phase 0 Documentation Revision 2:** Completed (`2026-12-05`)
- **Phase 0 Documentation Revision 3:** Merged into `main` via GitHub PR #27 (merge commit `46023ca9ac88155184584deb8ef77d1a87465eb1`; source branch `docs/phase-0-revision-3`, head `be0fe56550c70a271aaa596e74b112dad6087c15`)
- **Phase 0 Documentation Revision 4:** Merged into `main` via GitHub PR #28 (source branch `docs/phase-0-revision-4`, reviewed head `7f1de039170f73c0cce6de9ee9e0f16691083fba`, merge commit `9f22ecd2f9970d0c9a7d85faf090b944ddb646c3`)
- **Phase 0 Documentation Revision 5:** Merged into `main` via GitHub PR #29 (source branch `docs/phase-0-revision-5`, reviewed head `3353374898f2a5b40a5e9aaa23b60092da4ce812`, merge commit `1908e77e2d917522a3402fff87c42280e7cb4231`).
- **Phase 0 Documentation Revision 6:** Merged into `main` via GitHub PR #30 (source branch `docs/phase-0-revision-6`; merge commit `c06e299e6062bda9ef206af731aa7cbcb8ca3c98`).
- **Phase 0 Documentation Revision 7:** Merged into `main` via GitHub PR #31 (merge commit `8353a28df2cd0e467d161f85223f67accf3b2ce3`); final post-merge metadata synchronization completed.
- **Phase 0 Handoff Acceptance:** `ACCEPTED` (Owner decision recorded 2026-12-06; Final Cross-Document Review `PASS`, 0 Blocking Findings)
- **Owner Decisions:** `DEC-01`, `DEC-02A`, `DEC-02B`, `DEC-03`, `DEC-04`, `DEC-05 (A2)`, and `DEC-06` are `ACCEPTED` on 2026-12-06; implementation remains gated by the relevant Phase authorization. `DEC-06` permits inventory-first handling and changes only for confirmed keys; Uncertain keys remain untouched pending any further key-specific Owner decision.
- **Phase 1 Implementation Authorization:** `AUTHORIZED` (Owner instruction recorded 2026-12-06; Phase 1 scope only)
- **Phase 1 Execution Status (`T-P1-01`..`T-P1-04`):** `IMPLEMENTED & AUTOMATED-CI-VERIFIED WITH LIMITATIONS` (`2026-12-07`; latest account-session remediation head `ac090ff2c068e29ea7c056f79a17cfb5ff244375` passed CI run `#230`: Lint passed, Coverage 340 passed / 10 skipped, Rules Emulator 5/5, Persistence Emulator 5/5, Build passed; Deploy skipped. Live Browser QA remains `NOT EXECUTED — BLOCKED: No staging test accounts available`.)
- **Targeted Remediation (`P1-R1`..`P1-R3`):** แก้ไขและตรวจสอบในเครื่องแล้วใน commit `18141bbe8999f03c67e00d185f338ba0331d621d`; [CI run `#198`](https://github.com/Puckwarin/track-me/actions/runs/47834761434) ผ่าน Coverage, Rules Emulator 5/5, Persistence Emulator 5/5 และ Build. Follow-up account-session guards ใน commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` ผ่าน [CI run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227): Coverage 335/10 skipped, Rules Emulator 5/5, Persistence Emulator 5/5 และ Build; Deploy และ Pages artifact ถูก skip. การแก้ไขนี้ไม่ถือเป็นการรับรอง Phase 1; Live Browser QA ยัง Blocked.
- **Gate Label:** **`PHASE 1 IMPLEMENTED & AUTOMATED-CI-VERIFIED (LIVE BROWSER QA BLOCKED); PHASE 2 REMEDIATION & CI VERIFIED (RUN #238) — PENDING EXPLICIT OWNER AUTHORIZATION/ACCEPTANCE + PRODUCTION RULES PARITY GATE DEC-05; PHASE 3–6 NOT AUTHORIZED`**

---

## [2026-12-08 .. 2026-12-09] Phase 2 Audit Remediation (`F-01`..`F-09`), Write Reliability, Rules/CI Hardening & Hiwpinto Multi-Week Sync

- **Governance Clarification & Scope (`F-01`):** เอกสารสาขาเดิมระบุอ้างการอนุมัติ Phase 2 วันที่ `2026-12-08` แต่ประวัติคำสั่งอนุมัติของเจ้าของโปรเจกต์ที่มีอยู่ไม่ได้ยืนยันการอนุมัติ Phase 2 อย่างเป็นอิสระ; ชุดงาน **Phase 2 (`T-P2-01`..`T-P2-03`)**, การแก้ไข Audit Findings (`F-01`–`F-09`), และ **Hiwpinto Multi-Week Sync** จึงจัดทำในสถานะ **Prepared for Owner Review (Pending Explicit Owner Authorization/Acceptance)** (คงเวอร์ชัน `v7.0.0`, ไม่แตะ Phase 3–6, ไม่แก้ไขหรือ Deploy Production Firebase Rules ตาม `DEC-05`, ไม่แก้ `AUDIT_REFERENCE/` หรือไฟล์ Workbook; สรุปฉบับเต็มอยู่ใน `implementation/REMEDIATION_SUMMARY.md`).
- **Source & Test Changes:**
  - **Hiwpinto (`src/hiwpinto.js`, `src/hiwpinto.test.js`, `docs/SETUP.md`):** เพิ่ม `getHiwpintoWeekRange()` และตัวเลือกช่วงสัปดาห์ (`auto` ค่าเริ่มต้นครอบคลุม 3 สัปดาห์ `prev`/`current`/`next`, plus explicit `prev`/`current`/`next`) ใน `parseHiwpintoExport()` และ UI `<select id="hp-week-mode">` ใน `openHiwpintoSync()` พร้อมทดสอบ `7/7 PASS`.
  - **Schema, Period Validation & Real-Writer Parity (`F-02`, `F-03`):**
    - `src/schema.js`: ปรับ `SANITIZERS` ให้ตรงกับ CRUD จริงครบทั้ง 18 collections — คง optional `updatedAt` สำหรับ `food_records`, `period_records`, `custom_foods`, `workout_templates`; รองรับ `period_records.end: '' -> null`; คง `repUnit` (`'reps' | 'sec' | 'min'`) ใน `workout_records.performedSets`; จัดเรียงและขยาย retention ของ `settings/planner` (`doneMap`/`extras` `160` วันเพื่อรองรับช่วง `-60..+90` วัน, `icon` `16` chars สำหรับ ZWJ emoji); แก้ idempotency ของ `settings/expense_rules` และ `docIdFor`; คง `user_feedback.source` (`manual` / `assistant` / `ui`).
    - `src/period.js`, `src/period.test.js`: ส่งออก `VALID_PERIOD_FLOWS`, `validatePeriodInput()`, `validatePeriodEndUpdate()`, `buildPeriodCreatePayload()`, เพิ่ม lock กันกดซ้ำ, คงค่าฟอร์มเมื่อ write fail และตรวจ `isAuthEpochCurrent` (`3/3 PASS`).
    - `src/profile.js`, `src/planner.js`, `src/chatWidget.js`, `src/body.js`, `src/inventory.js`, `src/workout.js`: ส่งออก payload builders จริงข้ามโมดูล, ลบ `volumeKg` ที่ไม่ได้ใช้ใน `workout.js`, จัด alignment `buildTrackedProductPayload` (`includeNullDismissed = isEdit`) ใน `inventory.js`.
    - `src/phase2Validation.test.js` (`34` tests): `QA-P2-01-01` (29 tests ครอบคลุม 18-collection Writer + Real Exported Builders + Backup/Restore round-trip parity & idempotency + planner 150-day retention + push/legacy exclusions), `QA-P2-01-02` (4 tests period validation boundaries), `QA-P2-02-01` (1 test static key-count audit <= 30 keys; ค่าสูงสุด `workout_records` 25, `food_records` 24 [manual 23], `pet_care_records` 22).
  - **Write Reliability, Submit Locks, Rollback & Epoch Guards (`F-08`):**
    - ปรับปรุง 11 โมดูลโต้ตอบหลัก (10 โมดูลเดิม + `src/body.js`) โดยแก้ Body measurement และ sleep/steps deletes ให้ใช้ shared submit lock, ปิดปุ่มระหว่าง pending, `await deleteDoc` ก่อนแสดงผล, error handling และ retry ได้โดยไม่ false success.
    - เพิ่ม `src/phase2WriteReliability.test.js` เป็น `10/10 PASS` ใน CI run `#238` (FakeElement harness + mocked Firestore; ไม่ใช่ Live Browser QA).
  - **CI Workflow, Migration Rules & Emulator Suites (`F-06`, `F-07`, `F-09`):**
    - `.github/workflows/build.yml`: ขยาย `push.branches` เป็น `["**"]` เพื่อรัน CI checks (`lint`, `test:coverage`, `test:rules`, `test:persistence`, `build`) ทุก branch, เปลี่ยนชื่อ step เป็น `Firestore persistence integration tests`, และคง gate การ upload/deploy Pages ไว้เฉพาะ `github.event_name != 'pull_request' && github.ref == 'refs/heads/main'`.
    - `firestore.rules.migration`: เพิ่มคำเตือน `DEPRECATED / DO NOT USE IN PRODUCTION`, คง `runtime_error_logs` create-only parity และเปลี่ยน legacy `/{legacy}/{docId}` เป็น `allow read, write: if false;` ทั้งหมด เพื่อปิดช่องอ่าน/ลบข้ามผู้ใช้; current Room Code UI ถูกนำออกแล้ว และ `src/migrate.js` ระบุเป็น legacy/inactive.
    - `src/firestoreRules.test.js` (`7` tests): CI run `#238` ผ่านครบ; ครอบคลุม owner CRUD 18 collections, unauth/cross-user/unknown-collection denial, 30/31-key create/update, Period Rules bounds, common field-type validation, legacy compatibility, runtime error create-only และ migration rules ที่ deny legacy read/delete.
    - `src/persistenceIntegration.test.js` (`6` tests): CI run `#238` ผ่านครบ; รวม `QA-P2-01-04 (RT-09)` Workout & Planner round-trip และ legacy migration planning ที่อ่าน source ผ่าน Emulator admin context เท่านั้น.
  - Documentation updates (ภาษาไทย): `implementation/REMEDIATION_SUMMARY.md`, `implementation/QA_CHECKLIST.md`, `implementation/MASTER_INSTRUCTIONS.md`, `implementation/IMPLEMENTATION_ROADMAP.md`, `implementation/TASKS/00-task-index.md`, `implementation/TASKS/P2-validation-and-rules.md`, `docs/FIRESTORE_SCHEMA.md`, `docs/SETUP.md`, `docs/DEPLOYMENT.md`, `docs/PROJECT_STRUCTURE.md`, `docs/TESTING.md`, `docs/CHANGELOG.md`, `README.md`.
- **Follow-up commits / CI evidence:** `e828674e005e3c2ea424b554232991e3fd48d5dc` (migration rules hardening + Body delete reliability), `6fa56b3bd01e03279b7763b94f2b16f00d19d77a` (test assertion correction), `20e202058de2fbb571e73e26c10385802634e264` (admin-only legacy source fixture); [GitHub Actions run `#238`](https://github.com/Puckwarin/track-me/actions/runs/48303127477) passed Lint, Coverage `392 passed / 13 skipped`, Rules Emulator `7/7`, Persistence Emulator `6/6`, and Build; Pages artifact upload and deploy were skipped.
- **Owner-Reported Local Results (`2026-12-09`, pre-follow-up; Local Workspace has no Java 21):**
  - `npm run lock:check`: `PASS` (`1,234` entries, `0` missing optionalDependencies).
  - `npm run lint`: `PASS` (`eslint src`, `0 errors, 0 warnings`).
  - `npm test`: `PASS` *(with local Emulator limitation)* — **`391 passed | 13 skipped (404)`** (`57 passed | 2 skipped (59)` files); Emulator suites (`src/firestoreRules.test.js` 7 tests และ `src/persistenceIntegration.test.js` 6 tests) ถูก skip ในเครื่องเพราะไม่มี Java 21 Runtime.
  - `npm run build`: `PASS` (`vite v6.4.6`, `262 modules transformed`, Entry `561.60 kB` / `154.26 kB` gz, Firestore `698.58 kB` / `182.43 kB` gz, CSS `175.79 kB` / `33.00 kB` gz, PWA precache `68 entries`, `3096.28 KiB`).
- **Remaining Gates / Blockers:**
  1. CI code verification is complete on branch `dev/implement-phase2` (run `#238`); Phase 2 still requires explicit Owner Authorization/Acceptance. No PR/merge into `main` has been created by this work.
  2. `QA-P2-03-02` (Read-only Production Rules Parity) remains `BLOCKED` pending a dated Production Rules snapshot/hash or authorized read-only Console access; Production Rules deployment remains `NOT AUTHORIZED` under `DEC-05`.
  3. Live 2-Account Staging Browser QA remains `BLOCKED` (no staging test accounts).

---

## [2026-12-07] Phase 1 Cross-Module Account-Session Isolation Remediation

- **PR / tested head:** PR #38, branch `dev/implement-phase1`, tested head `ac090ff2c068e29ea7c056f79a17cfb5ff244375`; GitHub Actions [run #230](https://github.com/Puckwarin/track-me/actions/runs/47859317056) completed successfully.
- **Source changes:** `src/inventory.js`, `src/lab.js`, `src/expense.js`, `src/food.js`, `src/care.js`, `src/body.js`, `src/workout.js`, `src/period.js`, `src/remindLog.js`, `src/reminders.js`, `src/settings.js`, `src/backup.js`, `src/sync.js`, `src/foodHistory.js`, `src/push.js`, `src/hiwpinto.js`, `src/migrate.js`, and `src/profile.js`.
  - Firestore writes and destructive actions use the UID/Auth Epoch captured for the originating action; confirmation handlers revalidate after awaiting confirmation.
  - Data-bearing modal writes use the modal's originating UID/session; asynchronous completion feedback is suppressed when the session has changed.
  - Food favorites, meal moves, search-to-library callbacks, device PIN operations, and backup export now validate the originating session before continuing.
  - Firestore snapshot callbacks validate the captured UID/Auth Epoch before invoking module callbacks or updating sync status, including callbacks queued before listener cancellation.
- **Regression tests:** `src/phase1UiIntegration.test.js` now exercises stale A→B confirmation completion for Inventory, Lab, Body, and Reminder Log and asserts that no Firestore delete is issued. `src/sync.test.js` verifies that a queued Account A snapshot is ignored after switching to Account B. Additional guards cover Push settings, legacy migration, backup export, Food History search/copy, and profile meal-history migration.
- **CI evidence (run #230):** `npm run lint` passed; Coverage suite `54 passed / 2 skipped`, `340 passed / 10 skipped`; Firestore Rules Emulator `5/5`; Phase 1 Persistence Emulator `5/5`; production build passed. Deploy and Pages artifact upload were skipped for the PR. Local execution was not performed in this environment; these results are from GitHub Actions.
- **Remaining limitations / gate:** This is targeted automated remediation, not a claim that every real-browser interaction has been exercised. Live dual-account Browser QA remains `NOT EXECUTED — BLOCKED: No staging test accounts available`. Phase 1 Owner Acceptance remains pending; no merge/deploy, Production data/Rules change, version bump, or Phase 2–6 work is authorized.

---

## [2026-12-07] Phase 1 Targeted Remediation — P1-R1..R3

- **Remediation commit / tested head:** `18141bbe8999f03c67e00d185f338ba0331d621d` บน `dev/implement-phase1`, PR #38
- **P1-R1 (`src/care.js`):** ใช้ UID/auth epoch ที่จับไว้กับ Firestore write กิจวัตรดูแล; rollback, state reconciliation, pending cleanup และ render ถูก guard ไม่ให้ session เก่าเขียนทับ session ใหม่. Pending key รวม session identity. Regression tests ครอบคลุม A ล้มเหลว/สำเร็จหลังเปลี่ยนเป็น B, A `finally` ระหว่าง B save ค้าง และ rollback ใน session เดิม
- **P1-R2 (`src/care.js`):** Account reset hook ปิดและ invalidate pet-food scan modal. Save/Fill ตรวจ session/modal freshness; write ใช้ UID ที่จับไว้และ pet ที่ยังอยู่ใน session ปัจจุบัน. Scan/save callback เก่าหลัง transition ไม่อัปเดต session ใหม่. Tests ครอบคลุม A→B, logout, Preview, Fill ปัจจุบัน, stale scan completion และ pending save completion
- **P1-R3 (`src/batch.js`):** จำกัด `maxOps` ไม่เกิน 400; `apply()` และ `{ type, ref }` ที่แบ่งไม่ได้จะ fail ก่อนสร้าง batch; `ops[]`/`_subOps` ที่แบ่งได้ยังคงลำดับ. Tests ครอบคลุม max override, cost 401, boundary 400/401/805, ลำดับ และ sequential/partial-failure behavior เดิม
- **ผลตรวจในเครื่อง:** `npm test` และ `npm run test:coverage` — `331 passed / 10 skipped`; `npm run lint`, `npm run build`, `npm run lock:check` ผ่าน. `npm run test:rules` และ `npm run test:persistence` เริ่มไม่ได้เพราะไม่มี Java Runtime; ไม่กล่าวอ้างว่า Emulator ผ่านในเครื่อง
- **ผล CI:** GitHub Actions [run `#198`](https://github.com/Puckwarin/track-me/actions/runs/47834761434) สำเร็จบน tested commit: Coverage `331 passed / 10 skipped`, Firestore Rules Emulator `5/5`, Phase 1 Persistence Emulator `5/5` และ Build ผ่าน; Pages artifact upload และ Deploy ถูก skip สำหรับ PR
- **Live Browser QA:** `NOT EXECUTED — BLOCKED: No staging test accounts available`. Unit/UI harness และ Emulator tests ไม่ทดแทน QA บน browser จริงหรือการตรวจแยกบัญชีจริง
- **ขอบเขต / gate:** ไม่มีการแก้ Firestore Rules, Production data, deployment configuration, version/baseline, uncertain-key migration หรือ Phase 2–6. Phase 1 ยังรอ Independent Review และ Owner acceptance; ไม่ประกาศ Accepted หรือ Closed

## [2026-12-07] Phase 1 Account-Session Follow-up

- **Commit / tested source:** `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` บน `dev/implement-phase1`, PR #38; [CI run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227) สำเร็จ
- **การเปลี่ยนแปลง:** ผูก lifecycle ของ modal/dialog กับ Auth Epoch และ UID; ปิด modal เมื่อ Account Reset และยกเลิก interaction/confirmation เก่าที่ค้าง; reset form/draft และตัวเลือกเฉพาะ session ใน body, care, expense, food, inventory, lab, period, profile, symptoms และ workout; เพิ่ม UID/Epoch guards ให้ OCR/CSV/AI/async save callbacks; ใช้ lock token เพื่อไม่ให้ `finally` เก่าปลด lock ของ session ใหม่
- **Regression evidence:** `src/util.test.js` ตรวจ modal close, stale interaction และ cancel pending confirmation; `src/batch.test.js` ตรวจ stale `finally` กับ lock key เดิม; ชุด care และ Phase 1 UI harness เดิมครอบคลุมการเปลี่ยนบัญชี, Preview, stale scan/save completion และ retry
- **ผลตรวจในเครื่องบนเนื้อหาของ commit:** `npm test` และ `npm run test:coverage` ผ่าน `335 passed / 10 skipped` (`54 passed | 2 skipped` จาก 56 files); `npm run lint`, `npm run build` (262 modules), `npm run lock:check` และ `git diff --check` ผ่าน. Rules/Persistence Emulator scripts รันไม่ได้เพราะไม่มี Java Runtime; 10 skipped ไม่ถือเป็น Emulator pass
- **CI:** Run `#200` tested SHA `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` ผ่าน checks, Coverage `335 passed / 10 skipped`, Rules Emulator `5/5`, Persistence Emulator `5/5` และ Build; Deploy และ Pages artifact ถูก skip. Local Emulator commands ยังรันไม่ได้เพราะไม่มี Java Runtime.
- **Live Browser QA:** `NOT EXECUTED — BLOCKED: No staging test accounts available`. Unit/UI harness และ Emulator ไม่ทดแทน real-browser/account-isolation QA
- **สถานะ:** Phase 1 ยังรอ Independent Review และ Owner acceptance; Phase 2–6 ยัง `NOT AUTHORIZED`; ไม่มีการ merge, deploy, เปลี่ยน version/baseline หรือแก้ Production Rules/data

## [2026-12-07] Phase 1 DOM Integration & Emulator Persistence Integration Test Additions

- **Post-rebase local verification:** `npm test` — 322 passed / 10 skipped; `npm run lint`, `npm run build`, and `npm run lock:check` passed. The 10 skipped tests are the 5 Rules and 5 Persistence Emulator cases; local Java/Emulator execution remains unavailable and is not counted as passed.
- **Post-push CI verification:** GitHub Actions run `#196` at tested PR head `272d3faf65bc146f9849623520f90c4479e0c66c` completed successfully: `test:coverage` 322 passed / 10 skipped, Rules Emulator 5/5, Phase 1 Persistence Emulator 5/5, and build passed. The two skips in coverage are the emulator suites, which then ran separately and passed.
- **สิ่งที่ไม่ถูกดัดแปลงระหว่างงานนี้:** ไม่แก้ business logic ในโมดูลแอป (`src/*.js` ที่ไม่ใช่ test), ไม่แก้ `firestore.rules`, ไม่แก้ `firestore.rules.migration`, และไม่แตะ Phase 2–6
- **ชุดทดสอบ UI-handler integration (`src/phase1UiIntegration.test.js` — `8/8 PASS` ในผล `npm test` ก่อนหน้า):** ใช้ custom `FakeElement` harness ไม่ใช่ real browser DOM หรือ Live Browser QA
  1. **Account Transition & Preview state/element isolation (`settings.js`, `reports.js`):** ขับ handlers ผ่าน `Account A → Logout → Preview → Account B → Preview` ตรวจ `#st-user`, `#st-pin`, `#st-pin-confirm`, `#st-out`, `#r-name`, `#report-preview`, `#r-print.disabled`, `#r-use-overview`, `summary_cache_*` และ `active_tab`
  2. **All 7 Modules Duplicate-Submit Lock + Failure Draft & Selection Retention:** ขับ module handlers ครบ (`expense.js`, `inventory.js`, `care.js`, `remindLog.js`, `reminders.js`, `food.js`, `lab.js`) ตรวจ duplicate guard (`disabled = true`, `commitCalls === 1`), mocked commit rejection, draft/selection retention, error toast และ retry; explicit `navigator.onLine = false` อยู่เฉพาะ expense และ food
- **ชุดทดสอบ Emulator Persistence Integration (`src/persistenceIntegration.test.js` — CI run `#196`: `5/5 PASS`):**
  - ครอบคลุม idempotent persisted re-import & row reordering (`expense_records`), partial chunk `405` ops (`[400, 5]`) failure on chunk 2 -> persisted 400 docs + `err.batchMeta` -> retry writes only remaining 5 docs (`QA-P1-01-05-EMU`, `QA-P1-02-05/06/09`), legacy-ID non-overwrite & `planLegacyRoomMigration()` against persisted docs under both `firestore.rules` and `firestore.rules.migration` (`QA-P1-02-08`), และ compatibility round-trip across 5 collections (`QA-P1-02-10`)
  - เพิ่ม required-emulator guard ผ่าน `REQUIRE_FIRESTORE_EMULATOR=1` ใน scripts `test:rules`, `test:persistence`, `test:emulator`; แยก `.github/workflows/build.yml` เป็น Rules และ Persistence steps เพื่อให้เห็นผลแยกกันและ fail หาก Emulator host หาย
- **ข้อจำกัดที่ยังต้องปิดก่อนรับรอง Phase 1:** **Live 2-Account Staging Browser QA (`NOT EXECUTED`)** — ต้องให้ Owner/ผู้ทดสอบใช้ Chrome/Safari กับ staging Firebase project และบัญชีทดสอบสองบัญชีที่ไม่ใช่ Production; `FakeElement` tests 8/8 และ CI Emulator tests ไม่ทดแทนการทดสอบ Auth/Firestore และ UI จริง

---

## [2026-12-06] Phase 1 QA & CI Status Reconciliation (Pre-Acceptance Gate)

- **การอัปเดตสถานะตามผล CI ล่าสุด (Owner/CI-Reported `PASS` on Java 21 / Firestore Emulator):**
  - สภาพแวดล้อม CI ล่าสุดมี **Java 21 / Firestore Emulator** และรัน `npm run test:rules` (`src/firestoreRules.test.js`) ผ่านครบทั้ง **5/5 tests** (owner CRUD on `food_records`, cross-user/unauthenticated/unknown-collection denial, `uid`/field-type/>30-key create rejection, `runtime_error_logs` create-only rules, และ `firestore.rules.migration` legacy read rule)
  - สถานะใน `implementation/QA_CHECKLIST.md`, `implementation/IMPLEMENTATION_ROADMAP.md`, `implementation/TASKS/00-task-index.md` และ `implementation/TASKS/P1-data-and-account-integrity.md` ถูกปรับให้แยกความจริงระหว่าง **CI (Java 21 พร้อมและผ่าน `G-05` 5/5)** กับ **Local Workspace (ไม่มี Java 21 จึงข้าม 5 เคสใน `src/firestoreRules.test.js`)**
- **แยกขอบเขตสิ่งที่ไม่ครอบคลุมโดย 5 Rules Tests ใน CI และยังต้องปิดก่อนรับรอง Phase 1:**
  1. **Browser QA ด้วยบัญชีจริง 2 บัญชี (Manual — Pending Acceptance):** ทดสอบ `Account A → Logout → Account B`, `Preview → Login` และ `Login → Preview` บนเบราว์เซอร์จริง เพื่อยืนยันว่าไม่มีข้อมูล DOM (`#r-name`, `#st-*`, lists) หรือ storage ของบัญชีเดิมหลงเหลือ (`QA-P1-03-01/04/05`, `QA-P1-04-02/05`, `RT-01`)
  2. **Duplicate Submit / Offline บนเบราว์เซอร์จริง (Manual — Pending Acceptance):** แม้ Unit tests (`src/batch.test.js`) ผ่านแล้ว แต่ยังต้องยืนยันพฤติกรรม UI lock, ข้อความ error และ Modal draft/selection retention บน Modal ทั้ง 7 โมดูล (`expense`, `inventory`, `care`, `remindLog`, `reminders`, `food`, `lab`) ในเบราว์เซอร์จริง (`QA-P1-01-01..06`, `QA-P1-01-05-UNIT`)
  3. **Phase 1 Emulator Persistence Integration Tests (`NOT EXECUTED`):** 5 tests ใน `src/firestoreRules.test.js` ทดสอบเฉพาะ Security Rules เท่านั้น ยังไม่ได้เขียนหรือรัน Emulator integration tests สำหรับ persisted retry, partial chunk success และ legacy-ID collision (`QA-P1-01-05-EMU`, `QA-P1-02-05/06/08/09`, `RT-12` persisted cases) — ปรับสถานะจากเดิม `BLOCKED` (ขาด Java 21) เป็น `NOT EXECUTED` เพราะ CI Emulator พร้อมใช้งานแล้ว

---

## [2026-12-06] Phase 1 Implementation & Verification (`T-P1-01`..`T-P1-04` — Real Code & Unit Tests)

- **Scope Executed:** ดำเนินการแก้ไขเฉพาะขอบเขต **Phase 1 (`T-P1-01` ถึง `T-P1-04`)** โดยไม่แตะงาน Phase 2–6, ไม่แก้ไข `firestore.rules`, ไม่แตะ Firebase Console/Production, และไม่แก้ไข `implementation/AUDIT_REFERENCE/` หรือ `docs/Track-Me-Complete-Architecture-Audit v2.xlsx`
- **โมดูลใหม่ที่สร้าง (`src/`):**
  - `src/batch.js` (`T-P1-01`, `T-P1-02`): `MAX_BATCH_OPS = 400`, `createSubmitLock`, `runWithSubmitLock`, `chunkBatchOperations`, `commitChunkedOperations` (await chunk commits ตามลำดับ + แนบ `err.batchMeta` + ตรวจ epoch ระหว่างคิว), `SessionTransitionError`, `isSessionTransitionError`, `canonicalImportValue`, `stableHashPair`, `buildDeterministicImportId`, `assignDeterministicImportIds`, `planSafeImportWrites`
  - `src/storageIsolation.js` (`T-P1-04`): Complete 27-Entry `BROWSER_STORAGE_INVENTORY` (12 Account-level, 3 Device-level, 3 Shared/global, 9 Uncertain), UID-scoped helpers สำหรับ `trackme-reminder-dismissed:${uid}`, `trackme-reminder-notified:${uid}`, `trackme_last_overview_range:${uid}`, non-destructive `quarantineLegacyGlobalKeys()` (`trackme_legacy_storage_backup_v1`) + `rollbackLegacyGlobalKeys()`, `clearPreviewScopedStorage()`, และรายการ `UNTOUCHED_UNCERTAIN_KEYS`
- **โมดูลที่มีอยู่เดิมที่ปรับปรุง (`src/`):**
  - Core Lifecycle & Storage: `src/state.js`, `src/auth.js`, `src/app.js`, `src/overviewLogic.js`, `src/overviewCharts.js`, `src/period.js`, `src/periodStats.js`, `src/summary.js`, `src/settings.js`, `src/reports.js`, `src/dashboard.js`, `src/weekly.js`, `src/home.js`
  - Batch/Submit/Epoch Hardening: `src/expense.js`, `src/inventory.js`, `src/care.js`, `src/remindLog.js`, `src/reminders.js`, `src/food.js`, `src/lab.js`, `src/body.js`, `src/foodHistory.js`, `src/hiwpinto.js`, `src/backup.js`, `src/migrate.js`, `src/profile.js`
- **ชุดทดสอบใหม่ที่เพิ่ม (`src/`):**
  - `src/batch.test.js` (`7` tests): submit lock concurrency/error-unlock, chunk boundary `400`/`401`/`805`, sequential commit + middle-chunk `batchMeta` + epoch abort, declarative `set`/`update`/`delete` descriptors, deterministic ID / row-reordering / identical-row occurrence disambiguation / collision & legacy safeguard (`planSafeImportWrites`), และ static scan ยืนยันว่าไม่มี un-chunked `writeBatch()` ใน non-test `src/`
  - `src/migrate.test.js` (`5` tests): ตรวจ `planLegacyRoomMigration()` และ UI `run` ใน `src/migrate.js` ครบทั้ง Skip เอกสารที่เนื้อหาเหมือนกัน, แจ้ง Collision และห้ามเขียนทับเมื่อเนื้อหาต่างกัน, ซ่อน/ล็อกปุ่มลบต้นทางเมื่อพบ Collision หรือมี Invalid records ที่ถูกข้าม (`skippedInvalid > 0`), และอนุญาตลบต้นทางเฉพาะเมื่อยืนยันครบทุกรายการ
  - `src/accountIsolation.test.js` (`3` tests): epoch invalidation สำหรับ stale Account A callback หลังเปลี่ยนเป็น B, `Account A -> Logout -> Preview -> Account B` (`auth.js` `enterPreviewMode`/`exitPreviewMode`, `clearSummaryCache`, `resetCoreState`, `runAccountResetHooks`), และ hook registration/teardown
  - `src/storageInventory.test.js` (`6` tests): ตรวจสอบครบ 27 entries ใน inventory และคีย์ทั้งหมดใน `src/*.js`, UID scoping + whitespace rejection, แยกทดสอบชัดเจนทั้งกรณีบันทึก Backup สำเร็จแล้วจึงลบพร้อม `rollbackLegacyGlobalKeys()`, กรณีไม่มี `localStorage` (`!local`) ต้องไม่ลบ `sessionStorage`, กรณี `localStorage.setItem()` ล้มเหลวต้องไม่ลบทั้ง `localStorage` และ `sessionStorage`, `clearPreviewScopedStorage()`, และยืนยันว่า `UNTOUCHED_UNCERTAIN_KEYS` ทุกคีย์คงเดิม 100% ตาม `DEC-06 B`
- **ผลการรันตรวจสอบจริงล่าสุด (`2026-12-06`, Exit Code `0`):**
  - `npm run lock:check` -> `PASS` (`1234` entries, `0` missing optionalDependencies)
  - `npm run lint` -> `PASS` (`0 errors, 0 warnings`)
  - `npm test` -> `PASS WITH LIMITATION` (`314 passed | 5 skipped` across `53 passed | 1 skipped (54)` files; ข้าม 5 เคสใน `src/firestoreRules.test.js` เนื่องจากไม่มี Java 21 / Firestore Emulator)
  - `npm run build` -> `PASS` (`262 modules`; Entry `558.38 kB` / `153.61 kB` gz; Firestore `698.58 kB` / `182.43 kB` gz; CSS `175.77 kB` / `32.98 kB` gz; PWA `68 entries / 3,068.45 KiB`)
- **ข้อจำกัด ปัญหาที่ยังค้าง และสิ่งที่เจ้าของโปรเจกต์ต้องดำเนินการต่อ (สรุปอัปเดตก่อนรับรอง Phase 1):**
  1. **CI vs Local Workspace & Phase 1 Emulator Integration:** ใน CI ล่าสุดมี Java 21 / Firestore Emulator และรัน `npm run test:rules` (`src/firestoreRules.test.js`) ผ่านครบ 5/5 เคสแล้ว (`G-05`), ส่วน Local Workspace ยังไม่มี Java 21 และชุดทดสอบ Phase 1 Emulator persistence integration (`QA-P1-01-05-EMU`, `QA-P1-02-05/06/08/09`, `RT-12` persisted cases) ยังอยู่ในสถานะ `NOT EXECUTED`
  2. **Manual 2-Account & Browser UI Verification (Pending Pre-Acceptance):** ยังต้องทดสอบในเบราว์เซอร์จริงด้วยบัญชีทดสอบ 2 บัญชี (`Account A → Logout → Account B`, `Preview → Login`) และทดสอบ Duplicate Submit / Offline + Modal Draft Retention บน 7 โมดูล เพื่อปิดข้อจำกัดของ `QA-P1-01-*`, `QA-P1-03-01/04/05`, และ `QA-P1-04-02/05`
  3. **DEC-06 Follow-up Owner Decisions:** คีย์กลุ่ม `Uncertain` ทั้ง 9 กลุ่ม (โดยเฉพาะ `INV-26` `trackme_ai_chat_*` และ `INV-19`/`INV-21`/`INV-25`) ถูกคงเดิมไว้ทั้งหมดตาม `DEC-06 B` — ต้องรอ Owner Decision เฉพาะรายคีย์หากต้องการแยกหรือย้ายในรอบถัดไป
  4. **Phase 2–6 Stop-Gate:** ยังไม่ได้รับอนุมัติให้เริ่ม Phase 2 หรือ Phase ถัดไป และยังไม่มีการแก้หรือ Deploy `firestore.rules`

---

## [2026-12-06] Owner Decision Register — DEC-01..DEC-06 (7 decisions)

- Owner confirmed: `DEC-01=B`, `DEC-02A=B`, `DEC-02B=B`, `DEC-03=A`, `DEC-04=B`, `DEC-05=A2`, `DEC-06=B`.
- Decision rationale, behavioral requirements, and linked Task scope are recorded in `IMPLEMENTATION_ROADMAP.md` §4.
- `DEC-05 A2`: one integrated workflow covers Rules specification, Repository Emulator testing, read-only Production parity, review, and Deployment Package preparation. No separate DEC-05 approval is required to run Emulator tests; Phase authorization and environment readiness still apply. Explicit Owner approval is mandatory before any Production Rules change/deployment.
- `DEC-06 B`: complete inventory/classification first; only confirmed keys may be changed/migrated. Uncertain keys must remain unchanged until a further explicit Owner decision.
- Governance/documentation update only; no source implementation, QA execution, Firebase Rules, Production data, or deployment is claimed.

---

## [2026-12-06] Phase 0 Handoff Acceptance & Phase 1 Authorization

- **Phase 0 Handoff:** Owner Acceptance received; status `ACCEPTED` following Final Cross-Document Review `PASS` with `0 Blocking Findings` and four non-blocking observations accepted for routine maintenance.
- **Phase 1 Authorization:** Explicit Owner instruction received to begin Phase 1; status `AUTHORIZED` as of 2026-12-06.
- **Authorized workstream:** `T-P1-01` through `T-P1-04` within the approved Phase 1 scope: batch commit lifecycle, chunking/idempotency, account-transition reset, and browser-storage isolation.
- **DEC-06 restriction:** `T-P1-04` may begin read-only complete storage inventory, classification, and backup/rollback planning. Do not change, migrate, delete, or reclassify any `Uncertain` key until DEC-06 receives an explicit Owner Decision.
- **Owner Decisions:** The seven decisions (`DEC-01`, `DEC-02A`, `DEC-02B`, `DEC-03`, `DEC-04`, `DEC-05 A2`, `DEC-06`) were explicitly confirmed by the Owner on 2026-12-06 and are recorded in the Roadmap Owner Decision Register. Their acceptance does not authorize Phase 2–6 or Production changes.
- **Separate gates preserved:** Phase 2–6 remain unauthorized; Firebase Production Rules changes/deployment, Production data changes, and deployment remain outside this authorization.
- **This record update:** Documentation-only governance update. No source code, QA result, Firebase Rules, Production data, or deployment was changed or verified by this record update.

---

## [2026-12-06] Phase 0 Documentation Revision 6 (Documentation-Only — Merged)

- **Starting point:** verified Revision 5 merge into `main` via GitHub PR #29; merge commit `1908e77e2d917522a3402fff87c42280e7cb4231`.
- **Working branch:** `docs/phase-0-revision-6`.
- **Pull Request:** [#30 — Docs: Phase 0 Revision 6 — Independent review cleanup](https://github.com/Puckwarin/track-me/pull/30) (merged into `main`; merge commit `c06e299e6062bda9ef206af731aa7cbcb8ca3c98`).
- **Scope:** correct Revision 5 merge metadata; update mobile input evidence to reflect the actual `0.875rem` CSS rules and conflicting `docs/DESIGN_SYSTEM.md` statements; correct the `stableLegacyExpenseId` source line reference and explicitly list additional reminder batch callsites for T-P1-02 review. QA execution statuses and Owner Decisions were preserved.
- **Authorization:** documentation-only changes under `implementation/`; no source code, Firebase Rules, Firebase Console changes, production data, deployment, or Phase 1–6 implementation work was authorized.
- **Source baseline:** remains `v6.10.2`, pinned to `0fde16c05d58bd8f018c58ff441f35229c528086`.
- **No tests/build/lint were run:** this revision changes documentation only. Runtime, Emulator, binary workbook, and live Production Rules verification remain outside this revision's scope.

---

## [2026-12-06] Phase 0 Documentation Revision 7 (Documentation-Only — Final Post-Merge Metadata Sync — Merged)

- **Starting point:** verified Revision 6 merge into `main` via GitHub PR #30; merge commit `c06e299e6062bda9ef206af731aa7cbcb8ca3c98`.
- **Working branch:** `docs/phase-0-revision-7`.
- **Pull Request:** [#31 — Docs: Phase 0 Revision 7](https://github.com/Puckwarin/track-me/pull/31) (merged into `main`; merge commit `8353a28df2cd0e467d161f85223f67accf3b2ce3`).
- **Scope:** final post-merge metadata synchronization in the Master Instructions, Implementation Log, and Roadmap. No QA execution result, Owner Decision, Task requirement, audit finding, or source baseline was changed.
- **Authorization:** documentation-only changes under `implementation/`; no source code, Firebase Rules, Firebase Console changes, production data, deployment, or Phase 1–6 implementation work is authorized.
- **Source baseline:** remains `v6.10.2`, pinned to `0fde16c05d58bd8f018c58ff441f35229c528086`.
- **No tests/build/lint were run:** this revision changes documentation metadata only. This sync does not constitute Phase 0 Handoff Acceptance or Phase 1 Authorization.

---

## [2026-12-06] Phase 0 Documentation Revision 5 (Documentation-Only — Merged)

- **Starting point:** verified Revision 5 merge into `main` via GitHub PR #29; merge commit `1908e77e2d917522a3402fff87c42280e7cb4231`.
- **Working branch:** `docs/phase-0-revision-6`.
- **Pull Request:** pending creation after documentation validation.
- **Scope:** correct Revision 5 merge metadata; update mobile input evidence to reflect the actual `0.875rem` CSS rules and the conflicting `docs/DESIGN_SYSTEM.md` statements; correct the `stableLegacyExpenseId` source line reference and explicitly list the additional 450-operation reminder batch callsites for T-P1-02 review. Preserve all QA execution statuses and Owner Decisions unless source evidence requires a correction.
- **Authorization:** documentation-only changes under `implementation/`; no source code, Firebase Rules, Firebase Console changes, production data, deployment, or Phase 1–6 implementation work is authorized.
- **Source baseline:** remains `v6.10.2`, pinned to `0fde16c05d58bd8f018c58ff441f35229c528086`.
- **No tests/build/lint were run:** this revision changes documentation only. Runtime, Emulator, binary workbook, and live Production Rules verification remain outside this revision's scope.

---

## [2026-12-06] Phase 0 Documentation Revision 5 (Documentation-Only — Merged)

- **Starting point:** verified `main` at Revision 4 merge commit `9f22ecd2f9970d0c9a7d85faf090b944ddb646c3` (GitHub PR #28).
- **Working branch:** `docs/phase-0-revision-5`.
- **Pull Request:** [#29 — Docs: Phase 0 Revision 5 — Gate and QA consistency](https://github.com/Puckwarin/track-me/pull/29) (merged into `main`; merge commit `1908e77e2d917522a3402fff87c42280e7cb4231`).
- **Scope:** align current Revision/Merge metadata; separate Phase 0 Handoff acceptance from Phase 1 authorization; scope Owner Decisions to their linked Tasks/Phases; repair QA Checklist table structure; split and cross-reference mixed Regression scenarios (RT-01, RT-09, RT-13, RT-18, RT-16); distinguish RT-15 offline/reconnect from RT-16 multi-tab; separate Repository Rules Emulator testing, read-only Production Rules parity, and Production deployment authorization; add explicit QA cases for Workout/Planner persistence and Production Rules read-only parity.
- **Authorization:** documentation-only changes under `implementation/`; no source code, Firebase Rules, Firebase Console changes, production data, deployment, or Phase 1–6 implementation work is authorized.
- **Files revised:** `MASTER_INSTRUCTIONS.md`, `IMPLEMENTATION_LOG.md`, `IMPLEMENTATION_ROADMAP.md`, `QA_CHECKLIST.md`, `TASKS/00-task-index.md`, and `TASKS/P1-data-and-account-integrity.md` through `TASKS/P6-external-device-qa.md` (11 files total; no `AUDIT_REFERENCE/` files).
- **Source baseline:** remains `v6.10.2`, pinned to `0fde16c05d58bd8f018c58ff441f35229c528086`.
- **Audit Reference:** used the Markdown conversion `implementation/AUDIT_REFERENCE/track_me_complete_architecture_audit_v2.md` for text cross-reference; the binary XLSX was not modified and its workbook formatting/formulas were not independently audited.
- **No tests/build/lint were run:** this revision changes documentation only. QA statuses were adjusted only where the current Workspace has a confirmed blocker (for example, Emulator-dependent `QA-P6-01-01`); unexecuted tests with no confirmed blocker remain `NOT EXECUTED`.

---

## [2026-12-06] Phase 0 Documentation Revision 4 (Documentation-Only — Merged)

- **Starting point:** default branch `main` at verified merge commit `46023ca9ac88155184584deb8ef77d1a87465eb1` (Revision 3 PR #27).
- **Merge verification:** GitHub PR #28 merged Revision 4 into `main`; source branch `docs/phase-0-revision-4`, reviewed head `7f1de039170f73c0cce6de9ee9e0f16691083fba`, merge commit `9f22ecd2f9970d0c9a7d85faf090b944ddb646c3.
- **Working branch:** `docs/phase-0-revision-4`.
- **Scope:** correct the stale RT-19 coverage sentence in T-P5-04; split QA-P1-01-05 into independently reportable Unit (`NOT EXECUTED`) and Emulator (`BLOCKED`) cases; add explicit QA IDs to T-P2-02, T-P2-03 and T-P6-04; distinguish T-P2-02 static audit from Emulator boundary in the Roadmap; and correct current merge/gate metadata while preserving historical revision records.
- **Authorization:** documentation-only changes under `implementation/`; no source code, Firebase Rules, Firebase Console, production data, deployment, or Phase 1–6 implementation work is authorized.
- **Source baseline:** remains `v6.10.2`, pinned to `0fde16c05d58bd8f018c58ff441f35229c528086`.
- **No tests/build/lint were run:** this revision changes documentation only. QA statuses remain unchanged except that the mixed QA-P1-01-05 scenario is now explicitly split into `NOT EXECUTED` and `BLOCKED` subcases.

---

## [2026-12-06] Phase 0 Documentation Revision 3 (Documentation-Only — Merged)

- **Revision 3 review branch/head:** `docs/phase-0-revision-3` at `be0fe56550c70a271aaa596e74b112dad6087c15`.
- **Earlier review-history reference:** `docs/phase-0-owner-review` at `a00313256ddb8700af1864c4602e44ae8e307a70` is an earlier branch/head in the package history, not the Revision 3 PR source head.
- **Merge verification:** GitHub PR #27 (`Docs/phase 0 revision 3`) merged into default branch `main`; merge commit `46023ca9ac88155184584deb8ef77d1a87465eb1`. GitHub compare confirms `main` is identical to this merge commit at the time of Revision 4 preparation.
- **Scope:** split compound Phase 6 QA rows into independently reportable scenarios; map `RT-01` into `T-P6-01`; separate runnable unit-test status from Emulator-blocked portions for `RT-02`, `RT-12` and `RT-13`; map compound `RT-20`; align Phase 3 and Phase 5 task specs with their explicit QA test IDs; align Phase 4 Reports and CSV task acceptance cases with distinct QA IDs (`QA-P4-01-01..03`, `QA-P4-02-01..08`); split `RT-13` static key-count and Emulator boundary status; correct `RT-20` CSV cross-reference and `DQ-12`; correct expense batch evidence to distinguish the awaited Statement-import caller from unawaited commit callsites; clarify four evidence layers; compare the Markdown Audit Reference against the implementation crosswalk and isolate unassigned Audit tests `T-08`/`T-09`.
- **Files changed:** `implementation/MASTER_INSTRUCTIONS.md`, `implementation/IMPLEMENTATION_ROADMAP.md`, `implementation/IMPLEMENTATION_LOG.md`, `implementation/QA_CHECKLIST.md`, `implementation/TASKS/00-task-index.md`, `implementation/TASKS/P1-data-and-account-integrity.md`, `implementation/TASKS/P2-validation-and-rules.md`, `implementation/TASKS/P6-external-device-qa.md`.
- **No source code, Firebase Rules, Firebase Console, Production data, or Audit Reference workbook was changed. No code tests/build/lint were run because this revision changes documentation only.
- **Audit Reference review:** `implementation/AUDIT_REFERENCE/track_me_complete_architecture_audit_v2.md` was fetched and read at this revision; it is the Markdown conversion of the Audit Workbook content used for text-based cross-reference review. The binary `.xlsx` was not fetched or modified. The review found that original Audit tests `T-08` (AI Assistant) and `T-09` (data mutations) had no explicit QA execution rows, while `RT-19` incorrectly grouped all `T-01`..`T-12` under Mobile UX. Revision 3 follow-up records `T-08`/`T-09` as separate QA-only items and narrows `RT-19` to mobile UX scope. This does not claim cell-format/style equivalence with the `.xlsx`.

---

## [2026-12-05] Phase 0 Documentation Revision 2 (Documentation-Only)

- **Branch:** `docs/phase-0-owner-review`; starting head `897ec472db364d27cc9feb003394fc55c47d90ce`.
- **Pinned source baseline:** parent commit `0fde16c05d58bd8f018c58ff441f35229c528086` (`v6.10.2`); branch head is the documentation-package commit, not a source-code baseline.
- **Revision scope:** clarified the app-defined 30-key Rules policy, downgraded deployed-rules claims to owner-reported/unverified because the referenced snapshot is not included in this branch, reconciled RT/QA status wording, and clarified operation-count and CSV serialization criteria.
- **Files revised:** `implementation/MASTER_INSTRUCTIONS.md`, `implementation/IMPLEMENTATION_ROADMAP.md`, `implementation/IMPLEMENTATION_LOG.md`, `implementation/QA_CHECKLIST.md`, `implementation/TASKS/00-task-index.md`, `implementation/TASKS/P1-data-and-account-integrity.md`, `implementation/TASKS/P2-validation-and-rules.md`, `implementation/TASKS/P4-reports-and-exports.md`, `implementation/TASKS/P5-ux-spec-and-copy.md`, `implementation/TASKS/P6-external-device-qa.md`.
- **Audit workbook limitation:** `docs/Track-Me-Complete-Architecture-Audit v2.xlsx` remains unchanged and was not read during this revision; the GitHub text reader cannot return binary workbook contents. Markdown Audit Reference was reviewed.

---

## [2026-12-05] Phase 0 Documentation Revision 1 (Documentation-Only)

- **Scope Executed:** แก้ไขเฉพาะเอกสาร Markdown ภายใต้ `implementation/` ตาม Consolidated Revision Request โดยไม่มีการแก้ไขไฟล์ซอร์สโค้ด (`src/*`), `index.html`, `package.json`, lockfile, `firestore.rules`, Firebase Production, หรือเอกสารอ้างอิงเดิม (`implementation/AUDIT_REFERENCE/track_me_complete_architecture_audit_v2.md` และ `docs/Track-Me-Complete-Architecture-Audit v2.xlsx`)
- **Additional Source Inspections Performed (Read-Only):**
  - คำสั่ง: `grep -rnE "localStorage|sessionStorage" src --exclude="*.test.js" --exclude-dir=node_modules --exclude-dir=dist` (Cwd: `/app/applet`, exit code `0`) — ยืนยันคีย์เพิ่มเติมในซอร์สโค้ดจริง เช่น `reminder_notified` (`src/period.js:359-360`), `period_remind_days`/`remind_days` (`src/periodStats.js:18-33`), `trackme-vapid-key` (`src/push.js`), `trackme_nutrition_v1` (`src/nutrition.js`), `trackme_ex_media_v1` (`src/exerciseMedia.js`), `trackme_food_search_v1` (`src/foodsearch.js`), และ `onboarding` (`src/onboarding.js`) เพื่อใช้ปรับปรุงขอบเขต `T-P1-04`
  - อ่านไฟล์แบบ read-only: `src/period.js:335-364`, `src/periodStats.js:1-45`, `src/sync.js:60-100`, `src/food.js:945-970, 2170-2195`
- **Files Revised:**
  - `implementation/MASTER_INSTRUCTIONS.md`
  - `implementation/IMPLEMENTATION_ROADMAP.md`
  - `implementation/TASKS/00-task-index.md`
  - `implementation/TASKS/P1-data-and-account-integrity.md`
  - `implementation/TASKS/P2-validation-and-rules.md`
  - `implementation/TASKS/P3-preview-and-state.md`
  - `implementation/TASKS/P4-reports-and-exports.md`
  - `implementation/TASKS/P5-ux-spec-and-copy.md`
  - `implementation/TASKS/P6-external-device-qa.md`
  - `implementation/QA_CHECKLIST.md`
  - `implementation/IMPLEMENTATION_LOG.md`

---

## [2026-12-04] Phase 0 Baseline & Source Evidence Verification (`v6.10.2`)

- **Current Source Baseline:** `v6.10.2` (ตรวจสอบตรงกันระหว่าง `package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`, `docs/PERFORMANCE.md`); source commit ที่ปักหมุดคือ `0fde16c05d58bd8f018c58ff441f35229c528086` (branch head ก่อน Revision 2: `897ec472db364d27cc9feb003394fc55c47d90ce`)
- **Automated Commands Baseline (`v6.10.2`, 2026-12-04 — Prior to Phase 0 docs; zero `src/` changes since):**
  - `npm run lock:check` -> `PASS` (`0` errors)
  - `npm run lint` -> `PASS` (`0 errors, 0 warnings`)
  - `npm test` -> `PASS WITH LIMITATION` (`293 passed | 5 skipped` across `49 passed | 1 skipped (50)` files; `src/firestoreRules.test.js` skipped 5 tests because Java runtime is unavailable locally)
  - `npm run build` -> `PASS` (`260 modules`; Entry JS `540.49 kB` / `148.24 kB` gz; Async Firestore chunk `698.58 kB` / `182.43 kB` gz; CSS `175.74 kB` / `32.97 kB` gz; PWA precache `68 entries / 3,036.80 KiB`)
  - `npm run test:rules` -> `BLOCKED` (cannot execute without Java / Firestore Emulator)
- **Evidence Limitations & Provenance Notes (Recorded Transparently):**
  - **Git Metadata:** Local workspace (`/app/applet`) ไม่มี `.git/` directory จึงไม่สามารถตรวจสอบ Git commit hash / revision ID / local git tags ด้วยคำสั่ง `git` ในเครื่องนี้ได้ (ระบุเฉพาะเวอร์ชัน `v6.10.2` จากไฟล์โปรเจกต์ใน workspace และประวัติการอ้างอิง commit `c37a1075...` ใน Audit Reference)
  - **Deployed Firestore Rules (`AR-09`):** ข้อมูลรายละเอียด Active Production Rules มาจากการที่ **เจ้าของโปรเจกต์เป็นผู้ส่งข้อมูลและยืนยันให้เทียบ** — **AI Agent ไม่ได้เข้าถึงหรือตรวจสอบ Firebase Console โดยตรง**
  - **Real Devices & Dual Accounts (`DQ-01..12`, `RT-01`, `RT-15..20`):** ยังไม่ได้รันทดสอบ (`NOT EXECUTED` / `BLOCKED`)

### สรุปหลักฐานโค้ด `v6.10.2` ที่ตรวจพบจริงระหว่าง Phase 0
1. **Batch Commit Audit (`writeBatch` / `.commit()`):** พบ unawaited commits ใน `src/expense.js` (`saveBatchExpenseRecords: L184-190`; Statement-import caller awaits it at `L1196-1205`; unawaited budget batch `L1268` and recurring-rules batch `L1377`), `src/inventory.js` (`L301`), `src/care.js` (`L378`), `src/remindLog.js` (`L440, 462, 485`), `src/reminders.js` (`L421, 517`), `src/food.js` (`L699, 1606, 1881, 2089, 2118, 2155, 2348`), `src/lab.js` (`L279, 371`) และขาด chunking ใน `src/inventory.js:295-301` กับ `src/care.js:375-378`
2. **State, Account & Storage Audit:** `src/settings.js:601-611` (`refreshAccount`), `src/reports.js:124` (`#r-name`), `src/state.js:36` (`on`), non-UID keys และ `src/overviewLogic.js:611` (ใช้ `${uid}:${count}` ภายใน JSON แล้ว)
3. **Preview, Reports & CSV Audit:** `src/reports.js:172` (`state.demoFoodRecords`), `src/summary.js:2` (`./demo.js`), `src/reports.js:355, 432` (`note || title` / `title` แทน `merchant`), `src/util.js:71-74` (`csvCell`)
4. **UX & Spec Diff vs Audit Reference:** `src/care.js:742` & `src/services/localAssistant.js:506` (`"น้องหมา"`), `src/expenseLogic.js:180` (`predictedNextDate`), `src/style.css:518, 939, 1034, 1415, 2263`, และเลขบรรทัด `src/app.js` (`startData` `L782-903`, `on('auth')` `L905-935`)
