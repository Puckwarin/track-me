# Phase 6 Tasks — External, Offline, Device & Performance Release QA

> **สถานะทั้ง Phase 6:** **`BLOCKED (Requires External Verification, Emulator, Separate Test Accounts & Physical Devices)`** (`Phase 6: NOT AUTHORIZED`)

---

## T-P6-01: Offline Write, Reconnect & Multi-Tab Account Switch Verification

- **Linked Audit IDs:** `AR-08`, `AR-05`, `A-06`, `F-08`, `T-12`, `RT-15`, `RT-16`, `DQ-08`, `DQ-09`, `QA-16`
- **Classification:** **`BLOCKED (Requires Emulator, 2 Test Accounts & Multi-Tab/Device Execution)`**
- **Current Source Evidence (`v6.10.2`):**
  `src/firestore.js` ตั้งค่า `persistentLocalCache` + `persistentMultipleTabManager()`; `src/sync.js` ติดตาม `hasPendingWrites`/`fromCache`; ยังไม่มี app-level `storage` event sync ข้ามแท็บเมื่อ logout/switch; `getDocs`-only views (`reports.js`, `foodHistory.js`, `backup.js`) พึ่งพา network/cache behavior ที่ยังไม่ได้รันทดสอบจริง
- **Verification Scope (`DQ-08`, `DQ-09`, `RT-15`, `RT-16`):**
  1. ทดสอบ Offline write/edit -> reload -> pending writes (`hasPendingWrites`) -> reconnect -> server ack -> ตรวจการซ้ำซ้อนและข้อมูลบนอุปกรณ์/แท็บที่ 2
  2. ทดสอบ Multi-Tab (Tab 1 & Tab 2) สลับบัญชี A → B ทั้งตอน Online และตอนมี Offline Pending Writes ตรวจว่า Tab 2 ไม่แสดง UI/cache/listeners ของ A
- **Acceptance Criteria:** ผ่าน `RT-01`, `RT-15`, `RT-16`, `DQ-08`, `DQ-09` พร้อมบันทึกหลักฐาน Browser/OS และ state จริง; แยกผล unit (`NOT EXECUTED`/`PASS`/`FAIL`) จากผล Emulator/device ที่อาจ `BLOCKED`

---

## T-P6-02: A4 PDF Print Output & Real-Image OCR End-to-End Verification

- **Linked Audit IDs:** `G3-UX-15`, `QA-14`, `T-05`, `DQ-05`, `DQ-10`, `QA-16`, `RT-20`
- **Classification:** **`BLOCKED (Requires Physical Print/PDF Export & Synthetic Real OCR Images)`**
- **Verification Scope (`DQ-05`, `DQ-10`):**
  1. ทดสอบ Save as PDF (A4 portrait) บน Desktop Chrome, iOS Safari และ Android Chrome โดยเน้นตาราง Workout และบัญชีหัวกระดาษ (`#r-name`)
  2. ทดสอบ OCR ด้วยรูปสลิป/ซองอาหาร/ผลแล็บจำลอง (ห้ามใช้ข้อมูลการเงินจริง) ทดสอบ error/retry ตาม `T-P1-01`/`T-P1-02`
- **Acceptance Criteria:** บันทึกผลจริง (`PASS`/`FAIL`) พร้อมหลักฐาน; หากเกิด clipping จึงสร้าง Sub-Task แก้ `@media print`

---

## T-P6-03: Workout Timer Audio/Lock-Screen & 12:15 Web Push Delivery

- **Linked Audit IDs:** `D-12`, `T-10`, `T-11`, `G3-UX-09`, `G3-UX-19`, `DQ-06`, `DQ-07`, `QA-16`
- **Classification:** **`BLOCKED (Requires Physical iOS PWA 16.4+ & Android Chrome)`**
- **Verification Scope (`DQ-06`, `DQ-07`, `T-10`):**
  1. ทดสอบ Rest timer audio/vibration บน iOS PWA Standalone ทั้งหน้าจอเปิด/ล็อก/background (`workoutActive.js:311`)
  2. ทดสอบ Web Push schedule `12:15` (Asia/Bangkok) และ permission states (`granted`/`denied`/`unsupported`)
- **Acceptance Criteria:** เอกสารข้อจำกัดบน iOS/Android ตรงกับผลทดสอบจริงครบถ้วน; scheduled push, timer audio and device checks remain `NOT EXECUTED` until actually run, with blockers recorded separately

---

## T-P6-04: Real-Device Mobile Performance Baseline & Bundle Split Gate

- **Linked Audit IDs:** `A-09`, `B-08`, `QA-05`..`QA-09`, `QA-17`, `DQ-11`, `RT-20`
- **Classification:** **`BLOCKED (Requires Real Mobile Devices & Lighthouse Profiling)`**
- **Baseline Build Figures (`v6.10.2`, 2026-12-04):**
  Initial JS Entry `540.49 kB` (`148.24 kB` gz), Async Firestore chunk `698.58 kB` (`182.43 kB` gz), CSS `175.74 kB` (`32.97 kB` gz), PWA Precache `68 entries / 3,036.80 KiB`
- **Verification Scope (`DQ-11`, `QA-17`):** วัด FCP, LCP, CLS, Long Tasks, Scroll FPS และ PWA precache duration บนอุปกรณ์ระดับกลาง/ล่างทั้งเครือข่ายปกติและ 3G/4G ก่อนพิจารณาแยก Bundle
- **Acceptance Criteria:** อัปเดต `docs/PERFORMANCE.md` และ `implementation/QA_CHECKLIST.md` ด้วยตัวเลขวัดจริงจากอุปกรณ์; build-size baseline is not a substitute for device results
