# Phase 6 Tasks — External, Offline, Device & Performance Release QA

> **สถานะทั้ง Phase 6:** **`BLOCKED (Requires External Verification, Emulator, Separate Test Accounts & Physical Devices)`** (`Phase 6: NOT AUTHORIZED`; Phase-level blocker does not automatically mean every QA subcase has the same execution status)

---

## T-P6-01: Offline Write, Reconnect & Multi-Tab Account Switch Verification

- **Linked Audit IDs:** `AR-08`, `AR-05`, `A-06`, `F-08`, `T-12`, `RT-01`, `RT-15`, `RT-16`, `DQ-08`, `DQ-09`, `QA-16`
- **Classification:** **`BLOCKED (Requires Emulator, 2 Test Accounts & Multi-Tab/Device Execution)`**
- **Current Source Evidence (`v6.10.2`):**
  `src/firestore.js` ตั้งค่า `persistentLocalCache` + `persistentMultipleTabManager()`; `src/sync.js` ติดตาม `hasPendingWrites`/`fromCache`; ยังไม่มี app-level `storage` event sync ข้ามแท็บเมื่อ logout/switch; `getDocs`-only views (`reports.js`, `foodHistory.js`, `backup.js`) พึ่งพา network/cache behavior ที่ยังไม่ได้รันทดสอบจริง
- **Verification Scope (`DQ-08`, `DQ-09`, `RT-15`, `RT-16`):**
  1. **Offline/reconnect subtest (`QA-P6-01-01`):** ทดสอบ Offline write/edit -> reload -> pending writes (`hasPendingWrites`) -> reconnect -> server ack; ตรวจการสูญหาย/ซ้ำซ้อนและบันทึก state/sync evidence
  2. **Multi-tab account-switch subtest (`QA-P6-01-02`):** ทดสอบ Tab 1 & Tab 2 สลับบัญชี A → B ทั้งตอน Online และใน stress case ที่มี Offline Pending Writes; ตรวจว่า Tab 2 ไม่แสดง UI/cache/listeners ของ A โดยการตรวจ Offline write/reconnect/server ack เป็นขอบเขตของ `RT-15` ไม่ใช่ผลทดสอบหลักของ `RT-16`
- **Acceptance Criteria:** ผ่านแต่ละ subtest แยกกัน: `QA-P6-01-01` / `RT-15` / `DQ-08` สำหรับ offline-reconnect และ `QA-P6-01-02` / `RT-01` / `RT-16` / `DQ-09` สำหรับ multi-tab A→B; บันทึก Browser/OS และ state จริง โดยห้ามรวมผล PASS/FAIL ของสอง subtest เป็นสถานะเดียว. สถานะ `BLOCKED` ของ Phase 6/Task P6-01 ไม่ได้บังคับให้ QA-P6-01-02 เป็น `BLOCKED` หากยังไม่มีหลักฐานยืนยันว่า 2 test accounts ใช้งานไม่ได้; ให้ใช้ `NOT EXECUTED` จนกว่าจะยืนยัน blocker หรือรันทดสอบ

---

## T-P6-02: A4 PDF Print Output & Real-Image OCR End-to-End Verification

- **Linked Audit IDs:** `G3-UX-15`, `QA-14`, `T-05`, `DQ-05`, `DQ-10`, `QA-16`, `RT-20`
- **Classification:** **`BLOCKED (Requires Physical Print/PDF Export & Synthetic Real OCR Images)`**
- **Verification Scope (`DQ-05`, `DQ-10`):**
  1. **Print/PDF subtest (`QA-P6-02-01`):** ทดสอบ Save as PDF (A4 portrait) บน Desktop Chrome, iOS Safari และ Android Chrome โดยเน้น page breaks, clipping, ตาราง Workout และบัญชีหัวกระดาษ (`#r-name`)
  2. **OCR subtest (`QA-P6-02-02`):** ทดสอบ OCR ด้วยรูปสลิป/ซองอาหาร/ผลแล็บจำลอง (ห้ามใช้ข้อมูลการเงินจริง) รวม extraction, validation, error และ retry ตาม `T-P1-01`/`T-P1-02`
- **Acceptance Criteria:** บันทึกผลจริง (`PASS`/`FAIL`) แยก Print/PDF กับ OCR พร้อมหลักฐาน; หากเกิด clipping จึงสร้าง Sub-Task แก้ `@media print`; ผล OCR ต้องบันทึก extraction และ retry แยกจาก Print/PDF

---

## T-P6-03: Workout Timer Audio/Lock-Screen & 12:15 Web Push Delivery

- **Linked Audit IDs:** `D-12`, `T-10`, `T-11`, `G3-UX-09`, `G3-UX-19`, `DQ-06`, `DQ-07`, `QA-16`
- **Classification:** **`BLOCKED (Requires Physical iOS PWA 16.4+ & Android Chrome)`**
- **Verification Scope (`DQ-06`, `DQ-07`, `T-10`):**
  1. **Timer subtest (`QA-P6-03-01`):** ทดสอบ Rest timer audio/vibration บน iOS PWA Standalone ทั้ง foreground/background/lock-screen (`workoutActive.js:311`)
  2. **Push subtest (`QA-P6-03-02`):** ทดสอบ Web Push schedule `12:15` (Asia/Bangkok), permission states (`granted`/`denied`/`unsupported`) และหลักฐาน delivery จริง
- **Acceptance Criteria:** บันทึกผล `QA-P6-03-01` (timer audio/vibration) และ `QA-P6-03-02` (scheduled push) แยกกัน; เอกสารข้อจำกัดบน iOS/Android ต้องตรงกับผลทดสอบจริง และคงแต่ละสถานะเป็น `NOT EXECUTED` จนกว่าจะรันทดสอบพร้อมหลักฐาน

---

## T-P6-04: Real-Device Mobile Performance Baseline & Bundle Split Gate

- **Linked Audit IDs:** `A-09`, `B-08`, `QA-05`..`QA-09`, `QA-17`, `DQ-11`, `RT-20`
- **Classification:** **`BLOCKED (Requires Real Mobile Devices & Lighthouse Profiling)`**
- **Baseline Build Figures (`v6.10.2`, 2026-12-04):**
  Initial JS Entry `540.49 kB` (`148.24 kB` gz), Async Firestore chunk `698.58 kB` (`182.43 kB` gz), CSS `175.74 kB` (`32.97 kB` gz), PWA Precache `68 entries / 3,036.80 KiB`
- **Required QA Test Case:** `QA-P6-04-01` (real-device FCP/LCP/CLS/long-task/scroll-FPS/PWA-precache performance; `NOT EXECUTED` until measured with device and Lighthouse evidence).
- **Verification Scope (`DQ-11`, `QA-17`):** วัด FCP, LCP, CLS, Long Tasks, Scroll FPS และ PWA precache duration บนอุปกรณ์ระดับกลาง/ล่างทั้งเครือข่ายปกติและ 3G/4G ก่อนพิจารณาแยก Bundle
- **Acceptance Criteria:** อัปเดต `docs/PERFORMANCE.md` และ `implementation/QA_CHECKLIST.md` ด้วยตัวเลขวัดจริงจากอุปกรณ์; build-size baseline is not a substitute for device results
