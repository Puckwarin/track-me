# Phase 1 Tasks — Critical Data Integrity & Account Isolation

> **สถานะ:** `Phase 0 Handoff ACCEPTED` (`2026-12-06`) · `Phase 1 IMPLEMENTED & UNIT/UI-HARNESS-VERIFIED WITH LIMITATIONS` (`2026-12-07`); follow-up session guards commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` ผ่าน local tests และ CI Run `#200`; Phase 1 ยังรอการตรวจรับ
> ดำเนินการเฉพาะขอบเขต `T-P1-01` ถึง `T-P1-04` แล้ว พร้อม unit tests, `FakeElement` UI-handler harness (`src/phase1UiIntegration.test.js`; ไม่ใช่ Live Browser QA) และ `DEC-06 B` Inventory-First; Run `#198` เป็นหลักฐาน historical ของ commit `18141bbe8999f03c67e00d185f338ba0331d621d` เท่านั้น; follow-up commit `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd` ผ่าน local `npm test`/coverage `335/10 skipped`, lint, build และ lock check; CI Run `#200` ผ่าน Coverage `335/10 skipped`, Rules Emulator `5/5`, Persistence Emulator `5/5` และ Build; Live Browser QA `NOT EXECUTED — BLOCKED: No staging test accounts available`; Phase 2–6 ยัง `NOT AUTHORIZED`

## การแก้ไขเฉพาะจุด — P1-R1..R3 (ข้อค้นพบจาก Independent Review)

- **Remediation commit:** `18141bbe8999f03c67e00d185f338ba0331d621d` (`fix(phase1): isolate care writes and enforce batch cap`)
- **P1-R1 — ป้องกัน daily-care save ข้ามบัญชี (`src/care.js`):** ใช้ UID และ auth epoch ที่จับไว้สร้าง Firestore path; rollback และ reconcile state ทำได้เมื่อ session เดิมยังเป็น session ปัจจุบันเท่านั้น; pending key ผูกกับ UID/epoch จึงไม่ให้ `finally` เก่าลบ lock ของบัญชีใหม่. Regression tests ครอบคลุม A ล้มเหลว/สำเร็จหลังเปลี่ยนเป็น B, stale-finally ขณะ B มี save ค้าง และ rollback ปกติใน session เดิม
- **P1-R2 — ผูก Pet-food scan modal กับ session:** reset hook ปิดและ invalidate modal; Save/Fill ตรวจ lifecycle และ auth epoch; Save ใช้ UID ที่จับไว้และยืนยันว่า pet ID ยังอยู่ใน session ปัจจุบัน; ป้องกัน OCR/save callback เก่าอัปเดต UI หรือข้อมูลของ session ใหม่. Tests ครอบคลุม A→B, logout, Preview, Fill ใน session ปัจจุบัน, stale scan completion และ save ที่ค้างระหว่างเปลี่ยนบัญชี
- **P1-R3 — บังคับขีดจำกัด Firestore batch:** จำกัด effective maximum ไว้ไม่เกิน `MAX_BATCH_OPS = 400`; descriptor `apply()` และ `{ type, ref }` ที่ cost เกินแต่แบ่งไม่ได้จะ reject ก่อนสร้าง batch; `ops[]`/`_subOps` ที่แบ่งได้ยังรักษาลำดับและ sequential commit. Tests ครอบคลุม max `400/401/500`, cost `401`, กลุ่มที่แบ่งได้ และ boundary `400/401/805`
- **ผลตรวจในเครื่อง:** `npm test` และ `npm run test:coverage` ผ่าน `331 passed / 10 skipped`; `npm run lint`, `npm run build`, `npm run lock:check` ผ่าน. `npm run test:rules` และ `npm run test:persistence` เริ่มไม่ได้ (`NOT EXECUTED — BLOCKED`) เพราะไม่มี Java Runtime; ไม่นับเป็นผล Emulator pass
- **ผล CI:** [GitHub Actions run `#198`](https://github.com/Puckwarin/track-me/actions/runs/47834761434), tested commit `18141bbe8999f03c67e00d185f338ba0331d621d`, สำเร็จ: Coverage `331 passed / 10 skipped`, Firestore Rules Emulator `5/5`, Phase 1 Persistence Emulator `5/5`, Build PASS; Pages artifact upload และ Deploy ถูก skip
- **Live Browser QA:** `NOT EXECUTED — BLOCKED: No staging test accounts available`. Unit/UI harness และ Emulator tests ไม่ทดแทน QA บน browser จริงหรือการตรวจแยกบัญชีจริง; Phase 1 ยังไม่ `Accepted` หรือ `Closed` และต้องรอ Independent Review กับ Project Owner

## Follow-up — Session-bound UI and async callbacks

- **Commit:** `998b0e98e6bc03431ca3daed2e3a37e05ed4f3cd`; CI [Run `#200`](https://github.com/Puckwarin/track-me/actions/runs/47845837227) passed for this exact SHA: Coverage `335/10 skipped`, Rules `5/5`, Persistence `5/5`, Build PASS; Deploy/Pages artifact skipped.
- **Changes:** Shared modal/dialog lifecycle now binds to UID/Auth Epoch and closes on account reset; module resets clear session-specific drafts/selections; asynchronous scans, imports, and writes recheck the original session before updating state or UI; stale lock cleanup cannot release a newer operation's lock.
- **Local verification:** `npm test` and `npm run test:coverage` pass `335 passed / 10 skipped`; `npm run lint`, `npm run build`, `npm run lock:check` pass. Local Rules/Persistence Emulator runs are `NOT EXECUTED — BLOCKED` because Java Runtime is unavailable; Run `#200` is the Emulator evidence for this follow-up.
- **Live Browser QA:** `NOT EXECUTED — BLOCKED: No staging test accounts available`; harness and emulator results cannot substitute for real-browser/account-isolation testing. Phase 1 acceptance/closure remains pending Owner and Independent Review.

---

## T-P1-01: Awaited Batch Commits, Duplicate-Submit Lock & Error Handling

- **Linked Audit IDs:** `AR-07`, `R-01`, `RT-12`
- **Classification:** Confirmed Defect (Critical Data Safety)
- **Current Source Evidence (`v6.10.2`):**
  ตรวจ `writeBatch` และ `.commit()` ทั่ว `src/` พบ 7 โมดูล (15+ จุดเรียกใช้) ที่ไม่ได้ `await batch.commit()` / `Promise.all(commits)` หรือไม่ป้องกันการกดซ้ำระหว่างรอผล:
  1. `src/expense.js`: `saveBatchExpenseRecords` (`L184-190`); its Statement-import caller awaits it at `L1196-1205` (not an unawaited commit callsite); budget batch (`L1268`), recurring rules batch (`L1377`)
  2. `src/inventory.js`: stock import batch (`L295-308`)
  3. `src/care.js`: pet food scan import (`L375-387`)
  4. `src/remindLog.js`: bulk category / dependency / action batches (`L440`, `L462`, `L485`)
  5. `src/reminders.js`: batch recurring / dismiss actions (`L421`, `L517`)
  6. `src/food.js`: bulk sync / move / scan / add / category / delete / quick batch (`L699`, `L1606`, `L1881`, `L2089`, `L2118`, `L2155`, `L2348`)
  7. `src/lab.js`: batch scan & batch manual entry (`L279`, `L371`)
  - *(Reference Pattern ที่มีอยู่ใน repo:* `src/backup.js:125`, `src/migrate.js:55`, `src/app.js:704`, `src/body.js:755`, `src/profile.js:446`, `src/foodHistory.js:112`)*
- **Root Cause:** UI ปิด Modal ล้าง Draft/Selection และแสดง Toast สำเร็จแบบ optimistic ก่อน Commit เสร็จจริง และไม่มีการป้องกันการกดส่งซ้ำขณะงานเดิมกำลังค้างอยู่
- **ข้อกำหนดเชิงพฤติกรรมที่บังคับ (Mandatory Requirements):**
  1. **Duplicate-Submission Guard:** ป้องกันการกดส่งซ้ำ (in-flight lock + disable button / guard state) ระหว่างที่ batch commit กำลังทำงานอยู่
  2. **Await Every Batch Commit:** `batch.commit()` หรือลำดับ chunk commits ในทุกโมดูลทั้ง 7 ไฟล์ต้องถูก `await` ครบถ้วนก่อนสรุปผล
  3. **Preserve User Drafts on Failure:** เมื่อ commit ล้มเหลว ห้ามปิด Modal ห้ามล้างค่าที่กรอกไว้ (`pendingStatement`, รายการที่สแกน, checkbox `selectedKeys`, `selectedFoodIds`, input fields)
  4. **Clear Error State:** แสดงข้อความผิดพลาดชัดเจนแทนการทำข้อมูลหายเงียบ ๆ หรือแสดงข้อความสำเร็จหลอก
  5. **Safe Retry After Failure:** คืนสถานะปุ่ม/UI ให้ผู้ใช้กดบันทึกซ้ำได้อย่างปลอดภัยหลังจากเกิดข้อผิดพลาด
  6. **No Duplicate Records on Retry:** การกด Retry หลังล้มเหลวต้องไม่สร้างข้อมูลซ้ำ (ต้องเชื่อมโยงกับ `T-P1-02`; การเพิ่ม `await` เพียงอย่างเดียว **ไม่สามารถแก้ปัญหา data integrity และ duplicate retry ได้ทั้งหมด**)
- **Target Files / Symbols:** `src/expense.js`, `src/inventory.js`, `src/care.js`, `src/remindLog.js`, `src/reminders.js`, `src/food.js`, `src/lab.js`
- **Acceptance Criteria:**
  - ทุกจุด `writeBatch` ในทั้ง 7 โมดูล `await` commit เสร็จจริงก่อนเปลี่ยนสถานะสำเร็จ/ปิด Modal
  - การกด Submit ซ้ำระหว่างที่ commit แรกยัง pending อยู่ถูกสกัดและไม่สร้าง batch ซ้ำ
  - เมื่อ commit reject หรือ offline/network failure: error state แสดงชัดเจน, modal ยังเปิด (ถ้ามี modal), draft/selection ครบ, ปุ่มพร้อมให้ retry อย่างปลอดภัยโดยไม่เกิด duplicate records
- **Required QA Test Cases:** `QA-P1-01-01` through `QA-P1-01-04`, `QA-P1-01-05-UNIT`, `QA-P1-01-05-EMU`, and `QA-P1-01-06`.
  - `QA-P1-01-01`..`04`, `QA-P1-01-05-UNIT`, and `QA-P1-01-06`: status **`PASS WITH LIMITATION`** (`src/phase1UiIntegration.test.js` uses a custom `FakeElement` harness to verify module handlers, mocked commit rejection, duplicate lock, retention and retry across seven modules; explicit `navigator.onLine = false` occurs only in expense/food; Live Browser QA `NOT EXECUTED — BLOCKED: No staging test accounts available`)
  - `QA-P1-01-05-EMU`: status **`PASS`** (`src/persistenceIntegration.test.js` ผ่าน 5/5 ใน GitHub Actions run `#198` ที่ tested commit `18141bbe8999f03c67e00d185f338ba0331d621d`; Local Workspace ไม่มี Java Runtime จึงไม่รัน Emulator tests ในเครื่อง)
  - Do not combine these two statuses or infer a pass from the other test.
- **Dependencies:** ต้องทำควบคู่กับ `T-P1-02` เพื่อให้การ Retry ปลอดภัยจากข้อมูลซ้ำอย่างแท้จริง
- **Implementation Evidence (Phase 1 — Implemented `2026-12-06`):**
  - สร้าง `src/batch.js` (`createSubmitLock`, `runWithSubmitLock`, `commitChunkedOperations`, `SessionTransitionError`, `isSessionTransitionError`) สำหรับป้องกันการกดส่งซ้ำ, await chunk commits ตามลำดับ, แนบ `err.batchMeta`, และยกเลิกทันทีเมื่อ auth epoch เปลี่ยนระหว่างคิว
  - ปรับทุกจุดเรียกใช้ในทั้ง 7 โมดูลเป้าหมาย (`src/expense.js`, `src/inventory.js`, `src/care.js`, `src/remindLog.js`, `src/reminders.js`, `src/food.js`, `src/lab.js`) รวมถึงจุดบันทึก/นำเข้าเพิ่มเติมที่ตรวจพบ (`src/app.js` `setRuntimeErrorSink`, `src/body.js`, `src/foodHistory.js`, `src/hiwpinto.js`, `src/backup.js`, `src/migrate.js`, `src/profile.js`) ให้ `await` การบันทึกและคงค่า Draft/Selection/Modal ไว้เมื่อเกิดข้อผิดพลาด พร้อมคืนสถานะปุ่มให้ Retry ได้ปลอดภัย
  - หมายเหตุพฤติกรรมจริง: `syncSelectedFoodRecords` (`src/food.js:734`) ทำงานจาก event listener `on('data')` เบื้องหลัง จึงใช้ `void commitChunkedOperations(...).then(...).catch(...)` พร้อมตรวจ `isAuthEpochCurrent(epoch, uid)` ก่อนแสดง toast แทนการ block handler ซิงค์ข้อมูล

---

## T-P1-02: Batch Chunking (<=400 Docs), Deterministic IDs & Collision Safeguards

- **Linked Audit IDs:** `AR-07`, `R-01`, `DF-06`, `DF-10`, `DF-11`, `RT-12`
- **Classification:** Confirmed Defect
- **Current Source Evidence (`v6.10.2`):**
  1. `src/inventory.js:295-301` และ `src/care.js:375-378` ไม่มี chunking หากรายการเกิน 500 write limit ของ Firestore จะพังทั้งก้อน
  2. `src/expense.js:1179` (`saveBatchExpenseRecords`) ใช้ random timestamp/random string (`'ex' + Date.now().toString(36) + ...`) ขณะที่ `src/app.js:644-650` มี `stableLegacyExpenseId`
  3. `src/inventory.js:298`, `src/care.js:377`, `src/lab.js:276, 368`, `src/food.js:1843, 2315` ใช้ `doc(colRef)` แบบสุ่ม ซึ่งเสี่ยงสร้างข้อมูลซ้ำหาก chunk หลังล้มเหลวแล้วผู้ใช้ retry ทั้งชุด
- **ข้อกำหนดด้าน Chunking (Batch Limit Strategy):**
  - แบ่งแต่ละ `writeBatch` สูงสุด **400 write operations** (headroom ต่ำกว่าขีดสูงสุด 500 writes ต่อ batch ตาม [Firebase batched-writes documentation](https://firebase.google.com/docs/firestore/manage-data/transactions); จำนวน records ไม่จำเป็นต้องเท่ากับจำนวน operations)
  - บังคับ boundary tests ที่ **400**, **401**, และ **805 write operations** เพื่อยืนยันจำนวน chunk; เพิ่มกรณีหนึ่ง record สร้างหลาย writes เพื่อไม่ให้นับ record แทน operation
- **ข้อกำหนดด้าน Deterministic Document IDs (Behavioral Spec — ไม่ผูกมัดอัลกอริทึมเฉพาะจนกว่าจะตรวจซอร์สโค้ด):**
  - **ห้ามกำหนด Deterministic IDs โดยอาศัยเพียงลำดับแถว (row index alone)**
  - แนวทางการออกแบบ ID ต้องรองรับครบทุกเงื่อนไขต่อไปนี้:
    1. **Stable import/source identity or file fingerprint** (อัตลักษณ์ของแหล่งนำเข้า/ไฟล์/ข้อความต้นทาง)
    2. **Normalized record content** (เนื้อหารายการที่ผ่านการ normalize เช่น วันที่ จำนวนเงิน ร้าน/ชื่อรายการ)
    3. **Occurrence index / disambiguation mechanism** สำหรับแยกแยะรายการที่เหมือนกันจริง ๆ หลายรายการภายในแหล่งนำเข้าเดียวกัน (โดยนับความถี่ของเนื้อหาที่ normalize แล้ว ไม่ใช่เลขลำดับแถวดิบทั้งไฟล์)
    4. **Stable behavior when row order changes:** ลำดับแถวที่เปลี่ยนต้องไม่ทำให้รายการที่มีอยู่แล้วกลายเป็นการเขียนซ้ำหรือสลับอัตลักษณ์มั่ว
    5. **Retry after partial failure & Duplicate imports:** การ import ซ้ำหรือ retry หลัง chunk ก่อนหน้าสำเร็จบางส่วนต้องไม่สร้างแถวซ้ำซ้อน
    6. **Collision & Overwrite Safeguard (บังคับ):** **ห้ามเขียนทับหรือลบเอกสารเดิมที่มีอยู่แล้วของผู้ใช้โดยเงียบ (No silent overwrite or deletion)** ต้องตรวจการชนของ ID / legacy IDs และรักษาความเข้ากันได้กับเอกสารเดิมใน Firestore
- **Target Files / Symbols:** `src/expense.js`, `src/inventory.js`, `src/care.js`, `src/lab.js`, `src/food.js` สำหรับ batch import/chunking และ deterministic-ID remediation; ให้ตรวจ `src/reminders.js` และ `src/remindLog.js` เพิ่มในฐานะ existing bulk-update batch callsites (ปัจจุบันแบ่ง batch ละ 450 operations) เพื่อประเมินเพดาน 400 operations แยกต่างหาก โดยไม่ขยายข้อกำหนด deterministic import IDs ไปใช้กับ bulk updates ที่ไม่ใช่ import โดยอัตโนมัติ
- **Acceptance Criteria:**
  - ไม่มี `writeBatch` ใดเกิน 400 operations
  - การสร้าง ID รองรับ source identity + normalized content + identical-row disambiguation และมี safeguard ป้องกันการเขียนทับเอกสารเดิมโดยไม่ได้รับยืนยัน
  - ผ่าน boundary & retry scenarios ทั้งหมดโดยไม่เกิด duplicate หรือ silent data overwrite
- **Required QA Test Cases (`QA-P1-02-01` .. `QA-P1-02-11`):**
  1. Chunk boundary ที่ `400` records (1 batch)
  2. Chunk boundary ที่ `401` records (2 batches)
  3. Chunk boundary ที่ `805` records (3 batches, ไม่มี batch เกิน 400)
  4. Reordering imported rows (สลับลำดับแถวในแหล่งเดียวกัน)
  5. Re-importing the same source (นำเข้าแหล่งเดิมซ้ำ)
  6. Retrying after partial success
  7. Identical rows appearing multiple times in one import
  8. Existing documents with legacy IDs (ตรวจความเข้ากันได้และห้ามทับเงียบ)
  9. Failure in a later chunk after earlier chunks have committed
  10. Compatibility check with existing user data shapes
  11. Deterministic ID / retry decision logic with mocked persistence, including identical-row occurrence disambiguation and row reordering
- **Implementation Evidence (Phase 1 — Implemented `2026-12-06`):**
  - กำหนด `MAX_BATCH_OPS = 400` และ `chunkBatchOperations()` / `commitChunkedOperations()` ใน `src/batch.js` รองรับ operation-cost descriptor (`ops[]` / `cost`) และ split ที่ 400 / 401 / 805 operations ตามลำดับอย่างเคร่งครัด
  - ปรับ bulk callsites ทั้งในกลุ่ม import (`expense.js`, `inventory.js`, `care.js`, `lab.js`, `food.js`, `hiwpinto.js`) และกลุ่ม bulk update (`reminders.js`, `remindLog.js` จากเดิม 450 เหลือ `<= 400` ops/batch; `app.js`, `body.js`, `foodHistory.js`, `migrate.js`, `backup.js`) — static test ใน `src/batch.test.js` ยืนยันว่าไม่มี `writeBatch()` นอก `batch.js` / `backup.js` (ยกเว้น callback `createBatch` ที่ส่งเข้า `commitChunkedOperations` ใน `app.js` / `foodHistory.js`)
  - ใน `src/migrate.js` เพิ่ม `planLegacyRoomMigration()` และตรวจเอกสารปลายทางก่อนเขียน (`getDocs` / `getDoc`): หากเอกสาร ID เดิมมีเนื้อหาที่ normalize แล้วเหมือนกันจะ Skip และหาก ID ชนกับข้อมูลเดิมที่เนื้อหาต่างกันจะแจ้ง Collision โดยไม่เขียนทับอัตโนมัติ (พร้อม `migrateSubmitLock` กันกดซ้ำ และซ่อน/ล็อกปุ่มลบข้อมูลเดิม `#mg-del` รวมถึงปฏิเสธใน `removeOld()` เมื่อพบ Collision หรือมีข้อมูลไม่สมบูรณ์ `skippedInvalid > 0` โดยอนุญาตให้ลบต้นทางเฉพาะเมื่อยืนยันว่าทุกรายการถูกย้ายสำเร็จหรือมีอยู่แล้วด้วยเนื้อหาตรงกัน; ทดสอบใน `src/migrate.test.js`)
  - สร้าง deterministic ID pipeline (`canonicalImportValue`, `stableHashPair`, `buildDeterministicImportId`, `assignDeterministicImportIds`, `planSafeImportWrites`) ที่คำนวณจาก `sourceIdentity` + เนื้อหา normalized + `occurrenceIndex` (ไม่ใช่ row index ดิบ) และตรวจชนทั้ง ID เดิมที่เนื้อหาต่างกันและ `legacyMatcher` เพื่อไม่เขียนทับหรือลบเอกสารเก่าโดยเงียบ
  - สถานะการทดสอบ: Unit cases (`QA-P1-02-01..04`, `QA-P1-02-07`, `QA-P1-02-11` และ `src/migrate.test.js`) ผ่านแล้ว (`PASS`); Emulator persistence suite (`src/persistenceIntegration.test.js`) ผ่าน `5/5` ใน CI run `#198` ที่ tested commit `18141bbe8999f03c67e00d185f338ba0331d621d`, ครอบคลุม `QA-P1-02-05`, `06`, `08`, `09`, `10`; Local Workspace ไม่มี Java Runtime จึงไม่รัน Emulator tests ในเครื่อง

---

## T-P1-03: Account Transition Reset Contract & Async Cancellation Guard

- **Linked Audit IDs:** `AR-05`, `AR-04`, `R-02`, `G3-UX-05`, `G3-UX-14`, `RT-01`
- **Classification:** Confirmed Defect + Lifecycle Architecture Requirement
- **Current Source Evidence (`v6.10.2`):**
  - `src/app.js:905-935`: เรียก `stopAll()` และรีเซ็ต `state` หลัก + `state.loaded` (`L913-915`) แต่ยังขาดสัญญาการล้าง DOM, module RAM, และ pending async callbacks
  - `src/settings.js:601-611`: `refreshAccount()` อัปเดตเฉพาะ `#st-user` และ `#st-out` **ไม่รีเฟรช/ล้าง `#st-pin-state`, `#st-nf-summary`, push status, sync log**
  - `src/reports.js:124`: `#r-name` กำหนดครั้งเดียวใน `mountReport()`; rendered preview DOM และข้อมูลใน closure ไม่ถูกล้างตอนเปลี่ยนบัญชี
  - Module transient RAM: `backup.js` (`parsed`), `migrate.js` (`found`), `expense.js` (`pendingStatement`, month/editing state), `reminders.js` (`selectedKeys`), `remindLog.js` (`selectedKeys`), `food.js` (`selectedFoodIds`), `summary.js` (`current`, `prefsUid`)
- **ข้อกำหนดด้าน Account Lifecycle (Mandatory Requirements):**
  1. ครอบคลุมทุกเส้นทางเปลี่ยนสถานะ: **Account A → Logout → Account B**, **Logout ระหว่างที่ async operation กำลังทำงานอยู่**, **Preview → Login**, และ **Login → Preview (ถ้าแอปสนับสนุน)**
  2. ล้างหน่วยความจำเฉพาะบัญชี (`state`, module caches, drafts/selections), DOM content (`#report-preview`, `#st-*`, lists), subscriptions และ pending work ที่ผูกกับบัญชีเดิม
  3. ป้องกัน **Stale Async Callbacks** ของบัญชี A (เช่น `getDocs`, OCR, fetch ที่ resolve ช้า) ไม่ให้เขียนลง `state` หรือ DOM หลังจาก logout หรือหลังจากบัญชี B เข้ามา active แล้ว *(หมายเหตุแนวทางออกแบบ: อาจพิจารณาใช้ Session Generation / Epoch Guard หรือกลไกเทียบเท่า แต่ **ยังไม่ถือว่ากลไกนี้ได้รับอนุมัติ** จนกว่าจะตรวจซอร์สโค้ดครบและอนุมัติแผน Implementation ใน Phase 1)*
  4. Preview mode ต้องไม่เข้าถึง อ่าน หรือแก้ไขข้อมูลของบัญชีที่เคยล็อกอินค้างอยู่
- **Target Files / Symbols:** `src/app.js` (`on('auth', ...)`), `src/state.js`, `src/settings.js`, `src/reports.js`, `src/summary.js`, `src/backup.js`, `src/migrate.js`, `src/expense.js`, `src/reminders.js`, `src/remindLog.js`, `src/food.js`
- **Acceptance Criteria:**
  - ข้อมูลของบัญชี A ไม่ปรากฏบนหน้าจอ สถานะ หรือ reports ของบัญชี B
  - Async callback จากบัญชี A ที่ resolve ช้าหลัง logout หรือหลัง B ล็อกอินแล้ว ไม่สามารถ repopulate ข้อมูลของ A กลับเข้ามาได้
  - Logout ล้าง state เฉพาะบัญชีครบทุกโมดูล; Preview ไม่แตะข้อมูลบัญชีจริง; ไม่เหลือ stale UI หรือ subscriptions เก่า
- **Required QA Test Cases (`QA-P1-03-01` .. `QA-P1-03-05`):**
  1. `Account A → Logout → Account B`
  2. `Account A → Logout while a request is pending → Account B`
  3. `Async callback from Account A resolving after Account B is active`
  4. `Preview → Login`
  5. `Login → Preview` (where supported)
- **Implementation Evidence (Phase 1 — Implemented `2026-12-06`):**
  - เพิ่ม Session Epoch & Reset Contract ใน `src/state.js`: `getAuthEpoch()`, `bumpAuthEpoch()`, `isAuthEpochCurrent(epoch, expectedUid)`, `registerAccountResetHook(fn)`, `runAccountResetHooks(ctx)`, `resetCoreState()` (ล้าง collections ใน `state` รวม `todayFood` และ reset `state.loaded`)
  - ปรับ `src/auth.js`: เพิ่ม `bumpAuthEpoch()` ใน `onAuthStateChanged`, `enterPreviewMode`, `exitPreviewMode`, `unlock`, และ `resetPinWithGoogle`; เมื่อสลับบัญชี, ออกจากระบบ, เข้า Preview (`enterPreviewMode` สั่ง `signOut(auth)` หากเคยล็อกอินค้างไว้), หรือออกจาก Preview (`exitPreviewMode` / `onAuthStateChanged` เมื่อ login) จะล้าง `summary_cache_*`, `clearPreviewStorage()`, `resetPreviewStore()`, และ `resetCoreState()`
  - ปรับ `src/app.js` (`on('auth')`, `startData`, `watchToday`) ให้ตรวจ `isAuthEpochCurrent` ในทุก snapshot callback และเรียก `runAccountResetHooks()`, `resetHomePlannerState()`, `resetDashboardState()`, และ `refreshAccount()`
  - ลงทะเบียน `registerAccountResetHook` และเพิ่ม stale-async epoch guard ในโมดูลสำคัญ (`settings.js` รีเซ็ต `#st-pin-state`/`#st-nf-summary`/push/sync UI, `reports.js` ล้าง `#r-name`/`#report-preview`/cache, `summary.js`, `backup.js`, `migrate.js`, `expense.js`, `reminders.js`, `remindLog.js`, `food.js`, `lab.js`, `body.js`, `profile.js`, `dashboard.js`, `weekly.js`, `home.js`, `hiwpinto.js`)
  - สถานะการทดสอบ: Unit cases (`QA-P1-03-02`, `03`) ผ่าน (`PASS` ใน `src/accountIsolation.test.js`); DOM integration (`src/phase1UiIntegration.test.js`) ผ่าน `Account A → Logout → Preview → Account B → Preview` ใน `settings.js` & `reports.js`; กรณีผสมเบราว์เซอร์จริงด้วยบัญชี Google จริง 2 บัญชี (`QA-P1-03-01`, `04`, `05`) คง `PASS WITH LIMITATION` จนกว่าจะได้ทดสอบสลับบัญชีจริงบน Chrome/Safari

---

## T-P1-04: Complete Browser Storage Inventory, UID-Scoping & Migration Safety

- **Linked Audit IDs:** `AR-05`, `G3-UX-08`, `DF-15`, `RT-01`
- **Classification:** Confirmed Defect + Inventory-First Gate
- **Current Source Evidence (`v6.10.2`):**
  - ตรวจ grep เบื้องต้นพบคีย์ใน `localStorage`/`sessionStorage` กระจายหลายโมดูล:
    - UID-scoped แล้วบางส่วน: `trackme-pin-${uid}`, `trackme-navigation-v1:${uid}`, `trackme-quick-defaults-v1:${uid}`, `trackme-overview-prefs-v1:${uid}`, `summary_cache_${uid}`, `hs_chart_mode_${uid}`, และ internal map `${uid}:${count}` ใน `trackme_overview_cache_v1`
    - Global / Non-UID ที่พบใน Audit ตัวอย่าง (ยังไม่ถือว่าครบถ้วนจนกว่าจะตรวจทุกไฟล์): `reminder_dismissed`, `reminder_notified`, `period_remind_days`, `remind_days`, `BUILTIN_FAV_KEY`, `HIDDEN_BUILTINS_KEY`, `trackme_sync_logs`, `last_sync`, `trackme_wa_rest_sec`, `trackme_wa_rest_alert`, `gemini_key`, `usda_key`, `trackme-vapid-key`, `active_tab`, `trackme_overview_range`, `room_code`, caches (`trackme_nutrition_v1`, `trackme_food_search_v1`, `trackme_ex_media_v1`) และ onboarding keys
- **ขั้นตอนบังคับก่อนแก้โค้ด (Mandatory Inventory & Classification):**
  ก่อนเขียนโค้ดเปลี่ยน key ใด ๆ ต้องจัดทำ **Complete Inventory** ของคีย์ `localStorage` และ `sessionStorage` ทั้งหมดในแอป และจำแนกทุกคีย์เป็น 1 ใน 4 ประเภทเท่านั้น:
  1. **Account-level** (ต้องแยกตาม UID และไม่ปนระหว่าง A กับ B)
  2. **Device-level** (คงอยู่ข้ามบัญชีบนเครื่องเดียวกันได้ แต่ต้องกำหนดพฤติกรรมชัดเจน)
  3. **Shared/global** (เช่น lookup cache กลางที่ไม่มีข้อมูลส่วนบุคคล)
  4. **Uncertain — requires a further key-specific owner decision** (ตาม `DEC-06 B`: AI keys, period remind days, workout rest alert, builtin food prefs และ keys ที่ยังไม่มีหลักฐานเพียงพอ ต้องคงเดิมจนกว่าจะมีมติเฉพาะเพิ่มเติม)
- **มาตรการความปลอดภัยในการ Migrate (Mandatory Safeguards):**
  1. **ห้าม** migrate ค่า Shared/Global เก่าเข้าสู่บัญชีแรกที่ล็อกอินโดยอัตโนมัติ
  2. **ห้าม** ลบหรือทิ้งค่า legacy เดิมโดยเงียบ (No silent discard)
  3. **ห้าม** ทำ destructive migration หากยังไม่มีเอกสาร Backup & Rollback Strategy ชัดเจน
  4. ระบุให้ชัดว่าเมื่อสลับบัญชี คีย์ **Account-level** แต่ละตัวจัดการอย่างไร และคีย์ **Device-level** ทำงานข้ามบัญชีอย่างไร
  5. คีย์ที่ไม่ชัดเจน (**Uncertain**) ต้องคงเดิมโดยไม่ย้าย ไม่ลบ และไม่ reclassify; ต้องมี Owner Decision เฉพาะเพิ่มเติมก่อนเปลี่ยน
- **Acceptance Criteria:**
  - มีเอกสาร Complete Inventory ครบทุก key ใน `localStorage`/`sessionStorage` พร้อมการจำแนกทั้ง 4 ประเภท; keys ที่ยืนยันประเภทได้จึงเข้าสู่แผนเปลี่ยน/migrate ส่วน Uncertain keys ต้องถูกระบุและคงเดิมจนกว่าจะมีมติเฉพาะเพิ่มเติม
  - บัญชี A และ B แยกข้อมูล Account-level ออกจากกันสมบูรณ์, Preview ไม่เขียนทับข้อมูลบัญชีจริง, Legacy migration รองรับ rollback/recovery โดยไม่สูญเสียค่าเดิม
- **Required QA Test Cases (`QA-P1-04-01` .. `QA-P1-04-06`):**
  1. Two accounts with separate data
  2. Logout and login with another account
  3. Legacy storage migration behavior (ไม่ auto-assign ให้บัญชีแรกโดยไม่ตั้งใจ และไม่ทิ้งค่าเก่า)
  4. Preview mode storage isolation
  5. Shared / device-level preferences behavior across accounts
  6. Migration rollback or recovery behavior
- **Implementation Evidence — Complete 27-Entry Browser Storage Inventory (`src/storageIsolation.js`, Implemented `2026-12-06`):**

| ID | Storage | Key / Prefix | Modules | Category (4 ประเภท) | Phase 1 Behavior |
| --- | --- | --- | --- | --- | --- |
| `INV-01` | `localStorage` | `trackme-device-pin:${uid}` | `local-lock.js` | Account-level | UID-scoped อยู่แล้ว; คงพฤติกรรมเดิม |
| `INV-02` | `localStorage` | `trackme-navigation-v1:${uid}` | `navigation.js`, `navigationSettings.js` | Account-level | UID-scoped; ล้างคีย์ `preview-guest` เมื่อออกจาก Preview |
| `INV-03` | `localStorage` | `trackme_home_widgets:v1:${uid}` | `home.js` | Account-level | UID-scoped; ล้างคีย์ `preview-guest` เมื่อออกจาก Preview |
| `INV-04` | `localStorage` | `trackme_quick_defaults:v1:${uid}` | `quickCapture.js` | Account-level | UID-scoped; ล้างคีย์ `preview-guest` เมื่อออกจาก Preview |
| `INV-05` | `localStorage` | `trackme_overview_compare_v1:${uid}` | `overviewCharts.js` | Account-level | UID-scoped; ล้าง `preview-guest` / `anon` และรีเซ็ต `prefsUid` เมื่อสลับบัญชี |
| `INV-06` | `localStorage` | `trackme:onboarding:v1:${uid}` | `onboardingState.js`, `onboarding.js` | Account-level | UID-scoped; ล้างคีย์ `preview-guest` เมื่อออกจาก Preview |
| `INV-07` | `localStorage` | `summary_cache_${uid}` | `summary.js` | Account-level | ล้างด้วย `previousUid` ตอน logout/switch และล้างของ Preview |
| `INV-08` | `localStorage` | `hs_chart_mode_${uid}` | `summary.js` | Account-level | ล้างของ Preview และรีเซ็ต state ในหน่วยความจำ |
| `INV-09` | `localStorage` | `trackme_overview_cache_v1` | `overviewLogic.js` | Account-level | map ภายใน `${uid}:${count}`; trim `uid` และล้าง entry ของ Preview |
| `INV-10` | `localStorage` | `trackme-reminder-dismissed:${uid}` (legacy: `reminder_dismissed`) | `period.js`, `periodStats.js`, `reminders.js` | Account-level | เปลี่ยนมาใช้ UID-scoped key + quarantine legacy key แบบย้อนกลับได้ |
| `INV-11` | `localStorage` | `trackme-reminder-notified:${uid}` (legacy: `reminder_notified`) | `period.js` | Account-level | เปลี่ยนมาใช้ UID-scoped key + quarantine legacy key แบบย้อนกลับได้ |
| `INV-12` | `sessionStorage` | `trackme_last_overview_range:${uid}` (legacy: `trackme_last_overview_range`) | `overviewCharts.js` | Account-level | เปลี่ยนเป็น UID-scoped + quarantine + ล้าง Preview + รีเซ็ต RAM |
| `INV-13` | `sessionStorage` | `active_tab` | `app.js`, `navigationSettings.js` | Device-level | ล้างเมื่อเปลี่ยน/logout เพื่อไม่ให้แท็บเก่าของบัญชี A ทับบัญชี B |
| `INV-14` | `sessionStorage` | `trackme-chunk-reloaded` | `app.js` | Device-level | ป้องกัน reload loop ระดับเครื่อง; คงพฤติกรรมเดิม |
| `INV-15` | `localStorage` | `trackme-vapid-public` | `push.js` | Device-level | VAPID public key ของ origin/device; คงพฤติกรรมเดิม |
| `INV-16` | `localStorage` | `trackme_nutrition_v1` | `nutrition.js` | Shared/global | public nutrition lookup cache (ไม่มี PII); คงเดิม |
| `INV-17` | `localStorage` | `trackme_foodsearch_v1` | `foodsearch.js` | Shared/global | public food lookup cache (ไม่มี PII); คงเดิม |
| `INV-18` | `localStorage` | `trackme_eximg_v1` | `exerciseMedia.js` | Shared/global | public exercise image cache (ไม่มี PII); คงเดิม |
| `INV-19` | `localStorage` | `gemini_key`, `groq_key`, `openrouter_key` | `services/aiService.js`, `settings.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** (รอ Owner ตัดสินใจ Device vs Account) |
| `INV-20` | `localStorage` | `trackme_ai_cooldown_*`, `trackme_ai_model_cooldown_*` | `services/aiService.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** (ผูกกับ AI keys) |
| `INV-21` | `localStorage` | `usda_key` | `foodsearch.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** (รอ Owner ตัดสินใจ Device vs Account) |
| `INV-22` | `localStorage` | `period_remind_days`, `remind_days` | `periodStats.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** |
| `INV-23` | `localStorage` | `trackme-builtin-favorites`, `trackme-hidden-builtins` | `foodConstants.js`, `food.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** |
| `INV-24` | `localStorage` | `trackme_wa_auto_rest`, `trackme_wa_rest_sec`, `trackme_wa_rest_alert` | `workoutActive.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** |
| `INV-25` | `localStorage` | `trackme_sync_logs`, `last_sync` | `sync.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** |
| `INV-26` | `localStorage` | `trackme_ai_chat_history`, `trackme_ai_chat_role`, `trackme_ai_chat_custom_role`, `trackme_ai_chat_prefer_local` | `chatWidget.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** (มีข้อความแชทที่อาจอ่อนไหว — ควรจัดลำดับขอ Owner Decision ก่อน) |
| `INV-27` | `localStorage` | `room_code` | `migrate.js` | **Uncertain — requires further owner decision** | **คงเดิม 100% ตาม `DEC-06 B`** |

- **Non-Destructive Backup & Rollback Strategy (`T-P1-04` Safeguards):**
  - ฟังก์ชัน `quarantineLegacyGlobalKeys()` (`src/storageIsolation.js`) คัดลอกค่าเดิมของ 3 คีย์ยืนยันแล้ว (`reminder_dismissed`, `reminder_notified`, `trackme_last_overview_range`) ลงใน `trackme_legacy_storage_backup_v1` (`version: 1`, `quarantinedAt`, `updatedAt`, `local`, `session`) **ก่อน** ลบคีย์ global ออกจากพื้นที่หลัก — หาก `localStorage` ไม่พร้อมใช้งาน (`!local`) หรือการเขียน backup ล้มเหลว จะยกเลิก (`error: 'backup-write-failed'`) ทันทีโดยไม่ลบค่าใน Storage ใด ๆ (รวมถึง `sessionStorage`) และจะไม่นำค่าเก่าไปผูกกับบัญชีแรกที่ล็อกอินโดยอัตโนมัติ
  - รองรับการกู้คืนผ่าน `rollbackLegacyGlobalKeys()` เพื่อเขียนค่าจาก `trackme_legacy_storage_backup_v1` กลับคืนไปยัง `localStorage` / `sessionStorage` เดิมได้ครบถ้วน
  - `clearPreviewScopedStorage()` ล้างคีย์ที่ผูกกับ `preview-guest` และ `anon` ทั้งหมด (รวม internal entries ใน `trackme_overview_cache_v1`) โดยไม่กระทบคีย์ของบัญชีจริงและไม่แตะ `UNTOUCHED_UNCERTAIN_KEYS`
  - สถานะการทดสอบ (`src/storageInventory.test.js`): `QA-P1-04-01`, `03`, `04`, `06` ผ่าน (`PASS`); `QA-P1-04-02`, `05` เป็น `PASS WITH LIMITATION` (ผ่านใน Vitest แล้ว ยังรอการตรวจบนเบราว์เซอร์จริง 2 บัญชี)
