# TASK INDEX — Remediation Program Registry (`v7.0.0`)

**สถานะชุดสเปก:** `Phase 1 Implemented (Live Browser QA BLOCKED); Phase 2 Remediation Prepared for Owner Review (Pending Explicit Owner Authorization/Acceptance, CI Java 21 Emulator Run & Production Rules Parity/Deploy Gate DEC-05)` (`2026-12-08`; Phase 3–6 รอ Authorization แยกตาม Gate)

---

## 1. รายการ Task ทั้งหมด

| Task ID | Phase | ไฟล์สเปก | ประเภทงาน (Classification) | Priority | Audit IDs ที่เกี่ยวข้อง | สถานะปัจจุบัน |
| --- | --- | --- | --- | --- | --- | --- |
| **T-P1-01** | Phase 1 | `P1-data-and-account-integrity.md` | Confirmed Defect | P1 (Very High) | `AR-07`, `R-01`, `RT-12` | `Implemented & Unit/FakeElement-handler-Verified (7 modules; follow-up CI coverage 335/10 skipped; Rules 5/5; Persistence 5/5; Live Browser QA BLOCKED: No staging test accounts available)` |
| **T-P1-02** | Phase 1 | `P1-data-and-account-integrity.md` | Confirmed Defect | P1 (Very High) | `AR-07`, `R-01`, `DF-06`, `DF-10`, `DF-11`, `RT-12` | `Implemented & Unit-Verified; tested remediation commit 18141bbe8999f03c67e00d185f338ba0331d621d: Persistence Emulator 5/5 in run #198` |
| **T-P1-03** | Phase 1 | `P1-data-and-account-integrity.md` | Confirmed Defect + Verification | P1 (High) | `AR-05`, `AR-04`, `R-02`, `G3-UX-05`, `G3-UX-14`, `RT-01` | `Implemented & Unit/FakeElement-handler-Verified; modal/session reset and stale callback regressions pass in CI; Live Browser QA BLOCKED: No staging test accounts available` |
| **T-P1-04** | Phase 1 | `P1-data-and-account-integrity.md` | Confirmed Defect | P1 (High) | `AR-05`, `G3-UX-08`, `DF-15`, `RT-01` | `Implemented & Unit/FakeElement-handler-Verified (DEC-06 B: 27-key inventory completed; 9 Uncertain key groups untouched; Live Browser QA BLOCKED: No staging test accounts available)` |
| **T-P2-01** | Phase 2 | `P2-validation-and-rules.md` | Remediation Prepared (Unit PASS; Emulator NOT RUN in CI) | P1 (High) | `AR-01`, `B-06`, `F-03`, `DV-01..18`, `RT-02..13` | `Pending Explicit Owner Authorization/Acceptance; Code & Unit Parity + Write Reliability Remediation Verified Locally; Emulator QA-P2-01-03/04 NOT RUN on CI (BLOCKED locally without Java 21)` |
| **T-P2-02** | Phase 2 | `P2-validation-and-rules.md` | Static Audit PASS; Emulator 30/31 NOT RUN in CI | P2 (Medium) | `AR-03`, `F-06`, `DV-14`, `DV-17`, `RT-09`, `RT-13` | `Pending Explicit Owner Authorization/Acceptance; Static audit PASS (QA-P2-02-01 <= 30 keys); 30/31 create/update tests (QA-P2-02-02) NOT RUN on CI (BLOCKED locally without Java 21)` |
| **T-P2-03** | Phase 2 | `P2-validation-and-rules.md` | Repository Emulator Tests Added (NOT RUN CI) + Production Parity BLOCKED | P1 candidate (pending verification) | `AR-02`, `AR-09`, `F-01`, `F-02`, `F-07`, `DV-19`, `DV-20`, `RT-18` | `Pending Explicit Owner Authorization/Acceptance; QA-P2-03-01 NOT RUN on CI; QA-P2-03-02 BLOCKED (no Production snapshot/Console access); Production Rules Deploy NOT AUTHORIZED (DEC-05)` |
| **T-P3-01** | Phase 3 | `P3-preview-and-state.md` | Confirmed Defect | P2 (Medium) | `AR-06`, `A-03`, `F-04`, `G3-UX-13`, `QA-13`, `RT-17` | `Pending Phase 1 Completion & Phase 3 Authorization` |
| **T-P3-02** | Phase 3 | `P3-preview-and-state.md` | Confirmed Lifecycle Gap | P2/P3 | `AR-04`, `G3-UX-06`, `R-09`, `RT-14` | `Pending Phase 1 Completion & Phase 3 Authorization` |
| **T-P3-03** | Phase 3 | `P3-preview-and-state.md` | Confirmed Architecture Gap | P2 (Medium–High) | `AR-04`, `F-05`, `State & Event Map` | `Pending T-P1-03, T-P3-02 & Phase 3 Authorization` |
| **T-P4-01** | Phase 4 | `P4-reports-and-exports.md` | Confirmed Defect | P1 (High) | `G3-UX-12`, `G3-UX-13`, `G3-UX-14`, `QA-12`, `QA-13`, `R-04` | `Pending T-P1-03, T-P3-01 & Phase 4 Authorization` |
| **T-P4-02** | Phase 4 | `P4-reports-and-exports.md` | Confirmed Security Gap | P2 (Medium) | `QA-10`, `QA-11`, `R-08`, `DQ-12` | `DEC-04 ACCEPTED — implementation pending Phase 4 Authorization` |
| **T-P5-01** | Phase 5 | `P5-ux-spec-and-copy.md` | Confirmed Defect | P2 | `D-09`, `B-01`, `T-07`, `AR-10` | `Pending Phase 5 Authorization` |
| **T-P5-02** | Phase 5 | `P5-ux-spec-and-copy.md` | Confirmed Logic Cause / Pending Decision | P2 | `D-08`, `M-10`, `B-02`, `T-06`, `AR-10` | **`DEC-01 ACCEPTED — implementation pending Phase 5 Authorization`** |
| **T-P5-03** | Phase 5 | `P5-ux-spec-and-copy.md` | Confirmed Doc/CSS Spec Drift | P1/P2 | `G3-UX-01`, `G3-UX-02`, `G3-UX-03`, `R-07`, `R-10` | **`DEC-02A/02B/03 ACCEPTED — implementation pending Phase 5 Authorization`** |
| **T-P5-04** | Phase 5 | `P5-ux-spec-and-copy.md` | **Hypothesis Verification Only** | P2 / Needs testing | `M-05..12`, `B-03`, `B-04`, `B-07`, `T-01..05`, `G3-UX-15..18`, `RT-19` | **`NOT EXECUTED — Verify-First (ห้ามแก้โค้ดก่อนทดสอบ)`** |
| **T-P6-01** | Phase 6 | `P6-external-device-qa.md` | Blocked External (Emulator/Devices) | P1/P2 | `AR-08`, `AR-05`, `A-06`, `F-08`, `T-12`, `RT-01`, `RT-15`, `RT-16`, `DQ-08`, `DQ-09`, `QA-16` | **`BLOCKED (Requires External Accounts/Devices)`** |
| **T-P6-02** | Phase 6 | `P6-external-device-qa.md` | Blocked External (Browser/OCR) | P2 | `G3-UX-15`, `QA-14`, `T-05`, `DQ-05`, `DQ-10`, `QA-16`, `RT-20` | **`BLOCKED (Requires Real Device/Print/OCR)`** |
| **T-P6-03** | Phase 6 | `P6-external-device-qa.md` | Blocked External (iOS/Android PWA) | P2 | `D-12`, `T-10`, `T-11`, `G3-UX-09`, `G3-UX-19`, `DQ-06`, `DQ-07`, `QA-16` | **`BLOCKED (Requires Physical iOS/Android PWA)`** |
| **T-P6-04** | Phase 6 | `P6-external-device-qa.md` | Blocked External (Lighthouse/Device Perf) | P2 | `A-09`, `B-08`, `QA-05..09`, `QA-17`, `DQ-11`, `RT-20` | **`BLOCKED (Requires Real Device Profiling)`** |

---

## 2. สรุปรายการที่ปิดแล้วใน Baseline `v6.10.2` (Resolved in Baseline)

| Audit ID | รายละเอียดเดิม | หลักฐานปิดงานใน `v6.10.2` |
| --- | --- | --- |
| `G3-UX-07`, `A-07`, `B-05` | Release metadata / app version `6.10.0` ไม่ตรงกับ tag `v6.10.1` | อัปเดต `package.json`, `package-lock.json`, `src/version.js`, `src/uiOverhaul.test.js`, `README.md`, `docs/CHANGELOG.md`, `docs/TESTING.md`, `docs/PERFORMANCE.md` เป็น **`6.10.2`** ตรงกันแล้ว |

---

## 3. ตารางตรวจสอบความครอบคลุม Audit IDs

- **Architecture Risks (`AR-01`–`AR-10`):** `AR-01` (`T-P2-01`), `AR-02` (`T-P2-03`, `T-P2-01`), `AR-03` (`T-P2-02`), `AR-04` (`T-P1-03`, `T-P3-02`, `T-P3-03`), `AR-05` (`T-P1-03`, `T-P1-04`, `T-P6-01`), `AR-06` (`T-P3-01`), `AR-07` (`T-P1-01`, `T-P1-02`, `T-P6-01`), `AR-08` (`T-P6-01`), `AR-09` (`T-P2-03`), `AR-10` (`T-P5-01..04`, `T-P6-02`, `T-P6-03`)
- **Issue Backlog (`B-01`–`B-08`):** `B-01` (`T-P5-01`), `B-02` (`T-P5-02`), `B-03` (`T-P5-04`), `B-04` (`T-P5-04`), `B-05` (Resolved `v6.10.2`), `B-06` (`T-P2-01`, `T-P2-03`), `B-07` (`T-P5-04`), `B-08` (`T-P6-04`)
- **Group 3 UX (`G3-UX-01`–`G3-UX-19`):** `01–03` (`T-P5-03`), `04` (Retain + `DQ-02/03`), `05` (`T-P1-03`), `06` (`T-P3-02`), `07` (Resolved `v6.10.2`), `08` (`T-P1-04`), `09` (`T-P6-03`), `10–11` (Reference behavior), `12` (`T-P4-01`), `13` (`T-P3-01` + `T-P4-01`), `14` (`T-P1-03` + `T-P4-01`), `15` (`T-P5-04` + `T-P6-02`), `16–18` (`T-P5-04`), `19` (`T-P6-03`)
- **Unverified / QA / Regression (`T-01`–`T-12`, `QA-01`–`QA-17`, `DQ-01`–`DQ-12`, `RT-01`–`RT-20`):** มี ledger แยกใน `implementation/QA_CHECKLIST.md`; `T-01`–`T-05` อยู่ใน `T-P5-04`; `T-06`/`T-07` อยู่ใน `T-P5-02`/`T-P5-01`; `T-10`/`T-11`/`T-12` เชื่อมกับ `T-P6-03`/`T-P6-01` ตาม scenario; `T-08` (AI Assistant) และ `T-09` (broad data mutations) ถูกแยกเป็น QA-only coverage items เนื่องจากยังไม่มี remediation task owner/scope ที่อนุมัติ ไม่ถือว่าเป็น Mobile UX หรือ automated coverage โดยอัตโนมัติ.
