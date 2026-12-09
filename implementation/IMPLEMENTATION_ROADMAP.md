# IMPLEMENTATION ROADMAP — Track Me (`v7.0.0`; Phase 0 Historical Baseline `v6.10.2`)

**Current Gate:** `Phase 1 Implemented (Live Browser QA BLOCKED); Phase 2 Remediation Prepared for Owner Review (Pending Explicit Owner Authorization/Acceptance, CI Java 21 Emulator Run & Production Rules Parity/Deploy Gate DEC-05); Phase 3–6 NOT AUTHORIZED`
**Targeted Remediation:** P1-R1..R3 commit `18141bbe8999f03c67e00d185f338ba0331d621d` passed historical CI run `#198`. Follow-up session guards commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` passed local unit/UI harness, coverage (`335/10 skipped`), lint, build and lock check; [CI run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227) passed Coverage `335/10 skipped`, Rules Emulator `5/5`, Persistence Emulator `5/5` and Build; Deploy and Pages artifact were skipped. Live Browser QA `NOT RUN` (`BLOCKED: No staging test accounts available`); Phase 1 remains pending Independent Review and Owner acceptance.
**Phase 1 Authorization:** `AUTHORIZED & IMPLEMENTED (T-P1-01..T-P1-04)` (Owner approval: 2026-12-06; `DEC-06 B` คง Uncertain keys ทั้ง 9 กลุ่มไว้โดยไม่เปลี่ยน/ย้าย/ลบ; baseline CI run `#196` ที่ tested PR head `272d3faf65bc146f9849623520f90c4479e0c66c` ผ่าน Rules 5/5 และ Persistence 5/5; prior remediation run `#198` ที่ tested commit `18141bbe8999f03c67e00d185f338ba0331d621d` ผ่าน Coverage 331/10 skipped, Rules 5/5, Persistence 5/5 และ Build; follow-up commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` local tests and CI Run #200 passed (Coverage 335/10 skipped, Rules 5/5, Persistence 5/5, Build); Live Browser QA ยังไม่ดำเนินการ)
**Phase 2 Status & Approval Clarification:** `PENDING EXPLICIT OWNER AUTHORIZATION / ACCEPTANCE — Remediation Package Prepared for Owner Review (T-P2-01..T-P2-03 + Hiwpinto multi-week sync)` (หมายเหตุธรรมาภิบาล: บันทึกสาขาเดิมอ้างการอนุมัติ Phase 2 วันที่ 2026-12-08 แต่ประวัติคำสั่งอนุมัติของเจ้าของโปรเจกต์ที่มีอยู่ไม่ได้ยืนยันการอนุมัติดังกล่าวอย่างเป็นอิสระ; งานแก้ไขและตรวจทานในรอบนี้จึงจัดเตรียมเพื่อขอรับการตรวจพิจารณาและอนุมัติจากเจ้าของโปรเจกต์; ชุด Emulator รอ CI Java 21 execution; Production Rules Parity `QA-P2-03-02` ยัง `BLOCKED` และ Production Rules Deploy ยัง `NOT AUTHORIZED` ตาม `DEC-05`; Phase 3–6 ยัง `NOT AUTHORIZED`)

แผนการปรับปรุงนี้ออกแบบตามลำดับ **Risk -> Severity -> Dependencies -> Data Safety** โดยคง `v6.10.2` เป็นฐานอ้างอิงเดิมของ Phase 0 (และรุ่นแอปปัจจุบันคือ `v7.0.0`) และแยกหลักฐาน Audit เดิม ข้อมูลจากเจ้าของโปรเจกต์ และสถานะโค้ดปัจจุบันออกจากกันอย่างชัดเจน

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
Phase 0: Implementation Package Preparation [Gate: ACCEPTED — 2026-12-06]
   │  Exit: เอกสารครบ + Cross-Document Check PASS + Owner Acceptance recorded
   ▼
Phase 1: Critical Data Integrity & Account Isolation [IMPLEMENTED & UNIT/UI-HARNESS-VERIFIED; CI EMULATOR PASS; LIVE BROWSER QA NOT EXECUTED — BLOCKED: NO STAGING TEST ACCOUNTS AVAILABLE]
   │  Scope: T-P1-01..T-P1-04; T-P1-04 27-entry inventory completed; confirmed keys migrated with reversible quarantine backup; 9 Uncertain groups untouched per DEC-06 B
   ├── T-P1-01 Awaited Batch Commits, Duplicate-Submit Lock & Error Handling [Unit + 7-Module FakeElement handler tests PASS; Live Browser QA NOT EXECUTED — BLOCKED: No staging test accounts available; explicit offline flag only in expense/food tests]
   ├── T-P1-02 Batch <=400 Chunking, Safe Deterministic Import IDs & Collision Guard [Unit PASS; src/persistenceIntegration.test.js Emulator 5/5 PASS in CI run #196]
   ├── T-P1-03 Account Transition Reset Contract & Pending-Async Guard [Unit + FakeElement handler tests PASS; Live Browser QA NOT EXECUTED — BLOCKED: No staging test accounts available]
   └── T-P1-04 Complete Storage Inventory, UID-Scoping & Non-Destructive Migration [Unit + FakeElement handler tests PASS; DEC-06 B enforced; Live Browser QA NOT EXECUTED — BLOCKED: No staging test accounts available]
   │  Exit: Prior remediation CI run #198 passed at `18141bbe8999f03c67e00d185f338ba0331d621d`; follow-up commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` locally passed 335 tests / 10 skipped, coverage, lint, build and lock check; CI Run #200 passed Coverage, Rules 5/5, Persistence 5/5 and Build; local Emulator commands could not run because Java Runtime is unavailable; Live Browser QA remains `NOT EXECUTED — BLOCKED: No staging test accounts available`; Independent Review/Owner acceptance and Phase 2/3 authorization remain separate gates
   ├──────────────────────────────────────────┐
   ▼                                          ▼
Phase 2: Validation & Rules Parity [Remediation Prepared for Owner Review — Awaiting Explicit Approval, CI Emulator & Production Gate]     Phase 3: Preview & State Architecture [P2]
   ├── T-P2-01 CRUD vs SANITIZERS Parity [Unit PASS / Emulator NOT RUN CI]       ├── T-P3-01 Unify Preview Store (0 Firestore Calls)
   ├── T-P2-02 Static key-count audit [PASS <=30] / 30-31 Emulator [NOT RUN CI]  ├── T-P3-02 State Bus Unsubscribe & Settings Teardown
   └── T-P2-03 Rules Parity [Emulator NOT RUN CI / Prod Parity BLOCKED]           └── T-P3-03 Cross-Module Refresh Contract
   │  Exit: Owner Review/Approval + CI Emulator ผ่าน + QA-P2-03-02 Parity          │  Exit: Preview/Unsubscribe/Refresh tests ผ่าน
   │        + แยกขออนุมัติ Deploy Rules (DEC-05)                                  ▼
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
- **Phase 2 กับ Phase 3 สามารถวางแผนขนานหลังจบ Phase 1 แต่ห้ามข้าม Gate:** งานแก้ไข Phase 2 และการเตรียมชุดตรวจสอบ (`QA-P2-01-01/02`, `QA-P2-02-01`, Emulator suites และ write reliability remediation) ถูกจัดเตรียมเพื่อรอคำสั่งอนุมัติและรับรองจากเจ้าของโปรเจกต์อย่างชัดแจ้ง (เอกสารเดิมอ้างการอนุมัติวันที่ 2026-12-08 ซึ่งไม่มีหลักฐานคำสั่งอนุมัติยืนยัน); Production verification/deploy (`QA-P2-03-02`, `DEC-05`) ยังต้องมีหลักฐานและคำสั่งอนุมัติแยกต่างหาก ส่วน Phase 3–6 ยัง `NOT AUTHORIZED`
- **Phase 4 พึ่งพา `T-P1-03` และ `T-P3-01`:** ต้องมี Account Reset Contract และ Unified Preview Store ก่อนจึงปิดปัญหา Reports Preview ว่าง (`G3-UX-13`) และ header ชื่อบัญชีค้าง (`G3-UX-14`) ได้สมบูรณ์
- **Phase 1 Owner Decision Scope:** มติ `DEC-06 B` คือ Inventory First, Migrate Only Confirmed Keys. `T-P1-04` ทำ Complete Inventory และจำแนกตามหลักฐานได้; เปลี่ยน/migrate ได้เฉพาะ keys ที่ยืนยันประเภทแล้ว ส่วน Uncertain keys ต้องคงเดิมจนมีมติเฉพาะเพิ่มเติม. ทุก Task ยังคงอยู่ภายใต้ Phase Authorization และ acceptance criteria ของตน
- **Phase 4/5 Owner Decisions:** `DEC-04` และ `DEC-01/02A/02B/03` ได้รับ `ACCEPTED` แล้ว; `T-P4-02` และ `T-P5-02/03` ยังรอ Phase 4/5 Authorization ตามลำดับ. `T-P5-04` ยังคงต้องทำ Verification ก่อนแก้โค้ด

---

## 3. Blockers ภายนอกที่ยังมีอยู่ ณ ปัจจุบัน

1. **CI vs Local Workspace Java Runtime / Firestore Emulator (`T-P1-02`, `T-P2-02`, `T-P2-03`, `RT-02..13`, `RT-18`):** CI มี Java 21 / Firestore Emulator และผ่าน baseline Rules 5/5 + Persistence 5/5 แล้วใน Phase 1, ส่วน Local Workspace ไม่มี Java Runtime จึง skip Emulator tests ใน `npm test` และรัน scripts Emulator ไม่ได้ (`BLOCKED` ใน Local Workspace). ใน Phase 2, static & unit checks ผ่านครบในเครื่อง; เคส Emulator (`QA-P2-01-03`, `QA-P2-01-04`, `QA-P2-02-02`, `QA-P2-03-01`) อยู่ในสถานะ `NOT RUN` บน CI (และ `BLOCKED` ใน Local Workspace ที่ไม่มี Java 21)
2. **External Firebase Rules Verification & Production Approval Gate (`T-P2-03`, `AR-09`, `DEC-05`):** ใช้ A2 workflow เดียวตั้งแต่ Rules test spec, Repository Emulator tests, Production Rules parity แบบ Read-only, review จนถึง Deployment Package preparation. Read-only Production parity (`QA-P2-03-02`) ยัง `BLOCKED` รอ dated Production Rules snapshot/Console access และ **การเปลี่ยน/Deploy Production Rules ต้องได้รับคำอนุมัติเฉพาะจากเจ้าของโปรเจกต์ก่อนเสมอ**
3. **Real-Browser Pre-Acceptance QA & Devices (`T-P1-01/03/04`, `T-P5-04`, `T-P6-01..04`, `DQ-01..12`):** Live Browser QA = `NOT RUN` (`BLOCKED: No staging test accounts available`). Vitest/UI harness (รวม regression harness สำหรับ P1-R1/R2) และ Emulator tests ไม่ทดแทน real-browser/account-isolation QA; ต้องใช้ staging และบัญชีทดสอบ 2 บัญชีจาก Owner. ส่วน iOS Safari / Android Chrome / iOS PWA 16.4+ / Lighthouse 3G/4G ยังไม่ได้ทดสอบจริง (รอ Phase 5/6)

---

## 4. ทะเบียนมติเจ้าของโปรเจกต์ (Owner Decision Register — ACCEPTED)

> **มติทั้ง 7 รายการด้านล่างได้รับการยืนยันจากเจ้าของโปรเจกต์เมื่อ 2026-12-06 ในบทสนทนา และบันทึกลง Repository ผ่านเอกสารชุดนี้** การอนุมัติ DEC เป็นการตัดสินใจด้านแนวทางเฉพาะ Task ไม่ใช่ Phase Authorization และไม่ใช่หลักฐานว่าได้ Implement หรือทดสอบแล้ว

| Decision ID | มติที่เจ้าของเลือก | ข้อกำหนด/เหตุผลและขอบเขตที่ต้องปฏิบัติ | กระทบ Task | สถานะ |
| --- | --- | --- | --- | --- |
| **DEC-01** | B — Preserve Original Predicted Date | คงวันที่คาดการณ์เดิม ไม่เลื่อนอัตโนมัติ; แสดงสถานะเลยกำหนด/คลาดเคลื่อนอย่างเป็นกลาง ไม่สื่อเป็นการวินิจฉัยสุขภาพ | `T-P5-02` | `ACCEPTED — 2026-12-06` |
| **DEC-02A** | B — 16px Mobile Inputs | กำหนด input/select/textarea บนมือถือเป็น 16px; ตรวจ layout และ iOS focus behavior | `T-P5-03` | `ACCEPTED — 2026-12-06` |
| **DEC-02B** | B — 44×44px Touch Target | ตั้งเป้าพื้นที่สัมผัสของ interactive controls อย่างน้อย 44×44 CSS px; ไม่จำเป็นต้องขยายองค์ประกอบตกแต่งหรือทุก visual icon | `T-P5-03` | `ACCEPTED — 2026-12-06` |
| **DEC-03** | A — Align Documentation with Current App | แก้ docs/DESIGN_SYSTEM.md ให้ Bottom Navigation ช่อง 4 ตรงกับแอปปัจจุบัน (การเงิน); ไม่แก้ index.html ภายใต้มตินี้ | `T-P5-03` | `ACCEPTED — 2026-12-06` |
| **DEC-04** | B — Type-aware CSV Neutralization | รักษาค่าตัวเลขจริงรวมถึงค่าติดลบให้เป็น numeric serialization; neutralize ข้อความที่ขึ้นต้นด้วยอักขระสูตร และตรวจอักขระช่องว่าง/ขึ้นบรรทัด/ควบคุมที่นำหน้าสูตร; ทดสอบการเปิดไฟล์ใน Spreadsheet | `T-P4-02` | `ACCEPTED — 2026-12-06` |
| **DEC-05** | A2 — Unified Workflow with Owner Approval Gate | รวม Rules test specification, Repository Emulator testing, Production parity แบบ Read-only, review และการเตรียม Deployment Package เป็น Workflow เดียว; ไม่ต้องมี DEC-05 approval แยกก่อน Emulator test (แต่ยังต้องมี Phase authorization และ environment readiness); ห้ามเปลี่ยน/Deploy Production Rules จนกว่าเจ้าของโปรเจกต์จะอนุมัติการเปลี่ยน Production โดยชัดแจ้งเป็นการเฉพาะ | `T-P2-03` | `ACCEPTED — 2026-12-06` |
| **DEC-06** | B — Inventory First, Migrate Only Confirmed Keys | ทำ Complete Storage Inventory และจำแนกจากหลักฐานก่อน; อนุญาตให้เปลี่ยน/migrate เฉพาะ key ที่ยืนยันประเภทและพฤติกรรมได้; คง Uncertain keys ไว้โดยไม่ย้าย ไม่ลบ และไม่ reclassify จนกว่าจะมีมติเฉพาะเพิ่มเติม | `T-P1-04` | `ACCEPTED — 2026-12-06` |

> **ขอบเขต:** DEC-01/02A/02B/03 ใช้กับ Phase 5; DEC-04 ใช้กับ Phase 4; DEC-05 ใช้กับ T-P2-03 ใน Phase 2; DEC-06 ใช้กับ T-P1-04 ใน Phase 1. การยืนยัน DEC ไม่ได้อนุมัติ Phase ที่เกี่ยวข้องโดยอัตโนมัติ และไม่ได้อนุญาต Production changes.
