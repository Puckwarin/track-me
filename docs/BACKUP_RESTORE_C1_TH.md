# โครงสร้างสำรองและกู้คืน (C1)

## ขอบเขต

- Backup validity แยกจาก collection eligibility และ restore selection eligibility
- Preview ไม่ทับข้อมูลเดิมและไม่มีการ execute restore
- Unified pipeline เป็นแหล่งตัดสินใจเดียวสำหรับ Preview และ approved restore plan

## Backup validity

Envelope ต้องมี app, backup version, schema version, export date และ scope ที่ถูกต้อง Scope และข้อมูลที่ payload มีต้องตรงกัน Backup ที่ผิดโครงสร้างหรือ undeclared/missing collection ไม่สามารถสร้าง approved plan

## Collection eligibility

Collection ที่ไม่มี canonical schema หรือข้อมูล malformed/invalid/duplicate จะไม่ selectable Unsupported collections จะยังแสดงใน Preview แต่ไม่ถูกเขียน

## Approved plan

Execution รับเฉพาะ opaque approved plan ที่สร้างจาก unified pipeline ข้อมูล source ถูก clone และ plan ถูก deep-freeze/ตรวจ integrity Unknown field และ privileged ownership field ไม่ถูกเขียน; UID และ collection/destination derive จาก session และ collection/ID ที่อนุมัติเท่านั้น

## Skip และ Overwrite

Skip เป็นค่าเริ่มต้น Conflict ระบุตาม Document ID ไม่ใช้ array index การเปลี่ยนลำดับ existing/incoming ไม่เปลี่ยน identity Overwrite ต้องยืนยันจำนวน record ใหม่/existing/excluded/unsupported โดยชัดเจน

## Stale preview และ batch failure

ก่อน execute ระบบ re-check existing state และ session ถ้าสถานะเปลี่ยนให้สร้าง Preview ใหม่ หาก session เปลี่ยนระหว่าง batches จะหยุดและรายงานจำนวน batch/record ที่สำเร็จ ไม่ claim rollback ถ้ามี batch commit แล้ว batch ถัดไปล้มเหลวจะรายงาน partial batch failure

## Legacy

Legacy restore เดิมแยกและไม่อนุญาตให้ UI unified ใหม่ bypass ไปใช้ sanitizer path โดยตรง Compatibility ที่ไม่มี migration/validation ที่ชัดเจนไม่ถือว่ารองรับ
