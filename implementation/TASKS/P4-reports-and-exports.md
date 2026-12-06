# Phase 4 Tasks — Reports Correctness & CSV Export Security

> **สถานะ:** `Prepared — Pending Phase 0 Handoff Acceptance` (`Phase 4: NOT AUTHORIZED`)

---

## T-P4-01: Reports Expense `merchant` Detail & Account Identity Refresh

- **Linked Audit IDs:** `G3-UX-12`, `G3-UX-13`, `G3-UX-14`, `QA-12`, `QA-13`, `R-04`
- **Classification:** Confirmed Defect (High User Impact)
- **Current Source Evidence (`v6.10.2`):**
  1. `src/reports.js:355` (HTML / Print PDF preview): ใช้ `esc(x.note || x.title || '—')` ไม่ได้อ่าน `x.merchant`
  2. `src/reports.js:432` (Reports CSV): ส่งออก `x.title || ''` แทน `x.merchant || x.title || ''` (ต่างจาก `src/expense.js:1405-1414` ที่ส่งออก `x.merchant` ถูกต้อง)
  3. `src/reports.js:124`: `#r-name` กำหนดครั้งเดียวใน `mountReport()` เสี่ยงแสดงชื่อบัญชีเดิมหลังสลับบัญชี
  4. `src/reports.js:172`: Preview Food อ่าน `state.demoFoodRecords` (ทับซ้อน `T-P3-01`)
- **Implementation Scope:**
  1. ใช้ `x.merchant || x.title || ''` (HTML fallback `'—'`) ใน `src/reports.js` ทั้ง HTML/PDF และ CSV โดยคงความเข้ากันได้กับ legacy documents ที่มีเฉพาะ `title`
  2. อัปเดต `#r-name` และล้าง rendered preview เมื่อเปลี่ยนบัญชี/โปรไฟล์ (`T-P1-03`) และอ่าน Preview food จาก Preview Store (`T-P3-01`)
- **Acceptance Criteria:**
  - Reports HTML/PDF และ CSV แสดง `x.merchant` ได้ตรงกับ Finance (`expense.js`) และ fallback เป็น `x.title` สำหรับข้อมูลเก่า
  - สลับบัญชี A → B แล้วเปิด Reports: `#r-name` และเนื้อหาเป็นของบัญชี B เท่านั้น
  - Preview Food report/CSV มีข้อมูลจาก Preview Store ไม่ว่างเปล่า
- **Required QA Test Cases (`QA-P4-01-01` .. `QA-P4-01-03`):**
  1. Reports HTML/PDF & CSV `merchant` field vs legacy `title` fallback
  2. Account switch A → B heading `#r-name` and stale DOM reset
  3. Preview mode Food report & CSV non-empty fixture coverage
- **Dependencies:** พึ่งพา `T-P1-03`, `T-P3-01` และ Phase 4 authorization

---

## T-P4-02: Type-Aware CSV Formula Injection Defense (`csvCell`)

- **Linked Audit IDs:** `QA-10`, `QA-11`, `R-08`, `DQ-12`
- **Classification:** Confirmed Security Gap / **`DEC-04 ACCEPTED (Option B) — implementation pending Phase 4 Authorization`**
- **Current Source Evidence (`v6.10.2`):**
  `src/util.js:71-74` (`csvCell`) ทำ quote-escaping (`"` -> `""`) และ `toCsv()` ใส่ UTF-8 BOM + `\r\n` (`QA-10`) แต่ยังไม่ป้องกันข้อความที่ขึ้นต้นด้วยอักขระสูตร (`=`, `+`, `-`, `@`, `\t`, `\r`) (`QA-11`)
- **ข้อกำหนด Type-Aware Handling (บังคับ — ห้ามแปลงเลขติดลบจริงเป็นข้อความมั่ว):**
  1. **ตรวจสอบชนิดข้อมูลต้นฉบับ (original value type) ก่อนแปลงเป็น string เสมอ**
  2. **Preserve legitimate numeric values:** ค่าตัวเลขจริง (เช่น JavaScript `number` `-150`, `-12.5` ในคอลัมน์จำนวนเงิน/แคลอรี/น้ำหนัก) **ต้อง serialize เป็น `-150` โดยไม่เติม prefix สำหรับ neutralize สูตร** (CSV เก็บข้อมูลเป็นข้อความ; การตีความเป็น numeric cell ต้องตรวจใน spreadsheet application)
  3. **Protect dangerous text values:** ค่าที่เป็น `string` (ข้อมูลข้อความจากผู้ใช้ เช่น `merchant`, `note`, `name`, `title`) และขึ้นต้นด้วย `=`, `+`, `-`, `@`, `\t`, หรือ `\r` ต้องผ่านการ neutralize; ต้องตรวจ leading whitespace/space-like controls/line-feed/carriage-return ที่อยู่ก่อนอักขระสูตรด้วย โดยตรวจหลังข้าม prefix ดังกล่าวแล้ว
  4. **Preserve normal text values:** ข้อความปกติและข้อความภาษาไทยยังคงสภาพอ่านได้สมบูรณ์ภายใต้ UTF-8 BOM + `\r\n`
- **Target Files / Symbols:** `src/util.js` (`csvCell`, `toCsv`), `src/expense.js`, `src/reports.js`, `src/foodHistory.js` (ตรวจทุกจุดที่ส่งออก CSV)
- **Acceptance Criteria:**
  - ค่าตัวเลข `-150` ส่งออกเป็น `-150` (ไม่ถูก escape เป็นข้อความสูตร)
  - ค่าข้อความอันตรายที่ขึ้นต้นด้วย `=`, `+`, `-`, `@`, `\t`, `\r` ถูก neutralize ก่อน quote-wrap
  - ภาษาไทย, Quote (`"`), Comma (`,`), UTF-8 BOM และ CRLF (`\r\n`) ถูกต้องตาม `QA-10`
- **Required QA Test Cases (`QA-P4-02-01` .. `QA-P4-02-08`):**
  1. Numeric `-150` is emitted unprefixed; verify spreadsheet interpretation separately
  2. Text beginning with `=` (เช่น `'=CMD|...'`)
  3. Text beginning with `+` (เช่น `'+SUM(1,2)'`)
  4. Text beginning with `-` (เช่น `'-2+3'` ที่เป็นชนิด string)
  5. Text beginning with `@` (เช่น `'@SUM(A1:A2)'`)
  6. Text containing leading `\t` or `\r`, plus policy-decision coverage for leading whitespace/line-feed
  7. Thai text & embedded quotes/commas
  8. UTF-8 BOM (`\uFEFF`) and CRLF (`\r\n`) line endings + external verification in **Excel, LibreOffice, and Apple Numbers (`DQ-12` — `NOT EXECUTED`)**
- **Dependencies:** `DEC-04 ACCEPTED`; implementation ยังต้องรอ Phase 4 authorization
