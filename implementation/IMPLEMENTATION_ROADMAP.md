# IMPLEMENTATION ROADMAP — Track Me (Baseline `v6.10.2`)

**Current Gate:** `Revision 6 merged via PR #30; Revision 7 final metadata sync in progress — Phase 0 Handoff Pending Owner Acceptance`  
**Phase 1 Authorization:** `NOT AUTHORIZED` (เริ่มได้เมื่อ Phase 0 Handoff ได้รับการตรวจรับ และเจ้าของโปรเจกต์อนุมัติ Phase 1 แยกต่างหาก; DEC แต่ละข้อเป็น Gate เฉพาะ Task/Phase ไม่ใช่เงื่อนไขรวมของ Phase 1)  

แผนการปรับปรุงนี้ออกแบบตามลำดับ **Risk -> Severity -> Dependencies -> Data Safety** โดยคง `v6.10.2` เป็นฐานอ้างอิง และแยกหลักฐาน Audit เดิม ข้อมูลจากเจ้าของโปรเจกต์ และสถานะโค้ด `v6.10.2` ออกจากกันอย่างชัดเจน

---

## 1. ความแตกต่างระหว่าง Audit Reference กับ Current Source (`v6.10.2`)

| หัวข้อ | Audit Evidence (เอกสารเดิม) | Current Source Evidence (`v6.10.2`) / Provenance | การประเมินใหม่สำหรับ Roadmap |
| --- | --- | --- | --- |
| **Version Drift** (`G3-UX-07`, `A-07`, `B-05`) | Tag `v6.10.1` vs app/package/docs `6.10.0` (และ baseline workbook เดิม `v6.7.0`) | ไฟล์ `package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`, `docs/PERFORMANCE.md` ปรับเป็น `6.10.2` แล้ว | **Resolved in `v6.10.2`** — ปิดงาน metadata drift แล้ว; คงประวัติอ้างอิงไว้ใน `AUDIT_REFERENCE/` |
| **เลขบรรทัดใน `src/app.js`** (`State & Event Map`) | ระบุ `startData` / `auth` callback ช่วง `src/app.js:855-885` | ใน `v6.10.2`: `startData()` อยู่ที่ `L782-903`, `on('auth', ...)` อยู่ที่ `L905-935`, `stopAll()` ที่ `L906`, reset `state.loaded` ที่ `L913-915` | อัปเดตเลขบรรทัดอ้างอิงใน Task specs ให้ตรงกับ `v6.10.2` |
| **`overviewLogic.js` cache key** (`AR-05`) | รวม `trackme_overview_cache_v1` ในกลุ่ม cache ที่ต้องตรวจ cross-account | `src/overviewLogic.js:611` ใช้ key `${uid}:${count}` ภายใน JSON แล้ว แต่ยังไม่มีการล้าง cache ของบัญชีเก่าเมื่อ logout/switch | จัดเป็นส่วนหนึ่งของการทำ Complete Storage Inventory ใน `T-P1-04` |
| **Unawaited Batches เพิ่มเติม** (`AR-07`) | ชี้ภาพรวม batch/imports แต่ยังไม่แจกแจงครบทุกไฟล์ | ตรวจทั้ง repo ใน `v6.10.2` พบ unawaited `batch.commit()` / `Promise.all(commits)` ใน **`expense.js` (`saveBatchExpenseRecords: L184-190`; Statement-import caller awaits it at `L1196-1205`; unawaited budget batch `L1268` and recurring-rules batch `L1377`), `inventory.js` (`L301`), `care.js` (`L378`), `remindLog.js` (`L440, 462, 485`), `reminders.js` (`L421, 517`), `food.js` (`L699, 1606, 1881, 2089, 2118, 2155, 2348`) และ `lab.js` (`L279, 371`)** | ระบุครบทั้ง 7 โมดูลใน `T-P1-01`, `T-P1-02` และ `QA_CHECKLIST.md` |
| **Deployed Rules Parity** (`AR-09`) | Snapshot แรกเป็น Needs testing -> มีคำอธิบายจากเจ้าของโปรเจกต์ภายหลัง | **Owner-Reported Evidence:** รายงานว่าขาด `runtime_error_logs`/`validRuntimeError`, `validCommonFieldTypes` และ exclusion บน matcher ทั่วไป; package นี้ไม่มี snapshot/artifact พร้อมวันที่หรือ hash และ AI Agent ไม่ได้ตรวจ Firebase Console โดยตรง | จัดเป็น `Owner-reported mismatch — not independently verified`; ต้องมีหลักฐานตรวจทานได้ก่อนเรียก Confirmed ใน `T-P2-03` |

---

## 2. สรุป Phases, Dependencies และ Exit Criteria

> **กฎการข้าม Phase:** การที่ Phase ก่อนหน้าเสร็จสิ้น **ไม่ถือเป็นการอนุญาตให้เริ่ม Phase ถัดไปโดยอัตโนมัติ** ทุก Phase มี Approval Gate แยกกัน

```
Phase 0: Implementation Package Preparation [Gate: Revision 6 merged; Revision 7 final metadata sync in progress — Handoff Pending Owner Acceptance]
   │  Exit: เอกสารครบ + Cross-Document Check ผ่าน + Owner ยอมรับ Phase 0 Handoff
   ▼
   Phase 1 จะเริ่มได้ต่อเมื่อได้รับ Phase 1 Authorization แยกต่างหาก
Phase 1: Critical Data Integrity & Account Isolation [P1 — NOT AUTHORIZED]
   ├── T-P1-01 Awaited Batch Commits, Duplicate-Submit Lock & Error Handling
   ├── T-P1-02 Batch <=400 Chunking, Safe Deterministic Import IDs & Collision Guard
   ├── T-P1-03 Account Transition Reset Contract & Pending-Async Guard
   └── T-P1-04 Complete Storage Inventory, UID-Scoping & Non-Destructive Migration
   │  Exit: Unit/Integration tests Phase 1 ผ่าน + Audit gates ผ่าน + Owner อนุมัติ Phase 2 / 3
   ├──────────────────────────────────────────┐
   ▼                                          ▼
Phase 2: Validation & Rules Parity [P1]     Phase 3: Preview & State Architecture [P2]
   ├── T-P2-01 CRUD vs SANITIZERS Parity       ├── T-P3-01 Unify Preview Store (0 Firestore Calls)
   ├── T-P2-02 Static key-count audit [NOT EXECUTED] / 30-31 Emulator boundary [BLOCKED]        ├── T-P3-02 State Bus Unsubscribe & Settings Teardown
   └── T-P2-03 Rules Parity [BLOCKED/GATE]     └── T-P3-03 Cross-Module Refresh Contract
   │  Exit: Emulator ผ่าน (0 skipped)             │  Exit: Preview/Unsubscribe/Refresh tests ผ่าน
   │        + แยกขออนุมัติ Deploy Rules              ▼
                                            Phase 4: Reports & CSV Export Security [P1/P2]
                                               ├── T-P4-01 Reports `merchant` & Identity Refresh
                                               └── T-P4-02 Type-Aware CSV Formula Injection (`DEC-04`)
                                               │  Exit: Reports & CSV tests ผ่าน + Owner อนุมัติ Phase 5
                                               ▼
                                            Phase 5: UX Spec Alignment & Confirmed Copy [P2]
                                               ├── T-P5-01 Pet Species Copy Fix
                                               ├── T-P5-02 `predictedNextDate` Fix (`DEC-01`)
                                               ├── T-P5-03 Navigation Doc & Input/Touch (`DEC-02A/02B/03`)
                                               └── T-P5-04 Mobile UX Hypotheses (VERIFY-First Only)
                                               │  Exit: Verified UI checks + Owner อนุมัติ Phase 6
                                               ▼
                                            Phase 6: External, Offline, Device & Perf QA [BLOCKED]
                                               ├── T-P6-01 Offline, Reconnect & Multi-Tab A→B Tests
                                               ├── T-P6-02 A4 PDF Print & Real-Image OCR Tests
                                               ├── T-P6-03 Workout Audio/Timer & 12:15 Push on Devices
                                               └── T-P6-04 Real-Device Perf Baseline & Bundle Gate
```

### เหตุผลของ Dependencies
- **Phase 1 ต้องทำก่อนทั้งหมด:** เพื่ออุดความเสี่ยงข้อมูลหาย/ซ้ำ (`AR-07`) และการรั่วไหลข้ามบัญชี (`AR-05`) และต้องมี Account Transition Contract (`T-P1-03`) ก่อนออกแบบ `T-P3-02`, `T-P3-03` และ `T-P4-01`
- **Phase 2 กับ Phase 3 สามารถวางแผนขนานหลังจบ Phase 1 แต่ห้ามข้าม Gate:** งาน Rules boundary/parity ที่ต้องใช้ Emulator ถูก **BLOCKED** จนกว่าจะมี Java 21 / Firebase Emulator; การตรวจ Production และ Deploy ต้องมีหลักฐาน/คำสั่งอนุมัติแยกต่างหาก
- **Phase 4 พึ่งพา `T-P1-03` และ `T-P3-01`:** ต้องมี Account Reset Contract และ Unified Preview Store ก่อนจึงปิดปัญหา Reports Preview ว่าง (`G3-UX-13`) และ header ชื่อบัญชีค้าง (`G3-UX-14`) ได้สมบูรณ์
- **Phase 1 Owner Decision Scope:** `T-P1-01` ถึง `T-P1-03` ไม่ได้รอ `DEC-01` ถึง `DEC-05`; เฉพาะ `T-P1-04` ต้องรอ `DEC-06` สำหรับการจำแนก Uncertain storage keys ก่อนตัดสินใจเปลี่ยนคีย์ ส่วนทุก Task ยังต้องรอ Phase 0 Handoff Acceptance และ Phase Authorization ที่เกี่ยวข้อง
- **Phase 4/5 Owner Decisions:** `T-P4-02` รอ `DEC-04`; `T-P5-02` และ `T-P5-03` รอ `DEC-01`, `DEC-02A`, `DEC-02B`, `DEC-03`; ส่วน `T-P5-04` ต้องทำ Verification ก่อนแก้โค้ด

---

## 3. Blockers ภายนอกที่ยังมีอยู่ ณ ปัจจุบัน

1. **Java Runtime / Firestore Emulator (`T-P2-02` Emulator boundary, `T-P2-03`, Emulator-dependent portions of `RT-02..13`, `RT-18`):** เครื่อง Workspace ปัจจุบันไม่มี Java ทำให้ `npm run test:rules` รันไม่ได้และ `npm test` ข้าม 5 เคสใน `src/firestoreRules.test.js`; สำหรับ `T-P2-02` ให้คง Static key-count audit เป็น `NOT EXECUTED` (QA-P2-02-01) และเฉพาะ 30/31 create/update Emulator boundary เป็น `BLOCKED` (QA-P2-02-02); แยกสถานะ unit/manual `NOT EXECUTED` ออกจากส่วน Emulator ที่ `BLOCKED`
2. **External Firebase Rules Verification & Separate Deployment Authorization (`T-P2-03`, `AR-09`, `DEC-05`):** ต้องแยก (ก) Emulator tests ของ repository Rules ซึ่งรอ Java 21/Emulator และ DEC-05 approval สำหรับการทดสอบ (ข) การเทียบ Production Rules แบบ Read-only ซึ่งต้องมี snapshot ที่ลงวันที่/ระบุ hash หรือสิทธิ์อ่าน Console ที่ได้รับอนุญาต และ (ค) การ Deploy Production Rules ซึ่งต้องขออนุมัติแยกอีกครั้ง; AI Agent ไม่ได้เข้าถึง Firebase Console โดยตรง
3. **Real Devices & Dual Isolated Test Accounts (`T-P5-04`, `T-P6-01..04`, `DQ-01..12`):** iOS Safari / Android Chrome / iOS PWA 16.4+ / บัญชีทดสอบ 2 บัญชี / Lighthouse 3G/4G ยังไม่ได้ทดสอบจริง

---

## 4. รายการตัดสินใจที่รอเจ้าของโปรเจกต์ (Owner Decision Queue — ALL PENDING)

> **ทุกข้อมีสถานะ `Pending Owner Decision`** — ห้ามตีความว่าข้อใดได้รับการอนุมัติแล้ว

| Decision ID | ประเด็นที่ต้องตัดสินใจ | ทางเลือกที่เสนอ (Alternatives) | กระทบ Task | สถานะ |
| --- | --- | --- | --- | --- |
| **DEC-01** | ความหมายและพฤติกรรมของ `คาดรอบถัดไป 14 พ.ย. 2569` เมื่อเลยวันอ้างอิง (`D-08` / `B-02` / `src/expenseLogic.js:180`) | **Option A:** เลื่อนวันที่คาดการณ์ไปข้างหน้าโดยอัตโนมัติจน `>= referenceDate`<br>**Option B:** คงวันที่คาดการณ์เดิมไว้และแสดงป้าย/ตัวบ่งชี้ว่า `"เลยกำหนด / คาดคลาดเคลื่อน"` | `T-P5-02` | `Pending Owner Decision` |
| **DEC-02A** | ขนาดตัวอักษรของช่องกรอกข้อมูลบนมือถือ (`src/style.css:1415, 3090, 3144–3176` vs `docs/DESIGN_SYSTEM.md:33, 449`, `G3-UX-02`) *(ตัดสินใจแยกอิสระจาก `DEC-02B`)* | **Option A:** คงพฤติกรรมปัจจุบันตาม CSS (`0.875rem`; คำนวณได้ `12.25px` เมื่อ root = `14px` และ `11.81px` เมื่อ root = `13.5px`; ทดสอบ iOS auto-zoom ใน `DQ-01`)<br>**Option B:** ปรับ mobile input/select/textarea เป็น `16px` ตาม Design System | `T-P5-03` | `Pending Owner Decision` |
| **DEC-02B** | ความสูงขั้นต่ำของปุ่ม/เป้าสัมผัสขนาดเล็ก (`.ov-cat-btn`, `.wa-*`, input controls, `G3-UX-03`) *(ตัดสินใจแยกอิสระจาก `DEC-02A`)* | **Option A:** คงขนาด compact เดิม<br>**Option B:** ปรับ interactive touch target ขั้นต่ำเป็น `>= 44px` ตาม Design System | `T-P5-03` | `Pending Owner Decision` |
| **DEC-03** | ความคลาดเคลื่อนของเอกสาร Bottom Navigation (`docs/DESIGN_SYSTEM.md` ระบุช่อง 4 = "ออกกำลัง" vs `index.html` ปัจจุบัน = "การเงิน", `G3-UX-01`) | อัปเดตเอกสาร `docs/DESIGN_SYSTEM.md` ให้ตรงกับ Production จริง (`การเงิน`) พร้อมหมายเหตุประวัติสั้น ๆ โดยไม่แก้แอป (`index.html`) | `T-P5-03` | `Pending Owner Decision` |
| **DEC-04** | นโยบาย CSV Type-Aware Escaping (`QA-11`, `src/util.js:71-74`) | ยืนยันการ serialize ตัวเลขติดลบโดยไม่เติม prefix และการ neutralize ข้อความที่ขึ้นต้นด้วย `=`, `+`, `-`, `@`, `\t`, `\r`; ระบุเพิ่มว่าจะจัดการ leading whitespace/line-feed ก่อนอักขระสูตรอย่างไร | `T-P4-02` | `Pending Owner Decision` |
| **DEC-05** | ลำดับขั้นตอนทดสอบและ Deploy `firestore.rules` (`AR-09`) | ยืนยันลำดับ: (1) เตรียม Rules test spec -> (2) อนุมัติและรัน Repository Rules ใน Local/CI Emulator -> (3) รับ Production Rules snapshot ที่ลงวันที่/ระบุ hash หรือสิทธิ์ Read-only Console เพื่อเทียบ parity -> (4) รีวิวผล -> (5) ขออนุมัติแยกอีกครั้งก่อน Deploy Production *(การทดสอบ/Read-only verification ไม่อนุญาตให้แก้หรือ Deploy Rules)* | `T-P2-03` | `Pending Owner Decision` |
| **DEC-06** | การจำแนกประเภทของ Browser Storage Keys ที่ไม่ชัดเจน (`Uncertain — requires an owner decision` ใน `T-P1-04`: เช่น `gemini_key`, `usda_key`, `period_remind_days`, `remind_days`, `trackme_wa_rest_*`, `BUILTIN_FAV_KEY`, `HIDDEN_BUILTINS_KEY`) | Owner เลือกว่าคีย์ใดควรเป็น **Account-level**, **Device-level** หรือ **Shared/global** จากผลการทำ Complete Storage Inventory ก่อนลงมือแก้ใน `T-P1-04` | `T-P1-04` | `Pending Owner Decision` |
