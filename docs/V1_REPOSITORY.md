# V1 Repository Layer

เอกสารนี้อธิบาย Repository Layer และ Firestore Adapter ชุดแรกของ Track Me V1

## โครงสร้าง

- `src/repositories/recordRepository.js` เป็น application-facing repository ทำหน้าที่ตรวจ UID, collection, record ID และ V1 schema ก่อนอ่านหรือเขียน
- `src/repositories/firestoreRecordStore.js` เป็น persistence adapter ที่ map ไปยัง `users/{uid}/{collection}/{recordId}`
- `src/migration/schema/v1.js` เป็นแหล่ง schema version ที่ repository ใช้ตรวจสอบ
- `src/migration/migrationValidator.js` เป็นตัวตรวจ record ก่อนเขียนและหลังอ่าน

## Contract

Repository รองรับ `list`, `get`, `create`, `update` และ `delete`. Adapter ต้อง scope ทุก reference ด้วย UID ที่ได้รับเป็น argument และไม่อ่าน UID จาก payload

การสร้างเอกสารผ่าน Firestore adapter ใช้ transaction เพื่อตรวจ ID ซ้ำและเขียนใน transaction เดียวกัน ส่วน update ปัจจุบันเป็น read-validate-write แบบแยกคำสั่ง จึงยังไม่ใช่ atomic compare-and-set และต้องเพิ่ม transaction update ก่อนนำไปใช้กับ workflow ที่มี concurrent writers

## Data safety

- Create ตรวจ V1 schema และ Firestore transaction ป้องกัน ID ซ้ำ
- Update ทำ merge กับ record ปัจจุบันและไม่อนุญาตให้เปลี่ยน `id` หรือ `schemaVersion`
- Read ตรวจ schema ก่อนส่งข้อมูลกลับ
- Error code ไม่บรรจุ record payload หรือข้อมูลส่วนบุคคล
- Adapter ยังคงอยู่หลัง Firestore Security Rules; client-side validation ไม่ได้แทน Rules

## ขอบเขตที่ยังไม่ปิด

การเพิ่ม adapter ไม่ได้หมายความว่า UI ทุก feature ถูกย้ายมาใช้ Repository แล้ว และไม่ได้ยืนยันว่าทุก collection มี V1 schema/migration mapping ครบถ้วน ต้องปิด collection coverage, atomic update/delete, migration integration และ feature wiring ก่อนรับรอง Functional V1.
