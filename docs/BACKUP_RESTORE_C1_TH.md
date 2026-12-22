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

# C2: Integrity และ Execution Hardening

- จากไฟล์สำรอง → ตรวจ Preview จาก payload snapshot → ตรวจความตรงกับ caller preview → สร้าง approved plan → preflight/stale state → batch execution
- `createApprovedRestorePlan()` จะ recompute authoritative preview จาก defensive snapshot; preview จาก payload อื่นและ forged/mutated preview จะถูกปฏิเสธ
- Plan เป็น opaque object ผ่าน WeakMap/deep freeze/integrity JSON ไม่ใช่ cryptographic hostile-tamper-proof boundary
- Execution reserve plan state แบบ synchronous; concurrent invocation ครั้งที่สองจะถูก duplicate submission
- Preflight ดึง existing state ใหม่และตรวจ session ระหว่าง reads; ถ้าสถานะ conflict เปลี่ยน จะ stale_plan
- Batch commit ตรวจ session ก่อนและหลัง commit; หาก session เปลี่ยนระหว่าง batch จะหยุด batch ถัดไปและไม่ claim rollback
- Race window ระหว่าง preflight กับ batch commit ยังคงมี; implementation ไม่ claim atomic stale-state protection และยังไม่ได้ใช้ Firestore transaction หากต้องการจะทดแทน batch architecture ทั้งหมดหรือรัน precondition เพิ่ม
- Unknown/privileged ownership fields ไม่ถูก canonical write; destination derive จาก UID/session + collection/ID ที่อนุมัติ
- Skip/Overwrite ใช้ Document ID matching; Overwrite ต้อง explicit และตรวจ stale state
- Batch partial failure รายงาน completed batches/records ตามที่ทราบ และไม่ claim success แบบสมบูรณ์
