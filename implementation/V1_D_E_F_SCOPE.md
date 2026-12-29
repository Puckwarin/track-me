# Track Me V1 — Work Package D+E+F Scope & Authorization

**สถานะ:** OWNER-AUTHORIZED — IMPLEMENTATION IN PROGRESS  
**วันที่อนุมัติ:** 2026-12-22  
**Branch:** `work/d-e-f-v1-2026-12-22`

## 1. Owner authorization

เมื่อวันที่ 2026-12-22 เจ้าของโปรเจกต์ยืนยันให้ถือ Work Package **D+E+F (Full System Build V1)** เป็นขอบเขตการ Implement ใหม่ โดยอนุญาตให้ดำเนินการต่อเนื่องจนจบโดยไม่ต้องขออนุมัติซ้ำระหว่าง Phase หรืองานย่อย

## 2. V1 scope override

เอกสารนี้เป็น **V1 scope override เฉพาะ Work Package D+E+F เท่านั้น** และมีอำนาจเหนือข้อจำกัด Phase 3–6 ใน `implementation/MASTER_INSTRUCTIONS.md` เฉพาะส่วนที่จำเป็นต่อการส่งมอบ Track Me V1

อนุญาตให้แก้ไขโค้ดจริงในส่วน:
- Data Model, schema validation และ Migration/Backward Compatibility
- Application Architecture, Model/Validation/Repository และ persistence integration
- Preview/State Architecture, lifecycle, subscription teardown และ cross-module refresh
- Reports, CSV Export และ export security
- UX และ workflows ที่จำเป็นต่อ V1
- Tests, integration harnesses และเอกสารประกอบ

ไม่จำเป็นต้องรักษาลำดับ Phase เดิม หากการจัดลำดับใหม่ช่วยให้ส่งมอบ V1 ได้เร็วขึ้น โดยต้องรักษา data integrity, account isolation และ compatibility

## 3. Safety constraints that remain in force

การ override นี้ **ไม่ยกเลิกข้อกำหนดความปลอดภัยทั่วไป** และไม่อนุญาตให้:
1. แก้ไข Production Firebase Rules, IAM หรือข้อมูล Production
2. Deploy ระบบหรือ Production resources
3. Push, Merge หรือสร้าง release/tag ที่เปลี่ยนสถานะการเผยแพร่ โดยไม่มี Owner approval แยก
4. เปิดเผย secrets, credentials, API keys, UID จริง หรือข้อมูลส่วนบุคคล
5. ทำ destructive migration หรือ cleanup โดยไม่มี backup/rollback ที่พิสูจน์ได้

การทดสอบ Migration และ Backward Compatibility ต้องใช้ Synthetic/Mock data หรือ Emulator เท่านั้น ห้ามใช้ข้อมูล Production

## 4. Definition of Done

V1 จะถือว่าส่งมอบได้เมื่อมีหลักฐานครบทุกข้อ:
- [ ] Data Model ครอบคลุม collection และ entity ที่ V1 ใช้จริง พร้อม validation ที่สอดคล้องกัน
- [ ] Migration เป็น deterministic, idempotent ตาม contract, เก็บ ID และข้อมูล legacy ที่ยังไม่ map และมี backup/rollback strategy
- [ ] Workflow จริงของแอปใช้ Model → Validation → Repository → Persistence ไม่ใช่เฉพาะ repository ที่แยกทดสอบ
- [ ] Preview/State lifecycle, unsubscribe/teardown และ refresh behavior ทำงานสอดคล้องกัน
- [ ] Reports และ CSV Export ทำงานจริง พร้อมป้องกัน formula injection โดยไม่ทำลายค่าตัวเลขติดลบ
- [ ] ฟีเจอร์ V1 ที่ประกาศรองรับมี end-to-end workflow; ไม่มีปุ่ม/หน้าจอ placeholder ที่นับเป็น completed
- [ ] Unit, integration, migration, compatibility, lint, lockfile และ production build checks ผ่าน หรือมี blocker ที่อธิบายพร้อม evidence
- [ ] QA checklist, implementation log, README/CHANGELOG และเอกสาร V1 ที่เกี่ยวข้องตรงกับ source จริง
- [ ] ไม่มี Production mutation, deployment, push หรือ merge

## 5. Evidence and reporting rules

ใช้สถานะทดสอบ `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`, `NOT APPLICABLE` เท่านั้น พร้อมระบุ environment และข้อจำกัด ห้ามอนุมาน PASS จากการอ่านโค้ดหรือจาก CI ที่ทดสอบคนละ commit

CI success เป็นเพียงหลักฐานของ checks ที่ CI รันจริง ไม่ใช่หลักฐานว่า V1 functional workflows ครบ ต้องมี workflow/integration evidence เพิ่มเติม

## 6. Current known baseline (not acceptance)

ณ วันที่จัดทำเอกสาร:
- Branch มี V1 schema/migration registry และ repository foundation บางส่วน
- CI run `#285` บน commit `1a1d208f413b24d8867b922a8524e3a2f763f4f1` ผ่าน jobs ที่ระบุใน Actions แต่ยังไม่ใช่ V1 acceptance
- `docs/V1_DATA_MODEL_MIGRATION.md` ระบุชัดว่า UI ยังไม่ได้ย้ายทุก workflow ไปใช้ V1 repository
- `docs/V1_REPOSITORY.md` ระบุว่า update/delete และ end-to-end integration ยังมีข้อจำกัด
- ยังต้อง audit และ implement feature wiring, preview/state, reports/export และ E2E coverage ตาม Definition of Done

## 7. Relationship to MASTER_INSTRUCTIONS.md

ข้อกำหนดใน `implementation/MASTER_INSTRUCTIONS.md` ยังคงมีผลทั้งหมด ยกเว้น stop-gates ของ Phase 3–6 ที่ขัดกับ V1 scope นี้และเฉพาะขอบเขตที่จำเป็นต่อ D+E+F เท่านั้น ข้อห้าม Production Rules/IAM/data changes, deployment, push และ merge ยังคงมีผลโดยไม่มีข้อยกเว้น
