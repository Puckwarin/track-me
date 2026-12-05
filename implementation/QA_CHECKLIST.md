# QA CHECKLIST — Track Me Remediation Program (`v6.10.2`)

> **Test Status Policy (Strict — เฉพาะ 5 สถานะตามหลักฐานจริงเท่านั้น):**
> - `PASS` = รันทดสอบจริงแล้วและผ่าน
> - `FAIL` = รันทดสอบจริงแล้วและไม่ผ่าน
> - `NOT EXECUTED` = ยังไม่ได้รันทดสอบ (ห้ามเปลี่ยนเป็น `PASS` จากการอ่านโค้ด)
> - `BLOCKED` = ยังรันไม่ได้เนื่องจาก Blocker ที่ระบุชัดเจน
> - `PASS WITH LIMITATION` = รันผ่านจริงแต่มีข้อจำกัดที่บันทึกไว้ชัดเจน

---

## 1. Automated & Build Quality Gates (Baseline `v6.10.2` Snapshot — Recorded 2026-12-04)

| Gate ID | คำสั่ง | ประเภท | ผลที่สังเกตได้จริง (Baseline `v6.10.2`) | Test Status | ข้อจำกัด / หมายเหตุ |
| --- | --- | --- | --- | --- | --- |
| **G-01** | `npm run lock:check` | Automated | `0` errors | `PASS` | ตรวจ lockfile เท่านั้น; ไม่ได้รันซ้ำหลังสร้างเอกสาร Phase 0 (ไม่มีการแก้ dependencies) |
| **G-02** | `npm run lint` | Automated | `0 errors, 0 warnings` | `PASS` | Static ESLint เท่านั้น |
| **G-03** | `npm test` | Automated (Unit) | `293 passed \| 5 skipped` (`49 passed \| 1 skipped (50)` files) | `PASS WITH LIMITATION` | ข้าม 5 เคสใน `src/firestoreRules.test.js` เนื่องจากเครื่อง Workspace ไม่มี Java |
| **G-04** | `npm run build` | Automated (Build) | `260 modules`; Entry `540.49 kB` (`148.24 kB` gz); Firestore `698.58 kB` (`182.43 kB` gz); CSS `175.74 kB` (`32.97 kB` gz); PWA `68 entries / 3,036.80 KiB` | `PASS` | ไม่ใช่หลักฐาน FCP/LCP บนอุปกรณ์จริง |
| **G-05** | `npm run test:rules` | Emulator Rules | ไม่สามารถรันใน Workspace ปัจจุบัน | `BLOCKED` | **Blocker:** ไม่มี Java 21 / Firebase Emulator ในเครื่องนี้ |

---

## 2. Task Acceptance & Granular Test Case Matrix

| Test ID | Task ID | ประเภทการตรวจ | ขอบเขตสถานการณ์ทดสอบ (Test Scenario) | สภาพแวดล้อม / Blocker | Test Status |
| --- | --- | --- | --- | --- | --- |
| **QA-P1-01-01** | `T-P1-01` | Automated (Unit) | Normal successful `batch.commit()` ครบทั้ง 7 โมดูล (`expense`, `inventory`, `care`, `remindLog`, `reminders`, `food`, `lab`) | Vitest (รอ Phase 1 Authorization) | `NOT EXECUTED` |
| **QA-P1-01-02** | `T-P1-01` | Automated (Unit) | `batch.commit()` rejection (error state แสดงชัดเจน, ไม่ toast สำเร็จปลอม) | Vitest | `NOT EXECUTED` |
| **QA-P1-01-03** | `T-P1-01` | Automated + Manual | Offline / network failure ระหว่าง batch commit | Vitest + Controlled Network | `NOT EXECUTED` |
| **QA-P1-01-04** | `T-P1-01` | Automated (Unit) | Repeated submit attempts ขณะ commit แรกยัง pending อยู่ (prevent duplicate submissions) | Vitest | `NOT EXECUTED` |
| **QA-P1-01-05** | `T-P1-01` | Automated + Manual | Safe retry หลัง commit ล้มเหลว โดยไม่เกิด duplicate records (ร่วมกับ `T-P1-02`) | Vitest + Emulator | `NOT EXECUTED` |
| **QA-P1-01-06** | `T-P1-01` | Automated (Unit) | Draft & selection preservation (`pendingStatement`, modal inputs, `selectedKeys`, `selectedFoodIds`) หลัง fail ครบทั้ง 7 โมดูล | Vitest | `NOT EXECUTED` |
| **QA-P1-02-01** | `T-P1-02` | Automated (Unit) | Chunk boundary `400` records -> สูงสุด 400 ops (1 batch) | Vitest | `NOT EXECUTED` |
| **QA-P1-02-02** | `T-P1-02` | Automated (Unit) | Chunk boundary `401` records -> แบ่ง 2 batches (ไม่เกิน 400 ops/batch) | Vitest | `NOT EXECUTED` |
| **QA-P1-02-03** | `T-P1-02` | Automated (Unit) | Chunk boundary `805` records -> แบ่ง 3 batches (ไม่มี batch เกิน 400) | Vitest | `NOT EXECUTED` |
| **QA-P1-02-04** | `T-P1-02` | Automated (Unit) | Reordering imported rows (สลับลำดับแถวในแหล่งเดียวกัน) | Vitest | `NOT EXECUTED` |
| **QA-P1-02-05** | `T-P1-02` | Automated + Emulator | Re-importing the same source (idempotent / no silent duplicate) | Vitest / Emulator | `NOT EXECUTED` |
| **QA-P1-02-06** | `T-P1-02` | Automated + Emulator | Retrying after partial success (chunk 1 ผ่าน, chunk 2 ล้มแล้ว retry) | Vitest / Emulator | `NOT EXECUTED` |
| **QA-P1-02-07** | `T-P1-02` | Automated (Unit) | Identical rows appearing multiple times in one import (occurrence disambiguation) | Vitest | `NOT EXECUTED` |
| **QA-P1-02-08** | `T-P1-02` | Automated + Emulator | Existing documents with legacy IDs (collision safeguard — no silent overwrite/delete) | Vitest / Emulator | `NOT EXECUTED` |
| **QA-P1-02-09** | `T-P1-02` | Automated + Emulator | Failure in a later chunk after earlier chunks have committed | Vitest / Emulator | `NOT EXECUTED` |
| **QA-P1-02-10** | `T-P1-02` | Automated (Unit) | Compatibility with existing user data shapes in `expense`, `inventory`, `care`, `lab`, `food` | Vitest | `NOT EXECUTED` |
| **QA-P1-03-01** | `T-P1-03` | Automated + Manual | `Account A → Logout → Account B` (state, DOM `#r-name`/`#st-*`, drafts, subscriptions cleared) | Vitest + 2 Test Accounts | `NOT EXECUTED` |
| **QA-P1-03-02** | `T-P1-03` | Automated (Unit) | `Account A → Logout while async request is pending → Account B` | Vitest | `NOT EXECUTED` |
| **QA-P1-03-03** | `T-P1-03` | Automated (Unit) | Stale async callback จาก A resolve หลัง B active แล้ว (ห้าม repopulate ข้อมูล A) | Vitest | `NOT EXECUTED` |
| **QA-P1-03-04** | `T-P1-03` | Automated + Manual | `Preview → Login` transition (Preview store ไม่ปนกับข้อมูลบัญชีจริง) | Vitest + Browser | `NOT EXECUTED` |
| **QA-P1-03-05** | `T-P1-03` | Automated + Manual | `Login → Preview` transition (where supported — ห้ามเข้าถึง/แก้ข้อมูลบัญชีเดิม) | Vitest + Browser | `NOT EXECUTED` |
| **QA-P1-04-01** | `T-P1-04` | Automated (Unit) | Complete storage inventory + Two accounts with separate Account-level data | Vitest (`Pending DEC-06`) | `NOT EXECUTED` |
| **QA-P1-04-02** | `T-P1-04` | Automated + Manual | Logout และ login อีกบัญชีในเบราว์เซอร์เดียวกัน (ตรวจ `localStorage`/`sessionStorage`) | Vitest + Browser | `NOT EXECUTED` |
| **QA-P1-04-03** | `T-P1-04` | Automated (Unit) | Legacy storage migration (ห้าม auto-assign shared/global ให้บัญชีแรก, ห้ามทิ้งค่าเดิมเงียบ) | Vitest (`Pending DEC-06`) | `NOT EXECUTED` |
| **QA-P1-04-04** | `T-P1-04` | Automated (Unit) | Preview mode storage isolation | Vitest | `NOT EXECUTED` |
| **QA-P1-04-05** | `T-P1-04` | Automated + Manual | Shared / Device-level preferences behavior across accounts | Vitest (`Pending DEC-06`) | `NOT EXECUTED` |
| **QA-P1-04-06** | `T-P1-04` | Automated (Unit) | Migration rollback or recovery behavior | Vitest | `NOT EXECUTED` |
| **QA-P2-01-01** | `T-P2-01` | Automated (Unit) | 18-collection CRUD vs `SANITIZERS` Round-Trip Parity + `skincare_products` / `replacement_records` audit | Vitest (รอ Phase 2 Authorization) | `NOT EXECUTED` |
| **QA-P2-02-01** | `T-P2-02` | Automated (Unit) | Payload builder / sanitizer top-level key-count audit; count actual write operations separately | Vitest | `NOT EXECUTED` |
| **QA-P2-02-02** | `T-P2-02` | Emulator Rules | 30 top-level keys (Allow) vs 31 (Deny), create and update, against repository Rules policy | **Blocker:** No Java / Emulator | `BLOCKED` |
| **QA-P2-03-01** | `T-P2-03` | Emulator Rules | `runtime_error_logs`, `validCommonFieldTypes`, cross-uid denial & legacy compatibility | **Blocker:** No Java / Emulator + Deploy Auth (`DEC-05`) | `BLOCKED` |
| **QA-P3-01-01** | `T-P3-01` | Automated (Unit) | Preview Store parity + 0 unintended Firestore calls (`addDoc`/`setDoc`/`updateDoc`/`deleteDoc`/`writeBatch`/`getDocs`) | Vitest (รอ Phase 3 Authorization) | `NOT EXECUTED` |
| **QA-P3-02-01** | `T-P3-02` | Automated (Unit) | `state.on` unsubscribe & `settings.js` teardown / no stale subscriptions post-switch | Vitest | `NOT EXECUTED` |
| **QA-P3-03-01** | `T-P3-03` | Automated (Unit) | Cross-module refresh (Food/Expense/Workout -> Summary/Reports) without stale callbacks | Vitest | `NOT EXECUTED` |
| **QA-P4-01-01** | `T-P4-01` | Automated + Manual | Reports HTML/PDF/CSV `merchant` vs legacy `title` + Preview Food + `#r-name` account switch | Vitest + Browser Print Preview | `NOT EXECUTED` |
| **QA-P4-02-01** | `T-P4-02` | Automated (Unit) | Type-aware CSV: numeric `-150` serialized without formula-neutralizing prefix; spreadsheet interpretation checked separately (`Pending DEC-04`) | Vitest | `NOT EXECUTED` |
| **QA-P4-02-02** | `T-P4-02` | Automated (Unit) | Text beginning with `=`, `+`, `-`, `@`, `\t`, `\r` formula-escaped (`Pending DEC-04`) | Vitest | `NOT EXECUTED` |
| **QA-P4-02-03** | `T-P4-02` | Automated + Manual | Thai text, embedded quotes, UTF-8 BOM + CRLF + Excel / LibreOffice / Apple Numbers (`DQ-12`) | Vitest + Spreadsheet Apps | `NOT EXECUTED` |
| **QA-P5-01-01** | `T-P5-01` | Automated + Manual | Pet species copy (`cat`, `dog`, empty profile) ใน Care & Local Assistant | Vitest + Preview | `NOT EXECUTED` |
| **QA-P5-02-01** | `T-P5-02` | Automated + Manual | `predictedNextDate` boundary dates (`Pending DEC-01`) | Vitest + Preview | `NOT EXECUTED` |
| **QA-P5-03-01** | `T-P5-03` | Manual + CSS Check | `DESIGN_SYSTEM.md` Nav slot 4 (`DEC-03`) + Input `14px/16px` (`DEC-02A`) + Target `>=44px` (`DEC-02B`) at `360px` | Browser + Pending `DEC-02A/02B/03` | `NOT EXECUTED` |
| **QA-P5-04-01** | `T-P5-04` | Manual / Real Device | Verify-first hypotheses enumerated in `T-P5-04` (`T-01`..`T-05`, `M-05`..`M-12`, `B-03`, `B-04`, `B-07`, `G3-UX-15`..`18`) | Physical Devices / Mobile Viewports | `NOT EXECUTED` |

| **QA-P6-01-01** | `T-P6-01` | Emulator + Manual | Offline write/reconnect, pending writes/server ack, two-tab A→B and second-account isolation (`RT-01`, `RT-15`, `RT-16`, `DQ-08`, `DQ-09`) | Emulator + 2 isolated test accounts + controlled network | `NOT EXECUTED` |
| **QA-P6-02-01** | `T-P6-02` | Manual / Browser | A4 print/PDF on desktop and mobile; synthetic-image OCR + retry (`RT-20`, `DQ-05`, `DQ-10`) | Desktop browser + physical mobile devices; synthetic data only | `NOT EXECUTED` |
| **QA-P6-03-01** | `T-P6-03` | Manual / Device | Workout timer audio/vibration and scheduled 12:15 push (`T-10`, `T-11`, `DQ-06`, `DQ-07`) | iOS PWA 16.4+ / Android Chrome + push service | `NOT EXECUTED` |
| **QA-P6-04-01** | `T-P6-04` | Manual / Performance | Real-device FCP/LCP/CLS/long tasks/scroll FPS and PWA precache (`DQ-11`, `QA-17`) | Representative mobile devices + Lighthouse/network profile | `NOT EXECUTED` |

---

## 3. Regression Tests (`RT-01` – `RT-20`) Status Ledger

> หมายเหตุ (`QA-15`): รหัส `RT-01` ถึง `RT-20` เป็นรหัส Scenario ใน Audit Workbook ไม่ใช่ชื่อฟังก์ชันทดสอบใน `src/*.test.js`

| RT ID | สถานการณ์ทดสอบ | Task เชื่อมโยง | ประเภท / สภาพแวดล้อมที่ต้องการ | Test Status | บันทึก / Blocker |
| --- | --- | --- | --- | --- | --- |
| **RT-01** | Auth A → B → Logout listener, storage & state teardown | `T-P1-03`, `T-P1-04`, `T-P6-01` | Vitest + 2 Isolated Test Users / Emulator | `NOT EXECUTED` | แยกผล unit จากการทดสอบผู้ใช้/Emulator; ส่วนที่ต้องใช้ Emulator ให้ `BLOCKED` จนกว่าสภาพแวดล้อมพร้อม |
| **RT-02** | Period CRUD & Rules boundary (missing/invalid/end<start) | `T-P2-01`, `T-P2-03` | Emulator Rules + Vitest | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-03** | Body & Zepp same-date merge | `T-P2-01` | Emulator + sample CSV | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-04** | Food & Custom Food CRUD + nested nutrition | `T-P1-01`, `T-P2-01` | Emulator + isolated account | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-05** | Pet profile delete/orphan behavior | `T-P2-01`, `T-P5-01` | Emulator + synthetic pets | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-06** | Inventory/Replacements threshold/PAO/recurrence | `T-P1-01`, `T-P1-02`, `T-P2-01` | Emulator + fixed dates | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-07** | Symptoms date-keyed write & consumer fan-out | `T-P2-01`, `T-P3-03` | Emulator + disposable dates | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-08** | Skin symptom map & result bounds | `T-P2-01`, `T-P2-03` | Emulator | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-09** | Workout + Planner status/recovery + field cap | `T-P2-01`, `T-P2-02` | Emulator | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-10** | Lab rows & Care renderer | `T-P1-01`, `T-P2-01` | Emulator | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-11** | Workout template nested array parity | `T-P2-01` | Emulator | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-12** | Expense import/migration retry & idempotency | `T-P1-01`, `T-P1-02` | Emulator + synthetic legacy docs | `BLOCKED` | ไม่มี Java / Firestore Emulator (Automated unit part: `NOT EXECUTED`) |
| **RT-13** | Settings kinds + exact 30/31-field boundary | `T-P2-02` | Emulator (`test:rules`) | `BLOCKED` | ไม่มี Java / Firestore Emulator |
| **RT-14** | State bus unsubscribe & settings teardown | `T-P3-02` | Vitest (Automated Unit) | `NOT EXECUTED` | รอ Phase 3 |
| **RT-15** | Offline write, pending snapshot, server ack & sync log | `T-P6-01` | Emulator + Controlled Network | `BLOCKED` | ไม่มี Java / Emulator + External Test Env |
| **RT-16** | Offline/reconnect + 2 Tabs + Account switch | `T-P6-01` | 2 Browser Tabs + 2 Test Users | `BLOCKED` | ต้องใช้ 2 Test Accounts + Browser Matrix |
| **RT-17** | Preview all visible CRUD/Import = 0 Firestore calls | `T-P3-01` | Preview + Spy/Network Log | `NOT EXECUTED` | รอ Phase 3 |
| **RT-18** | Production Deployed Rules vs `firestore.rules` parity | `T-P2-03` | Owner-provided snapshot + Authorized Firebase Console (if later approved) + Emulator | `BLOCKED` | มีเพียง owner-reported mismatch; ไม่มี snapshot/artifact ใน branch และยังไม่ตรวจ Console; ห้ามสรุปเป็น Confirmed จนมีหลักฐานตรวจทานได้ |
| **RT-19** | Mobile UX verification (`T-01`..`T-12`, `B-01`..`B-07`) | `T-P5-01`..`T-P5-04`, `T-P6-01`, `T-P6-03` | Real iOS Safari & Android Chrome | `NOT EXECUTED` | Crosswalk อยู่ใน T-P5-04 / T-P6-01 / T-P6-03; บันทึกผลแยกตาม scenario และอุปกรณ์จริง |
| **RT-20** | Mobile Perf baseline + PDF/CSV export layout | `T-P4-01`, `T-P6-02`, `T-P6-04` | Real Devices + Lighthouse | `BLOCKED` | ต้องใช้อุปกรณ์จริง + Lighthouse |

---

## 4. Device QA Checklist (`DQ-01` – `DQ-12`) Status Ledger

| Test ID | แพลตฟอร์ม | Flow เป้าหมาย | Task เชื่อมโยง | ประเภท | Test Status | บันทึก / Blocker |
| --- | --- | --- | --- | --- | --- | --- |
| **DQ-01** | iOS Safari | Input focus auto-zoom (Food, Expense, PIN) | `T-P5-03`, `T-P5-04` | Real Device | `NOT EXECUTED` | ต้องใช้เครื่อง iOS Safari จริง |
| **DQ-02** | iOS Safari | Keyboard toolbar & `visualViewport` | `T-P5-04` | Real Device | `NOT EXECUTED` | ต้องใช้เครื่อง iOS Safari จริง |
| **DQ-03** | Android Chrome | Keyboard toolbar & modal focus | `T-P5-04` | Real Device | `NOT EXECUTED` | ต้องใช้เครื่อง Android Chrome จริง |
| **DQ-04** | iOS + Android | Expense swipe row vs scroll & `⋯` | `T-P5-04` | Real Device | `NOT EXECUTED` | ต้องใช้อุปกรณ์มือถือจริง |
| **DQ-05** | Desktop + Mobile | Reports A4 Print / PDF (รวมตาราง Workout) | `T-P6-02` | Desktop browser + physical mobile browsers (record platform per run) | `NOT EXECUTED` | ต้องสั่ง Print / Save as PDF จริง |
| **DQ-06** | iOS PWA | Workout timer audio/vibration + lock screen | `T-P6-03` | Real Device (iOS PWA) | `NOT EXECUTED` | ต้องใช้ iOS Standalone PWA จริง |
| **DQ-07** | iOS PWA 16.4+ | Web Push 12:15 Asia/Bangkok delivery | `T-P6-03` | Real Device (iOS PWA) | `NOT EXECUTED` | ต้องใช้ iOS 16.4+ PWA + Push Server |
| **DQ-08** | iOS + Android | Offline write → Reconnect → Sync Log | `T-P6-01` | Real Device | `NOT EXECUTED` | ต้องใช้อุปกรณ์จริง + Test Account |
| **DQ-09** | Desktop + Mobile | 2-Tab Account A→B switching | `T-P6-01` | Manual Multi-Tab | `NOT EXECUTED` | ต้องใช้ 2 Test Accounts |
| **DQ-10** | Desktop + Mobile | OCR real receipt/label synthetic image | `T-P6-02` | Manual / Real Image | `NOT EXECUTED` | ต้องใช้ภาพตัวอย่างจำลอง |
| **DQ-11** | Mobile | Lighthouse & Real-Device FCP/LCP/Scroll FPS | `T-P6-04` | Real Device Perf | `NOT EXECUTED` | ต้องใช้อุปกรณ์ระดับกลาง/ล่างจริง |
| **DQ-12** | Desktop + Mobile | CSV Thai/BOM/CRLF/Formula safety (numeric `-150` unprefixed; dangerous text; `merchant`) | `T-P4-01`, `T-P4-02` | Manual (Excel / LibreOffice / Apple Numbers) | `NOT EXECUTED` | รอ Phase 4; บันทึกการ parse/แสดงผลแยกตาม spreadsheet app จริง |
