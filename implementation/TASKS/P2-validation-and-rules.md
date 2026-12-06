# Phase 2 Tasks — Data Contracts, Repository Rules Key Limit & Rules Parity

> **สถานะ:** `Prepared — Pending Phase 0 Handoff Acceptance` (`Phase 2: NOT AUTHORIZED`)  
> สำหรับ `T-P2-02` เฉพาะ 30/31-key Emulator boundary (`QA-P2-02-02`) เป็น **`BLOCKED`**; ส่วน static key-count audit (`QA-P2-02-01`) เป็น **`NOT EXECUTED`** และทำได้โดยไม่ใช้ Emulator. `T-P2-03` แยก Repository Rules Emulator tests (`QA-P2-03-01`) ออกจาก Production Rules read-only parity (`QA-P2-03-02`); ทั้งสองส่วนยัง `BLOCKED` ด้วยคนละเหตุผล. การ Deploy Production Rules ต้องขออนุมัติแยกต่างหากและไม่ใช่เงื่อนไขของการทดสอบ Read-only.

---

## T-P2-01: Collection Writer Inventory & CRUD-vs-Sanitizer Parity

- **Linked Audit IDs:** `AR-01`, `B-06`, `F-03`, `DV-01`..`DV-18`, `RT-02`..`RT-13`
- **Classification:** Confirmed Implementation Gap (CRUD vs Sanitizer Parity)
- **Current Source Evidence (`v6.10.2`):**
  `src/schema.js:3` ระบุว่า `SANITIZERS` ใช้สำหรับ restore/migration เท่านั้น ขณะที่ฟีเจอร์หลัก (`foodService.js`, `expense.js`, `workout.js`, `planner.js`, `body.js`, `period.js`, `symptoms.js`, `care.js`, `inventory.js`, `lab.js`, `reminders.js`, `remindLog.js`) เขียน payload โดยตรง
- **Implementation Scope:**
  1. ทำ Parity Matrix เปรียบเทียบ CRUD payload กับ `SANITIZERS` ครบทั้ง 18 collections รวมถึงตรวจเส้นทางเขียนของ `skincare_products` (`DV-07`) และ `replacement_records` (`DV-13`)
  2. แก้ `SANITIZERS` ที่ตกหล่นฟิลด์ที่ CRUD ใช้งานจริง (ป้องกันข้อมูลหายตอน Restore) และจัดให้มี contract สอดคล้องกันระหว่าง CRUD กับ Import/Restore
- **Required QA Test Cases:** `QA-P2-01-01` (18-collection CRUD/SANITIZERS round-trip parity), `QA-P2-01-02` (Period CRUD unit-validation boundaries), `QA-P2-01-03` (Period Rules authorization boundaries; Emulator-required), และ `QA-P2-01-04` (Workout/Planner CRUD, status/recovery persistence and nested-payload regression; Emulator-required).
- **Acceptance Criteria:**
  - ทุก collection มี Round-Trip Parity Test (`CRUD output -> SANITIZERS -> no unintended field drop/rejection`)
  - ข้อมูลที่ CRUD สร้างต้องกู้คืนผ่าน Restore ได้ครบ และข้อมูลผิดรูปแบบต้องถูกกันในทิศทางเดียวกัน
- **Dependencies:** รอ Phase 1 เสร็จสิ้นและได้รับอนุมัติ Phase 2

---

## T-P2-02: Repository Security Rules 30-Key Policy & 30/31-Key Boundary Tests

- **Linked Audit IDs:** `AR-03`, `F-06`, `DV-14`, `DV-17`, `RT-09`, `RT-13`
- **Classification:** Static audit `NOT EXECUTED`; 30/31 boundary checks **`BLOCKED (Requires Java 21 / Firestore Emulator)`**
- **Current Source Evidence (`v6.10.2`):**
  `firestore.rules` กำหนด app-level policy `request.resource.data.keys().size() <= 30` ใน generic user-collection matcher (ใช้กับ 18 collections ที่ matcher ครอบคลุม); นี่ไม่ใช่ field-count limit ที่ Firestore กำหนดโดยทั่วไป. Policy ของ deployed Rules เป็น owner-reported และยังตรวจสอบอิสระไม่ได้
- **Implementation Scope:**
  1. **(ทำได้ใน Vitest):** นับจำนวน maximum top-level keys ของทุก payload builder และ `SANITIZERS` (แจ้งเตือนหากใกล้เพดาน เช่น >= 26 keys)
  2. **(Blocked — Emulator Required):** เพิ่มและรันเคสใน `src/firestoreRules.test.js` สำหรับเอกสารที่มี **30 top-level keys (Allow)** และ **31 top-level keys (Deny)** ตาม policy ใน `firestore.rules` ทั้ง `create` และ `update`
- **Required QA Test Cases:** `QA-P2-02-01` (static payload/sanitizer key-count audit; `NOT EXECUTED`) and `QA-P2-02-02` (30-key Allow / 31-key Deny create/update Rules boundary; `BLOCKED` until Java 21 / Firestore Emulator is available).
- **Acceptance Criteria:**
  - Static top-level key-count audit ครบทุก collection
  - `npm run test:rules` รันผ่านจริงบน Firestore Emulator สำหรับกรณี 30 vs 31 top-level keys
- **Blocker:** เครื่อง Workspace ไม่มี Java — ต้องรันใน CI หรือเครื่องที่มี Java 21 + Emulator

---

## T-P2-03: Firestore Rules Parity with Deployed Rules (`AR-09`) & Compatibility Validation

- **Linked Audit IDs:** `AR-02`, `AR-09`, `F-01`, `F-02`, `F-07`, `DV-19`, `DV-20`, `RT-18`
- **Classification:** Owner-Reported Mismatch (**not independently verified; referenced production-rules artifact is not included in this branch**) + **`BLOCKED (Emulator environment + missing Production Rules evidence/access)`**. Production deployment is a separate later approval gate and is not part of this QA task.
- **Provenance Clarification (สำคัญ):**
  - ข้อมูลรายละเอียดของ Rules ที่ Deploy บน Production ในเอกสารนี้ **ได้มาจากข้อมูลที่เจ้าของโปรเจกต์นำมาแสดงและยืนยัน**
  - **AI Agent ไม่ได้เข้าถึงหรือตรวจสอบ Firebase Console โดยตรง** และไม่ได้ยืนยันการตั้งค่าของ Firebase Project แบบ live จากเครื่องมือภายนอก
- **Audit vs Current Evidence (`v6.10.2` vs Owner-Reported Production Rules):**
  - *Owner-Reported Production Rules (not independently verified):* มีรายงานว่ามี `isOwner(uid)`, `knownCollection(c)` 18 collections, `allow read, delete`, `allow create, update ... <= 30` keys — **มีรายงานว่าไม่มี** `runtime_error_logs`/`validRuntimeError`, `validCommonFieldTypes`, และ exclusion บน matcher ทั่วไป. No snapshot or content hash is included in this branch; treat as unverified until reviewable evidence is attached.
  - *Repository `firestore.rules` (76 lines):* มี `validCommonFieldTypes`, `runtime_error_logs` (`create` only + `validRuntimeError`), และ `collection != 'runtime_error_logs'`
- **Mandatory Sequence (`DEC-05` — ห้ามข้ามขั้น):**
  1. เตรียม Rules test specification (`src/firestoreRules.test.js` ครอบคลุม 18 collections, cross-uid denial, `validCommonFieldTypes`, `runtime_error_logs`, และ legacy compatibility)
  2. รันทดสอบ Repository Rules ใน Local/CI Firebase Emulator เมื่อมี Java 21/Emulator และ Phase 2 ได้รับอนุมัติ (`npm run test:rules`); ไม่ต้องขอ DEC-05 approval แยกสำหรับการทดสอบ
  3. ขอ snapshot Production Rules ที่ลงวันที่/ระบุ hash จากเจ้าของโปรเจกต์ หรือสิทธิ์อ่าน Firebase Console ที่ได้รับอนุญาต เพื่อเทียบ Production กับ Repository Rules แบบ Read-only (`QA-P2-03-02`); ขั้นตอนนี้ห้ามเปลี่ยน Rules
  4. รีวิวผล Emulator และ Production parity รวมถึง compatibility กับ legacy documents
  5. **ขอคำสั่งอนุมัติแยกต่างหากจากเจ้าของโปรเจกต์ก่อน Deploy Production Rules ใด ๆ** *(การอนุมัติ Phase 0–2 หรือการอนุมัติทดสอบ Emulator ไม่ถือเป็นคำสั่งอนุญาตให้ Deploy Rules หรือแก้ไขระบบระยะไกล)*
- **Required QA Test Cases:** `QA-P2-03-01` (Repository Rules Emulator tests: `runtime_error_logs`, `validCommonFieldTypes`, cross-uid denial and legacy compatibility; `BLOCKED` pending Java 21/Emulator and Phase 2 authorization) and `QA-P2-03-02` (read-only Production Rules parity against a dated owner-provided snapshot or authorized Console evidence; `BLOCKED` until evidence/access is available).
- **Acceptance Criteria:**
  - `npm run test:rules` ผ่าน 100% (`0 skipped`) ในสภาพแวดล้อมที่มี Emulator
  - มีรายงาน Compatibility Impact กับ legacy documents ก่อนขออนุมัติ Deploy (`DEC-05`)
- **DEC-05 A2 workflow:** Rules test specification → Repository Emulator tests → read-only Production Rules parity → consolidated review → Deployment Package preparation. The workflow is integrated; no separate DEC-05 approval is required before Emulator testing. Phase 2 authorization and environment readiness remain mandatory. **Any Production Rules change/deployment requires a separate explicit Owner approval after review.**
- **Blockers:** (1) Java 21 / Firestore Emulator and Phase 2 authorization; (2) dated Production Rules snapshot or authorized read-only Console access. Production deployment remains prohibited until explicit Owner approval.
