# MASTER INSTRUCTIONS — Track Me Remediation Program

**สถานะเอกสาร:** `Revision 7 baseline merged into main via PR #31; Phase 2 remediation CI-verified on dev/implement-phase2 (Owner Acceptance pending)`
**สถานะ Phase 0 Handoff:** `ACCEPTED` (Owner Acceptance ประกาศเมื่อ 2026-12-06 หลัง Final Cross-Document Review: PASS, 0 Blocking Findings)  
**สถานะการอนุมัติและดำเนินการ Phase 1:** `AUTHORIZED & IMPLEMENTED (T-P1-01..T-P1-04 — Unit/FakeElement & CI Emulator Verified; Live Browser QA BLOCKED)` (อัปเดตรุ่น `v7.0.0`; Live Browser QA ยัง `NOT RUN / BLOCKED: No staging test accounts available`)  
**สถานะการอนุมัติและดำเนินการ Phase 2:** `PENDING EXPLICIT OWNER AUTHORIZATION / ACCEPTANCE — Code, Unit and CI Emulator Verification Completed (T-P2-01..T-P2-03 + Hiwpinto Multi-Week Sync)` (CI run `#238` at `20e202058de2fbb571e73e26c10385802634e264`: coverage `392 passed / 13 skipped`, Rules `7/7 PASS`, Persistence `6/6 PASS`, lint/build PASS; Local Workspace ยังไม่มี Java 21 จึง skip 13 Emulator tests ใน `npm test`; Production Rules Parity `QA-P2-03-02` ยัง `BLOCKED`; Production Rules Deploy ยัง `NOT AUTHORIZED` ตาม `DEC-05`; Live Browser QA ยัง `BLOCKED`; Phase 3–6 ยัง `NOT AUTHORIZED`)
**วันที่จัดทำ / ปรับปรุงล่าสุด:** 2026-12-09 (Phase 2 follow-up remediation on `dev/implement-phase2`; CI run `#238` passed; see `implementation/REMEDIATION_SUMMARY.md`)
**Current App Version / Historical Pinned Source Baseline:** ปัจจุบัน `v7.0.0` (Phase 0 Historical Baseline เดิมคือ `v6.10.2` commit `0fde16c05d58bd8f018c58ff441f35229c528086`)  
**Audit Reference (Read-Only):** `implementation/AUDIT_REFERENCE/track_me_complete_architecture_audit_v2.md` และ `docs/Track-Me-Complete-Architecture-Audit v2.xlsx`

## Verified Documentation Merge History

- **Revision 3:** GitHub PR #27 merged into `main`; source branch `docs/phase-0-revision-3`, reviewed head `be0fe56550c70a271aaa596e74b112dad6087c15`, merge commit `46023ca9ac88155184584deb8ef77d1a87465eb1`.
- **Revision 4:** GitHub PR #28 merged into `main`; source branch `docs/phase-0-revision-4`, reviewed head `7f1de039170f73c0cce6de9ee9e0f16691083fba`, merge commit `9f22ecd2f9970d0c9a7d85faf090b944ddb646c3`.
- **Revision 5:** GitHub PR #29 merged into `main`; source branch `docs/phase-0-revision-5`, reviewed head `3353374898f2a5b40a5e9aaa23b60092da4ce812`, merge commit `1908e77e2d917522a3402fff87c42280e7cb4231`.
- **Revision 6:** GitHub PR #30 merged into `main`; source branch `docs/phase-0-revision-6`, merge commit `c06e299e6062bda9ef206af731aa7cbcb8ca3c98`.
- **Revision 7:** GitHub PR #31 merged into `main`; source branch `docs/phase-0-revision-7`, reviewed head `6ff54849757d726bf9f07541f559bf67f1f938d9`, merge commit `8353a28df2cd0e467d161f85223f67accf3b2ce3`. Scope: final post-merge metadata synchronization only.
- These documentation merge commits do not change the pinned source baseline. Phase 0 Handoff Acceptance and Phase 1 Authorization are recorded separately below; implementation is authorized only within the Phase 1 scope and stop-gates.

---

## Phase 0 Handoff Acceptance & Phase 1–2 Authorization Record

- **Phase 0 Handoff:** `ACCEPTED` on 2026-12-06 by explicit Owner Acceptance, following Final Cross-Document Review verdict `PASS` with `0 Blocking Findings`.
- **Phase 1:** `AUTHORIZED` on 2026-12-06 by explicit Owner instruction to begin Phase 1 (`T-P1-01`..`T-P1-04`, `v7.0.0`). Live Browser QA remains `BLOCKED` pending staging test accounts.
- **Phase 2:** `PENDING EXPLICIT OWNER AUTHORIZATION / ACCEPTANCE` — Phase 2 remediation package and CI Emulator verification are complete (GitHub Actions run `#238`: Rules 7/7, Persistence 6/6); the remaining independent gates are read-only Production Rules parity (`QA-P2-03-02`), Live Browser QA/staging availability, and explicit Owner acceptance. The prior branch log claim of Phase 2 authorization on 2026-12-08 remains unsupported by independently verifiable approval history.
- **DEC-06 B stop-gate:** `T-P1-04` must complete the storage inventory/classification first. Changes or migration are permitted only for keys whose ownership/scope is confirmed by evidence. Any `Uncertain` key must remain unchanged until a further key-specific Owner decision is recorded.
- **DEC-05 A2 stop-gate:** Phase 2 covers code/sanitizer parity fixes and Repository Rules/Persistence Emulator tests (`T-P2-01`..`T-P2-03`). **No Firebase Console change, Production Rules change, or Rules deployment is authorized without a separate explicit Owner approval after review.**
- **Owner Decisions:** `DEC-01`, `DEC-02A`, `DEC-02B`, `DEC-03`, `DEC-04`, `DEC-05 (A2)`, and `DEC-06` are `ACCEPTED` on 2026-12-06; detailed rationale and task scope are recorded in `IMPLEMENTATION_ROADMAP.md` §4.
- **Out of scope:** Phase 3–6 implementation, Production data changes, Firebase Console/Production Rules changes, Rules deployment, and production deployment remain unauthorized and require separate approvals where applicable.

---

## 1. หลักการแยกชั้นความจริง 4 ชั้น (Four-Layer Evidence Separation)

ห้ามนำหลักฐานจากต่างช่วงเวลา ต่างแหล่งที่มา หรือสมมติฐานมาปนกัน ทุก Task และ Log ต้องแยกหัวข้อต่อไปนี้อย่างชัดเจน:

1. **Audit Evidence (Historical Snapshot):** หลักฐานเดิมใน `implementation/AUDIT_REFERENCE/track_me_complete_architecture_audit_v2.md` ซึ่งอ้างอิง snapshot เดิม (`c37a1075...` / `v6.7.0` / `6.10.0` / `6.10.1` และผลตรวจสอบวันที่ 3–4 Dec 2026) — **ห้ามแก้ไขไฟล์ต้นฉบับใน `AUDIT_REFERENCE/` หรือ Workbook ต้นฉบับโดยเด็ดขาด**
2. **Owner-Supplied External Evidence vs Direct Verification:** ข้อมูลภายนอกที่ตรวจสอบโดยตรงไม่ได้ (เช่น Production Firestore Rules) ต้องระบุว่าเป็นข้อมูลที่เจ้าของโปรเจกต์รายงาน/จัดส่ง ห้ามอ้างว่า AI Agent เข้าถึง Firebase Console โดยตรง หากไม่มี artifact ที่มีวันที่/รุ่นและตรวจทานซ้ำได้ ให้จัดเป็น **Owner-reported, not independently verified** ไม่ใช่ Confirmed Mismatch
3. **Current Source Evidence (`v7.0.0` vs Historical `v6.10.2`):** พฤติกรรมจริง เส้นทางไฟล์ ชื่อฟังก์ชัน และเลขบรรทัดที่ตรวจสอบจากซอร์สโค้ดปัจจุบัน (`v7.0.0`, เทียบกับ baseline เดิม `v6.10.2`) หากพบความต่างจาก Audit เดิม ให้บันทึกไว้ในส่วน Diff และประเมินใหม่เสมอ ห้ามถือว่า Finding เก่ายังเป็น Bug โดยอัตโนมัติ
4. **Implementation Decisions (`DEC-*`):** บันทึกสถานะตาม Owner Decision Register ใน `IMPLEMENTATION_ROADMAP.md` §4. เมื่อเจ้าของยืนยันแล้วให้ระบุ `ACCEPTED` พร้อมวันที่ ตัวเลือก เหตุผล และ Task scope; การยืนยัน DEC เป็นข้อกำหนดเชิงพฤติกรรมเฉพาะ Task ไม่ใช่ Phase Authorization และไม่ใช่หลักฐานว่า Implement/ทดสอบแล้ว. รายการที่ยังไม่ยืนยันเท่านั้นจึงคง `Pending Owner Decision`.

---

## 2. กฎการจัดประเภทปัญหาและสถานะทดสอบ (Strict Classification & Test Status Policy)

### 2.1 Classification
- **Confirmed Defect / Gap:** ยืนยันสาเหตุในซอร์สโค้ดปัจจุบันแล้ว พร้อมหลักฐานไฟล์/บรรทัด
- **Hypothesis (Verification-First):** ข้อสังเกตจากภาพหน้าจอหรือ static CSS ที่ยังไม่พิสูจน์ในเบราว์เซอร์/อุปกรณ์จริง — **ห้ามสร้าง Task แก้โค้ดโดยตรง** จนกว่าจะรันขั้นตอน Verify (`T-*` / `DQ-*`) แล้วยืนยันได้ว่าเกิดปัญหาจริง
- **Blocked / Requires External Verification:** ใช้เฉพาะเมื่อยังขาดเงื่อนไขที่จำเป็นจริงสำหรับงานนั้น เช่น บัญชีทดสอบ 2 บัญชี, Firebase Console Authorization หรืออุปกรณ์จริง; ห้ามเหมารวมว่า Emulator work ทั้งหมด Blocked เพียงเพราะ Local Workspace ไม่มี Java 21 หาก CI มี Java 21 / Firestore Emulator และมีผลรันที่ตรวจสอบได้

### 2.2 Evidence-Supported Test Status Policy
ให้ใช้ **เฉพาะ 5 สถานะตรงตัวต่อไปนี้เท่านั้น** ในตาราง `QA_CHECKLIST.md` และรายงานผล:
- `PASS`: รันทดสอบจริงในขอบเขตที่ระบุแล้วและผ่าน (หากมีข้อจำกัดของสภาพแวดล้อม เช่น Harness/Mocked Firestore หรือ Local skip Emulator ให้บันทึกข้อจำกัดไว้ในคอลัมน์ Notes/หมายเหตุ ห้ามซ่อนข้อจำกัดและห้ามตั้งชื่อสถานะอื่นเพิ่ม)
- `FAIL`: รันทดสอบจริงแล้วและไม่ผ่าน
- `BLOCKED`: ยังไม่สามารถรันได้เนื่องจาก Blocker ที่ยืนยันชัดเจนในสภาพแวดล้อม/สิทธิ์ปัจจุบัน (เช่น ไม่มี Java 21 ในเครื่อง, ไม่มี dated Production Rules snapshot, หรือไม่มี staging test accounts); หาก CI รันได้แต่ Local ข้าม ให้บันทึกข้อจำกัด Local แยกให้ชัดเจน
- `NOT RUN`: ยังไม่ได้รันทดสอบ (ห้ามเปลี่ยนเป็น `PASS` จากการอ่านโค้ดเพียงอย่างเดียว)
- `NOT APPLICABLE`: รายการไม่เกี่ยวข้องหรือไม่สามารถใช้กับขอบเขตปัจจุบันได้พร้อมระบุเหตุผลชัดเจน

---

## 3. ขอบเขตการทำงานและ Phase Gates (Strict Stop-Gates)

| Phase | ชื่อ Phase | กฎอนุมัติ / Stop-Gate |
| --- | --- | --- |
| **Phase 0** | Implementation Package Preparation | แก้ไขได้เฉพาะเอกสารใต้ `implementation/` (ยกเว้น `AUDIT_REFERENCE/`) ห้ามแก้ `src/`, `index.html`, `package.json`, `firestore.rules` หรือระบบภายนอก หลังจัดทำเอกสาร Phase 0 เสร็จต้อง **STOP รอ Owner Acceptance ของ Phase 0 Handoff**; การอนุมัติให้เริ่ม Phase 1 เป็น Gate แยกต่างหากและต้องได้รับคำสั่งชัดเจน |
| **Phase 1** | Critical Data Integrity & Account Isolation | แก้เฉพาะ Commit Lifecycle, Chunking/Idempotency, Account Reset & UID-scoped Storage หลังได้รับอนุมัติ Phase 1 แล้วเท่านั้น ห้ามปน UI Redesign |
| **Phase 2** | Data Contracts & Rules Parity | ตรวจ Schema Parity, 30/31-field tests และ `firestore.rules` vs Production Parity — **การ Deploy Rules Production เป็นการดำเนินการแยกต่างหากที่ต้องขออนุมัติซ้ำอีกครั้ง** |
| **Phase 3** | Preview & State Architecture | รวม Preview Store, เพิ่ม unsubscribe/teardown และ refresh contract |
| **Phase 4** | Reports & CSV Export Security | แก้ `merchant`, identity, preview food และป้องกัน CSV Formula Injection แบบแยกชนิดข้อมูล (รักษาค่าติดลบเชิงตัวเลข) |
| **Phase 5** | Verified Copy, Spec Alignment & UX Hypotheses | แก้เฉพาะ Defect ที่ยืนยันแล้ว + เอกสารตาม `DEC-*` ที่อนุมัติ ส่วน Hypotheses ต้องรัน `VERIFY` ก่อนแก้ |
| **Phase 6** | External, Offline, Device & Performance QA | รัน External/Real-Device Matrix และเก็บตัวเลข FCP/LCP/Offline/Push จริงก่อนตัดสินใจ Optimize Bundle |

> **ข้อบังคับสำคัญ:** การทำ Phase หนึ่งเสร็จสมบูรณ์ **ไม่ถือเป็นการอนุมัติ Phase ถัดไปโดยอัตโนมัติ** ต้องผ่านการตรวจรับและได้รับคำสั่งอนุมัติเป็นราย Gate

---

## 4. Quality & Release Gates (สำหรับ Phase ที่มีการแก้โค้ดในอนาคต)

1. `npm run lock:check` — lockfile ตรง (`0` error)
2. `npm run lint` — ESLint ผ่าน (`0 errors`, `0 warnings`)
3. `npm test` — Vitest ผ่านทั้งหมด (ระบุจำนวน `passed` / `skipped` ตามจริง)
4. `npm run build` — Vite build ผ่านไม่มี error
 5. `npm run test:rules` & `npm run test:persistence` (External/CI Gate) — Phase 2 CI run `#238` passed Rules Emulator `7/7` and Persistence Emulator `6/6` on Java 21; Coverage `392 passed / 13 skipped`, lint and build passed; Deploy and Pages artifact were skipped. Local Workspace ไม่มี Java 21 จึงยังข้าม 13 Emulator tests; Live Browser QA ยัง `BLOCKED` (ไม่มี staging test accounts); Production Rules parity `QA-P2-03-02` ยัง `BLOCKED` และ Production Rules Deploy ต้องอนุมัติแยกตาม `DEC-05`.
6. อัปเดต `implementation/IMPLEMENTATION_LOG.md`, `implementation/QA_CHECKLIST.md` และเอกสาร `docs/` ที่เกี่ยวข้องเป็นภาษาไทยให้ตรงกับพฤติกรรมที่ Implement จริง

---

## 5. กฎความปลอดภัยและข้อมูล (AGENTS.md Alignment)

- รักษา Existing Features, Backward Compatibility (รวมถึง legacy document shape และ legacy storage keys) และห้ามลบข้อมูลเก่าของผู้ใช้โดยไม่มี Backup/Rollback
- ห้ามเปิดเผย Secrets, Credentials, API Keys, UID จริงของผู้ใช้ หรือข้อมูลส่วนตัวในเอกสารหรือ Log
- ห้ามแก้ไขหรือ Deploy Production Data / Production Firebase Rules / GitHub Production โดยไม่ได้รับคำสั่งอนุมัติแยกเฉพาะเจาะจง
