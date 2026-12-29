# V1 Repository Layer

เอกสารนี้อธิบาย Repository Layer และ Firestore Adapter ชุดแรกของ Track Me V1

## โครงสร้าง

- `src/repositories/recordRepository.js` เป็น application-facing repository ทำหน้าที่ตรวจ UID, collection, record ID และ V1 schema ก่อนอ่านหรือเขียน
- `src/repositories/firestoreRecordStore.js` เป็น persistence adapter ที่ map ไปยัง `users/{uid}/{collection}/{recordId}`
- `src/migration/schema/v1.js` เป็นแหล่ง schema version ที่ repository ใช้ตรวจสอบ
- `src/migration/migrationValidator.js` เป็นตัวตรวจ record ก่อนเขียนและหลังอ่าน

## Contract

Repository รองรับ `list`, `get`, `create`, `createMany`, `mutateMany`, `replace`, `upsert`, `update` และ `delete`. Adapter ต้อง scope ทุก reference ด้วย UID ที่ได้รับเป็น argument และไม่อ่าน UID จาก payload

Create และ update ผ่าน Firestore adapter ใช้ transaction; create/update/replace normalize `Date` และ Firestore Timestamp เป็น UTC ISO string ตาม V1 contract ก่อนตรวจ schema, update อ่าน record ปัจจุบันและตรวจ merged result ก่อนเขียนใน transaction เดียวกัน การลบตรวจ existence และลบใน transaction เดียวกัน Repository ปฏิเสธ adapter ที่ไม่มี atomic create/update/delete contract และไม่มี read-then-write fallback

## Data safety

- Create ตรวจ V1 schema และ Firestore transaction ป้องกัน ID ซ้ำ
- Update ทำ merge/validation ใน transaction กับ record ปัจจุบันและไม่อนุญาตให้เปลี่ยน `id` หรือ `schemaVersion`
- Delete ใช้ transaction คืน `true` เมื่อพบและลบ record; คืน `false` เมื่อไม่มี record
- Replace ตรวจ V1 schema ก่อนแทนที่ document ด้วย record เต็ม เหมาะกับฟอร์มรายวันที่ใช้ document ID เดิมและบันทึกซ้ำแบบ replace
- Upsert merge patch กับ V1/legacy record ภายใน transaction; ใช้กับ sleep/steps document ที่รวมหลายชนิดข้อมูลใน document ID ตามวัน
- CreateMany ตรวจ V1 schema และ ID ซ้ำก่อนใช้ transaction อ่าน ID ทุกตัวแล้วเขียนทั้งชุด; จำกัดไม่เกิน 450 records ต่อ transaction เพื่อเว้นพื้นที่จาก Firestore limit
- MutateMany ตรวจ schema ของ create/replace/update ทุก operation ก่อนเริ่ม transaction แล้วอ่าน create/update/delete targets ก่อนเขียน; operation ไม่เกิน 450 รายการต่อ transaction และล้มเหลวทั้งชุดหาก ID ซ้ำ, create ชน ID หรือ update/delete target หาย
- Read ตรวจ schema ก่อนส่งข้อมูลกลับ
- Error code ไม่บรรจุ record payload หรือข้อมูลส่วนบุคคล
- Adapter ยังคงอยู่หลัง Firestore Security Rules; client-side validation ไม่ได้แทน Rules

## ขอบเขตที่ยังไม่ปิด

การเพิ่ม adapter ไม่ได้หมายความว่า UI ทุก feature ถูกย้ายมาใช้ Repository แล้ว และไม่ได้ยืนยันว่า end-to-end migration หรือ browser QA ผ่าน ต้องปิด feature wiring, atomic delete/transactional workflows และ integration tests ก่อนรับรอง Functional V1.

## การต่อระบบ Repository (2026-12-22)

- `mutateMany(uid, operations)` ตรวจ schema ของทุก record ก่อนเริ่ม แล้วทำ create/replace/update/delete ภายใน Firestore transaction เดียว จำกัด 450 operations ต่อครั้ง และยกเลิกทั้งชุดเมื่อเป้าหมาย update/delete ไม่มีหรือ create ชน ID
- Food import ที่เขียน `food_records` และ `custom_foods` ใช้ transaction เดียวเมื่อชุดข้อมูลมีไม่เกิน 450 รายการ หากเกินจำนวนนี้ ระบบส่งเป็นหลาย transaction ตามลำดับ; ชุดก่อนหน้าที่สำเร็จจะยังอยู่เมื่อชุดถัดไปล้มเหลว จึงต้อง retry โดยใช้ deterministic IDs และ duplicate protection
- Food history, Hiwpinto, profile meal updates, expense bulk settings และ backup restore ใช้ Repository แล้ว; backup restore รายงานจำนวน transaction ที่สำเร็จก่อนเกิดข้อผิดพลาด และ retry ด้วยแผนเดิมจะตรวจ duplicate/existing state ก่อนเขียน
- การยืนยัน recurring expense สร้าง `expense_records` และอัปเดต `settings` ใน transaction เดียว ส่วนการทำเครื่องหมาย migrated legacy expense ทำหลังสร้างรายการและใช้ upsert แยกต่อเอกสารเพื่อให้ retry ได้
- AI Assistant, Assistant Notes, reminders และ onboarding/profile persistence ใช้ Repository; runtime error reports ส่งผ่าน `createRuntimeErrorSink` ไปยัง `firestoreRecordStore.createRuntimeErrorLogs` เพื่อเขียนแบบ create-only batch ลง `users/{uid}/runtime_error_logs` (5 allowlisted keys โดยไม่เขียนเข้า `settings` และไม่รวมใน `backup.js`)
- direct Firestore access ที่ยังมีใช้กับ real-time subscriptions ใน `sync.js`, UI watchers ใน `app.js`, และ export/backup queries ซึ่งยังถูกจำกัดด้วย UID ของ session; `migrate.js` เป็นหน้าประวัติที่ไม่ถูก mount และ Rules ปฏิเสธการอ่าน legacy root collections
- `migrate.js` ถูกย้ายเป็น archived planning module ที่ mount หน้าระงับเท่านั้น โดยไม่มี legacy-root read/write หรือ commit operation ให้ application invoke; การ import จาก tests เหลือเฉพาะ planning helpers และ regression ที่ยืนยันไม่มี writes

Functional V1 ยังไม่ถือว่าครบจากเอกสารส่วนนี้เพียงอย่างเดียว; work package นี้ปิดเฉพาะ persistence audit, Emulator และ legacy fixture coverage ตามขอบเขตที่ระบุ

## Legacy fixture matrix (อัปเดต 2026-12-23)

`src/migration/migration.test.js` ทดสอบ synthetic fixtures ครบทั้ง 18 collections จาก `src/collections.js` โดยใช้ mappings ใน migration registry และ field models ที่มีอยู่ใน sanitizer/feature code ก่อนหน้า ทุกแถวทดสอบ deterministic repeat, V1 output validation, preservation ของ mapped fields, unknown field ที่ย้ายเข้า `legacyFields`, malformed ID reporting และ duplicate ID reporting เพิ่มเติมมี test สำหรับ null/empty values, nested objects/arrays, malformed dates/timestamps และ timestamp mapping ใน collection ที่รองรับ

Firestore Emulator บน OpenJDK 21 `21.0.13.1` ผ่าน 15 tests ด้วย emulator exec ของ `src/firestoreRules.test.js` และ `src/persistenceIntegration.test.js` โดยใช้ project `track-me-rules-test` และข้อมูล synthetic เท่านั้น; การรันครั้งล่าสุดหลังปิด legacy write path นี้ผ่าน emulator เดิม 15/15

ผล unit ล่าสุด: `npm test` ผ่าน 479 tests และ skipped 15; `npm run lint`, `npm run lock:check` และ `npm run build` ผ่าน

| Collection | Fixture | ผลทดสอบ |
|---|---|---|
| `food_records` | วันที่, `meal_type`, nutrition, legacy timestamp | ผ่าน |
| `period_records` | start, null end, flow, timestamp | ผ่าน |
| `body_records` | date, weight, steps, timestamp | ผ่าน |
| `symptom_records` | date, nested symptoms, mood, timestamp | ผ่าน |
| `custom_foods` | name, brand, nutrition | ผ่าน |
| `skincare_products` | opened date, PAO, text ingredients | ผ่าน |
| `skin_records` | date, nested symptoms, result | ผ่าน |
| `ingredient_blacklist` | text ingredients, updatedAt | ผ่าน |
| `pet_profiles` | weight, history array, timestamp | ผ่าน |
| `pet_care_records` | pet reference, date, type, due-time | ผ่าน |
| `pet_food_records` | pet reference, date, grams | ผ่าน |
| `tracked_products` | category, quantity, null dates | ผ่าน |
| `replacement_records` | date, null nextDate, done flag | ผ่าน |
| `workout_records` | date, type, sections object, sets array | ผ่าน |
| `workout_templates` | name, type, sections object | ผ่าน |
| `expense_records` | date, amount, category, type | ผ่าน |
| `settings` | รูปแบบ profile แบบ flat เดิม ถูกย้ายเข้า `profile` object | ผ่าน |
| `lab_records` | date, marker, numeric value | ผ่าน |

ข้อจำกัด: fixtures เป็น synthetic records ที่อิง transformation, previous sanitizer และ field usage ใน repository history; ไม่ได้ตรวจเทียบกับชุดข้อมูล Production/ผู้ใช้จริง และไม่ใช่หลักฐานว่าทุกรูปแบบที่เคยถูกใช้ในทุก installation มี mapping แล้ว.

## State และ CSV continuation (2026-12-22)

- Preview food watchers รองรับผู้ฟังหลายรายและคืน disposer แยกต่อ subscription; `initPreviewStore()`/`resetPreviewStore()` ปิด watcher เก่าทั้งหมดเพื่อไม่ให้ callback ของหน้าจอเดิมทำงานต่อ
- `csvCell()` neutralizes ค่า text ที่เริ่มด้วย whitespace/control characters แล้วตามด้วย `=`, `+`, `-` หรือ `@`; ค่าตัวเลข JavaScript (รวมค่าติดลบ) ยังคงเป็นตัวเลขเดิม
- Unit tests ครอบคลุม teardown ของ watcher และ formula-like CSV text
- Functional V1 ยังไม่รับรอง: UI workflows ยังไม่ได้ย้ายเข้า repository อย่างเป็นระบบ แม้ Rules/Persistence Emulator integration ที่มีอยู่จะผ่านแล้ว

## Food workflow integration (2026-12-22)

- **จากเดิม:** Food date-range read และ food record create/update/delete เรียก Firestore SDK โดยตรง; Hiwpinto custom-food save ก็เขียน Firestore โดยตรง
- **เป็นแบบใหม่:** Food date-range read, live snapshot decode, food/custom-food create/update/delete, Period create/end-update/delete, daily symptom/skin replace/delete, body measurement create, sleep/steps upsert/delete และ Reports range reads (อาหาร/อาการ/ออกกำลังกาย) ผ่าน V1 Repository; live listeners ยังใช้ `sync.watch()` เพื่อคง auth-epoch cancellation และ lifecycle เดิม แล้วส่ง snapshot เข้า repository decoder เพื่อ validate/แปลง legacy record
- Laboratory record create/delete และ bulk scan/paste imports ใช้ V1 Repository; bulk import ตรวจ schema และ duplicate IDs ภายใน Firestore transaction ต่อชุดไม่เกิน 450 records
- Inventory stock create/update/delete, scan import และ ingredient blacklist replace ใช้ V1 Repository; scan import validate records ก่อน persistence โดย bulk create ใช้ transaction ส่วนการ merge กับรายการเดิมทำ update ผ่าน Repository ทีละ record
- Expense record create/update/delete และ statement/import bulk creates ใช้ V1 Repository; settings สำหรับ recurring plans และ legacy monthly documents ยังมี direct settings writes แยกอยู่
- Workout record/template create/update/delete และ imported workout/template creates ใช้ V1 Repository; active workout and history UI retain their existing auth epoch checks and submit locks
- Pet profile, pet food and pet care records รวมถึง pet food scan imports ใช้ V1 Repository; optimistic daily care updates ยังคง behavior เดิม พร้อมเก็บ/คืน local state เมื่อ write ล้มเหลว
- Planner settings replace และ workout status/date updates ใช้ V1 Repository; เพิ่ม `settings.altAnchor` ใน schema และ migration เพื่อรองรับ Planner field ที่มีใช้งานจริง
- Push settings เขียนผ่าน atomic Repository upsert; V1 settings schema/migration รองรับ enabled, hideDetails, period reminder days และ subscription arrays
- Firestore record ID เป็นแหล่งอ้างอิงหลักเมื่ออ่าน แม้ document payload จะมี `id` ที่ไม่ตรงกัน; legacy food nutrients ที่รองรับคงอยู่ และ unknown fields เก็บใน `legacyFields`
- ทดสอบ `foodService → repository → synthetic store` ด้วย synthetic UID/records; Emulator repository CRUD, concurrent update, duplicate create และ cross-account access มี coverage แยก
- **ยังไม่ครอบคลุม:** UI writes แบบ batch/import/combined food+library paths และ feature modules อื่นยังมี direct Firestore calls; การย้าย UI เข้าสู่ V1 Repository จึงยังไม่เสร็จ
