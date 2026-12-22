# V1 Repository Contract

เอกสารนี้อธิบาย Repository Layer ชุดแรกของ Track Me V1

## ขอบเขต

`src/repositories/recordRepository.js` เป็น application-facing repository ที่บังคับใช้ V1 schema ก่อนเขียน และตรวจสอบข้อมูลที่อ่านกลับจาก persistence adapter ทุกครั้ง รองรับ `list`, `get`, `create`, `update` และ `delete`.

## ข้อกำหนดของ Store Adapter

Adapter ที่ส่งให้ `createRecordRepository(store)` ต้องมีเมธอด:

- `list(uid, collection)`
- `get(uid, collection, id)`
- `set(uid, collection, id, record)`
- `delete(uid, collection, id)`

Adapter ต้อง scope path ด้วย UID ที่ได้รับทุกครั้ง ห้ามใช้ UID จาก payload และต้องไม่เปลี่ยน document ID เอง

## ความปลอดภัยและ Data Integrity

- ทุก operation ต้องมี UID ที่ไม่ว่างและ collection ต้องอยู่ใน `SCHEMA_V1`.
- Create ตรวจ V1 schema และปฏิเสธ ID ซ้ำแทนการ overwrite เงียบ ๆ.
- Update ทำ merge กับ record ปัจจุบันและไม่อนุญาตให้เปลี่ยน `id` หรือ `schemaVersion`.
- Read ตรวจ schema ก่อนส่งข้อมูลกลับให้ caller.
- Error ใช้รหัสที่ไม่บรรจุข้อมูล record หรือข้อมูลส่วนบุคคล.

## สถานะการเชื่อมต่อ

Repository contract นี้เป็น foundation slice เท่านั้น ไม่ได้หมายความว่า UI ทุก feature ถูกย้ายมาใช้ Repository แล้ว ต้องเชื่อม adapter จริงและย้าย feature ทีละ workflow พร้อม integration tests ก่อนประกาศ V1 complete.
