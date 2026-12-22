# V1 Repository Layer

เอกสารนี้อธิบาย Repository Layer และ Firestore Adapter ชุดแรกของ Track Me V1

## โครงสร้าง

- `src/repositories/recordRepository.js` เป็น application-facing repository ทำหน้าที่ตรวจ UID, collection, record ID และ V1 schema ก่อนอ่านหรือเขียน
- `src/repositories/firestoreRecordStore.js` เป็น persistence adapter ที่ map ไปยัง `users/{uid}/{collection}/{recordId}`
- `src/migration/schema/v1.js` เป็นแหล่ง schema version ที่ repository ใช้ตรวจสอบ
- `src/migration/migrationValidator.js` เป็นตัวตรวจ record ก่อนเขียนและหลังอ่าน

## Contract

Repository รองรับ `list`, `get`, `create`, `update` และ `delete`. Adapter ต้อง scope ทุก reference ด้วย UID ที่ได้รับเป็น argument และไม่อ่าน UID จาก payload

Create และ update ผ่าน Firestore adapter ใช้ transaction; update อ่าน record ปัจจุบันและตรวจ merged result ก่อนเขียนใน transaction เดียวกัน การลบตรวจ existence และลบใน transaction เดียวกัน Repository ปฏิเสธ adapter ที่ไม่มี atomic create/update/delete contract และไม่มี read-then-write fallback

## Data safety

- Create ตรวจ V1 schema และ Firestore transaction ป้องกัน ID ซ้ำ
- Update ทำ merge/validation ใน transaction กับ record ปัจจุบันและไม่อนุญาตให้เปลี่ยน `id` หรือ `schemaVersion`
- Delete ใช้ transaction คืน `true` เมื่อพบและลบ record; คืน `false` เมื่อไม่มี record
- Read ตรวจ schema ก่อนส่งข้อมูลกลับ
- Error code ไม่บรรจุ record payload หรือข้อมูลส่วนบุคคล
- Adapter ยังคงอยู่หลัง Firestore Security Rules; client-side validation ไม่ได้แทน Rules

## ขอบเขตที่ยังไม่ปิด

การเพิ่ม adapter ไม่ได้หมายความว่า UI ทุก feature ถูกย้ายมาใช้ Repository แล้ว และไม่ได้ยืนยันว่า end-to-end migration หรือ browser QA ผ่าน ต้องปิด feature wiring, atomic delete/transactional workflows และ integration tests ก่อนรับรอง Functional V1.

## State และ CSV continuation (2026-12-22)

- Preview food watchers รองรับผู้ฟังหลายรายและคืน disposer แยกต่อ subscription; `initPreviewStore()`/`resetPreviewStore()` ปิด watcher เก่าทั้งหมดเพื่อไม่ให้ callback ของหน้าจอเดิมทำงานต่อ
- `csvCell()` neutralizes ค่า text ที่เริ่มด้วย whitespace/control characters แล้วตามด้วย `=`, `+`, `-` หรือ `@`; ค่าตัวเลข JavaScript (รวมค่าติดลบ) ยังคงเป็นตัวเลขเดิม
- Unit tests ครอบคลุม teardown ของ watcher และ formula-like CSV text
- Functional V1 ยังไม่รับรอง: UI workflows ยังไม่ได้ย้ายเข้า repository อย่างเป็นระบบ และ Firestore Emulator integration ต้องรันให้ผ่านก่อนใช้เป็นหลักฐาน
