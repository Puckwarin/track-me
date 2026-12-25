# QA CHECKLIST — Track Me Remediation Program (`v7.0.0`; Phase 0 Historical Baseline `v6.10.2`)

> **Test Status Policy (Strict — ใช้เฉพาะ 5 สถานะตรงตัวต่อไปนี้เท่านั้น):**
> - `PASS` = รันทดสอบจริงในขอบเขตที่ระบุแล้วและผ่าน (ระบุข้อจำกัดของสภาพแวดล้อม เช่น Harness/Mocked Firestore หรือ Local skip Emulator ไว้ในคอลัมน์ Notes/หมายเหตุ)
> - `FAIL` = รันทดสอบจริงแล้วและไม่ผ่าน
> - `BLOCKED` = ยังรันไม่ได้เนื่องจาก Blocker ที่ระบุชัดเจนและยืนยันว่าเป็นอุปสรรคใน environment/authorization ปัจจุบัน (เช่น ไม่มี Java 21 ในเครื่อง, ไม่มี staging test accounts, ไม่มี dated Production Rules snapshot)
> - `NOT RUN` = ยังไม่ได้รันทดสอบ (ห้ามเปลี่ยนเป็น `PASS` จากการอ่านโค้ด)
> - `NOT APPLICABLE` = รายการไม่เกี่ยวข้องหรือไม่สามารถใช้กับขอบเขตปัจจุบันได้พร้อมระบุเหตุผลชัดเจน

---

## 1. Automated & Build Quality Gates (Phase 2 Remediation Snapshot — Updated `2026-12-09` on `v7.0.0`; Prior Phase 1 Snapshot `2026-12-07`)

| Gate ID | คำสั่ง | ประเภท | ผลที่สังเกตได้จริง (Owner-Reported Local + CI run `#238`) | Test Status | ข้อจำกัด / หมายเหตุ |
| --- | --- | --- | --- | --- | --- |
| **G-01** | `npm run lock:check` | Automated | `1234` entries; `0` missing optionalDependencies (`0` errors) | `PASS` | Lockfile ตรงกับ `package.json` (`v7.0.0`) ไม่มี package ใหม่เพิ่มใน Phase 2 |
| **G-02** | `npm run lint` | Automated | `0 errors, 0 warnings` | `PASS` | Static ESLint ครอบคลุมไฟล์ Phase 1–2, F-08 write reliability, Hiwpinto multi-week sync และชุดทดสอบทั้งหมด |
| **G-03** | `npm test` | Automated (Unit + UI-handler harness — Local Workspace) | Owner-reported pre-follow-up local run (`2026-12-09`): `391 passed | 13 skipped (404)` (`57 passed | 2 skipped (59)` files), including `phase2WriteReliability.test.js` (`9` tests at that point) | `PASS` | Follow-up CI run #238 includes the additional Body delete reliability test: coverage `392 passed | 13 skipped (405)`; Local Workspace still skips 13 Emulator tests because Java 21 is unavailable. FakeElement harness is not Live Browser QA. |
| **G-04** | `npm run build` | Automated (Build) | ตรวจสอบผ่าน Vite production build (`262 modules`, Entry JS `561.60 kB` / `154.26 kB` gz, PWA precache `68 entries`, `3096.28 KiB`) | `PASS` | คงการ split `firebase/firestore` เป็น async chunk; ไม่ใช่หลักฐาน FCP/LCP บนอุปกรณ์จริง |
| **G-05** | `npm run test:rules` และ `npm run test:persistence` | Firestore Rules & Persistence Emulator (separate CI steps) | Phase 2 GitHub Actions [run `#238`](https://github.com/Puckwarin/track-me/actions/runs/48303127477) at `20e202058de2fbb571e73e26c10385802634e264`: Coverage `392 passed / 13 skipped`, Rules Emulator `7/7 PASS`, Persistence Emulator `6/6 PASS`, Lint/Build PASS; Pages artifact upload & deploy skipped | `PASS` | Local Workspace still has no Java 21 so its 13 Emulator tests remain skipped; this CI result does not replace Live Browser QA or Production Rules Parity. |

> **สรุปสิ่งที่ยังต้องปิดก่อนรับรอง Phase 1 (สถานะล่าสุด `2026-12-07`):**
> 1. **Live Browser QA ด้วยบัญชี staging 2 บัญชี:** `NOT RUN` (`BLOCKED: No staging test accounts available`); DOM harness (`src/phase1UiIntegration.test.js`) ไม่ได้ยืนยัน Firebase Auth, real browser หรือ real Firestore account isolation (`QA-P1-03-01/04/05`, `QA-P1-04-02/05`, `RT-01`)
> 2. **Duplicate Submit / Error & Modal Draft Retention บน 7 โมดูล:** `FakeElement` harness ขับ module handlers ครบ 7 โมดูลและตรวจ mocked commit rejection/duplicate guard/retry; แต่ตั้ง `navigator.onLine = false` โดยตรงเฉพาะ expense และ food. Harness/Emulator ไม่ทดแทน Live Browser QA (`QA-P1-01-01..06`, `QA-P1-01-05-UNIT`)
> 3. **Phase 1 Emulator Persistence Integration Tests:** `PASS` (`5/5` ใน CI run `#198` บน tested commit `18141bbe8999f03c67e00d185f338ba0331d621d`: partial-chunk `405` ops retry `[400, 5]`, deterministic re-import, legacy ID safeguards, compatibility round-trip); แยกจากเคสที่ skip ใน Local `npm test` (`QA-P1-01-05-EMU`, `QA-P1-02-05/06/08/09/10`, `RT-12`)

### Targeted Remediation Regression Matrix — P1-R1..R3

| Finding | Regression evidence | Actual result |
| --- | --- | --- |
| **P1-R1 — Care save account isolation** | `src/uiStandardizationPhase3.test.js`: A failure rollback isolation, A success isolation, stale-finally lock isolation; existing same-session failure test verifies rollback still works | `PASS` (Vitest; same-session rollback + account transition cases) |
| **P1-R2 — Pet-food scan modal session binding** | `src/phase1UiIntegration.test.js`: A→B Save/Fill, logout Save, Preview Fill/Save, current-session Fill, stale scan callback, and pending Save completion after transition | `PASS` (Limitation: custom `FakeElement` harness; Live Browser QA `NOT RUN`) |
| **P1-R3 — Batch limit enforcement** | `src/batch.test.js`: maxOps `400/401/500`, `apply()` and `{ type, ref }` cost `401` rejection before batch creation, split `ops[]`/`_subOps`, ordering, and `400/401/805` boundaries | `PASS` (Vitest; sequential/partial-failure regression tests also pass) |

**Remediation commit:** `18141bbe8999f03c67e00d185f338ba0331d621d`. **CI:** [run `#198`](https://github.com/Puckwarin/track-me/actions/runs/47834761434) passed Coverage (`331 passed / 10 skipped`), Rules Emulator (`5/5`), Persistence Emulator (`5/5`), and Build. Deploy job and Pages artifact upload were skipped for this PR run.

### Account-Session Follow-up — commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd`

Local `npm test` and `npm run test:coverage` passed `335 / 10 skipped`; lint, build, lockfile check and diff whitespace check passed. The modal lifecycle, stale interaction, pending confirmation, care state isolation and lock-token regressions passed in Vitest/UI harness. CI [Run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227) for this exact SHA passed Coverage `335/10 skipped`, Rules Emulator `5/5`, Persistence Emulator `5/5`, and Build; Deploy and Pages artifact were skipped. Local Rules and Persistence Emulator commands did not execute because Java Runtime is unavailable. Runs `#198/#199` are not evidence for this commit.

### Owner-run Live Browser QA — `BLOCKED` (`NOT RUN`: No staging test accounts available)

**Safety gate:** ยังไม่ได้ทดสอบจริงเพราะไม่มี staging test accounts. Unit/UI harness และ Firestore Emulator ไม่ทดแทน browser/account-isolation QA. ใช้เฉพาะ staging/non-production Firebase project และบัญชีทดสอบที่ Owner จัดเตรียมไว้ แยกจาก Production data; ห้ามใช้หรือขอรหัสผ่านใน chat. เมื่อมีบัญชีจึงใช้ข้อมูลสังเคราะห์ที่ขึ้นต้น `QA-P1-<module>-<unique-id>` และลบเฉพาะข้อมูลทดสอบของตนหลังเก็บหลักฐาน

| Case | ขั้นตอน | Expected result / หลักฐาน |
| --- | --- | --- |
| Account A → Logout → Account B | ใน staging ลงชื่อเข้า A แล้วสร้าง marker สังเคราะห์หนึ่งรายการ; logout; ลงชื่อเข้า B และตรวจ list/report, drafts, selections และ browser storage | ไม่มี marker/state ของ A ใน B; logout ล้าง session state; เก็บภาพหน้าจอที่ปกปิดข้อมูลส่วนบุคคลและ record IDs แบบสังเคราะห์ |
| Pending async ระหว่างสลับบัญชี | ใน staging เปิด network throttling; เริ่ม save ใน A; ก่อน response กลับให้ logout และลงชื่อเข้า B; รอ callback เก่าจบ | callback เก่าห้ามเติม UI หรือเขียนข้อมูลใต้ B; ตรวจ list ของ B และ staging Firestore path/account ownership |
| Preview ↔ Login | ทดสอบ Preview → Login และ Login → Preview หาก UI รองรับ; ตรวจ Firestore network activity และข้อมูลแสดงผล | Preview ไม่เขียน production persistence และไม่มีข้อมูลบัญชีจริงปนใน preview; เมื่อเปลี่ยนโหมดไม่มีข้อมูลเก่าค้าง |
| Seven-module duplicate/error/offline | ทำซ้ำตามแถวด้านล่างทีละโมดูล; ใช้ draft สังเคราะห์, คลิก Submit ซ้ำขณะ pending, จากนั้นเปิด DevTools Offline แล้วคืน Online โดยไม่ reload ระหว่างมีงานค้าง | ระหว่าง pending ปุ่มถูก disable/guard; ไม่มี success feedback ก่อนยืนยัน; draft/selection คงอยู่เมื่อ error; หลัง reconnect มีข้อมูลเดียว ไม่ซ้ำ และ retry ทำได้. Firestore อาจ queue write ขณะ offline แทน reject: บันทึกสถานะ pending แล้วตรวจผลหลัง reconnect; ห้ามนับเป็น rejected-write retry หากไม่มี rejection จริง |

| Module | Staging flow ที่ใช้ |
| --- | --- |
| expense | วาง statement สังเคราะห์ใน Text Paste, เลือกรายการ แล้ว Import |
| inventory | เปิด import/review ของรายการสังเคราะห์ แล้ว Save |
| care | เปิด pet-food scan/review สังเคราะห์ แล้ว Save |
| remindLog | เลือกรายการสังเคราะห์ใน bulk review แล้ว Apply |
| reminders | เลือก reminder สังเคราะห์ใน bulk action แล้ว Apply |
| food | เลือก meal สังเคราะห์ใน bulk move แล้ว Move |
| lab | กรอก batch-entry สังเคราะห์ แล้ว Save |

---

## 2. Task Acceptance & Granular Test Case Matrix

| Test ID | Task ID | ประเภทการตรวจ | ขอบเขตสถานการณ์ทดสอบ (Test Scenario) | สภาพแวดล้อม / Blocker | Test Status |
| --- | --- | --- | --- | --- | --- |
| **QA-P1-01-01** | `T-P1-01` | Automated (Unit + DOM Integration) | Normal successful `batch.commit()` ครบทั้ง 7 โมดูล (`expense`, `inventory`, `care`, `remindLog`, `reminders`, `food`, `lab`) | Vitest (`src/batch.test.js` + `src/phase1UiIntegration.test.js` ขับ UI handlers ครบทั้ง 7 โมดูลบน mocked Firestore; ยังไม่ได้รันผ่าน Live Browser) | `PASS` |
| **QA-P1-01-02** | `T-P1-01` | Automated (Unit + DOM Integration) | `batch.commit()` rejection (error state แสดงชัดเจน, ไม่ toast สำเร็จปลอม) | Vitest (`src/batch.test.js` + `src/phase1UiIntegration.test.js` ยืนยัน `toast('err')` และปฏิเสธผลสำเร็จปลอมครบ 7 โมดูล; ยังไม่ได้รัน Live Browser) | `PASS` |
| **QA-P1-01-03** | `T-P1-01` | Automated (partial offline simulation) + Manual | Offline / network failure ระหว่าง batch commit | Vitest: explicit `navigator.onLine = false` อยู่ใน expense และ food เท่านั้น; อีก 5 modules ทดสอบ mocked commit rejection; Controlled Network ใน Browser จริงยังไม่ได้รัน | `PASS` |
| **QA-P1-01-04** | `T-P1-01` | Automated (Unit + DOM Integration) | Repeated submit attempts ขณะ commit แรกยัง pending อยู่ (prevent duplicate submissions) | Vitest (`src/batch.test.js` + `src/phase1UiIntegration.test.js` กดซ้ำขณะ pending gate ใน UI ครบ 7 โมดูล ยืนยัน `disabled = true` และ `commitCalls === 1`; Live Browser ยังไม่ได้รัน) | `PASS` |
| **QA-P1-01-05-UNIT** | `T-P1-01` | Automated (Unit + DOM Integration) | Safe-retry UI/state behavior after a mocked commit failure: unlock/re-enable retry, preserve drafts/selections, and do not report false success; persisted duplicate prevention is excluded from this unit-only case | Vitest (`src/batch.test.js` + `src/phase1UiIntegration.test.js` ยืนยัน unlock, คง modal/draft/selections และ retry สำเร็จครบ 7 โมดูล; Live Browser ยังไม่ได้รัน) | `PASS` |
| **QA-P1-01-05-EMU** | `T-P1-01` + `T-P1-02` | Emulator Integration | Retry after a failed/partially persisted import; verify stable identities and no duplicate persisted records (cross-reference `QA-P1-02-05`, `QA-P1-02-06`, `QA-P1-02-09`) | Firestore Emulator (`src/persistenceIntegration.test.js`; CI run `#198` on `18141bbe8999f03c67e00d185f338ba0331d621d`, 5/5 passed; Local Workspace ไม่มี Java Runtime) | `PASS` |
| **QA-P1-01-06** | `T-P1-01` | Automated (Unit + DOM Integration) | Draft & selection preservation (`pendingStatement`, modal inputs, `selectedKeys`, `selectedFoodIds`) หลัง fail ครบทั้ง 7 โมดูล | Vitest (`src/phase1UiIntegration.test.js` ขับ DOM interactions และตรวจ retention ครบทั้ง 7 โมดูล; Live Browser จริงยังไม่ได้รัน) | `PASS` |
| **QA-P1-02-01** | `T-P1-02` | Automated (Unit) | Chunk boundary `400` records -> สูงสุด 400 ops (1 batch) | Vitest (`src/batch.test.js`: `chunkBatchOperations` -> `[400]`) | `PASS` |
| **QA-P1-02-02** | `T-P1-02` | Automated (Unit) | Chunk boundary `401` records -> แบ่ง 2 batches (ไม่เกิน 400 ops/batch) | Vitest (`src/batch.test.js`: `chunkBatchOperations` -> `[400, 1]`) | `PASS` |
| **QA-P1-02-03** | `T-P1-02` | Automated (Unit) | Chunk boundary `805` records -> แบ่ง 3 batches (ไม่มี batch เกิน 400) | Vitest (`src/batch.test.js`: `[400, 400, 5]` + sequential `commitChunkedOperations`) | `PASS` |
| **QA-P1-02-04** | `T-P1-02` | Automated (Unit) | Reordering imported rows; stable deterministic identities must not duplicate or change identity when source row order changes | Vitest (`src/batch.test.js`: `canonicalImportValue` + `buildDeterministicImportId`) | `PASS` |
| **QA-P1-02-05** | `T-P1-02` | Emulator Integration | Re-importing the same source against persisted documents (idempotent / no silent duplicate) | Firestore Emulator (`src/persistenceIntegration.test.js`; CI run `#198` on `18141bbe8999f03c67e00d185f338ba0331d621d`, suite 5/5 passed; Local Workspace ไม่มี Java Runtime) | `PASS` |
| **QA-P1-02-06** | `T-P1-02` | Emulator Integration | Retrying after persisted partial success (chunk 1 ผ่าน, chunk 2 ล้มแล้ว retry) | Firestore Emulator (`src/persistenceIntegration.test.js` verifies `405` docs `[400, 5]` and retry; CI run `#198`, suite 5/5 passed) | `PASS` |
| **QA-P1-02-07** | `T-P1-02` | Automated (Unit) | Identical rows appearing multiple times in one import; deterministic occurrence disambiguation preserves each genuine occurrence | Vitest (`src/batch.test.js`: `assignDeterministicImportIds` -> occurrence `1`, `2`) | `PASS` |
| **QA-P1-02-08** | `T-P1-02` | Emulator Integration | Existing persisted documents with legacy IDs (collision safeguard — no silent overwrite/delete) | Firestore Emulator (`src/persistenceIntegration.test.js` legacy skip/collision and `planLegacyRoomMigration`; CI run `#198`, suite 5/5 passed) | `PASS` |
| **QA-P1-02-09** | `T-P1-02` | Emulator Integration | Failure in a later chunk after earlier chunks have committed; verify persisted state before retry | Firestore Emulator (`src/persistenceIntegration.test.js` verifies 400 persisted docs after chunk 2 rejection and retry writes remaining 5; CI run `#198`) | `PASS` |
| **QA-P1-02-10** | `T-P1-02` | Emulator Integration | Compatibility with existing user data shapes in `expense`, `inventory`, `care`, `lab`, `food` | Firestore Emulator (`src/persistenceIntegration.test.js` persisted round-trip across 5 collections; CI run `#198`, suite 5/5 passed) | `PASS` |
| **QA-P1-02-11** | `T-P1-02` | Automated (Unit) | Pure deterministic-ID/idempotency logic with mocked persistence: the same source identity plus normalized record content yields a stable ID across repeated attempts, without issuing Firestore writes | Vitest (`src/batch.test.js` with mocked persistence) | `PASS` |
| **QA-P1-03-01** | `T-P1-03` | Automated (mock account/state) + Manual | `Account A → Logout → Account B` (state, DOM `#r-name`/`#st-*`, drafts, subscriptions cleared) | Vitest `src/accountIsolation.test.js` + `FakeElement` UI harness; 2 Test Accounts จริงบน browser ยังไม่ได้รัน | `PASS` |
| **QA-P1-03-02** | `T-P1-03` | Automated (Unit) | `Account A → Logout while async request is pending → Account B` | Vitest (`src/accountIsolation.test.js`: `SessionTransitionError` + epoch mismatch abort) | `PASS` |
| **QA-P1-03-03** | `T-P1-03` | Automated (Unit) | Stale async callback จาก A resolve หลัง B active แล้ว (ห้าม repopulate ข้อมูล A) | Vitest (`src/accountIsolation.test.js`: `isAuthEpochCurrent(epochA, 'user-A') === false`) | `PASS` |
| **QA-P1-03-04** | `T-P1-03` | Automated (mock state) + Manual | `Preview → Login` transition (Preview store ไม่ปนกับข้อมูลบัญชีจริง) | Vitest `src/accountIsolation.test.js` + `FakeElement` UI harness; browser จริงพร้อม Google Sign-in ยังไม่ได้รัน | `PASS` |
| **QA-P1-03-05** | `T-P1-03` | Automated (mock state) + Manual | `Login → Preview` transition (where supported — ห้ามเข้าถึง/แก้ข้อมูลบัญชีเดิม) | Vitest `src/accountIsolation.test.js` + `FakeElement` UI harness; browser จริงยังไม่ได้รัน | `PASS` |
| **QA-P1-04-01** | `T-P1-04` | Automated (Unit) | Complete storage inventory + Two accounts with separate Account-level data | Vitest (`src/storageInventory.test.js`: 27 entries across 4 categories + UID scoping & whitespace rejection) | `PASS` |
| **QA-P1-04-02** | `T-P1-04` | Automated (mock account/state) + Manual | Logout และ login อีกบัญชีในเบราว์เซอร์เดียวกัน (ตรวจ `localStorage`/`sessionStorage`) | Vitest `src/storageInventory.test.js`, `src/accountIsolation.test.js` และ `FakeElement` harness; browser จริง 2 บัญชียังไม่ได้รัน | `PASS` |
| **QA-P1-04-03** | `T-P1-04` | Automated (Unit) | Legacy storage migration (ห้าม auto-assign shared/global ให้บัญชีแรก, ห้ามทิ้งค่าเดิมเงียบ) | Vitest (`src/storageInventory.test.js`: `quarantineLegacyGlobalKeys()` + `DEC-06 B` `UNTOUCHED_UNCERTAIN_KEYS` intact) | `PASS` |
| **QA-P1-04-04** | `T-P1-04` | Automated (Unit) | Preview mode storage isolation | Vitest (`src/storageInventory.test.js`: `clearPreviewScopedStorage()` รักษาข้อมูล Account A ครบถ้วน) | `PASS` |
| **QA-P1-04-05** | `T-P1-04` | Automated (storage unit) + Manual | Shared / Device-level preferences behavior across accounts | Vitest `src/storageInventory.test.js` ยืนยันคง `Uncertain` ตาม `DEC-06 B`; browser ข้ามบัญชีจริงยังไม่ได้รัน | `PASS` |
| **QA-P1-04-06** | `T-P1-04` | Automated (Unit) | Migration rollback or recovery behavior | Vitest (`src/storageInventory.test.js`: `rollbackLegacyGlobalKeys()` กู้คืนค่าจาก `trackme_legacy_storage_backup_v1`) | `PASS` |
| **QA-P2-01-01** | `T-P2-01` | Automated (Unit) | 18-collection Real Writer Builders & CRUD vs `SANITIZERS` Round-Trip Parity + idempotency + planner 150-day window + `skincare_products` (0 active writers) / `replacement_records` audit + `F-08` 11-module write reliability harness | Vitest (`src/phase2Validation.test.js`: 29/29 parity tests + `src/schema.test.js`: 10/10 + `src/phase2WriteReliability.test.js`: 10/10 in CI run #238) | `PASS` |
| **QA-P2-01-02** | `T-P2-01` | Automated (Unit + UI Harness) | Period CRUD validation, submit-lock & rollback (`validatePeriodInput`, `validatePeriodEndUpdate`, `buildPeriodCreatePayload`, duplicate lock & epoch isolation) | Vitest (`src/phase2Validation.test.js`: 4/4 tests + `src/period.test.js`: 3/3 tests) | `PASS` |
| **QA-P2-01-03** | `T-P2-01` | Emulator Rules | Period Rules authorization boundaries for missing/invalid field types and cross-user access (create/update) | GitHub Actions run `#238`: `src/firestoreRules.test.js` passed `7/7` on Java 21 Firestore Emulator | `PASS` |
| **QA-P2-01-04** | `T-P2-01` | Emulator Integration | Workout + Planner `planned -> done`, reschedule, active `performedSets` w/ `repUnit`, reflection/`nextDayRecovery`, และ `settings/planner` nested round-trip (`RT-09`) | GitHub Actions run `#238`: `src/persistenceIntegration.test.js` passed `6/6` on Java 21 Firestore Emulator | `PASS` |
| **QA-P2-02-01** | `T-P2-02` | Automated (Unit) | Payload builder / `SANITIZERS` static top-level key-count audit เทียบเพดาน `<= 30` keys (`workout_records` 25, `food_records` 24 [manual 23], `pet_care_records` 22, `tracked_products` 17) | Vitest (`src/phase2Validation.test.js`: 1/1 static audit + 29 real-builder cap checks + `docs/FIRESTORE_SCHEMA.md`) | `PASS` |
| **QA-P2-02-02** | `T-P2-02` | Emulator Rules | Exact 30 top-level keys (Allow) vs 31 (Deny) ทั้ง `create` และ `update` ข้าม `food_records`, `workout_records` และ `settings` | GitHub Actions run `#238`: `src/firestoreRules.test.js` passed `7/7` including 30/31-key create/update boundary | `PASS` |
| **QA-P2-03-01** | `T-P2-03` | Emulator Rules | Repository Rules & Hardened Migration Rules: 18-collection owner CRUD, `runtime_error_logs`, `validCommonFieldTypes`, cross-uid/anonymous denial, legacy compatibility, and legacy top-level read/delete denial (7 tests) | GitHub Actions run `#238`: `src/firestoreRules.test.js` passed `7/7` | `PASS` |
| **QA-P2-03-02** | `T-P2-03` | Manual / Read-only Production Parity | Compare active Production Rules with repository `firestore.rules` using a dated owner-provided snapshot/hash or authorized read-only Console evidence; no Rules writes/deploy | **Blocker:** No dated Production Rules artifact or authorized read-only Console evidence is included | `BLOCKED` |
| **QA-P3-01-01** | `T-P3-01` | Automated (Unit) | Preview Store parity + 0 unintended Firestore calls (`addDoc`/`setDoc`/`updateDoc`/`deleteDoc`/`writeBatch`/`getDocs`) | Vitest (รอ Phase 3 Authorization) | `NOT RUN` |
| **QA-P3-02-01** | `T-P3-02` | Automated (Unit) | `state.on` unsubscribe & `settings.js` teardown / no stale subscriptions post-switch | Vitest | `NOT RUN` |
| **QA-P3-03-01** | `T-P3-03` | Automated (Unit) | Cross-module refresh (Food/Expense/Workout -> Summary/Reports) without stale callbacks | Vitest | `NOT RUN` |
| **QA-P4-01-01** | `T-P4-01` | Automated + Manual | Reports HTML/PDF and CSV `merchant` detail with legacy `title` fallback | Vitest + Browser Print Preview | `NOT RUN` |
| **QA-P4-01-02** | `T-P4-01` | Automated + Manual | Account A → B: Reports `#r-name` refresh and stale preview DOM cleared | Vitest + Browser | `NOT RUN` |
| **QA-P4-01-03** | `T-P4-01` | Automated + Manual | Preview Food report and CSV contain fixture records from Preview Store (cross-reference `T-P3-01`) | Vitest + Preview | `NOT RUN` |
| **QA-P4-02-01** | `T-P4-02` | Automated (Unit) | Type-aware CSV: numeric `-150` serialized without formula-neutralizing prefix; spreadsheet interpretation checked separately (`DEC-04 ACCEPTED`) | Vitest | `NOT RUN` |
| **QA-P4-02-02** | `T-P4-02` | Automated (Unit) | Dangerous text beginning with `=` is neutralized before CSV quote-wrapping (`DEC-04 B accepted`) | Vitest | `NOT RUN` |
| **QA-P4-02-03** | `T-P4-02` | Automated (Unit) | Dangerous text beginning with `+` is neutralized before CSV quote-wrapping (`DEC-04 B accepted`) | Vitest | `NOT RUN` |
| **QA-P4-02-04** | `T-P4-02` | Automated (Unit) | String value beginning with `-` is neutralized while numeric negative values remain unchanged (`DEC-04 B accepted`) | Vitest | `NOT RUN` |
| **QA-P4-02-05** | `T-P4-02` | Automated (Unit) | Dangerous text beginning with `@` is neutralized before CSV quote-wrapping (`DEC-04 B accepted`) | Vitest | `NOT RUN` |
| **QA-P4-02-06** | `T-P4-02` | Automated (Unit) | Leading tab / carriage return and leading whitespace / line-feed formula-prefix coverage (`DEC-04 B accepted`) | Vitest | `NOT RUN` |
| **QA-P4-02-07** | `T-P4-02` | Automated (Unit) | Thai text, embedded quotes and commas remain correctly serialized | Vitest | `NOT RUN` |
| **QA-P4-02-08** | `T-P4-02` | Automated + Manual | UTF-8 BOM + CRLF plus spreadsheet interpretation in Excel / LibreOffice / Apple Numbers (`DQ-12`) | Vitest + Spreadsheet Apps | `NOT RUN` |
| **QA-P5-01-01** | `T-P5-01` | Automated + Manual | Pet species copy (`cat`, `dog`, empty profile) ใน Care & Local Assistant | Vitest + Preview | `NOT RUN` |
| **QA-P5-02-01** | `T-P5-02` | Automated + Manual | `predictedNextDate` boundary dates (`DEC-01 ACCEPTED`) | Vitest + Preview | `NOT RUN` |
| **QA-P5-03-01** | `T-P5-03` | Manual + CSS Check | `DESIGN_SYSTEM.md` Nav slot 4 (`DEC-03`) + Input `14px/16px` (`DEC-02A`) + Target `>=44px` (`DEC-02B`) at `360px` | Browser + Pending `DEC-02A/02B/03` | `NOT RUN` |
| **QA-P5-04-01** | `T-P5-04` | Manual / Real Device | Verify-first mobile hypotheses (`T-01`..`T-05`, `M-05`..`M-12`, `B-03`, `B-04`, `B-07`, `G3-UX-15`..`18`); excludes AI Assistant and broad data-mutation checks | Physical Devices / Mobile Viewports | `NOT RUN` |
| **QA-AUDIT-T-08-01** | Audit-only (no remediation task assigned) | Manual / Security & UX Review | AI Assistant entry, disclosure, provider/key handling, error states and non-sensitive prompt flow (`T-08`, `D-15`, `A-05`) | Read-only source review first; if runtime test is approved, use non-sensitive prompt and test key only | `NOT RUN` |
| **QA-AUDIT-T-09-01** | Audit-only (cross-feature scope) | Manual / Data Mutation Matrix | Representative create/update/delete/complete/import paths from original Audit `T-09`; enumerate feature, operation, expected persistence, reload result and Preview-vs-production boundary before execution | Resettable Preview or isolated test account only; never production data | `NOT RUN` |
| **QA-P6-01-01** | `T-P6-01` | Emulator + Manual | Offline write/edit → reload → pending writes → reconnect → server ack; verify no duplicate/lost data (`RT-15`, `DQ-08`) | **Blocker:** รอ Phase 6 Authorization + controlled network + isolated test account (CI มี Java 21 / Emulator แล้ว; Local Workspace ยังไม่มี Java 21) | `BLOCKED` |
| **QA-P6-01-02** | `T-P6-01` | Manual / Multi-Tab | Tab 1 & Tab 2: Account A → Logout → Account B, including switch while offline writes are pending; verify no A data/listeners in B (`RT-01`, `RT-16`, `DQ-09`) | 2 browser tabs + 2 isolated test accounts; online and pending-write states | `NOT RUN` |
| **QA-P6-02-01** | `T-P6-02` | Manual / Browser Print | A4 portrait Print / Save as PDF; verify page breaks, clipping, Workout table and account heading (`RT-20`, `DQ-05`) | Desktop browser + physical mobile browsers; record platform per run | `NOT RUN` |
| **QA-P6-02-02** | `T-P6-02` | Manual / OCR | Synthetic receipt/food-label/lab images; OCR extraction, validation, error and retry path (`DQ-10`) | Synthetic data only; browser/device with OCR capability | `NOT RUN` |
| **QA-P6-03-01** | `T-P6-03` | Manual / Device | Workout rest timer audio/vibration in foreground, background and lock-screen states (`T-10`, `DQ-06`) | Physical iOS PWA 16.4+ and Android Chrome as supported | `NOT RUN` |
| **QA-P6-03-02** | `T-P6-03` | Manual / Push Delivery | Scheduled Web Push at 12:15 Asia/Bangkok; permission states and actual delivery (`T-11`, `DQ-07`) | Push service + supported physical device; record permission and delivery evidence | `NOT RUN` |
| **QA-P6-04-01** | `T-P6-04` | Manual / Performance | Real-device FCP/LCP/CLS/long tasks/scroll FPS and PWA precache (`DQ-11`, `QA-17`, `RT-20`) | Representative mobile devices + Lighthouse/network profile | `NOT RUN` |

---

## 3. Regression Tests (`RT-01` – `RT-20`) Status Ledger

> หมายเหตุ (`QA-15`): รหัส `RT-01` ถึง `RT-20` เป็นรหัส Scenario ใน Audit Workbook ไม่ใช่ชื่อฟังก์ชันทดสอบใน `src/*.test.js`

| RT ID | สถานการณ์ทดสอบ | Task เชื่อมโยง | ประเภท / สภาพแวดล้อมที่ต้องการ | Test Status | บันทึก / Blocker |
| --- | --- | --- | --- | --- | --- |
| **RT-01** | Auth A → B → Logout listener, storage & state teardown | `T-P1-03`, `T-P1-04`, `T-P6-01` | Vitest + 2 isolated test accounts; Emulator may be used for isolated backend execution | `BLOCKED` | Unit async/epoch guards (`QA-P1-03-02`, `03`) = `PASS`; single-browser unit/FakeElement model = `PASS` (with limitation); multi-tab (`QA-P6-01-02`) = `NOT RUN` และ 2-account live browser QA = `BLOCKED` (ไม่มี staging test accounts) — ดู §3.1 |
| **RT-02** | Period CRUD validation & Rules boundary (missing/invalid/end<start) | `T-P2-01`, `T-P2-03` | Vitest validation (`QA-P2-01-02`) + Emulator Rules (`QA-P2-01-03`) | `PASS` | Unit validation and Period Rules authorization both passed; Emulator result verified in CI run #238. |
| **RT-03** | Body & Zepp same-date merge | `T-P2-01` | Emulator + sample CSV | `NOT RUN` | `QA-P2-01-01` schema/SANITIZERS round-trip = `PASS` ใน Vitest; Emulator same-date merge flow ยัง `NOT RUN` ใน CI (Local ไม่มี Java 21) |
| **RT-04** | Food & Custom Food CRUD + nested nutrition | `T-P1-01`, `T-P2-01` | Emulator + isolated account | `NOT RUN` | `QA-P2-01-01` schema/SANITIZERS round-trip + Hiwpinto multi-week unit = `PASS`; live Emulator/staging flow ยัง `NOT RUN` |
| **RT-05** | Pet profile delete/orphan behavior | `T-P2-01`, `T-P5-01` | Emulator + synthetic pets | `NOT RUN` | `QA-P2-01-01` schema/SANITIZERS parity = `PASS`; Emulator orphan flow ยัง `NOT RUN` |
| **RT-06** | Inventory/Replacements threshold/PAO/recurrence | `T-P1-01`, `T-P1-02`, `T-P2-01` | Emulator + fixed dates | `NOT RUN` | `QA-P2-01-01` (`skincare_products`/`tracked_products`/`replacement_records`) parity = `PASS`; fixed-date Emulator flow ยัง `NOT RUN` |
| **RT-07** | Symptoms date-keyed write & consumer fan-out | `T-P2-01`, `T-P3-03` | Emulator + disposable dates | `NOT RUN` | `QA-P2-01-01` schema/docIdFor parity = `PASS`; fan-out รอ Phase 3 และ Emulator run (`NOT RUN`) |
| **RT-08** | Skin symptom map & result bounds | `T-P2-01`, `T-P2-03` | Emulator | `NOT RUN` | `QA-P2-01-01` schema/docIdFor parity = `PASS`; Emulator test รอ CI Java 21 (`NOT RUN`) |
| **RT-09** | Workout + Planner status/recovery + field cap | `T-P2-01`, `T-P2-02` | Vitest static key-count audit + Workout/Planner Emulator integration and Rules boundary (`QA-P2-01-04`, `QA-P2-02-01`, `QA-P2-02-02`) | `PASS` | Static key-count, Workout/Planner persistence and 30/31 Rules boundary all passed; CI run #238 Persistence 6/6 and Rules 7/7. |
| **RT-10** | Lab rows & Care renderer | `T-P1-01`, `T-P2-01` | Emulator | `NOT RUN` | `QA-P2-01-01` parity = `PASS`; Emulator flow ยัง `NOT RUN` |
| **RT-11** | Workout template nested array parity | `T-P2-01` | Emulator | `NOT RUN` | `QA-P2-01-01` parity = `PASS`; Emulator flow ยัง `NOT RUN` |
| **RT-12** | Expense import/migration retry & idempotency | `T-P1-01`, `T-P1-02` | Vitest deterministic-ID/retry logic (`QA-P1-02-11`) + Emulator persistence/legacy collision integration | `PASS` | Unit logic (`QA-P1-02-04`, `07`, `11` และ `src/migrate.test.js`) PASS; Emulator persistence integration 5/5 ผ่าน CI run `#198` (`18141bbe8999f03c67e00d185f338ba0331d621d`); Local Workspace ไม่มี Java Runtime |
| **RT-13** | Settings kinds + exact 30/31-field boundary | `T-P2-02` | Vitest payload key-count audit (`QA-P2-02-01`) + Emulator Rules (`QA-P2-02-02`) | `PASS` | Static key-count and 8 `settings` sub-schemas pass; 30/31 create/update Rules boundary passed in CI run #238. |
| **RT-14** | State bus unsubscribe & settings teardown | `T-P3-02` | Vitest (Automated Unit) | `NOT RUN` | รอ Phase 3 |
| **RT-15** | Offline write, pending snapshot, server ack & sync log | `T-P6-01` | Emulator + Controlled Network | `BLOCKED` | รอ Phase 6 Authorization + controlled network + isolated test account (CI Emulator พร้อม; Local Workspace ไม่มี Java 21); manual device evidence is tracked separately in `DQ-08` |
| **RT-16** | Multi-tab account switch & cross-tab cache/listener isolation | `T-P6-01` | 2 Browser Tabs + 2 isolated Test Accounts | `NOT RUN` | Includes account switch while offline writes are pending as a stress context; offline write/reconnect/server-ack outcome belongs to `RT-15`; no confirmed test-account blocker is recorded yet |
| **RT-17** | Preview all visible CRUD/Import = 0 Firestore calls | `T-P3-01` | Preview + Spy/Network Log | `NOT RUN` | รอ Phase 3 |
| **RT-18** | Production Deployed Rules vs `firestore.rules` parity | `T-P2-03` | Repository Rules Emulator tests + read-only Production Rules snapshot/authorized Console evidence | `BLOCKED` | `QA-P2-03-01` Repository Rules Emulator = `PASS` in CI run #238; `QA-P2-03-02` read-only Production parity remains `BLOCKED` pending dated snapshot/access; Production deploy requires separate approval. |
| **RT-19** | Mobile UX verification (`T-01`..`T-05`, `B-03`, `B-04`, `B-07`, `M-05`..`M-12`) | `T-P5-04` | Real iOS Safari & Android Chrome / narrow mobile viewports | `NOT RUN` | จำกัดเฉพาะ Mobile UX hypotheses; `T-06`/`T-07` อยู่กับ P5-01/02, `T-10`/`T-11`/`T-12` อยู่กับ P6 device scenarios, `T-08`/`T-09` อยู่ใน QA-only ledger แยกต่างหาก |
| **RT-20** | Mobile Perf baseline + PDF/CSV export layout | `T-P4-01`, `T-P6-02`, `T-P6-04` | Real Devices + Lighthouse | `BLOCKED` | ต้องใช้อุปกรณ์จริง + Lighthouse |


### 3.1 Mixed Regression Scenario Status Breakdown

> Parent RT ใช้ `BLOCKED` เมื่อมีองค์ประกอบที่จำเป็นต้องใช้ทรัพยากร/สิทธิ์ซึ่งยืนยันแล้วว่ายังไม่พร้อม; ใช้ `NOT RUN` เมื่อยังไม่ได้รันทดสอบและยังไม่มี blocker ที่ยืนยันได้. ต้องแสดงสถานะของ sub-scenario ที่รันแยกได้อย่างอิสระด้วย ห้ามนำ `BLOCKED` ของ Emulator ไปกลบสถานะ Unit ที่ยัง `NOT RUN` หรือกลับกัน; การใช้ Emulator เป็นทางเลือกไม่ทำให้ core scenario ถูก BLOCKED โดยอัตโนมั`.

| Parent RT | Independent sub-scenario | QA reference | Status | Evidence / blocker |
| --- | --- | --- | --- | --- |
| `RT-01` | Async account-transition unit guards (pending request and stale callback) | `QA-P1-03-02`, `QA-P1-03-03` | `PASS` | Verified in `src/accountIsolation.test.js` (`bumpAuthEpoch`/`isAuthEpochCurrent` + `SessionTransitionError`). |
| `RT-01` | Single-browser A→B/logout/Preview DOM, state and storage isolation | `QA-P1-03-01`, `QA-P1-03-04`, `QA-P1-03-05`, `QA-P1-04-02` | `PASS` | Verified in `src/accountIsolation.test.js`, `src/storageInventory.test.js`, and `src/phase1UiIntegration.test.js` (real `settings.js`/`reports.js` DOM reset); live 2-account Google Auth in Chrome/Safari still pending. |
| `RT-01` / `RT-16` | Multi-tab A→B account switch and cross-tab cache/listener isolation | `QA-P6-01-02`, `DQ-09` | `NOT RUN` | Shared subtest; record once and reference both RTs. Two test accounts required; no confirmed availability blocker recorded. |
| `RT-02` | Period CRUD validation (missing/invalid/end-before-start) | `QA-P2-01-02` | `PASS` | Verified in `src/phase2Validation.test.js` (4/4 tests) and `src/period.js`. |
| `RT-02` | Period Rules authorization boundary | `QA-P2-01-03` | `PASS` | Verified in `src/firestoreRules.test.js`; CI run #238 Rules Emulator 7/7. |
| `RT-09` | Static Workout/Planner payload key-count audit | `QA-P2-02-01` | `PASS` | Verified in `src/phase2Validation.test.js` (1/1 test; `workout_records` max 25 <= 30 keys). |
| `RT-09` | Workout/Planner CRUD, status/recovery persistence and nested payload | `QA-P2-01-04` | `PASS` | Verified in `src/persistenceIntegration.test.js`; CI run #238 Persistence Emulator 6/6. |
| `RT-09` | 30/31 top-level key Rules boundary | `QA-P2-02-02` | `PASS` | Exact 30/31 create/update tests passed in CI run #238 Rules Emulator 7/7. |
| `RT-12` | Deterministic ID, row-order stability and occurrence disambiguation | `QA-P1-02-04`, `QA-P1-02-07`, `QA-P1-02-11` | `PASS` | Verified in `src/batch.test.js` (`assignDeterministicImportIds`, `planSafeImportWrites`, row reordering) and `src/migrate.test.js`. |
| `RT-12` | Persisted retry, partial chunk success and legacy-ID collision behavior | `QA-P1-02-05`, `QA-P1-02-06`, `QA-P1-02-08`, `QA-P1-02-09` | `PASS` | `src/persistenceIntegration.test.js` passed 5/5 in GitHub Actions run `#198` on Java 21 / Firestore Emulator at tested commit `18141bbe8999f03c67e00d185f338ba0331d621d`; local workspace lacks Java Runtime. |
| `RT-13` | Static key-count unit portion & 8 `settings` schema parity | `QA-P2-02-01`, `QA-P2-01-01` | `PASS` | Verified in `src/phase2Validation.test.js` (`profile`, `planner`, `expense_*`, `assistant_note`, `user_feedback`). |
| `RT-13` | 30/31 create/update Rules boundary | `QA-P2-02-02` | `PASS` | Settings 30/31 create/update tests passed in CI run #238 Rules Emulator 7/7. |
| `RT-18` | Repository Rules parity and authorization tests | `QA-P2-03-01` | `PASS` | Expanded `src/firestoreRules.test.js` passed 7/7 in CI run #238; Production parity remains separate. |
| `RT-18` | Production Rules read-only parity | `QA-P2-03-02` | `BLOCKED` | Requires a dated owner-provided snapshot/hash or authorized read-only Console evidence; no deploy is involved. |
| `RT-20` | A4 print/PDF layout | `QA-P6-02-01`, `DQ-05` | `NOT RUN` | Browser print/PDF verification pending. |
| `RT-20` | CSV export serialization and spreadsheet compatibility | `QA-P4-02-08`, `DQ-12` | `NOT RUN` | Spreadsheet application/device verification pending. |
| `RT-20` | Real-device performance baseline | `QA-P6-04-01`, `DQ-11` | `NOT RUN` | Physical device and Lighthouse profile pending. |

### 3.2 Original Audit Unverified-Test Coverage (T-01–T-12)

> ตารางนี้คงความหมายและขอบเขตจาก Audit Reference เดิม ไม่ถือว่าการมี QA row หมายถึงได้ทดสอบแล้ว และไม่แปลง QA-only item ให้กลายเป็นงานแก้โค้ดโดยอัตโนมัติ

| Original Audit ID | Current owner / coverage | QA reference | Status | Scope note |
| --- | --- | --- | --- | --- |
| `T-01`–`T-05` | `T-P5-04` | `QA-P5-04-01`, `RT-19` | `NOT RUN` | Mobile UX verification hypotheses. |
| `T-06` | `T-P5-02` | `QA-P5-02-01` | `NOT RUN` | Finance date semantics and boundary behavior; `DEC-01 ACCEPTED`. |
| `T-07` | `T-P5-01` | `QA-P5-01-01` | `NOT RUN` | Species-specific copy coverage. |
| `T-08` | QA-only; no remediation task assigned | `QA-AUDIT-T-08-01` | `NOT RUN` | AI Assistant review; source/security review first, runtime prompt only with non-sensitive test data and explicit approval. |
| `T-09` | QA-only; scope inventory required before execution | `QA-AUDIT-T-09-01` | `NOT RUN` | Broad data mutation coverage; enumerate concrete operations and safe environment before execution. |
| `T-10`–`T-11` | `T-P6-03` | `QA-P6-03-01`, `QA-P6-03-02`, `DQ-06`, `DQ-07` | `NOT RUN` | Timer and push delivery scenarios; test separately. |
| `T-12` | `T-P6-01` | `QA-P6-01-01`, `QA-P6-01-02`, `DQ-08`, `DQ-09` | `NOT RUN` | Offline/multitab and account-isolation coverage; split offline from multi-tab. |

---

## 4. Device QA Checklist (`DQ-01` – `DQ-12`) Status Ledger

| Test ID | แพลตฟอร์ม | Flow เป้าหมาย | Task เชื่อมโยง | ประเภท | Test Status | บันทึก / Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| **DQ-01** | iOS Safari | Input focus auto-zoom (Food, Expense, PIN) | `T-P5-03`, `T-P5-04` | Real Device | `NOT RUN` | ต้องใช้เครื่อง iOS Safari จริง |
| **DQ-02** | iOS Safari | Keyboard toolbar & `visualViewport` | `T-P5-04` | Real Device | `NOT RUN` | ต้องใช้เครื่อง iOS Safari จริง |
| **DQ-03** | Android Chrome | Keyboard toolbar & modal focus | `T-P5-04` | Real Device | `NOT RUN` | ต้องใช้เครื่อง Android Chrome จริง |
| **DQ-04** | iOS + Android | Expense swipe row vs scroll & `⋯` | `T-P5-04` | Real Device | `NOT RUN` | ต้องใช้อุปกรณ์มือถือจริง |
| **DQ-05** | Desktop + Mobile | Reports A4 Print / PDF (รวมตาราง Workout) | `T-P6-02` | Desktop browser + physical mobile browsers (record platform per run) | `NOT RUN` | ต้องสั่ง Print / Save as PDF จริง |
| **DQ-06** | iOS PWA | Workout timer audio/vibration + lock screen | `T-P6-03` | Real Device (iOS PWA) | `NOT RUN` | ต้องใช้ iOS Standalone PWA จริง |
| **DQ-07** | iOS PWA 16.4+ | Web Push 12:15 Asia/Bangkok delivery | `T-P6-03` | Real Device (iOS PWA) | `NOT RUN` | ต้องใช้ iOS 16.4+ PWA + Push Server |
| **DQ-08** | iOS + Android | Offline write → Reconnect → Sync Log | `T-P6-01` | Real Device | `NOT RUN` | ต้องใช้อุปกรณ์จริง + Test Account |
| **DQ-09** | Desktop + Mobile | 2-Tab Account A→B switching | `T-P6-01` | Manual Multi-Tab | `NOT RUN` | ต้องใช้ 2 Test Accounts |
| **DQ-10** | Desktop + Mobile | OCR real receipt/label synthetic image | `T-P6-02` | Manual / Real Image | `NOT RUN` | ต้องใช้ภาพตัวอย่างจำลอง |
| **DQ-11** | Mobile | Lighthouse & Real-Device FCP/LCP/Scroll FPS | `T-P6-04` | Real Device Perf | `NOT RUN` | ต้องใช้อุปกรณ์ระดับกลาง/ล่างจริง |
| **DQ-12** | Desktop + Mobile | CSV Thai/BOM/CRLF/Formula safety (numeric `-150` unprefixed; dangerous text; `merchant`) | `T-P4-01`, `T-P4-02`, `QA-P4-02-08` | Manual (Excel / LibreOffice / Apple Numbers) | `NOT RUN` | รอ Phase 4; บันทึกการ parse/แสดงผลแยกตาม spreadsheet app จริง |

---

## 5. Accessibility Contrast Remediation (WCAG 2.2 AA — `v7.0.0`)

> **ขอบเขต:** แก้ไขปัญหา Color Contrast ตามเกณฑ์ WCAG 2.2 AA (ข้อความปกติ `>= 4.5:1`, ข้อความขนาดใหญ่ `>= 3:1`, Non-text UI / Focus indicator `>= 3:1`) โดยคง Pastel Blue visual identity (`--color-brand: #4A90D4`, `--color-app-bg: #EAF3FD`, `--color-brand-dark: #194971`) และคงสี decorative/charts เดิม

| รายการ / Component | สถานะที่ตรวจ (States Audited) | Before (Ratio) | After (Ratio) | Test Status | หมายเหตุ |
| --- | --- | --- | --- | --- | --- |
| Primary CTA & White-on-Blue Controls (`.btn-primary`, `.tm-btn-primary`, `.nav-plus`, `.ai-role-btn.is-active`, `.ai-bubble.is-user`, `.wa-timer-btn.is-running`, `.wa-eval-btn.is-active`, `.wa-next-set-btn`, `.tm-day-pill.is-active`, `.preview-badge`, `.pl-today-tag`, `.tm-drag-target.tm-drag-over`, `.tm-drag-ghost`) | Default, Hover, Active/Selected (`--color-brand-fill: #2F6FAE` / `--color-brand-fill-hover: #245B8C`); Disabled แยกตรวจตามข้อยกเว้น WCAG (`opacity: .5`) | `#FFFFFF` on `#4A90D4` = `3.37:1`; Hover `#377BBF` = `4.42:1`; `.ai-inline-code` = `2.38:1`; `.tm-day-pill.is-active .tm-day-dow` (`opacity: .88`) = `2.98:1` | Default `#FFFFFF` on `#2F6FAE` = `5.24:1`; Hover `#FFFFFF` on `#245B8C` = `7.12:1`; `.ai-inline-code` (`rgb(16 50 79 / .38)`) = `8.60:1`; `.tm-day-pill.is-active .tm-day-dow` (`opacity: 1`) = `5.24:1` | `PASS` | เพิ่ม token `--color-brand-fill` และ `--color-brand-fill-hover` โดยไม่แก้ `--color-brand: #4A90D4`; ตรวจจริงผ่าน `src/contrastAccessibility.test.js` และ Playwright computed style |
| Segmented Control (`.tm-seg` / `.tm-seg-btn` และ `#tab-period .tm-seg`) | Default/Inactive, Hover, Active/Selected, Disabled (`.tm-seg-btn:disabled` `opacity: .48`) | Inactive `#4E6E8E` on `#E4E8F3` = `4.34:1`; Hover `#194971` = `7.67:1`; Active `#194971` on `#FFFFFF` = `9.41:1` | Inactive `#3E6184` on `#E4E8F3` = `5.28:1`; Hover `#194971` = `7.67:1`; Active = `9.41:1`; `#tab-period` Default `#6D1D32` / Hover `#B03F58` on `#FCECEF` = `9.82:1` / `4.97:1` | `PASS` | ปรับ `--color-ink-muted` / `--color-slate-500` และ `--hx-muted` เป็น `#3E6184`; `.tm-seg-btn:disabled` แยกสถานะชัดเจน |
| Slate-400 / Subtle Metadata & `.macro small` (`--color-slate-400`, `--color-ink-subtle`, `.ov-cat-btn`, `.hs-series-btn`, `.tm-chart-readout-item.is-muted`, `.ai-confirm-card.is-cancelled`) | Default, Hover, Inactive non-disabled toggle, Disabled (`.hs-series-btn:disabled` `opacity: .42`) | `#6986A3` on `#FFFFFF` = `3.79:1`, `#F4F9FE` = `3.58:1`, `#EAF3FD` = `3.38:1`, `#E3F1FB` = `3.29:1`; `.ov-cat-btn:not(.is-on)` (`opacity: .72`) = `2.90:1`; `.hs-series-btn` (`opacity: .62`) = `2.49:1` | `--color-slate-400` / `--color-ink-subtle` (`#4B6B8A`): `5.57:1` (`#FFFFFF`), `5.26:1` (`#F4F9FE`), `4.97:1` (`#EAF3FD`), `4.84:1` (`#E3F1FB`), `4.55:1` (`#E4E8F3`); `.ov-cat-btn:not(.is-on)` = `6.10:1` (`is-nodata` `5.26:1`); `.hs-series-btn` = `6.24:1` | `PASS` | ยกเลิกการใช้ `opacity < 1` บนปุ่ม toggle ที่ยังกดได้ (non-disabled) และคง `opacity` เฉพาะสถานะ `:disabled` |
| Focus Indicators (`:focus-visible`, `.tm-it-icon-btn:focus-visible`, `.wa-rest-select:focus-visible`, `.tm-focus-visible:focus-visible`, `.hs-chart-stage [data-chart-tip]:focus-visible`) | Keyboard Focus (`:focus-visible`) | Global `color-mix(#4A90D4 68%, white)` = `#84B4E2` (`2.19:1` on `#FFFFFF`, `1.95:1` on `#EAF3FD`); `.tm-focus-visible` = `1.17:1`; `.wa-rest-select:focus-visible` `outline: none` | Solid `3px` outline `--color-brand-fill` (`#2F6FAE`) = `5.24:1` on `#FFFFFF`, `4.68:1` on `#EAF3FD`; Chart tip `--hx-brand-strong` (`#2C6BA8`) = `5.44:1` on `#FBFDFF` | `PASS` | ผ่านเกณฑ์ Non-text UI `>= 3.0:1` ครบทุก surface |
| Disabled Controls (`.btn:disabled`, `.tm-btn:disabled`, `.tm-seg-btn:disabled`, `.hs-series-btn:disabled`, `.cal-day:disabled`) | Disabled (WCAG 1.4.3 Exempt) | `opacity: 0.35–0.50` (`~2.09:1–2.32:1` ขณะ disabled) | คง `opacity` แยกสถานะ disabled ชัดเจนและเพิ่ม `.tm-seg-btn:disabled { opacity: .48; }` | `PASS` | บันทึกแยกตามข้อยกเว้น WCAG 2.2 สำหรับ inactive/disabled UI component |

- **Automated Verification (`src/contrastAccessibility.test.js`):** รันการคำนวณ WCAG relative luminance, contrast ratio และ alpha compositing จาก CSS tokens/rules จริงใน `src/style.css`, `src/design-tokens.css`, และ `src/home.css` พร้อมตรวจ computed styles จริงใน Playwright Chromium (`npm run test:e2e`)
- **ข้อจำกัดที่ยังเหลือ (Remaining Limitations):**
  1. `src/contrastAccessibility.test.js` ตรวจจาก CSS rules และ tokens หลัก รวมถึง computed styles ที่สุ่มตรวจใน Playwright ไม่ได้สแกนทุก Tailwind arbitrary utility combination ครบทุกเงื่อนไข runtime ในทุก state
  2. การตรวจสภาพแสงจริงและหน้าจอมือถือจริง (iOS Safari / Android Chrome) และ Firestore Emulator (`15` tests) ยังคงสถานะเดิมตามตารางหลัก (Local Workspace ไม่มี Java 21)

---

## 6. Functional V1 Remediation Matrix — Defects A–D + Onboarding Async Safety (`v7.0.0`)

> **หมายเหตุขอบเขต:** บันทึกผลเฉพาะขอบเขตที่แก้ไขและทดสอบได้จริงใน Local Workspace (`npm test` `68 passed | 2 skipped (70)` files, `507 passed | 16 skipped (523)` tests; Coverage `49.9%` Stmts / `42.24%` Branch / `52.52%` Funcs / `53.82%` Lines); ส่วน `test:rules`, `test:persistence` (`BLOCKED`: ไม่มี `java`) และ `test:e2e` (`BLOCKED`: ไม่มี `/ms-playwright/chromium-1260/chrome-linux64/chrome`) ยังรันไม่ได้ในสภาพแวดล้อมนี้ จึง **ยังไม่ถือว่าผ่านการรับรอง Functional V1 หรือ WCAG 2.2 AA ครบถ้วน**

| Defect / Item | ขอบเขตที่ตรวจจริง | หลักฐานอ้างอิง | Test Status | หมายเหตุ / Blocker |
| --- | --- | --- | --- | --- |
| **Defect A — Telemetry allowlist & bounded retry (`runtime_error_logs`)** | Normalize `'onboarding-load'` → `'feature-load'` โดยไม่แก้ `firestore.rules`; session-epoch guard + bounded requeue/exponential backoff + partial-batch retry + `WeakSet` idempotency + backup/restore exclusion | `src/runtimeErrorMonitor.js`, `src/runtimeErrorMonitor.test.js` (`10` unit tests), `src/persistenceIntegration.test.js` (Emulator assertion added) | `PASS` (Unit) / `BLOCKED` (Local Emulator) | Local `test:persistence` / `test:rules` `BLOCKED` เพราะขาด Java 21 (`Could not spawn java -version`) |
| **Defect B — Reports CSV / Detail safety (`reports.js`)** | ลำดับ detail `merchant` → `title` → `note` → `category`; formula neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, leading spaces), numeric negative `-150` ไม่ใส่ prefix, UTF-8 BOM + CRLF | `src/reports.test.js` (`4` tests), `src/util.js` (`csvCell`) | `PASS` | Spreadsheet import บน Excel/Numbers จริงยัง `NOT RUN` (`DQ-12`) |
| **Defect C — Summary unloaded vs empty cache isolation (`summary.js`)** | Alice unloaded/loaded vs Charlie unloaded skeleton, re-login cache restoration, และ `clearSummaryCache('alice')` | `src/summary.test.js` (`3` tests) | `PASS` | Unit test ด้วย `FakeStorage` |
| **Defect D — 5-Module Contrast States (`contrastAccessibility.test.js`)** | ตรวจ class state (hover/disabled) สำหรับปุ่ม `bg-brand-fill text-white` ใน `workout.js`, `chatWidget.js`, `planner.js`, `inventory.js` และ `pwaInstall.js` ร่วมกับ token contrast checks | `src/contrastAccessibility.test.js` (`6` tests), `npm run build` | `PASS` (Unit/Static CSS) / `BLOCKED` (Local E2E) | `npm run test:e2e` `BLOCKED` ในเครื่องเพราะขาด Chromium binary (`chromium-1260`); อุปกรณ์จริงยัง `NOT RUN` |
| **Onboarding Async Account/Session Safety (`onboarding.js`)** | `isSessionCurrent(uid, epoch)` + `registerAccountResetHook` + `status.isConnected`/`button.isConnected` กัน stale AI test, Push enable, และ Profile save error toast ข้ามบัญชี / Escape / unmount | `src/onboarding.js`, `src/onboarding.test.js` (`5` tests) | `PASS` | Unit + FakeElement DOM harness; Live 2-account staging QA ยัง `BLOCKED` |


