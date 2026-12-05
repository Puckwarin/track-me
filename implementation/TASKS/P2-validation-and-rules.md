# Phase 2 Tasks — Data Contracts, 30-Field Cap & Firestore Rules Parity

> **สถานะ:** `Prepared — Pending Owner Review` (`Phase 2: NOT AUTHORIZED`)  
> งาน `T-P2-02` และ `T-P2-03` มีสถานะ **`BLOCKED`** ใน Workspace นี้เนื่องจากไม่มี Java 21 / Firestore Emulator และการ Deploy Rules ต้องขออนุมัติแยกต่างหาก

---

## T-P2-01: Collection Writer Inventory & CRUD-vs-Sanitizer Parity

- **Linked Audit IDs:** `AR-01`, `B-06`, `F-03`, `DV-01`..`DV-18`, `RT-02`..`RT-13`
- **Classification:** Confirmed Implementation Gap (CRUD vs Sanitizer Parity)
- **Current Source Evidence (`v6.10.2`):**
  `src/schema.js:3` ระบุว่า `SANITIZERS` ใช้สำหรับ restore/migration เท่านั้น ขณะที่ฟีเจอร์หลัก (`foodService.js`, `expense.js`, `workout.js`, `planner.js`, `body.js`, `period.js`, `symptoms.js`, `care.js`, `inventory.js`, `lab.js`, `reminders.js`, `remindLog.js`) เขียน payload โดยตรง
- **Implementation Scope:**
  1. ทำ Parity Matrix เปรียบเทียบ CRUD payload กับ `SANITIZERS` ครบทั้ง 18 collections รวมถึงตรวจเส้นทางเขียนของ `skincare_products` (`DV-07`) และ `replacement_records` (`DV-13`)
  2. แก้ `SANITIZERS` ที่ตกหล่นฟิลด์ที่ CRUD ใช้งานจริง (ป้องกันข้อมูลหายตอน Restore) และจัดให้มี contract สอดคล้องกันระหว่าง CRUD กับ Import/Restore
- **Acceptance Criteria:**
  - ทุก collection มี Round-Trip Parity Test (`CRUD output -> SANITIZERS -> no unintended field drop/rejection`)
  - ข้อมูลที่ CRUD สร้างต้องกู้คืนผ่าน Restore ได้ครบ และข้อมูลผิดรูปแบบต้องถูกกันในทิศทางเดียวกัน
- **Dependencies:** รอ Phase 1 เสร็จสิ้นและได้รับอนุมัติ Phase 2

---

## T-P2-02: Firestore 30-Field Cap Count & 30/31-Field Boundary Tests

- **Linked Audit IDs:** `AR-03`, `F-06`, `DV-14`, `DV-17`, `RT-13`
- **Classification:** **`BLOCKED (Requires Java 21 / Firestore Emulator)`**
- **Current Source Evidence (`v6.10.2`):**
  `firestore.rules:70` และ Rules ที่ใช้งานจริง (ตามข้อมูลจากเจ้าของโปรเจกต์) กำหนด `request.resource.data.keys().size() <= 30` ทั้ง 18 collections ซึ่งอาจกระทบเอกสาร composite อย่าง `workout_records` และ `settings/*`
- **Implementation Scope:**
  1. **(ทำได้ใน Vitest):** นับจำนวน maximum top-level keys ของทุก payload builder และ `SANITIZERS` (แจ้งเตือนหากใกล้เพดาน เช่น >= 26 keys)
  2. **(Blocked — Emulator Required):** เพิ่มและรันเคสใน `src/firestoreRules.test.js` สำหรับเอกสารที่มี **30 fields (Allow)** และ **31 fields (Deny)** ทั้ง `create` และ `update`
- **Acceptance Criteria:**
  - Static field-count audit ครบทุก collection
  - `npm run test:rules` รันผ่านจริงบน Firestore Emulator สำหรับกรณี 30 vs 31 fields
- **Blocker:** เครื่อง Workspace ไม่มี Java — ต้องรันใน CI หรือเครื่องที่มี Java 21 + Emulator

---

## T-P2-03: Firestore Rules Parity with Deployed Rules (`AR-09`) & Compatibility Validation

- **Linked Audit IDs:** `AR-02`, `AR-09`, `F-01`, `F-02`, `F-07`, `DV-19`, `DV-20`, `RT-18`
- **Classification:** Confirmed Mismatch (Owner-Supplied Evidence) + **`BLOCKED (Emulator + Separate Deploy Authorization)`**
- **Provenance Clarification (สำคัญ):**
  - ข้อมูลรายละเอียดของ Rules ที่ Deploy บน Production ในเอกสารนี้ **ได้มาจากข้อมูลที่เจ้าของโปรเจกต์นำมาแสดงและยืนยัน**
  - **AI Agent ไม่ได้เข้าถึงหรือตรวจสอบ Firebase Console โดยตรง** และไม่ได้ยืนยันการตั้งค่าของ Firebase Project แบบ live จากเครื่องมือภายนอก
- **Audit vs Current Evidence (`v6.10.2` vs Owner-Supplied Production Rules):**
  - *Owner-Supplied Active Production Rules:* มี `isOwner(uid)`, `knownCollection(c)` ครบ 18 collections, `allow read, delete`, `allow create, update ... <= 30` keys — **ยังไม่มี** `runtime_error_logs`/`validRuntimeError`, **ยังไม่มี** `validCommonFieldTypes`, และไม่มี exclusion บน matcher ทั่วไป
  - *Repository `firestore.rules` (76 lines):* มี `validCommonFieldTypes`, `runtime_error_logs` (`create` only + `validRuntimeError`), และ `collection != 'runtime_error_logs'`
- **Mandatory Sequence (`DEC-05` — ห้ามข้ามขั้น):**
  1. เตรียม Rules test specification (`src/firestoreRules.test.js` ครอบคลุม 18 collections, cross-uid denial, `validCommonFieldTypes`, `runtime_error_logs`, และ legacy compatibility)
  2. รันทดสอบใน Local หรือ CI Firebase Emulator เมื่อสภาพแวดล้อมพร้อมและได้รับอนุญาตแยกต่างหาก (`npm run test:rules`)
  3. รีวิวผลการทดสอบและความเข้ากันได้กับข้อมูลเก่าของ Production
  4. **ขอคำสั่งอนุมัติแยกต่างหากจากเจ้าของโปรเจกต์ก่อน Deploy Production Rules ใด ๆ** *(การอนุมัติ Phase 0–2 ไม่ถือเป็นคำสั่งอนุญาตให้ Deploy Rules หรือแก้ไขระบบระยะไกล)*
- **Acceptance Criteria:**
  - `npm run test:rules` ผ่าน 100% (`0 skipped`) ในสภาพแวดล้อมที่มี Emulator
  - มีรายงาน Compatibility Impact กับ legacy documents ก่อนขออนุมัติ Deploy (`DEC-05`)
- **Blockers:** Java 21 / Firestore Emulator + Separate Explicit Authorization for Console Verification & Production Deployment
