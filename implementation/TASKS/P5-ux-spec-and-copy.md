# Phase 5 Tasks — UX Spec Alignment, Copy Fixes & Hypothesis Verification

> **สถานะ:** `Prepared — Pending Phase 0 Handoff Acceptance` (`Phase 5: NOT AUTHORIZED`)  
> **กติกาสำคัญ:** แยก Defect ที่ยืนยันแล้วออกจาก Hypothesis อย่างเด็ดขาด และคงทุก `DEC-*` เป็น `Pending Owner Decision` จนกว่าเจ้าของโปรเจกต์จะตัดสินใจ

---

## T-P5-01: Pet Species Empty-State & Assistant Copy Alignment

- **Linked Audit IDs:** `D-09`, `B-01`, `T-07`, `AR-10`
- **Classification:** Confirmed Defect
- **Required QA Test Case:** `QA-P5-01-01` (cat, dog and empty-profile copy behavior)
- **Current Source Evidence (`v6.10.2`):**
  - `src/care.js:742`: แสดง `'ยังไม่มีบันทึกอาการน้องหมา'` แม้เลือกโปรไฟล์แมว ("โมจิ")
  - `src/services/localAssistant.js:505-506`: hardcode `'🐶 **อาการน้องหมาล่าสุด...'` และ `'🐶 ยังไม่มีบันทึกอาการน้องหมา'`
- **Implementation Scope:** ตรวจคำว่า `"น้องหมา"` / `"🐶"` ทั้งใน empty และ populated states (`T-07`), แล้วผูกคำเรียกให้ตรงตาม species ของสัตว์เลี้ยงที่เลือก หรือใช้คำกลาง ("สัตว์เลี้ยง")
- **Acceptance Criteria:** โปรไฟล์แมวไม่แสดงข้อความ "น้องหมา" ทั้งใน Care และ Local Assistant; ผ่าน unit test สำหรับ `cat`, `dog` และกรณีไม่มีโปรไฟล์
- **Dependencies:** Phase 5 authorization

---

## T-P5-02: Finance `predictedNextDate` Semantics & Boundary Handling

- **Linked Audit IDs:** `D-08`, `M-10`, `B-02`, `T-06`, `AR-10`
- **Classification:** Confirmed Code Cause (`v6.10.2`) / **`Pending Owner Decision (DEC-01)`**
- **Required QA Test Case:** `QA-P5-02-01` (predicted-date boundary behavior after `DEC-01` is approved)
- **Current Source Evidence (`v6.10.2`):**
  `src/expenseLogic.js:180` คำนวณ `predictedNextDate` จาก `addMonthsClamped(latest.date, 1)` เพียง 1 เดือนจากรายการล่าสุด โดยไม่เปรียบเทียบกับวันที่อ้างอิง (`today`)
- **ตัวเลือกที่รอการตัดสินใจ (`DEC-01` — Pending Owner Decision):**
  - **Option A:** เลื่อนวันที่คาดการณ์ไปข้างหน้าโดยอัตโนมัติ (Automatically roll the predicted date forward) ให้ `>= referenceDate`
  - **Option B:** คงวันที่คาดการณ์เดิมไว้และแสดงตัวบ่งชี้ว่าเลยกำหนดหรือคาดการณ์คลาดเคลื่อน (Retain the original predicted date and show an overdue or forecast-mismatch indicator)
- **Implementation Scope:** รอคำตอบ `DEC-01` แล้วจึงปรับ `src/expenseLogic.js` / `src/expense.js` (ทั้ง Desktop และ Mobile) พร้อม unit tests ขอบเขตวันที่ (`< today`, `= today`, `> today`)
- **Dependencies:** **`Pending DEC-01`** และ Phase 5 authorization

---

## T-P5-03: Design System Navigation Doc & Mobile Input / Touch Target Alignment

- **Linked Audit IDs:** `G3-UX-01`, `G3-UX-02`, `G3-UX-03`, `R-07`, `R-10`
- **Classification:** Confirmed Documentation & CSS Spec Drift / **`Pending DEC-02A`, `DEC-02B`, `DEC-03`**
- **Required QA Test Case:** `QA-P5-03-01` (navigation documentation, input sizing and touch-target checks after owner decisions)
- **Current Source Evidence (`v6.10.2`):**
  1. **Bottom Navigation Doc (`DEC-03`):** `index.html` มีช่อง 4 คือ `"การเงิน"` แต่ `docs/DESIGN_SYSTEM.md` ยังระบุเป็น `"ออกกำลัง"` (`G3-UX-01`)
  2. **Mobile Input Font Size (`DEC-02A`):** `src/style.css:1415` กำหนด root `font-size: 14px` (และมี breakpoint ที่ `src/style.css:1456` ลด root เป็น `13.5px`); กฎ mobile input/select/textarea ที่ `src/style.css:3090, 3144–3176` ใช้ `font-size: 0.875rem` จึงคำนวณได้ `12.25px` เมื่อ root = `14px` และ `11.8125px` (ประมาณ `11.81px`) เมื่อ root = `13.5px` ไม่ใช่ `14px` ตามข้อความเดิม. `docs/DESIGN_SYSTEM.md:33` ระบุ `16px` ขณะที่ L449 ระบุ `0.875rem` จึงขัดแย้งกันเอง; ต้อง reconcile เอกสารตามผล DEC-02A โดยไม่ตัดสินใจแทน Owner. Viewport ยังไม่ตั้ง `maximum-scale=1`
  3. **Minimum Touch Target (`DEC-02B`):** `.ov-cat-btn`, `.wa-mini-btn`, `.wa-sec-tab` และคอนโทรลบางตัวใน `src/style.css:939, 1034, 2263` มีความสูง `36–40px` และ select ย่อย ~`32.8px` ขณะที่ `docs/DESIGN_SYSTEM.md` ระบุ `44px` (`G3-UX-03`)
- **การแยกตัดสินใจอิสระ (Independent Owner Decisions):**
  - **`DEC-02A`:** เลือก Mobile input font size (`14px` vs `16px`)
  - **`DEC-02B`:** เลือก Minimum touch target (`existing behavior` vs `>= 44px`)
  - **`DEC-03`:** ยืนยันอัปเดต `docs/DESIGN_SYSTEM.md` ช่อง 4 เป็น `"การเงิน"` พร้อมหมายเหตุประวัติสั้น ๆ (โดย**ไม่แก้แอป `index.html`**)
  - *หมายเหตุสำคัญ:* การเลือกตัวเลือกใน `DEC-02A` ไม่ถือเป็นการอนุมัติ `DEC-02B` โดยอัตโนมัติ (และกลับกัน) และยังคงข้อกำหนดทดสอบ `DQ-01` เอาไว้
- **Acceptance Criteria:** ตรงตามมติ `DEC-02A`, `DEC-02B`, `DEC-03` ที่เจ้าของโปรเจกต์อนุมัติ; ไม่มี layout overflow ที่ `360px` และไม่ใส่ `maximum-scale=1`
- **Dependencies:** **`Pending DEC-02A, DEC-02B, DEC-03`** และ Phase 5 authorization

---

## T-P5-04: Mobile UX Hypotheses Verification (`VERIFY-Only` Before Code Changes)

- **Linked Audit IDs:** `M-05`..`M-12`, `B-03`, `B-04`, `B-07`, `T-01`..`T-05`, `G3-UX-15`..`G3-UX-18`, `RT-19`
- **Coverage boundary:** This task covers only the Mobile UX hypotheses `T-01`..`T-05`, `M-05`..`M-12`, `B-03`, `B-04`, and `B-07` as mapped in `RT-19`. `T-06` remains with `T-P5-02` / `QA-P5-02-01`; `T-07` remains with `T-P5-01` / `QA-P5-01-01`; `T-10` and `T-11` remain with `T-P6-03` device scenarios; `T-12` remains with `T-P6-01` offline/multi-tab scenarios. Original Audit `T-08` and `T-09` remain separate QA-only items (`QA-AUDIT-T-08-01` and `QA-AUDIT-T-09-01`) and are not part of `RT-19`.
- **Classification:** **`NOT EXECUTED — Hypothesis Verification Only (ห้ามแก้โค้ดก่อนทดสอบจริง)`**
- **Required QA Test Case:** `QA-P5-04-01` (verify-first mobile UX hypotheses; no code change before evidence)
- **รายการทดสอบตรวจสอบข้อเท็จจริง:**
  1. `T-01` / `M-07`: Mobile Settings navigation จาก fresh Preview
  2. `T-02` / `M-06` / `M-11` / `B-03`: Submenu strip ของ Supplies & More ที่ `360px` (swipe, keyboard focus, overflow cue)
  3. `T-03` / `M-05` / `B-04`: Symptoms & Skin last slider clearance เหนือ bottom nav (keyboard open/closed + safe-area)
  4. `T-04` / `M-08`: Mobile Notifications layout และ permission prompt
  5. `T-05` / `M-09` / `G3-UX-15`: Mobile Reports บนจอ `360px` และ print overflow
  6. `G3-UX-16` / `DQ-01`: iOS Safari input focus auto-zoom (Food, Expense, PIN)
  7. `G3-UX-17` / `DQ-02` / `DQ-03`: Keyboard toolbar jitter บน iOS Safari & Android Chrome
  8. `G3-UX-18` / `DQ-04`: Swipe-row vs vertical scroll ใน Expense รายการยาว
- **Exit Criterion:** บันทึกผลจริง (`PASS` / `FAIL` + device/viewport/screenshots) ลง `implementation/QA_CHECKLIST.md` — หากพบข้อบกพร่องจริงจึงแตก Sub-Task แก้โค้ดพร้อมขออนุมัติแยก
