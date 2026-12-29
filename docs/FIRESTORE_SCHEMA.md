# โครงสร้างข้อมูล Firestore

## ขอบเขตการเข้าถึง

ข้อมูลบัญชีอยู่ใต้ `users/{uid}/{collection}/{recordId}` โดยตรง ไม่มี subcollection ซ้อนในปัจจุบัน ผู้ใช้ที่ล็อกอินเข้าถึงได้เฉพาะเอกสารใต้ UID ของตนเองและ collection ที่ระบุใน `firestore.rules`; `runtime_error_logs` เป็น path พิเศษที่อนุญาตสร้างได้อย่างเดียว

**สถานะสำคัญ: เอกสารนี้อธิบายกฎใน Repository (`firestore.rules`) ไม่ใช่การยืนยันว่า Production deploy ใช้กฎชุดเดียวกัน**

### Production Rules snapshot (read-only)

ตรวจอ่านกฎ Production ของ Firebase project `trackme-2829` เมื่อ 2026-12-09 13:50:29 UTC (20:50:29 เวลาไทย) ผ่าน Firebase read-only access; snapshot ไม่มี release version ID และมี SHA-256:

`25a137f3d586063d45e749245b2803c96bbf14687f034831c4fb518b817c08c4`

ณ เวลาที่ตรวจ Production อนุญาต read/delete เฉพาะเจ้าของใน 18 collections ที่ระบุ; create/update เฉพาะเจ้าของและจำกัดเอกสารไม่เกิน 30 fields. แต่ **Production snapshot ยังไม่มี** `validCommonFieldTypes` และ helper ตรวจชนิด common fields ใน Repository Rules และไม่มี matcher พิเศษสำหรับ `runtime_error_logs`; path ดังกล่าวจึงไม่อยู่ใน allowlist และ client write ถูกปฏิเสธตามกฎ Production snapshot. SHA-256 ของ `firestore.rules` ใน Repository ณ เวลาตรวจคือ `c132ba01f75aae39119306b6a90b0c85ff24df8b23cf1a52e34f26aa817c34e1`.

ดังนั้นอย่าใช้คำว่า “Production Rules” แทนกฎในไฟล์ Repository และอย่า deploy กฎใหม่จนกว่าจะตรวจ compatibility ของเอกสาร Production เดิม โดยเฉพาะ `settings`, ทดสอบ Rules/Emulator และผ่านการอนุมัติจาก Project Owner. Snapshot นี้เป็นหลักฐาน ณ เวลาที่ระบุเท่านั้น; ต้องอ่าน Production ซ้ำก่อนการ deploy จริง.

### Repository Rules (candidate; not evidence of Production deployment)

กฎใน `firestore.rules` ของ branch นี้อนุญาต read/delete เฉพาะเจ้าของใน collection ที่รู้จัก; create/update เฉพาะเจ้าของ, จำกัดเอกสารไม่เกิน 30 fields และตรวจชนิดข้อมูล common fields ระดับบนสุด เช่น วันที่/ชื่อ/หมวด/สถานะ, timestamp/string สำหรับเวลา, ตัวเลข, boolean และ map; `uid` ถ้ามีต้องตรงกับ UID ใน path. `runtime_error_logs` มี matcher แยกที่ตรวจ field allowlist, category/source/code และเวลา; client สร้างได้อย่างเดียว.

Repository Rules ไม่ใช่ allowlist ของทุกฟิลด์, ไม่ตรวจ required fields หรือโครงสร้างภายในของ map/list อย่างครบถ้วน และไม่ใช่การตรวจความถูกต้องเชิงธุรกิจ; `src/schema.js` sanitize และตรวจความถูกต้องของวันที่ตามปฏิทินจริง (`validCalendarDate`), ช่วงตัวเลข/จำนวนเงิน และโครงสร้างฟิลด์ตอน import/restore/migration.

## Collections และ field types

วันที่ที่ใช้ค้นหา/เป็น document ID เก็บเป็น string รูปแบบ `YYYY-MM-DD` (และตรวจด้วย `isValidCalendarDate` / `validCalendarDate` ใน `src/schema.js` รวมถึงแผน/สถานะ/วันย้ายใน `settings`); `createdAt`/`updatedAt` ส่วนใหญ่เป็น Firestore Timestamp (Rules รองรับ string สำหรับข้อมูลเดิมบางส่วน) ตัวเลขเป็น `number`/integer ตามความหมาย, ค่าที่ไม่ได้ระบุอาจเป็น `null` หรือไม่มี field. ตารางแสดงฟิลด์หลัก ไม่ใช่ allowlist ครบทุกฟิลด์; sanitizer ของ collection ใน `src/schema.js` เป็นรายละเอียดสำรอง/กู้คืนที่แน่นอนกว่า.

| Collection | Fields หลักและชนิด | รูปแบบเอกสาร/หมายเหตุ |
|---|---|---|
| `food_records` | `date`, `meal`, `meal_type` (legacy), `name`: string; `calories`, `protein`, `carbs`, `fat`, `sugar`, `sodium`, `quantity`, `gramsPerUnit`, `weighedGrams`, `edibleFraction`, `edibleGrams`, `edibleUnitGrams`: number; `portionUnit`, `edibleFractionSource`, `copiedFrom`: string; `unitNutrition`: map; `customFoodId`: string (optional); `createdAt`, `updatedAt`: timestamp | หนึ่งเอกสารต่อรายการอาหาร; มี portion/weight/edible fraction, `copiedFrom` และ `customFoodId` optional; ค้นด้วย `date` |
| `period_records` | `start`: string; `end`: string/null; `flow`, `note`: string; `createdAt`, `updatedAt` (optional): timestamp | ช่วงประจำเดือนหนึ่งรายการต่อเอกสาร; บังคับปฏิทินจริง (`validCalendarDate`) และ `end >= start` ทั้งใน `src/period.js` และ `src/schema.js` |
| `body_records` | `date`: string; `weight`, `bust`, `waist`, `hip`, `arm`, `thigh`, `sleepHours`, `distanceKm`: number/null; `sleepMinutes`, `deepSleepMin`, `lightSleepMin`, `remSleepMin`, `steps`, `activeKcal`: integer/null; `bedTime`, `wakeTime`, `source`, `note`: string; `createdAt`, `updatedAt`: timestamp | ใช้เก็บทั้งสัดส่วนร่างกายและการนอน/ก้าวเดิน (เช่น `zepp_YYYY-MM-DD`, `source`: `manual` / `zepp` / `zepp_csv` / `zepp_ai` / `zepp_scan`) โดยตรวจ `validCalendarDate` |
| `symptom_records` | `date`: string; `symptoms`: map ของ integer 0–3; `mood`, `stress`: integer 1–5; `note`: string; `updatedAt`: timestamp | ใช้ `YYYY-MM-DD` เป็น document ID |
| `custom_foods` | `name`, `brand`, `unit`, `category`: string; สารอาหาร/portion: number; `favorite`: boolean; `hiwpinto`: map; `createdAt`, `updatedAt` (optional): timestamp | อาหารกำหนดเองและข้อมูล portion/Hiwpinto |
| `skincare_products` | `name`, `ingredients`, `pros`, `cons`: string; `openedDate`, `expiryDate`: string/null; `paoMonths`: integer/null; `createdAt`: timestamp | คอลเล็กชันเดิม (legacy only — ไม่มี active UI writer ใหม่แล้ว; หน้าสต๊อกอ่าน/ลบ/กู้คืนได้ ส่วนรายการใหม่เขียนลง `tracked_products`) |
| `skin_records` | `date`: string; `symptoms`: map ของ integer 0–3; `result`: string; `updatedAt`: timestamp | ใช้วันที่เป็น document ID |
| `ingredient_blacklist` | `ingredients`: string; `updatedAt`: timestamp | โดยทั่วไปเป็นเอกสารตั้งค่ารายการเดียว |
| `pet_profiles` | `name`, `kind`, `lifeStage`: string; `birthDate`: string/null; `weightKg`: number; `weightHistory`: array ของ `{date: string, weightKg: number}`; timestamps | โปรไฟล์สัตว์เลี้ยงและประวัติน้ำหนัก |
| `pet_care_records` | `petId`, `type`, `category`, `recordKind`: string; `date`, `nextDate`: string/null; `dueTime`: string; `done`: boolean; `rule`, `symptoms`: map; `value`: number/null; `createdAt`, `updatedAt`: timestamp | นัด/การดูแลสัตว์เลี้ยง และบันทึกอาการรายวัน (`recordKind: 'symptom'` พร้อม `symptoms` 0–3 และอุณหภูมิ °C `value`) |
| `pet_food_records` | `petId`, `name`, `allergy`, `note`: string; `date`: string; `grams`, `kcalPer100`: number; `createdAt`: timestamp | หนึ่งเอกสารต่อรายการอาหารสัตว์เลี้ยง |
| `tracked_products` | `name`, `category`, `unit`: string; `quantity`, `lowAt`: number; วันที่เปิด/หมดอายุ: string/null; `lowDismissed`: boolean; timestamps | สต๊อก/ของใช้และการเตือน |
| `replacement_records` | `name`, `category`: string; `date`, `nextDate`: string/null; `repeatMonths`, `intervalDays`, `remindDays`: number; `done`: boolean; `rule`: map; timestamps | ประวัติเปลี่ยนของและนัดหมาย (เขียนจาก `remindLog.js`, `reminders.js` และ `aiAssistant.js`) |
| `workout_records` | `date`, `type`, `status`, `intensity`, `completionStatus`, `effortLevel`, `postSymptom`, `nextDayRecovery`, `nextDayRecoveryDate`, `feeling` (legacy), `reflectionNote`: string; `durationMin`, `estKcal`, `volumeKg`, `completedSetCount`, `sessionRpe`: number; `sections`: map ของ arrays; `performedSets` (รวม `repUnit`: `'reps' \| 'sec' \| 'min'`), `exerciseFeedback` (เฉพาะท่าหลัก): array ของ maps; timestamps | แผน ผลที่ทำจริง (นับเซตท่าหลัก), การประเมินรายท่า RPE/RIR + สรุปเซสชัน และการฟื้นตัวในวันถัดไปที่ผูกกับวันที่ออกกำลังกาย |
| `workout_templates` | `name`, `type`, `muscleGroup`: string; `durationMin`: number/null; `sections`: map ของ arrays; `createdAt`, `updatedAt` (optional): timestamp | เทมเพลตและท่าออกกำลังกาย |
| `lab_records` | `date`, `name`, `unit`, `note`: string; `value`, `refLow`, `refHigh`: number/null; `createdAt`: timestamp | หนึ่งเอกสารต่อผลตรวจ |
| `expense_records` | `type`, `category`, `merchant`, `note`: string; `amount`: positive number; `date`: string; `time`: string/null; `source`: string (`manual`, `slip_ocr`, `statement`, `recurring`); `createdAt`: timestamp หรือ ISO string | หนึ่งเอกสารต่อรายรับ/รายจ่าย/โอน; ID เดิมคงที่เพื่อให้ migration ทำซ้ำได้ |
| `settings` | fields ขึ้นกับ document ID; โปรไฟล์ใช้ strings/numbers/arrays; Planner ใช้ arrays/maps; งบ/กฎ/รายการประจำ/โน้ต/ข้อเสนอแนะใช้เอกสารแบบมี `kind` | ดู document IDs ด้านล่าง |
| `runtime_error_logs` | `category`, `source`, `code`: string; `occurredAt`, `receivedAt`: timestamp | เจ้าของสร้างได้เท่านั้น; แอปอ่าน/แก้ไข/ลบไม่ได้ |

### เอกสารภายใน `settings`

- `profile`: เพศ ปีเกิด ส่วนสูง/น้ำหนัก เป้าหมาย และมื้ออาหาร
- `planner`: routines, doneMap, moves (การย้ายวันเฉพาะสัปดาห์), skips (การข้าม/นำออกเฉพาะวัน), extras และ anchor ของแผนรายสัปดาห์
- `push`: ข้อมูล Push subscription เฉพาะเครื่อง; ห้ามส่งออกผ่าน backup
- `expense_rules`: กฎหมวดหมู่แบบ legacy; ยังอ่านได้เพื่อรองรับข้อมูลเดิม
- `expense_rule_{hash}`: `{kind: 'expense_rule', keyword, category, updatedAt}`; กฎจาก manual expense และ Statement import แยกเอกสารต่อ keyword เพื่อหลีกเลี่ยงเขียนทับรายการอื่นจากข้อมูล stale
- `expense_budget_{hash}`: `{kind: 'expense_budget', category, amount, updatedAt}`; งบต่อหมวดใช้เทียบกับรายจ่ายของเดือนที่เลือก
- `expense_recurring_{hash}`: `{kind: 'expense_recurring', planId, merchant, amount, category, frequency, nextDate, dayOfMonth, note, createdAt, updatedAt}`; `frequency` เป็น `monthly` หรือ `yearly` และการสร้าง `expense_records` ต้องยืนยันจากผู้ใช้
- `note_{id}`: `{kind: 'assistant_note', name, category, note, date, source, createdAt, updatedAt}`; โน้ตส่วนตัวที่จดผ่าน AI Assistant หรือหน้าต่างโน้ต (`SANITIZERS.settings` รองรับฟิลด์ `title` เดิมตอนกู้คืนโดยแปลงเป็น `name`)
- `feedback_{id}`: `{kind: 'user_feedback', category, value, note, type, date, status, source, createdAt, updatedAt}`; ข้อเสนอแนะ/รายงานปัญหาจากผู้ใช้ (`source` รองรับ `'manual' | 'assistant' | 'ui'`, และรองรับฟิลด์ `message` เดิมตอนกู้คืน)
- `exp_YYYY-MM`: เอกสารค่าใช้จ่ายแบบเก่า เก็บไว้ระหว่าง migration และไม่ใช่ปลายทางใหม่

การรวมหลายกลุ่มไว้ใน `settings` เป็นรูปแบบเดิมที่แยกด้วย document ID; ยังไม่ย้ายไป collection ใหม่ เพราะต้องมี migration/ช่วงรองรับย้อนหลังและยังไม่มีเหตุผลด้านสิทธิ์ที่จำเป็นต้องเปลี่ยน path การย้ายรายจ่ายไป `expense_records` ดำเนินการแยกแล้ว

`settings/profile` มี `sex`/`activity` เป็น string, `birthYear` เป็น integer, ค่าร่างกาย/เป้าหมายเป็น number, `meals` เป็น array ของ `{id, name}`, `quickDefaults` (optional map) และ `updatedAt` เป็น timestamp. `settings/planner` มี `routines` เป็น array (รองรับ `weekPattern`: `'every' | 'A' | 'B' | 'once'`, `date` สำหรับกิจกรรมวันเดียว, optional `time` รูปแบบ `HH:MM`, และ `icon` สูงสุด `16` ตัวอักษรสำหรับ emoji แบบ ZWJ), `doneMap`/`extras` เป็น map ตามวันที่ (เก็บล่าสุดไม่เกิน `160` วันเพื่อครอบคลุมหน้าต่าง `-60..+90` วันของ Planner), `moves` เป็น array ของ `{routineId, from, to}` (สูงสุด `160` รายการ), `skips` เป็น array ของ `{routineId, date}` (สูงสุด `160` รายการ), `recentDone` เป็น array ของกิจกรรมที่ทำล่าสุด (สูงสุด 40 รายการ) และ `altAnchor` เป็น string วันที่. `settings/push` อาจมี `enabled`/`hideDetails` เป็น boolean, `subscriptions` เป็น array ของ endpoint/key maps, และ `preferences` เป็น nested map (`inAppEnabled`: boolean, `browserEnabled`: boolean, `preferredTime`: `'HH:MM'` สำหรับเตือนงานไม่ระบุเวลาโดยไม่แก้ `dueTime`, `categories`: `{ reminders, period, inventory, bills, workouts }`) ซึ่งอยู่ใต้เพดาน 30 top-level keys โดย **ไม่ต้องเปลี่ยน `firestore.rules`** และยังคงไม่รวมใน backup. เอกสารตั้งค่ารายจ่าย (`expense_rule_*`, `expense_budget_*`, `expense_recurring_*`) รวมถึง `note_*` และ `feedback_*` ถูก sanitize และสำรอง/กู้คืนตาม document ID ที่ผ่าน allowlist; Push ยังคงถูกตัดออกเสมอ.

สถานะ onboarding (`step`, `in_progress`/`completed`) และประวัติ/บทบาทของ AI Chat (`trackme_ai_chat_history`, `trackme_ai_chat_role`, `trackme_ai_chat_custom_role`) เก็บใน `localStorage` เฉพาะเบราว์เซอร์/อุปกรณ์นั้น ไม่ได้สร้าง collection หรือเอกสาร Firestore เพิ่ม.

## ความสัมพันธ์ระหว่างเอกสาร

- ทุก collection เชื่อมกับเจ้าของผ่าน `users/{uid}`; Rules ไม่อนุญาตให้ client กำหนด `uid` ข้ามเจ้าของ
- `food_records.mealId` เชื่อมเชิงตรรกะกับ `settings/profile.meals[].id`
- `pet_care_records.petId` และ `pet_food_records.petId` อ้างถึง `pet_profiles` document ID
- `rule.linkedId`, `rule.linkedCol` และ `rule.linkedQuery` ในรายการเตือนใช้เชื่อมรายการที่เกี่ยวข้องในแอป
- ระบบไม่ได้บังคับ foreign key หรือ cascade delete ระหว่างเอกสาร; การลบ/แก้ไขเอกสารที่อ้างถึงกันต้องดูแลโดยฟีเจอร์ที่เกี่ยวข้อง

## การค้นหาและ Index

โค้ดปัจจุบันอ่าน collection ของผู้ใช้โดยตรงสำหรับ backup/โหลดข้อมูล และใช้เงื่อนไข `date == ...` หรือช่วง `date >= ...` และ `date <= ...` สำหรับอาหาร รายงาน อาการ และการออกกำลังกาย ไม่มี query แบบ `orderBy` หรือ composite filter ที่ต้องประกาศ composite index เพิ่มในขณะนี้ จึงยังไม่ต้องมี `firestore.indexes.json`; Firestore ใช้ single-field indexes อัตโนมัติ

หากเพิ่ม query ที่กรองหลายฟิลด์หรือเรียงลำดับ ให้ตรวจ error ที่ Firestore ส่งกลับและเพิ่ม index ที่ตรงกับ query ในไฟล์ index ก่อน deploy

## Migration และความปลอดภัย

- UI ย้ายข้อมูล Room Code ถูกนำออกจากแอปตั้งแต่ v5.9.0; `src/migrate.js` คงไว้เป็น legacy reference และ pure migration-planning helper เท่านั้น ไม่ใช่ active UI writer
- `firestore.rules.migration` ถูก harden ให้ **deny read/write ทั้งหมดบน legacy top-level collections** เพราะเอกสารเดิมไม่มี UID ownership ที่ Rules ตรวจสอบได้; ไฟล์นี้เป็น archival/test fixture และ **ห้าม Publish** เพื่อเปิด client migration
- หากต้องกู้คืน Room Code records ต้องออกแบบ administrative/server-side migration แยกต่างหาก พร้อมตรวจสิทธิ์และ ownership; ห้ามเปิด broad authenticated client read/delete
- ปัจจุบันข้อมูลที่แอปใช้งานอยู่ต้องอยู่ใต้ `users/{uid}/{collection}/{docId}`; การเปลี่ยน Rules ใน repository ไม่ได้ deploy ไป Production โดยอัตโนมัติ
- ย้ายค่าใช้จ่ายเดิมจาก `settings/exp_YYYY-MM` ไป `expense_records` แบบ idempotent; คงเอกสารเก่าไว้จนการเขียนและตรวจยืนยันสำเร็จ
- การเปลี่ยน Security Rules ใน repository ไม่ได้เผยแพร่ไป Firebase โดยอัตโนมัติ การ deploy Rules หรือ migration ข้อมูล production ต้องได้รับอนุมัติและทำตามขั้นตอนปฏิบัติการแยกต่างหาก
- `runtime_error_logs` รับเฉพาะ category/source/code ที่อยู่ใน allowlist (`'onboarding-load'` ถูก normalize เป็น `'feature-load'` ฝั่งแอปก่อนสร้าง payload) และ timestamp (`occurredAt`/`receivedAt`); ไม่เก็บข้อความหรือ stack trace, ป้องกัน cross-session และ duplicate write ด้วย session-epoch + `WeakSet`, และไม่มีสิทธิ์อ่าน/แก้ไข/ลบจาก client ดูข้อจำกัดการส่งและการเก็บรักษาใน [docs/TESTING.md](TESTING.md)

## ทะเบียนผู้เขียน (Writer Inventory) และเพดาน 30 Top-Level Keys

`firestore.rules` กำหนดนโยบายฝั่งแอปให้เอกสารใน `users/{uid}/{collection}/{docId}` ทั้ง 18 collections มี top-level keys **ไม่เกิน 30 keys** (`request.resource.data.keys().size() <= 30`); ตรวจสอบครบทุกโมดูลผู้เขียนจริงใน `src/`, `scripts/` และ `SANITIZERS` ใน `src/schema.js` และ `src/phase2Validation.test.js`:

| Collection | Active App / AI / Script Writers | Operations (Create / Update / Delete / Batch) | Special / Generated / Optional / Nullable / Timestamp Fields | Legacy & Restore Support (`backup.js` / `migrate.js`) | Max Top-Level Keys | สถานะเทียบเพดาน `<= 30` |
|---|---|---|---|---|---|---|
| `food_records` | `food.js` (`foodService.js`), `foodHistory.js`, `profile.js`, `services/aiAssistant.js` | Create (`addDoc`/`setDoc`), Update (`updateDoc`, `profile.js` meal rename batch), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `customFoodId`, `copiedFrom`, `meal_type` (legacy), `sugar`/`sodium` ใน `unitNutrition` (`null` in raw payload), `createdAt` (`Timestamp`), `updatedAt` (optional `Timestamp`) | `migrate.js` (legacy-only planning helper; no active client writer), `backup.js` (Export/Restore) | **24** (manual สูงสุด **23**) | ผ่าน (เฝ้าระวัง `>= 24`) |
| `period_records` | `period.js` | Create (`addDoc`), Update `end` (`updateDoc`), Delete (`deleteDoc`) | `end`: `string \| null`, `flow`, `note`, `createdAt` (`Timestamp`), `updatedAt` (optional `Timestamp`) | `migrate.js`, `backup.js` | **6** | ผ่าน |
| `body_records` | `body.js` | Create (`addDoc`/`setDoc` merge `zepp_YYYY-MM-DD`), Batch CSV (`commitChunkedOperations`), Delete (`deleteDoc`) | Nullable numbers/integers (`weight`..`activeKcal`: `null`), optional `source`/`bedTime`/`wakeTime`/`createdAt`/`updatedAt` (`Timestamp`) | `migrate.js`, `backup.js` | **21** | ผ่าน |
| `symptom_records` | `symptoms.js` | Upsert (`setDoc` keyed `YYYY-MM-DD`), Delete (`deleteDoc`) | `symptoms` map (`0..3`), `mood`/`stress`: `integer \| null`, `updatedAt` (`Timestamp`) | `backup.js` | **5** | ผ่าน |
| `custom_foods` | `food.js` (`foodService.js`, Hiwpinto calc), `hiwpinto.js` | Create (`addDoc`), Update (`updateDoc`), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `gramsPerUnit`: `number \| null`, `favorite` (`boolean`), `hiwpinto` map, `createdAt` (`Timestamp`), `updatedAt` (optional `Timestamp`) | `backup.js` | **18** | ผ่าน |
| `skincare_products` | **0 active UI writers** (`inventory.js` อ่าน/ลบรายการเก่าเท่านั้น) | Delete legacy (`inventory.js` batch) | `openedDate`/`expiryDate`: `string \| null`, `paoMonths`: `integer \| null`, `createdAt` (`Timestamp`) | `backup.js` (Export/Restore legacy only) | **8** | ผ่าน (Legacy Only) |
| `skin_records` | `symptoms.js` | Upsert (`setDoc` keyed `YYYY-MM-DD`), Delete (`deleteDoc`) | `symptoms` map (`0..3`), `result` (`string`), `updatedAt` (`Timestamp`) | `backup.js` | **4** | ผ่าน |
| `ingredient_blacklist` | `inventory.js` | Upsert (`setDoc` doc `'list'`) | `ingredients` (`string`), `updatedAt` (`Timestamp`) | `backup.js` | **2** | ผ่าน |
| `pet_profiles` | `care.js` | Create (`addDoc`), Update (`setDoc` merge), Delete (`deleteDoc`) | `birthDate`: `string \| null`, `weightHistory` (`[{date, weightKg}]`), `createdAt`/`updatedAt` (`Timestamp`) | `backup.js` | **8** | ผ่าน |
| `pet_care_records` | `care.js`, `remindLog.js`, `reminders.js`, `services/aiAssistant.js` | Create (`addDoc`/`setDoc`), Update (`updateDoc`), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `nextDate`/`dueTime`/`dismissedFor`/`value`: `nullable` หรือ conditional, `rule`/`symptoms` maps, `createdAt`/`updatedAt` (`Timestamp`) | `backup.js` | **22** | ผ่าน |
| `pet_food_records` | `care.js` | Create (`addDoc`), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `kcalPer100`: `number \| null`, `allergy`, `note`, `createdAt` (`Timestamp`) | `backup.js` | **8** | ผ่าน |
| `tracked_products` | `inventory.js`, `remindLog.js`, `reminders.js`, `services/aiAssistant.js` | Create (`addDoc`), Update (`updateDoc`), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `lowAt`/`paoMonths`/`openedDate`/`expiryDate`/`paoExpiry`/`nextDate`/`dismissedFor`: nullable/optional, `lowDismissed` (`boolean`), `createdAt`/`updatedAt` (`Timestamp`) | `backup.js` | **17** | ผ่าน |
| `replacement_records` | `remindLog.js`, `reminders.js`, `services/aiAssistant.js` | Create (`addDoc`/`setDoc`), Update (`updateDoc`), Delete (`deleteDoc`), Batch (`commitChunkedOperations`) | `nextDate`/`dueTime`/`dismissedFor`/`repeatMonths`/`intervalDays`: nullable/optional, `rule` map, `createdAt`/`updatedAt` (`Timestamp`) | `backup.js` | **18** | ผ่าน |
| `lab_records` | `lab.js` | Create (`addDoc`), Batch (`commitChunkedOperations`), Delete (`deleteDoc`) | `refLow`/`refHigh`: `number \| null`, `createdAt` (`Timestamp`) | `backup.js` | **8** | ผ่าน |
| `workout_records` | `workout.js` (รวม session จาก `workoutActive.js`) | Create (`addDoc`), Update (`updateDoc`), Delete (`deleteDoc`) | `sections` map, `performedSets` (`repUnit`), `exerciseFeedback`, `nextDayRecovery*`, `createdAt`/`updatedAt` (`Timestamp`) | `backup.js` | **25** | ผ่าน (เฝ้าระวัง `>= 24`) |
| `workout_templates` | `workout.js` | Create (`addDoc`), Update (`updateDoc`), Delete (`deleteDoc`) | `durationMin`: `number \| null`, `sections` map, `createdAt` (`Timestamp`), `updatedAt` (optional `Timestamp`) | `backup.js` | **7** | ผ่าน |
| `expense_records` | `expense.js`, `services/aiAssistant.js`, `app.js` (ย้ายจาก `exp_YYYY-MM`) | Create/Upsert (`setDoc`), Batch (`commitChunkedOperations`), Delete (`deleteDoc`) | Optional `time`, `source` (`manual` \| `slip_ocr` \| `statement` \| `recurring`), `createdAt` (`ISO string` หรือ `Timestamp`) | `backup.js` | **9** | ผ่าน |
| `settings` | `profile.js`, `onboarding.js` (`profile`), `planner.js` (`planner`), `expense.js` (`expense_*`, `exp_YYYY-MM` delete-sync), `app.js` (`exp_YYYY-MM` migration marker), `chatWidget.js` & `services/aiAssistant.js` (`note_*`, `feedback_*`), `push.js` & `scripts/daily-push.mjs` (`push`) | Upsert (`setDoc` / merge / Admin `.set` prune), Batch (`commitChunkedOperations`), Delete (`deleteDoc` on `expense_*`, `note_*`, `feedback_*`) | `profile`: nullable metrics (`birthYear`/`heightCm`/`weightKg`/`kcalOverride`/`proteinPerKg`/`fatPct`); `note_*` & `feedback_*`: `createdAt`/`updatedAt` เป็น `ISO string` จาก UI/AI หรือ `Timestamp`; `push` & `exp_YYYY-MM` ยกเว้นจาก `backup.js` | `backup.js` (`profile`, `planner`, `expense_rules`, `expense_rule_*`, `expense_budget_*`, `expense_recurring_*`, `note_*`, `feedback_*`) | **12** (`profile`) / **8** (`planner`) / **10** (`expense_recurring`) | ผ่าน (`push` & `exp_YYYY-MM` ยกเว้นจาก backup) |
| `runtime_error_logs` | `app.js` (`createRuntimeErrorSink` รับ payload จาก `runtimeErrorMonitor.js` ส่งผ่าน `firestoreRecordStore.createRuntimeErrorLogs`) | Batch Create-Only (`writeBatch` แบบ create-only ภายใต้ allowlist 5 keys พร้อม session-epoch guard, `WeakSet` duplicate guard และ bounded retry; client อ่าน/แก้ไข/ลบไม่ได้) | `category`, `source` (`'onboarding-load'` → `'feature-load'`), `code`, `occurredAt`, `receivedAt` (`Timestamp` / `serverTimestamp`) | ไม่รวมใน `backup.js` | **5** (`<= 5` allowlist) | ผ่าน (กฎเฉพาะ create-only) |

### หมายเหตุ Writer ย่อยและไฟล์ที่ไม่มี Firestore Writer โดยตรง
- `src/workoutActive.js`, `src/settings.js`, `src/reports.js`, `src/summary.js`, `src/dashboard.js`, `src/weekly.js`, `src/home.js`, `src/overviewLogic.js`, `src/overviewCharts.js`: **ไม่มี** direct Firestore write (อ่าน/แสดงผล หรือส่งต่อ callback กลับไปยังโมดูลเจ้าของ เช่น `workout.js`)
- `scripts/daily-push.mjs` (`L329`): ใช้ Firebase Admin SDK (`firestore.doc(...).set({ subscriptions: remaining, updatedAt }, { merge: true })`) เพื่อตัด push endpoint ที่ตอบ `404`/`410` เท่านั้น
- `src/push.js`: อัปเดต `users/{uid}/settings/push` ด้วย `setDoc(..., { merge: true })` (ไม่อยู่ใน `backup.js`)
- `src/app.js` (`L64-69`, `L684-734`): ทำ 2 หน้าที่เขียน คือส่ง `runtime_error_logs` ผ่าน `createRuntimeErrorSink` → `firestoreRecordStore.createRuntimeErrorLogs` (`writeBatch` แบบ create-only) และย้ายรายจ่ายเดิมจาก `settings/exp_YYYY-MM` ไป `expense_records` พร้อมทำเครื่องหมาย `migratedAt`/`migratedCount` ใน `settings/exp_YYYY-MM` (idempotent)

## การทดสอบ Rules และ Persistence Emulator

รัน `npm run test:rules` (ใน `src/firestoreRules.test.js`, `7` cases) และ `npm run test:persistence` (ใน `src/persistenceIntegration.test.js`, `6` cases) เมื่อมี Node.js 24.12+ และ Java 21+ เพื่อเริ่ม Firestore Emulator และทดสอบสิทธิ์เจ้าของครบทั้ง 18 collections, ขอบเขต exact 30/31 keys ทั้ง create และ update, `period_records` authorization/type bounds, การปฏิเสธ cross-user/collection ที่ไม่รู้จัก, `validCommonFieldTypes`, legacy compatibility, การคุม `firestore.rules.migration` (legacy top-level read/write denied + `runtime_error_logs` create-only), `runtime_error_logs` แบบเขียนอย่างเดียว และ persistence round-trip ของ Workout/Planner การทดสอบนี้ใช้ project ID สำหรับ emulator เท่านั้นและไม่เชื่อมต่อ production การเปลี่ยนกฎใน repository ยังไม่ได้ deploy ขึ้น Production จนกว่าจะผ่านการตรวจ Parity (`QA-P2-03-02`) และได้รับอนุมัติแยกตาม `DEC-05`.

