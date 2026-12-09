# Phase 2 Tasks — Data Contracts, Repository Rules Key Limit & Rules Parity

> **สถานะ (`2026-12-09`):** `PENDING EXPLICIT OWNER AUTHORIZATION / ACCEPTANCE — Remediation Package Prepared for Review (Awaiting Owner Approval, CI Emulator Execution & Production Rules Parity/Deploy Gate)`  
> - **หมายเหตุธรรมาภิบาล (`F-01`):** เอกสารสาขาเดิมบันทึกอ้างการอนุมัติ Phase 2 วันที่ `2026-12-08` โดยไม่มีหลักฐานคำสั่งอนุมัติจากเจ้าของโปรเจกต์ที่ตรวจสอบได้ในประวัติคำสั่งที่มีอยู่; การแก้ไขและการทดสอบในรอบนี้จึงจัดเตรียมเพื่อรอเจ้าของโปรเจกต์พิจารณาอนุมัติ/รับรอง และไม่ได้เปลี่ยนแปลง Production หรือ Firebase Rules จริง (ดูสรุปที่ `implementation/REMEDIATION_SUMMARY.md`)
> - **T-P2-01 (`QA-P2-01-01`, `QA-P2-01-02`), `F-08` Write Reliability & T-P2-02 (`QA-P2-02-01`):** ดำเนินการและผ่านใน Vitest แล้ว (`391 passed | 13 skipped (404)` รวม `src/phase2Validation.test.js` 34 tests, `src/phase2WriteReliability.test.js` 9 tests, `src/hiwpinto.test.js` 7 tests และ `src/period.test.js` 3 tests)  
> - **Emulator Cases (`QA-P2-01-03`, `QA-P2-01-04`, `QA-P2-02-02`, `QA-P2-03-01`):** เขียนและขยายครบใน `src/firestoreRules.test.js` (`7` tests) และ `src/persistenceIntegration.test.js` (`6` tests) แล้ว; `.github/workflows/build.yml` ถูกขยายให้รัน checks บน `push: ["**"]`; สถานะปัจจุบัน **`NOT RUN` (รอ CI Java 21 Emulator run)**; ใน Local Workspace ยัง **`BLOCKED` (ไม่มี Java 21 Runtime)**  
> - **Production Parity & Deploy (`QA-P2-03-02`, `DEC-05`):** `QA-P2-03-02` ยังคง **`BLOCKED`** จนกว่าจะได้รับ snapshot Production Rules ที่มีวันที่/hash หรือสิทธิ์อ่าน Firebase Console; **การ Deploy Production Rules ยัง `NOT AUTHORIZED` จนกว่าจะมีคำสั่งอนุมัติแยกจากเจ้าของโปรเจกต์หลังรีวิวผลครบ**

---

## T-P2-01: Collection Writer Inventory & CRUD-vs-Sanitizer Parity

- **Linked Audit IDs:** `AR-01`, `B-06`, `F-03`, `DV-01`..`DV-18`, `RT-02`..`RT-13`
- **Classification:** Implemented in Phase 2 (Unit Parity & Period Validation `PASS`; Emulator Cases Implemented & Pending CI Execution)
- **Implemented Changes (`v7.0.0` + Phase 2):**
  1. จัดทำ **18-Collection Writer Inventory** ใน `docs/FIRESTORE_SCHEMA.md` และ `src/phase2Validation.test.js` ยืนยันครบทั้ง `skincare_products` (`DV-07`: **0 active UI writers**, `inventory.js` อ่าน/ลบรายการเก่าเท่านั้น รายการใหม่เขียนลง `tracked_products`) และ `replacement_records` (`DV-13`: เขียนจาก `remindLog.js`, `reminders.js` และ `aiAssistant.js`)
  2. แก้ช่องว่าง Parity ใน `src/schema.js` และ Real Writer Builders (`profile.js`, `planner.js`, `chatWidget.js`, `body.js`, `inventory.js`, `workout.js`): คง optional `updatedAt` สำหรับ `food_records`, `period_records`, `custom_foods`, `workout_templates`; รองรับ `period_records.end: '' -> null`; คง `repUnit` (`'reps' | 'sec' | 'min'`) ใน `workout_records.performedSets`; ลบ unused `volumeKg` ที่ `src/workout.js`; จัด alignment `buildTrackedProductPayload` (`includeNullDismissed = isEdit`) ใน `src/inventory.js`; ขยายหน้าต่าง `settings/planner` (`doneMap`/`extras` `160` วัน + จัดเรียงวันที่, `icon` `16` chars); แก้ idempotency ของ `settings/expense_rules` และ `docIdFor`; คง `user_feedback.source` (`manual` / `assistant` / `ui`)
  3. ส่งออก `VALID_PERIOD_FLOWS`, `validatePeriodInput()`, `validatePeriodEndUpdate()` และ `buildPeriodCreatePayload()` ใน `src/period.js` พร้อม lock กันกดซ้ำ, epoch guard และคงฟอร์มเมื่อเขียนล้มเหลว; เสริม write reliability (`F-08`: submit lock, `await` ก่อนล้าง/ปิด/toast, rollback และ `isAuthEpochCurrent`) ครบ 10 โมดูล (`expense.js`, `care.js`, `inventory.js`, `lab.js`, `reminders.js`, `remindLog.js`, `symptoms.js`, `workout.js`, `food.js`, `foodEditor.js`)
- **QA Test Cases & Status:**
  - `QA-P2-01-01` (18-collection Real Writer Builders & `SANITIZERS` round-trip parity + backup/restore round-trip + `F-08` 10-module write reliability harness): **`PASS`** (`src/phase2Validation.test.js` 29 parity tests + `src/phase2WriteReliability.test.js` 9 tests)
  - `QA-P2-01-02` (Period CRUD validation boundaries, submit lock & retry): **`PASS`** (`src/phase2Validation.test.js` 4 tests + `src/period.test.js` 3 tests)
  - `QA-P2-01-03` (Period Rules create/update authorization & type boundaries): **`NOT RUN` (รอ CI Java 21 Emulator run; Local `BLOCKED` ไม่มี Java 21)** — เพิ่มแล้วใน `src/firestoreRules.test.js`
  - `QA-P2-01-04` (Workout `planned -> done`, reschedule, active `performedSets` w/ `repUnit`, `exerciseFeedback`, `nextDayRecovery` + `settings/planner` ZWJ icon/moves/skips Emulator round-trip `RT-09`): **`NOT RUN` (รอ CI Java 21 Emulator run; Local `BLOCKED` ไม่มี Java 21)** — เพิ่มแล้วใน `src/persistenceIntegration.test.js`

---

## T-P2-02: Repository Security Rules 30-Key Policy & 30/31-Key Boundary Tests

- **Linked Audit IDs:** `AR-03`, `F-06`, `DV-14`, `DV-17`, `RT-09`, `RT-13`
- **Classification:** Static Audit `PASS`; 30/31 Emulator Boundary `NOT RUN` (Implemented, Awaiting CI Java 21 Run; Local `BLOCKED`)
- **Current Repository Evidence (`firestore.rules`):**
  `firestore.rules` กำหนด app-level policy `request.resource.data.keys().size() <= 30` ใน generic user-collection matcher (18 collections)
- **Implemented Scope & Audit Findings:**
  1. Static key-count audit (`src/phase2Validation.test.js` + `docs/FIRESTORE_SCHEMA.md`): ตรวจทุก payload สูงสุดใน `phase2Validation.test.js` ผ่านเพดาน `<= 30` ครบทั้ง 18 collections (ค่าสูงสุดที่พบ: `workout_records` **25 keys**, `food_records` **24 keys** [manual **23**], `pet_care_records` **22 keys**, `body_records` **21 keys**, `custom_foods` **18 keys**, `replacement_records` **18 keys**, `tracked_products` **17 keys**; มีเกณฑ์เฝ้าระวัง `>= 24`)
  2. 30/31-Key Emulator Boundary (`src/firestoreRules.test.js`): เพิ่มเคส `QA-P2-02-02` ทดสอบ exact **30 top-level keys (ALLOW)** vs **31 top-level keys (DENY)** ทั้ง `create` และ `update` ข้าม `food_records`, `workout_records` และ `settings`
- **QA Test Cases & Status:**
  - `QA-P2-02-01` (Static top-level key-count audit): **`PASS`** (`src/phase2Validation.test.js` 1 test)
  - `QA-P2-02-02` (30-key Allow / 31-key Deny create & update Rules boundary): **`NOT RUN` (รอ CI Java 21 Emulator run; Local `BLOCKED` ไม่มี Java 21)**

---

## T-P2-03: Firestore Rules Parity with Deployed Rules (`AR-09`) & Compatibility Validation

- **Linked Audit IDs:** `AR-02`, `AR-09`, `F-01`, `F-02`, `F-07`, `DV-19`, `DV-20`, `RT-18`
- **Classification:** Repository Emulator Suite Implemented (`NOT RUN` pending CI run; Local `BLOCKED`); Production Rules Parity **`BLOCKED`** (missing dated snapshot/Console access). Production deployment remains **NOT AUTHORIZED (`DEC-05`)**.
- **Provenance Clarification (สำคัญ):**
  - ข้อมูลของ Rules บน Production มาจากข้อมูลที่เจ้าของโปรเจกต์รายงานและยืนยันเท่านั้น — **AI Agent ไม่ได้เข้าถึง Firebase Console โดยตรง** และยังไม่มี snapshot ที่มีวันที่/hash แนบใน branch นี้
- **Repository Rules & Migration Rules (`firestore.rules` 76 lines; `firestore.rules.migration` 89 lines):**
  `firestore.rules` มี `knownCollection` 18 collections, `isOwner(uid)`, `<= 30` keys, `validCommonFieldTypes`, `runtime_error_logs` (`create` only + `validRuntimeError`) และ `collection != 'runtime_error_logs'`; ส่วน `firestore.rules.migration` เสริมคำเตือน `DEPRECATED / DO NOT USE IN PRODUCTION`, กฎ `runtime_error_logs` parity, และ explicit `allow create, update: if false;` บน legacy paths; `.github/workflows/build.yml` รัน checks บน `push: ["**"]` โดย gate deploy ไว้ที่ `main`
- **Mandatory Sequence Status (`DEC-05` A2):**
  1. *(จัดทำแล้ว — รอ Owner Review)* Rules test specification ใน `src/firestoreRules.test.js` (`7` tests)
  2. *(NOT RUN บน CI / BLOCKED ในเครื่อง)* รัน `npm run test:rules` และ `npm run test:persistence` บน GitHub Actions Java 21 Emulator (ไม่ต้องขอ DEC-05 approval แยกสำหรับ Emulator แต่ Phase 2 ยังรอ Owner approval)
  3. *(BLOCKED)* ขอ snapshot Production Rules ลงวันที่/hash จากเจ้าของโปรเจกต์ หรือสิทธิ์อ่าน Console เพื่อรัน Read-only Parity (`QA-P2-03-02`)
  4. *(Pending)* รีวิวผล CI Emulator + Production Parity + Legacy Compatibility
  5. *(STOP-GATE)* **ขอคำสั่งอนุมัติแยกต่างหากจากเจ้าของโปรเจกต์ก่อน Deploy Production Rules ใด ๆ (`DEC-05`)**
- **QA Test Cases & Status:**
  - `QA-P2-03-01` (Repository Rules & Hardened Migration Rules Emulator suite — 7 tests): **`NOT RUN` (รอ CI Java 21 Emulator run; Local `BLOCKED` ไม่มี Java 21)**
  - `QA-P2-03-02` (Read-only Production Rules parity): **`BLOCKED` (ไม่มี dated Production Rules snapshot/hash หรือสิทธิ์อ่าน Firebase Console)**
