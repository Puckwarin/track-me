# Phase 3 Tasks — Preview Store Parity & State Ownership Architecture

> **สถานะ:** `Prepared — Pending Phase 0 Handoff Acceptance` (`Phase 3: NOT AUTHORIZED`)

---

## T-P3-01: Preview Store Single Source & `demo.js` Separation Cleanup

- **Linked Audit IDs:** `AR-06`, `A-03`, `F-04`, `G3-UX-13`, `QA-13`, `RT-17`
- **Classification:** Confirmed Defect
- **Required QA Test Case:** `QA-P3-01-01` (Preview Store parity and zero unintended Firestore calls)
- **Current Source Evidence (`v6.10.2`):**
  1. `src/reports.js:172` (Preview Food branch) อ่าน `state.demoFoodRecords` แทน `getPreviewRecordsInRange('food_records', from, to)` (หรือ `getFoodRecordsInRange`) ทำให้รายงานและ CSV หมวดอาหารใน Preview ว่างเปล่าแม้ Preview Store มีข้อมูลแล้ว
  2. `src/summary.js:2` import `isPreviewMode` จาก `./demo.js` แทน `./preview.js`
  3. ปุ่มหรือ flow แก้ไข/นำเข้าข้อมูลใน Preview ต้องตรวจให้ครบว่าไม่หลุดไปเรียก Firestore API โดยไม่ได้ตั้งใจ
- **Root Cause:** ยังมีร่องรอยการอ้างอิง `demo.js` / `demoFoodRecords` เก่าค้างใน `reports.js` และ `summary.js` หลังแยก `preview.js` เป็น Canonical Preview Store
- **Target Files / Symbols:** `src/reports.js`, `src/summary.js`, `src/preview.js`, `src/demo.js`, `src/foodService.js`
- **Implementation Scope:**
  1. ปรับ `src/reports.js` ให้อ่าน Food ใน Preview จาก `getFoodRecordsInRange` / `getPreviewRecordsInRange('food_records', from, to)`
  2. เปลี่ยน import `isPreviewMode` ใน `src/summary.js` (และตรวจจุดอื่นทั้ง repo) มาใช้ `./preview.js`
  3. ตรวจสอบทุก visible Create / Update / Delete / Import ใน Preview ว่าทำงานเฉพาะกับ in-memory preview store และ **ไม่มีการเรียก Firestore (`addDoc`/`setDoc`/`updateDoc`/`deleteDoc`/`writeBatch`/`getDocs`) โดยไม่ตั้งใจ** พร้อมรีเซ็ตกลับสู่ fixture ตั้งต้นได้สมบูรณ์
- **Acceptance Criteria:**
  - รายงาน Food และ CSV ในโหมด Preview แสดงข้อมูลจาก Preview Store ครบถ้วนไม่ว่างเปล่า
  - ไม่มี Firestore read/write call เกิดขึ้นระหว่างใช้งานหรือทดสอบทุก mutating/export flow ในโหมด Preview (`RT-17`)
  - การสลับออกจาก Preview ไม่ทิ้งผลกระทบต่อบัญชีจริง (เชื่อมโยงกับ `T-P1-03`)
- **Dependencies:** รอ Phase 1 และ Phase 3 authorization (ประสานกับ `T-P4-01`)

---

## T-P3-02: State Bus Unsubscribe & Settings Listener Lifecycle Teardown

- **Linked Audit IDs:** `AR-04`, `G3-UX-06`, `R-09`, `RT-14`
- **Classification:** Confirmed Lifecycle Gap
- **Required QA Test Case:** `QA-P3-02-01` (unsubscribe, Settings teardown and stale-subscription prevention)
- **Current Source Evidence (`v6.10.2`):**
  1. `src/state.js:36`: `export const on = (name, fn) => bus.addEventListener(name, e => fn(e.detail));` — ไม่คืนค่า unsubscribe function
  2. `src/settings.js:522-590`: `mountSettings()` ลงทะเบียน `window.addEventListener(...)` 6 จุดโดยไม่มีฟังก์ชัน teardown/cleanup
- **Implementation Scope:**
  1. ปรับ `on(name, fn)` ใน `src/state.js` ให้คืน `unsubscribe` handler โดยคง backward compatibility กับผู้เรียกเดิมที่ไม่เก็บค่าคืน
  2. เพิ่ม teardown / idempotent cleanup handle ใน `mountSettings()` และตรวจโมดูลที่สมัคร listeners ระยะยาวเพื่อป้องกัน duplicate callbacks หรือ stale subscriptions หลัง remount หรือ account transition (`T-P1-03`)
- **Acceptance Criteria:**
  - Calling `unsubscribe()` หยุดการรับ event ทันที (`RT-14`)
  - Mount → Unmount → Mount `settings.js` ซ้ำไม่ทำให้ callback ทำงานซ้ำซ้อน
  - หลัง account transition (`T-P1-03`) ไม่เหลือ stale subscriptions หรือ callbacks ของบัญชีเดิมค้างอยู่
- **Dependencies:** พึ่งพา `T-P1-03` และ Phase 3 authorization

---

## T-P3-03: Cross-Module Data-Change Refresh Contract

- **Linked Audit IDs:** `AR-04`, `F-05`, `State & Event Map`
- **Classification:** Confirmed Architecture Gap
- **Required QA Test Case:** `QA-P3-03-01` (cross-module refresh without stale callbacks)
- **Current Source Evidence (`v6.10.2`):**
  `src/app.js:782-903` กระจาย snapshot callbacks ไปยัง renderers แบบ ad-hoc ขณะที่ `reports.js` และ cache บางส่วนไม่ invalidate อัตโนมัติเมื่อข้อมูลต้นทางเปลี่ยนหรือเมื่อเกิด account transition
- **Implementation Scope:**
  1. จัดทำ Collection-to-Consumer Refresh Contract ชัดเจน (Home, Dashboard/Overview, Reports, Summary, Reminders)
  2. ให้โมดูลปลายทางอย่าง `reports.js`, `summary.js` และ `overviewCharts.js` invalidate หรือ refresh ข้อมูลล่าสุดเมื่อ collection ต้นทางเปลี่ยน (เฉพาะมุมมองที่ active) และเมื่อเกิดการเปลี่ยนบัญชีต้องไม่เหลือ callback/state เก่าจากบัญชีก่อนหน้า
- **Acceptance Criteria:**
  - การเพิ่ม/แก้/ลบข้อมูลใน Food, Expense, Workout หรือ Care สะท้อนใน Summary และ Reports โดยไม่ต้อง reload หน้า และไม่เกิด callback ค้างหลังสลับบัญชี
- **Dependencies:** พึ่งพา `T-P1-03`, `T-P3-02` และ Phase 3 authorization
