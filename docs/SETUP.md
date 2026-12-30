# Project Setup — ตั้งค่า Track Me v8.3.0

เอกสารนี้ใช้สำหรับติดตั้งครั้งแรกหรือย้ายไปยัง Firebase/GitHub project ใหม่ หากใช้งาน Track Me production อยู่แล้ว ให้อ่านหัวข้ออัปเดตและคีย์เสริมด้านล่างก่อนทำซ้ำ การใช้บริการฟรีมีโควตาและข้อจำกัดตามผู้ให้บริการ; ไม่ต้องใส่บัตรเพื่อใช้ GitHub Pages และ Firebase Spark แต่ API ภายนอกอาจจำกัดคำขอหรือขัดข้องชั่วคราว

v4.1.0 เพิ่มงบรายเดือนตามหมวด กฎแนะนำหมวดที่เรียนรู้จากรายจ่ายที่บันทึก/แก้ไข และรายการรายจ่ายประจำที่ต้องยืนยันก่อนบันทึกจริง ข้อมูลเหล่านี้อยู่ใน `users/{uid}/settings` และรวมอยู่ใน backup โดยไม่รวม Push subscription

สำหรับ workflow ปัจจุบัน ใช้ `.github/workflows/build.yml` ตรวจ lint/tests/Rules Emulator/build และ deploy GitHub Pages จาก `main` หลัง checks ผ่าน; ไม่มี `pages.yml` แยกแล้ว

> ⚠️ **ลำดับสำคัญ:** ทำตามเลขข้อต่อกันไป โดยเฉพาะข้อ 4–6 (ย้ายข้อมูลเดิม) — ถ้าเปลี่ยน Rules เป็นแบบสุดท้ายก่อนย้ายข้อมูล ข้อมูลเดิมจะอ่านไม่ได้

---

## 0) สิ่งที่ต้องมี
- บัญชี Google (ใช้ทั้ง Firebase และล็อกอินในแอป)
- บัญชี GitHub และ repo `Puckwarin/track-me` (ตั้งเป็น **Public** — GitHub Pages ฟรีใช้กับ repo สาธารณะ; repo ส่วนตัวต้องใช้แผนเสียเงิน)
- (ถ้าจะพัฒนา/ทดสอบบนเครื่อง) Node.js 24.12 ขึ้นไป; Firestore Emulator ต้องใช้ Java 21 ขึ้นไป

## 1) Firebase: ตรวจแผนและเปิด Google Sign-in
เปิด [Firebase Console](https://console.firebase.google.com) → เลือกโปรเจกต์ `trackme-2829`

1. **ตรวจแผน:** มุมซ้ายล่างต้องเป็น **Spark (No-cost)** — ไม่ต้องกด Upgrade เลย
2. ไปที่ **Build → Authentication → Get started** (ถ้ายังไม่เคยเปิด)
3. แท็บ **Sign-in method** → เลือก **Google** → เปิด **Enable** → ใส่ *Project support email* (อีเมลของคุณ) → **Save**
4. แท็บ **Settings → Authorized domains** → **Add domain** ใส่ `puckwarin.github.io`
   (`localhost` มีอยู่แล้วโดยปริยาย สำหรับพัฒนาบนเครื่อง)

## 2) ดันโค้ดขึ้น GitHub และเปิด GitHub Pages
1. อัปโหลด/push โค้ดทั้งโฟลเดอร์ขึ้น branch `main` (รวมโฟลเดอร์ `.github/workflows/` และ `package-lock.json`)
2. ใน GitHub: **Settings → Pages → Build and deployment → Source** เลือก **GitHub Actions**
   (ของเดิมน่าจะเป็น "Deploy from a branch" — ต้องเปลี่ยน ไม่เช่นนั้นจะเห็นหน้าเปล่า)
3. ดูแท็บ **Actions** ให้ workflow "Quality checks and deploy" ขึ้นเขียว (ใช้เวลา 1–2 นาที)
4. เว็บอยู่ที่ `https://puckwarin.github.io/track-me/`

## 3) ข้อมูล Room Code เดิม (Legacy / ไม่มี client migration ในรุ่นปัจจุบัน)

ตั้งแต่ v5.9.0 เป็นต้นมา UI สำหรับย้ายข้อมูล Room Code ถูกนำออกจากแอปแล้ว และ `src/migrate.js` คงไว้เพื่ออ้างอิงประวัติ/ทดสอบ pure migration planning เท่านั้น

- `firestore.rules.migration` ถูกตั้งให้ **ปฏิเสธการอ่านและเขียน legacy top-level collections ทั้งหมด** โดยตั้งใจ; ห้ามนำไฟล์นี้ไป Publish ใน Firebase Console
- อย่าเปิดสิทธิ์อ่าน/ลบ legacy records ให้ผู้ใช้ที่ล็อกอินทั่วไป เพราะข้อมูล Room Code เดิมไม่ได้ผูกกับ UID เจ้าของใน Rules
- หากยังต้องกู้คืนข้อมูลเก่า ต้องออกแบบกระบวนการแยกที่เจ้าของควบคุมผ่านสิทธิ์ผู้ดูแล/เครื่องมือฝั่ง server และตรวจ ownership ก่อนย้าย; อย่าใช้ client-side broad read/delete

## 4) ล็อกอินและสำรองข้อมูล
1. เปิดเว็บ → กด **เข้าสู่ระบบด้วย Google**
2. **สำรองข้อมูล (JSON)** ใน **ตั้งค่า** เก็บไว้เป็นระยะเพื่อความปลอดภัยของข้อมูล

## 5) ใช้ Firestore Rules ชุดหลัก (สำหรับโปรเจกต์ใหม่หรือการเปลี่ยนแปลงที่ได้รับอนุมัติ)

Firebase Console → **Firestore Database → Rules**

1. สำหรับ Firebase project ใหม่ ให้ตรวจ project ID และเปรียบเทียบไฟล์ `firestore.rules` ก่อน Publish
2. สำหรับ Production ที่ใช้งานอยู่แล้ว ห้าม Publish จากคู่มือนี้โดยอัตโนมัติ: ต้องมีหลักฐาน Rules ที่ใช้งานจริงแบบ read-only พร้อมวันที่/hash, ตรวจ Parity กับ repository และได้รับคำสั่งอนุมัติแยกจากเจ้าของโปรเจกต์ก่อน
3. ทดสอบที่แท็บ **Rules Playground**: อ่าน `/users/ไอดีใครก็ได้/food_records/x` โดยไม่ล็อกอิน ต้องเป็น **Denied**
4. กลับมารีเฟรชแอป ต้องเห็นข้อมูลปกติ

> ข้อมูล Room Code เดิมใน collection ระดับบนจะไม่สามารถอ่านผ่าน client ได้ใน Rules ชุดนี้; ห้ามใช้ `firestore.rules.migration` เพื่อเปิดสิทธิ์ legacy ชั่วคราว

ดูโครงสร้าง collection, query และข้อควรระวังของกฎได้ที่ [docs/FIRESTORE_SCHEMA.md](FIRESTORE_SCHEMA.md)

## 6) (ตัวเลือก) Gemini API Key สำหรับถ่ายรูปอาหาร/ฉลาก
ฟีเจอร์ AI ใช้คีย์ **ของคุณเอง** และเรียก provider จาก browser โดยตรง (ยังไม่มี backend proxy)

1. เข้า [Google AI Studio → API keys](https://aistudio.google.com/apikey) → **Create API key** (ระดับฟรีไม่ต้องผูกบัตร)
2. คัดลอกคีย์ → ในแอป **ตั้งค่า → Gemini API Key** → วาง → บันทึก
3. ต้องใส่ **ทุกอุปกรณ์** (คีย์เก็บในเบราว์เซอร์เครื่องนั้นเท่านั้น ไม่ซิงค์ ไม่อยู่ในไฟล์สำรอง)
4. อย่าเอาคีย์ไปใส่ในโค้ดหรือ push ขึ้น GitHub — ถ้าคีย์หลุดให้ลบแล้วสร้างใหม่ใน AI Studio
5. โควตาและเงื่อนไขของระดับฟรีเปลี่ยนได้ (รวมถึงเรื่องการใช้ข้อมูลที่ส่งไป) — ตรวจหน้าเว็บของ Google ก่อนใช้ ภาพอาหาร/ฉลากที่ส่งจะถูกส่งไปที่ Google


## 6.1) คีย์ AI สำรอง, OCR และทดสอบการเชื่อมต่อ (ตัวเลือก)
คีย์เหล่านี้ต้องสมัครและสร้างเอง แอปไม่สร้างคีย์หรือส่งไปเก็บบน Firebase และเก็บใน localStorage ของเบราว์เซอร์อุปกรณ์นี้เท่านั้น

- **Gemini**: สร้าง API key ที่ [Google AI Studio](https://aistudio.google.com/apikey) แล้ววางใน ตั้งค่า → Gemini API Key → กด **บันทึก** แล้วกด **ทดสอบการเชื่อมต่อ** ระบบค้นหาโมเดลที่รองรับงานและสลับไป provider ถัดไปเมื่อใช้ไม่ได้
- **Groq**: สร้าง API key จาก [Groq Console](https://console.groq.com/keys) แล้วบันทึกที่ ตั้งค่า → Groq API Key → กด **ทดสอบการเชื่อมต่อ** ระบบค้นหาโมเดลข้อความ/ภาพจาก API และใช้ candidate สำรองเมื่อค้นหารายชื่อไม่ได้ชั่วคราว
- **OpenRouter (ตัวเลือก)**: สร้าง API key จาก [OpenRouter](https://openrouter.ai/keys) แล้วบันทึกที่ ตั้งค่า → OpenRouter API Key → กด **ทดสอบการเชื่อมต่อ** ระบบเลือกเฉพาะโมเดลฟรีที่เข้ากับงาน
- Provider กลางจะเรียง **Gemini → Groq → OpenRouter**, ข้าม provider ที่ไม่มีคีย์หรือติด cooldown; งานค้นหาโภชนาการจะค้น **คลังอาหารในเครื่อง → USDA → Open Food Facts → AI** ก่อนตามลำดับ
- อ่านฉลากจะลอง OCR ด้วย Tesseract.js ฝั่งเบราว์เซอร์ก่อน; ค่า OCR เป็นร่าง ต้องตรวจรูปและหน่วยก่อนบันทึก หาก OCR ไม่ครบจึงส่งภาพให้ AI ตามลำดับ fallback
- **USDA**: ขอคีย์ฟรีที่ [FoodData Central](https://fdc.nal.usda.gov/api-key-signup/) แล้วบันทึกในช่อง USDA API Key พร้อมปุ่ม **ทดสอบการเชื่อมต่อ** เพื่อเช็กคีย์ การค้นหาปกติใช้คลังในเครื่องก่อน แล้ว USDA และ Open Food Facts ก่อนส่งต่อ AI เมื่อไม่พบข้อมูล

> คีย์ฝั่ง browser ไม่ได้เข้ารหัสเป็น secret และผู้ให้บริการจะได้รับ prompt/รูปภาพที่ส่งวิเคราะห์; ตั้งค่าใหม่แยกในแต่ละอุปกรณ์ และตรวจข้อกำหนดการใช้ข้อมูลของ provider ก่อนใช้งาน ดูรายละเอียด cooldown, retry และ privacy ได้ที่ [docs/AI_SERVICE.md](AI_SERVICE.md)

## 6.2) เริ่มต้นใช้งานครั้งแรก (ตัวเลือก)

บัญชี Google ที่เพิ่งสร้างใน Firebase และยังไม่มีโปรไฟล์จะแสดงขั้นตอนแนะนำ 5 ขั้น: แนะนำแอป, โปรไฟล์พื้นฐาน, AI, การแจ้งเตือน และพร้อมใช้งาน ผู้ใช้เดิมหรือบัญชีที่มีโปรไฟล์จะไม่ถูกบังคับผ่าน onboarding

- กรอกข้อมูลโปรไฟล์ครบจึงจะบันทึกเพื่อใช้คำนวณ BMI/BMR/เป้าหมายได้; หากยังไม่สะดวกให้ข้ามได้ และเพิ่มหรือแก้ไขภายหลังที่ **ตั้งค่า → เป้าหมายพลังงาน**
- การตั้งค่า AI และการแจ้งเตือนเป็นทางเลือก การทดสอบคีย์จะเรียก API เมื่อกดปุ่มเองเท่านั้น; provider อาจมีโควตาหรือค่าใช้จ่าย โปรดตรวจเงื่อนไขก่อนใช้งาน
- ความคืบหน้า onboarding เก็บใน `localStorage` แยกตามบัญชีและอุปกรณ์เพื่อกลับมาทำต่อหลังเปิดแอปใหม่; การตั้งค่าคีย์ AI ยังคงเก็บเฉพาะเบราว์เซอร์ ส่วนโปรไฟล์ที่บันทึกจะซิงค์ผ่าน Firestore
- การแจ้งเตือนจะขอสิทธิ์จากเบราว์เซอร์หลังผู้ใช้กด **เปิดการแจ้งเตือน** เท่านั้น; ปฏิเสธหรือข้ามได้โดยไม่กระทบการใช้ฟีเจอร์หลัก

## Hiwpinto Sync Helper (ทำครั้งเดียว)

ตั้งค่า Bookmark สำหรับดึงเมนูอาหารจาก Hiwpinto ใช้เพียงครั้งเดียวต่อเบราว์เซอร์ (รองรับหน้าบิล **สัปดาห์ก่อนหน้า, สัปดาห์ปัจจุบัน และสัปดาห์ถัดไป** โดยค่าเริ่มต้นจะตรวจจับอัตโนมัติทั้ง 3 สัปดาห์หรือเลือกกรองเฉพาะสัปดาห์ได้ในหน้าต่าง **Sync Data Hiwpinto**)

1. เปิดหน้าต่าง **Sync Data Hiwpinto** ในแอป Track Me แล้วกดปุ่ม **คัดลอก Sync Helper**
2. เปิดแถบ Bookmark ของเบราว์เซอร์ (กด `Cmd + Shift + B` บน Mac หรือ `Ctrl + Shift + B` บน Windows) แล้วเลือกเพิ่มหน้าเว็บใหม่ (**Add page / Add bookmark**)
3. ตั้งชื่อว่า `Sync Hiwpinto` และวางโค้ดที่คัดลอกไว้ลงในช่อง URL จากนั้นกดบันทึก
4. เมื่อใช้งาน ให้เปิดหน้าบิลสัปดาห์ก่อนหน้า ปัจจุบัน หรือถัดไปใน Hiwpinto → กด Bookmark `Sync Hiwpinto` → กลับมาวางใน Track Me (เปลี่ยนช่วงสัปดาห์ที่ต้องการกรองได้ที่ช่อง **ช่วงสัปดาห์ที่นำเข้า**)

## 6.3) รูปท่าและโหมดออกกำลังกาย
ใน Workout ใส่ URL รูป/GIF เอง หรือกดค้นหารูปฟรีจาก [Free Exercise DB](https://github.com/yuhonas/free-exercise-db) ซึ่งเป็นข้อมูล public domain; การค้นหารูปต้องใช้อินเทอร์เน็ต รูปจะถูกอ่านจาก GitHub Raw ตาม URL ที่เลือก โหมด “เริ่มตามแผน” ให้ติ๊กเซต กรอกน้ำหนัก/ครั้งจริง ใช้ตัวจับเวลาพัก และบันทึกผลลง workout_records

## 7) พัฒนาบนเครื่อง (ตัวเลือก)
```bash
npm ci               # ใช้ npm ci เพื่อไม่อัปเดต package-lock.json โดยไม่ตั้งใจ
npm run lock:check   # ตรวจว่าไม่ขาด optional platform packages ใน package-lock.json
npm run dev          # เปิด http://localhost:3000/
npm run build        # ผลลัพธ์ที่ dist/
```

> **หมายเหตุเรื่อง `package-lock.json` บน Linux container:** หลีกเลี่ยงการรัน `npm install` (แบบไม่ใส่ `--no-save` / `npm ci`) บนสภาพแวดล้อม Linux container แล้ว commit `package-lock.json` ทับ เพราะ npm อาจตัด `optionalDependencies` ของ macOS/Windows (เช่น `@tailwindcss/oxide-*`, `@esbuild/*`, `rollup`) ออกจนทำให้ CI (`npm ci`) ล้มได้ ให้ตรวจด้วย `npm run lock:check` ก่อน commit เสมอ
>
> **หมายเหตุเรื่องข้อมูล Zepp (การนอนหลับ & ก้าวเดิน):** Track Me เป็นเว็บแอป (PWA) ฝั่งเบราว์เซอร์ จึงไม่สามารถเข้าถึงฐานข้อมูลภายในแอป Zepp บนมือถือโดยตรงหรือล็อกอิน Zepp OAuth แบบไม่ผ่าน API สาธารณะได้ แอปจึงรองรับการบันทึก 3 วิธีในเมนู **ร่างกาย (`น้ำหนัก · นอน/ก้าว`)**: (1) กรอกเอง, (2) นำเข้าไฟล์ CSV Export จากแอป Zepp (`ACTIVITY*.csv` + `SLEEP*.csv` เลือกพร้อมกันได้ ระบบรวมตามวันที่และให้ตรวจยืนยันก่อนบันทึก), และ (3) สแกนภาพหน้าจอแอป Zepp ด้วย AI Vision

## 8) ติดตั้งเป็นแอปบนมือถือ + ทดสอบออฟไลน์
1. เปิด `https://puckwarin.github.io/track-me/` ตอนออนไลน์ ล็อกอิน แล้วรอให้ข้อมูลโหลด **1–2 ครั้ง**
2. Android (Chrome): เมนู ⋮ → **Add to Home screen / Install app** · iPhone (Safari): ปุ่มแชร์ → **Add to Home Screen**
3. ทดสอบ: เปิดโหมดเครื่องบิน → เปิดแอป → ต้องเห็นการ์ด "สรุปสุขภาพล่าสุด" พร้อมเวลาซิงค์ล่าสุด และบันทึกข้อมูลใหม่ได้ (ป้ายขึ้น "ออฟไลน์ · รอซิงค์") พอกลับมาออนไลน์จะซิงค์เอง

## แก้ปัญหาที่พบบ่อย
| อาการ | วิธีแก้ |
|---|---|
| `auth/unauthorized-domain` | เพิ่ม `puckwarin.github.io` ใน Authentication → Settings → Authorized domains (ข้อ 1.4) |
| `auth/operation-not-allowed` | ยังไม่ได้ Enable Google ใน Sign-in method (ข้อ 1.3) |
| ป้ายเป็นสีแดง `permission-denied` | Rules ยังไม่ได้ Publish / ยังไม่ล็อกอิน / ใช้ชุด Rules ผิดขั้นตอน (ดูข้อ 3 และ 5) |
| เว็บขึ้นหน้าเปล่าหรือ 404 | Pages Source ต้องเป็น GitHub Actions และ workflow ต้องผ่าน (ข้อ 2) |
| แก้โค้ดแล้วเว็บไม่เปลี่ยน | แอปอัปเดตเองเมื่อเปิดครั้งถัดไป ลองปิดแอปทั้งหมดแล้วเปิดใหม่ หรือล้างข้อมูลเว็บไซต์ |
| ล็อกอินไม่ได้ในแอปที่ติดตั้งบน iPhone | ผมยังไม่ได้ทดสอบบนอุปกรณ์จริง — ลองล็อกอินผ่านเบราว์เซอร์ปกติแทนการใช้ไอคอนบนหน้าจอ (ยังใช้ออฟไลน์ได้) |
| Pop-up ล็อกอินถูกบล็อก | อนุญาต pop-up ของเว็บนี้ในเบราว์เซอร์ |

## ขีดจำกัดแผนฟรี (Spark) ที่ควรรู้
- Firestore: อ่าน 50,000 ครั้ง/วัน (ใช้คนเดียวเหลือเฟือ) — เลิกฟังข้อมูลเมื่อไม่ใช้ แอปนี้ดึงเฉพาะข้อมูลที่ต้องใช้
- ถ้าเกินโควตา Firebase จะหยุดให้บริการจนถึงวันถัดไป **ไม่เรียกเก็บเงิน** (เพราะไม่ได้ผูกบัตร)
- ต้องไม่กด Upgrade เป็น Blaze ถ้าไม่ต้องการผูกบัตร

## ความเป็นส่วนตัวบนอุปกรณ์ร่วม
หลังออกจากระบบ ข้อมูลที่เคยโหลดอาจยังค้างในแคชของเบราว์เซอร์เครื่องนั้น — ถ้าใช้เครื่องสาธารณะ/เครื่องร่วม ให้ล้างข้อมูลเว็บไซต์ (Clear site data) หลังใช้

---

## บันทึกการตั้งค่าใน v1.3

### A) Firestore Rules
v1.3 เพิ่ม collections สำหรับฟีเจอร์ใหม่ โปรเจกต์ที่ตั้งค่าใหม่ต้องเผยแพร่ไฟล์ firestore.rules ล่าสุดจาก main; อย่าใช้กฎจาก patch หรือ branch เก่า

### B) แก้ปัญหา Gemini (ถ่ายรูปอาหาร/ฉลาก, ค้นหา AI)
1. **คีย์เก็บแยกในแต่ละเครื่อง** — ใส่ที่มือถือด้วย: ตั้งค่า → Gemini → วางคีย์ → **บันทึก** → กด **ทดสอบการเชื่อมต่อ**
2. ผลทดสอบจะบอกสาเหตุจริง เช่น คีย์ผิด (400), ถูกปฏิเสธ (403), โมเดลถูกยกเลิก (404), **โควตาฟรีหมด (429)**
3. ระดับฟรีมีโควตาต่อนาที/ต่อวันที่ Google ปรับเปลี่ยนได้ — ถ้าหมด ให้ใช้แหล่งอื่นด้านล่างแทน
4. ถ้าทดสอบผ่านแล้วแต่ยังใช้ไม่ได้ ให้ส่งข้อความผลทดสอบมาดู

### C) แหล่งข้อมูลโภชนาการฟรีเพิ่มเติม (ค้นหาโภชนาการ → เลือกแหล่งที่ได้)
| แหล่ง | เหมาะกับ | ต้องตั้งค่า |
|---|---|---|
| Open Food Facts | สินค้าซอง/ขนม/เครื่องดื่ม ค้นด้วยชื่อหรือ **บาร์โค้ด** | ไม่ต้อง (จำกัด ~10 ครั้ง/นาที, ข้อมูลมาจากผู้ใช้ ควรตรวจกับฉลาก) |
| USDA FoodData Central | วัตถุดิบทั่วไป พิมพ์ชื่ออังกฤษ | ขอคีย์ฟรีที่ https://fdc.nal.usda.gov/api-key-signup แล้ววางใน ตั้งค่า |
| Gemini AI | เมนูไทย (ประมาณค่า) | คีย์ Gemini |

> หมายเหตุ: API ภายนอกอาจถูกจำกัดจากเบราว์เซอร์หรือหยุดชั่วคราวได้; อ่านข้อความรายแหล่งในหน้าค้นหา เลือกแหล่งอื่น หรือเปิดเว็บไซต์ Open Food Facts จากลิงก์สำรองได้

## อัปเดต v1.4
- Firestore Rules Production ถูกอัปเดตจาก `main` เมื่อ 12 พ.ย. 2026; ถ้าตั้งค่าโปรเจกต์ใหม่ ให้ publish ไฟล์ `firestore.rules` ล่าสุดจาก branch `main` เท่านั้น
- ค้นหาแบบ “ทุกแหล่ง” จะเรียก Open Food Facts, USDA และ Gemini พร้อมกัน; แหล่งที่ยังไม่มี API key หรือถูกจำกัดโควตาจะแสดงสถานะ ส่วนแหล่งอื่นยังค้นหาต่อ
- Google และ ChatGPT เป็นลิงก์ค้นหาแยกภายนอกเพื่อไม่ใช้ API ที่ต้องมีคีย์/อาจมีค่าใช้จ่าย; ผลจากสองเว็บนี้ไม่ถูกรวมในรายการโภชนาการ
- หน้าตั้งค่ารวมคีย์ Gemini และ USDA ไว้หมวดเดียวท้ายหน้า คีย์ยังคงอยู่เฉพาะเบราว์เซอร์อุปกรณ์นั้น

### D) ตั้งเป้าแคลอรี่และมื้ออาหาร
ตั้งค่า → **เป้าหมายพลังงาน (BMI / TDEE)** กรอกเพศ ปีเกิด ส่วนสูง น้ำหนัก ระดับกิจกรรม และเป้าหมาย → **บันทึก** (น้ำหนักจะใช้ค่าล่าสุดจากแท็บน้ำหนักก่อนเสมอ)
ส่วน **มื้ออาหารของฉัน** เพิ่ม/ลบ/เปลี่ยนชื่อมื้อและตั้งสัดส่วน % ได้

### E) ถ้ามือถือยังแสดงผลเพี้ยน
ล้างแคช/ปิดแอปแล้วเปิดใหม่ให้ได้เวอร์ชันล่าสุด (แอปอัปเดตตัวเองตอนเปิดครั้งถัดไป) ถ้ายังเห็นอาการเดิม แจ้งรุ่นเครื่อง + เบราว์เซอร์ + ภาพหน้าจอ

---

## อัปเดต v1.5

- เพิ่ม collection lab_records สำหรับผลตรวจ; Firestore Rules แบบ owner-only ที่รองรับ collection นี้เผยแพร่ไป Firebase Production แล้วเมื่อ 13 พ.ย. 2026
- เมนูที่รู้น้ำหนักต่อหน่วยกรอกเป็นกรัมได้และสลับเป็นจำนวนหน่วยได้
- เพิ่มเป้าโปรตีน/ไขมันขั้นต่ำ คำนวณพลังงานออกกำลังกายโดยประมาณ สรุปรายสัปดาห์ และผลตรวจ

ถ้าตั้ง Firebase project ใหม่ ให้ใช้ไฟล์ firestore.rules ล่าสุดจาก main เท่านั้น; ไม่ต้องใช้ขั้นตอนนี้ซ้ำกับโปรเจกต์ production ที่ตั้งค่าแล้ว

## อัปเดต v1.6

- ไม่เพิ่ม Firestore collection หรือเปลี่ยน Security Rules; ผู้ใช้ production ปัจจุบันไม่ต้อง publish Rules ซ้ำเพราะ v1.6
- เมนูอาหารที่มีน้ำหนักต่อหน่วยใช้หน่วยกรัมได้ ส่วนเมนูที่ไม่มีน้ำหนักต่อหน่วยยังใช้จำนวนหน่วย; ค่าในข้อมูลเดิมอาจถูกอนุมานจากหน่วยที่เก็บไว้
- หน้าสรุปมีตัวเลือกสัปดาห์/เดือน; หน้าแจ้งเตือนรวมข้อมูลจากตารางดูแลสัตว์เลี้ยง สต๊อก รอบเปลี่ยนของ และวันคาดการณ์ประจำเดือน
- การแจ้งเตือนในแอปอัปเดตเมื่อเปิดเว็บและซิงค์ข้อมูล ไม่ใช่ push notification จากเซิร์ฟเวอร์ตอนปิดเว็บ
- Pet care รองรับกำหนดรอบเป็นจำนวนเดือน เพื่อคำนวณวันนัดถัดไป
- GitHub Actions ตรวจ build เมื่อเปิด/อัปเดต PR; merge ไป main จะเริ่ม workflow deploy GitHub Pages
- Tag เช่น v1.6.0 ใช้อ้างอิง commit สำหรับ rollback; tag เพียงอย่างเดียวไม่เปลี่ยนเว็บกลับ หากต้องย้อนให้สร้าง revert PR/commit ไปยัง main แล้วรอ Pages deploy
- Open Food Facts และ AI providers เป็นบริการภายนอก: Open Food Facts มีลิงก์ค้นบนเว็บไซต์สำรอง; AI อาจแสดงสถานะระบบหนาแน่นหรือโควตาเต็ม ระบบจะข้ามไป provider อื่นที่ตั้งค่าไว้และจดจำ cooldown ของ provider ที่โควตาเต็ม

## อัปเดต v2.5 (สิ่งที่ผู้ใช้ต้องตั้งค่าเพิ่ม — ถ้ามี)

- **ไม่ต้องอัปเดต Firestore Rules เพิ่มเติม**: ฟีเจอร์ใหม่ทั้งหมด (บันทึกแจ้งเตือน, ผลตรวจในแท็บสัตว์เลี้ยง, รอบแขน/รอบขา, สถานะวางแผนออกกำลังกาย, และค่าตั้งเตือนล่วงหน้า) ใช้ collection เดิมทั้ง 17 ชุดจาก `firestore.rules` ชุด v1.5 ทั้งหมด ผู้ใช้ที่ตั้งค่า Firebase Rules ไว้แล้วไม่ต้อง Publish ใหม่
- **API Keys**: ระบบรองรับ Gemini, Groq และ OpenRouter; คีย์ยังเก็บเฉพาะใน browser เครื่องนั้น และสามารถทดสอบคีย์แต่ละ provider ได้ในหน้าตั้งค่า
- **สแกนซองอาหารสัตว์เลี้ยง & สแกนผลตรวจด้วย AI**: ใช้คีย์ Gemini หรือ Groq ที่ตั้งไว้แล้วในหน้าตั้งค่าได้เลย ไม่ต้องขอคีย์ใหม่แยกต่างหาก
- **ระยะเตือนล่วงหน้า & แจ้งเตือนรอบเดือน**: ตั้งค่าครั้งแรกได้ทันทีที่เมนู **แจ้งเตือน (รูปกระดิ่ง)** หรือใน **ตั้งค่า** และ **บันทึกแจ้งเตือน** ค่าตั้งเตือนรอบเดือนเก็บเฉพาะในเบราว์เซอร์ของเครื่องนั้น ส่วนระยะเตือนรายรายการ/หมวดบันทึกซิงค์ข้ามอุปกรณ์ผ่าน Firestore อัตโนมัติ
- **กรณีรันบนโดเมนใหม่หรือพรีวิว**: ถ้าเจอ `auth/unauthorized-domain` ให้เพิ่มโดเมนที่ใช้งานใน Firebase Console → **Authentication → Settings → Authorized domains**

---

## อัปเดต v2.6 (ตั้งค่าการแจ้งเตือนอัตโนมัติ Push Notification 12:15 น. ฟรี)

ระบบแจ้งเตือนโดยไม่ต้องเปิดแอปค้างไว้ ใช้ **Web Push (VAPID) + GitHub Actions** ฟรีทั้งหมด ไม่ต้องผูกบัตรเครดิต:

1. **ไม่ต้องอัปเดต Firestore Rules**: ข้อมูล Weekly Planner (`settings/planner`) และการสมัครรับ Push (`settings/push`) ใช้ collection `settings` ที่มีอยู่แล้วใน `firestore.rules`
2. **สร้างคู่กุญแจ VAPID (ทำครั้งเดียวในเครื่อง/Terminal)**:
   ```bash
   npx web-push generate-vapid-keys
   ```
   จะได้ค่า **Public Key** และ **Private Key** เก็บไว้สำหรับข้อ 4
3. **สร้าง Firebase Service Account Key** (ฟรีในแผน Spark ไม่ต้องผูกบัตร):
   - เข้า [Firebase Console](https://console.firebase.google.com) → โปรเจกต์ของคุณ → ไอคอนฟันเฟือง **Project settings → Service accounts**
   - กด **Generate new private key** → จะได้ไฟล์ `.json` (เปิดไฟล์ด้วย Text Editor แล้วคัดลอกข้อความทั้งหมด)
4. **ใส่ GitHub Repository Secrets** (GitHub → Repo ของคุณ → **Settings → Secrets and variables → Actions → New repository secret**):
   - `VAPID_PUBLIC_KEY` → วาง Public Key จากข้อ 2
   - `VAPID_PRIVATE_KEY` → วาง Private Key จากข้อ 2
   - `VAPID_SUBJECT` → ใส่อีเมลติดต่อในรูปแบบ `mailto:your-email@gmail.com`
   - `FIREBASE_SERVICE_ACCOUNT` → วางข้อความ JSON ทั้งหมดจากข้อ 3
5. **Deploy ใหม่ & เปิดรับการแจ้งเตือนบนมือถือ**:
   - เมื่อ workflow **Quality checks and deploy** build บน `main` เว็บจะฝัง `VITE_VAPID_PUBLIC_KEY` ให้อัตโนมัติ; การกด Run workflow จาก branch อื่นไม่ deploy Pages
   - เปิดแอป Track Me → กดปุ่ม **"🔔 เปิดรับการแจ้งเตือน"** ที่หน้า Home หรือใน **ตั้งค่า**
   - **หมายเหตุ iPhone / iPad (iOS 16.4+):** ต้องกดปุ่ม **แชร์ (Share) → เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)** แล้วเปิดแอปจากไอคอนบนหน้าจอก่อนจึงจะกดเปิดรับแจ้งเตือนได้
   - ทดสอบส่งได้ทันทีใน GitHub → **Actions → Daily Push Notifications (12:15 ICT) → Run workflow** (ปกติระบบจะทำงานอัตโนมัติทุกวันเวลา **12:15 น. เวลาประเทศไทย**)

    - ไม่ต้องสร้าง Firestore Collection Group Index ด้วยมือแล้ว เพราะสคริปต์อ่านตรงจาก `users` → `settings/push` และเติม `mailto:` หน้า `VAPID_SUBJECT` ให้อัตโนมัติ

---

## อัปเดต v2.7 (Quick Import ออกกำลังกาย & GitHub Actions)

- **ไม่ต้องอัปเดต Firestore Rules เพิ่มเติม**: ฟีเจอร์ **นำเข้าตารางออกกำลังกายจากข้อความ (Quick Import)** และลิงก์อ้างอิงต่อท่า (`refTitle`, `refUrl`, `title`, `muscleGroup`) ใช้ collection `workout_records` และ `workout_templates` ที่มีอยู่แล้วใน `firestore.rules` (จำนวนฟิลด์ไม่เกินข้อกำหนด 30 keys)
- **ทำงานในเครื่อง 100% ไม่ต้องตั้งค่า API Key**: ตัวแปลงข้อความ Quick Import ทำงานฝั่งเบราว์เซอร์ทันทีโดยไม่เรียก AI ภายนอก
- **GitHub Actions Deploy**: หากมีการติดตั้งแพ็กเกจใหม่ใน `package.json` ให้อัปเดตและ commit `package-lock.json` พร้อมกัน; workflow `build.yml` ตรวจ lint/tests/Rules Emulator/build แล้วจึง deploy Pages จาก `main`

---

## อัปเดต v2.7.1 (ปรับปรุงความเสถียรของ Gemini & Groq API)

- **Gemini (`gemini-2.5-flash` / `gemini-2.5-flash-lite`)**: ตั้งค่า `thinkingConfig: { thinkingBudget: 0 }` เพื่อลดเวลาตอบสนองและขยาย Timeout เป็น 35 วินาที (เดิม 20 วินาที)
- **Groq (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `llama-3.2-11b-vision-preview`)**: อัปเดตแทนโมเดล `llama-4-scout` ที่ถูกถอดออก และปุ่ม **ทดสอบการเชื่อมต่อ** ในหน้าตั้งค่าจะแสดงชื่อโมเดลข้อความและโมเดลภาพที่ใช้ได้จริงของบัญชีนั้น

---

## อัปเดต v2.8.0 (Bulk / Quick Add Food & Multi-model AI Pipeline)

- **ไม่ต้องอัปเดต Firestore Rules เพิ่มเติม**: ฟีเจอร์ **เพิ่มอาหารหลายเมนูพร้อมกัน** ใช้ collection `food_records` และ `custom_foods` เดิมทั้งหมด
- **Bulk / Quick Add Food ทำงานในเครื่อง 100%**: แปลงข้อความหลายบรรทัดเป็นตาราง Live Preview ได้ทันทีโดยไม่ต้องมี API Key (รองรับทั้งรูปแบบ `ชื่อเมนู ปริมาณ kcal / P / C / F` และรูปแบบ Tab / `|` เดิม)
- **AI Multi-model Fallback & ลำดับการค้นหาโภชนาการ**:
  - การค้นหาโภชนาการโหมดอัตโนมัติจะค้นตามลำดับ **คลังอาหารในเครื่อง → USDA → Open Food Facts → Groq → Gemini (`gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite`)**
  - ปรับ Groq JSON Mode (`llama-3.3-70b-versatile` / `llama-3.1-8b-instant`) ให้เสถียรขึ้น และให้ Gemini สลับโมเดลถัดไปอัตโนมัติทั้งกรณี Timeout (35 วินาที) และ HTTP 429

---

## อัปเดต v2.9.0 (Mobile-First UX, Smart NL Reminders & Alternating Planner)

- **ไม่ต้องอัปเดต Firestore Rules เพิ่มเติม**: ฟีเจอร์ใหม่ทั้งหมด (กิจวัตรสลับสัปดาห์ `weekPattern` / `altAnchor` ใน `settings/planner`, กฎแจ้งเตือนอัจฉริยะ `rule` / `rawText` ใน `pet_care_records` และ `replacement_records`) ใช้ collection เดิมและอยู่ภายใต้ข้อจำกัดไม่เกิน 30 fields ต่อเอกสารใน `firestore.rules` แล้ว ผู้ใช้ที่ตั้งค่า Rules ไว้แล้วไม่ต้อง Publish ใหม่
- **ความปลอดภัยและความเป็นส่วนตัวของการสแกนหลายภาพ (Multi-Slip & Multi-Image)**:
  - **สแกนสลิปหลายใบพร้อมกัน (`tesseract.js`)**: ประมวลผลในเบราว์เซอร์ 100% ใช้ Worker เดียวต่อเนื่อง และล้าง Canvas/Bitmap/หน่วยความจำทันทีหลังอ่านเสร็จ ไม่มีการอัปโหลดรูปลง Firebase Storage หรือ Firestore
  - **สแกนอาหารปุ่มเดียว & สต๊อกหลายรูป**: ย่อภาพฝั่งเครื่อง (`maxDim=1024`) แล้วตรวจบาร์โค้ดในเครื่องก่อนส่งวิเคราะห์เมื่อจำเป็น พร้อมปิด ImageBitmap ทันทีหลังใช้งาน
- **Weekly Planner Week A / Week B & Daily Push (12:15 ICT)**:
  - สคริปต์ `scripts/daily-push.mjs` ซิงค์สูตรคำนวณรอบสัปดาห์ `A / B` และค่า `altAnchor` จาก `settings/planner` รวมถึงคำนวณวันนัดหมายแบบเชื่อมโยง (`same_as` และ `weekly_except_linked`) ให้อัตโนมัติ ทำให้การแจ้งเตือนตอน 12:15 น. ตรงกับหน้า Planner ในแอปทุกวัน

---

## อัปเดต v2.10.0 (AI Chat Assistant & Client-Side Function Calling)

- **ไม่ต้องสร้าง Backend Server หรือแก้ไข Firestore Rules**: ผู้ช่วย AI Chat ทำงานบนเบราว์เซอร์ 100% โดยดึงคีย์ **Gemini API Key** หรือ **Groq API Key** ที่บันทึกไว้ใน `localStorage` จากเมนู **ตั้งค่า** และเขียน/อ่านเฉพาะ collection เดิมภายใต้สิทธิ์ `users/{uid}`
- **ความเป็นส่วนตัวและความปลอดภัย**:
  - ส่งเฉพาะผลลัพธ์ของ Tool ที่ AI เรียกใช้ในแต่ละคำขอเท่านั้น (ไม่มีการแนบข้อมูลสุขภาพหรือประวัติทั้งหมดที่ไม่ได้ถาม)
  - ทุกคำสั่งที่เขียนข้อมูล (`addExpense`, `addFoodLog`, `updateInventory`, `addReminder`) จะแสดงการ์ดสรุปพร้อมปุ่ม **ยกเลิก/ลบรายการนี้** เพื่อกู้คืนได้ทันทีในแชท

---

## อัปเดต v3.0.0 (ย้ายรายจ่ายเป็น `expense_records`, ป้องกัน AI Injection, ความเป็นส่วนตัว Push & IAM ขั้นต่ำ)

### 1) ต้องเผยแพร่ `firestore.rules` ใหม่ (เพิ่ม `expense_records`)
- เวอร์ชัน v3.0.0 เพิ่ม collection **`expense_records`** (1 เอกสาร = 1 รายการรายรับ-รายจ่าย) เพื่อกันข้อมูลทับกันและรองรับการซิงค์ออฟไลน์ข้ามเครื่อง
- **ขั้นตอนที่ต้องทำใน Firebase Console:**
  1. เปิด **Firebase Console → Build → Firestore Database → Rules**
  2. คัดลอกเนื้อหาล่าสุดจากไฟล์ **`firestore.rules`** ใน branch `main` ไปวางทับ → กด **Publish**
- **การย้ายข้อมูลเดิมอัตโนมัติ:** หลัง Publish Rules แล้ว เมื่อเปิดแอปและออนไลน์ แอปจะย้ายรายการเก่าจาก `settings/exp_YYYY-MM` เข้าสู่ `expense_records` ให้อัตโนมัติแบบ Idempotent (ไม่เกิดรายการซ้ำ และไม่ลบของเดิมจนกว่าจะย้ายสำเร็จ) ส่วนไฟล์สำรอง JSON เวอร์ชันเก่าก็ยังกู้คืนได้ปกติ

### 2) การตั้งค่า Push Privacy & Backup
- **หน้าจอล็อกส่วนตัว (ค่าเริ่มต้นเปิด):** ในหน้า **ตั้งค่า → การแจ้งเตือนอัตโนมัติ (12:15 น.)** มีตัวเลือก **"🔒 ซ่อนรายละเอียดส่วนตัวบนหน้าจอล็อก (แนะนำ)"** ซึ่งจะส่งเฉพาะสรุปจำนวนรายการรวม (ไม่แสดงชื่อรอบเดือน ยา หรือรายการนัดบนหน้าจอล็อก) หากต้องการให้แสดงรายชื่อหัวข้อบนแจ้งเตือน สามารถติ๊กออกได้เอง
- **ไฟล์สำรองข้อมูล (Backup JSON):** ระบบตัดเอกสาร `settings/push` (Subscription Endpoint และ Keys ของเครื่อง) ออกจากการส่งออกและนำเข้าโดยอัตโนมัติ

### 3) จำกัดสิทธิ์ `FIREBASE_SERVICE_ACCOUNT` ตามหลัก Least-Privilege (แนะนำ)
แทนการใช้ Service Account สิทธิ์กว้างระดับ **Firebase Admin SDK Administrator / Editor / Owner** คุณสามารถสร้าง **Custom IAM Role** ที่มีสิทธิ์เฉพาะเท่าที่ `scripts/daily-push.mjs` ใช้จริงได้ใน Google Cloud Console:
1. เปิด [Google Cloud Console → IAM & Admin → Roles](https://console.cloud.google.com/iam-admin/roles) (เลือกโปรเจกต์ `trackme-2829` ของคุณ) → กด **Create Role**
2. เพิ่มสิทธิ์ (Permissions) ดังนี้เท่านั้น:
   - `datastore.entities.get`
   - `datastore.entities.list`
   - `datastore.entities.update` *(ใช้เฉพาะตอนลบ Push Endpoint ที่หมดอายุ 404/410 ออกจาก `settings/push`)*
3. ไปที่ **IAM & Admin → Service Accounts** → สร้าง Service Account ใหม่ (เช่น `trackme-daily-push`) แล้วผูกเฉพาะ **Custom Role** ข้างต้น → สร้าง Key JSON ใหม่ไปอัปเดตใน GitHub Secret `FIREBASE_SERVICE_ACCOUNT` (และลบ Key เก่าออก)

---

## อัปเดต v6.1.0 (UX/UI Cross-Device, Touch Targets `>= 44px`, Z-Index/Escape Layering & Schema/Input Hardening)

- **การนำทางบนมือถือ, ทางลัดหน้าหลัก & Grid ตั้งค่า (`index.html`, `src/app.js`, `src/home.js`, `src/home.css`, `src/settings.js`, `src/period.js`, `src/symptoms.js`)**: เพิ่มทางลัด **`ประวัติ & รายงาน`** (`overview`) ใน `#quick-sheet` (เมนู `+`) และบนหน้าหลัก, ปรับปุ่ม **`ออกกำลัง`** บน `#bottom-nav` ให้ใช้ `data-nav="health"` เพื่อติดสถานะ `is-active` ครอบคลุมทุกแท็บสุขภาพ, เปิด `#home-shortcuts` ทั้งบนคอมพิวเตอร์และมือถือเมื่อผู้ใช้เลือกทางลัดไว้, แก้ปุ่มล้างวันที่ในปฏิทินประจำเดือน (`[data-c-clear-sel]`) ให้รีเซ็ตวันที่ฝั่งอาการด้วย และรักษา `targetTab` (`symptoms` / `skin`) เมื่อกดลิงก์เปิดแท็บจากปฏิทิน
- **CSS Layering, Touch Targets `44px` & Accessibility (`src/design-tokens.css`, `src/style.css`, `src/util.js`, `src/ui.js`, `src/chatWidget.js`, `src/expense.js`)**: ปรับชั้น `z-index` (`.ai-chat-drawer` `75` < `.tm-chart-float-tip` `80` < `.modal-backdrop`/`.tm-modal-backdrop` `85` < `#app-lock` `120` < `.toast` `130`), ป้องกันการกด `Escape` ปิด Modal แล้วทะลุไปปิด Drawer/Quick Sheet ด้านล่าง, แก้ `openNotesAndFeedbackModal()` ใน `src/chatWidget.js` ให้อ่าน `modal.box`, บังคับพื้นที่กด `44px` (`px`) บนมือถือ `<= 767px`, ปรับคอนทราสต์ปฏิทินประจำเดือน (`.cal-period` `#5E1727` และ `.cal-sel` `#194971`), ใช้ Backdrop โทน Navy `rgb(25 73 113 / ...)` เดียวกันทั้งแอป, ถอด `maximum-scale=1` ใน viewport พร้อมปรับฟอนต์ `.input` เป็น `16px` บนมือถือ / `0.875rem` บนคอมพิวเตอร์ และเพิ่ม `label[for]`/`aria-label` ทั่วหน้าต่างย่อย
- **Schema & Input Validation (`src/schema.js` และฟอร์มบันทึกทุกหมวด) + Immediate Recovery Feedback (`src/workout.js`)**: ตรวจปฏิทินจริง (`validCalendarDate`), ขีดจำกัดตัวเลข/เงิน/วันเวลา และป้องกันการกรอกค่าผิดรูปก่อนเขียน Firestore พร้อมแสดง feedback และ `toast()` ทันทีในหัวข้อ **การฟื้นตัวในวันถัดไป** ก่อน `await updateDoc(...)`
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงทั้งหมดใช้โครงสร้าง collection และกฎใน `firestore.rules` เดิม

## อัปเดต v5.10.0 (4 กล่องมาโคร น้ำตาล · โซเดียม, หน้าอาหารกระชับ, Modals แพลนเนอร์ & ขนาดช่องกรอก/Dropdown เท่าปุ่ม)

- **UI ฝั่ง Client (`src/home.js`, `src/home.css`, `src/food.js`, `src/donutChart.js`, `src/planner.js`, `src/style.css`, `index.html`)**: รวมกล่อง **น้ำตาล · โซเดียม** แสดง `Xg · Ymg` (`เฉพาะรายการที่ระบุ`) บนการ์ดสรุปหน้า Home และ Food, ปรับสัดส่วน DonutChart เทียบเป้าหมายแคลอรี่, นำ Legend และข้อความแนะนำใต้กราฟออกจากหน้า Food แล้วย้ายกรอบ `#f-advice` มาไว้ใต้เส้นขีดในการ์ดแคลอรี่, ปรับหัวข้อ/ปุ่มของป๊อปอัพ Weekly Planner (`จัดการ & แก้ไข`, `จัดการ & ย้ายวัน`), และปรับขนาดตัวอักษร/ความสูงช่องกรอกและ dropdown ให้เท่ากับปุ่ม (`0.75rem`) คู่กับ `maximum-scale=1` ใน viewport
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงทั้งหมดใช้โครงสร้าง collection และกฎใน `firestore.rules` เดิม

## อัปเดต v5.9.0 (Home/Food 5 มาโคร, ฟอร์มอาหารกระชับ, Drag & Drop หน้าแรก, ซิงค์ชื่อมื้อ & การ์ดการแจ้งเตือน)

- **การ์ดการแจ้งเตือนในหน้าตั้งค่า (`src/settings.js`)**: ใช้หัวข้อ **การแจ้งเตือน** พร้อมคำอธิบาย *"รับการแจ้งเตือน Planner, ตารางนัด และรอบเดือนทุกวันเวลา 12:15 น. แม้ไม่ได้เปิดแอปค้างไว้"* และนำตัวเลือกแจ้งเตือนรอบเดือนในเบราว์เซอร์ (`#st-remind`) รวมถึงกล่องย้ายข้อมูล Room Code (`#st-migrate`) ออกจาก UI หน้าตั้งค่า โดยคงระบบ Web Push (VAPID) และ `scripts/daily-push.mjs` เดิมทั้งหมด
- **ซิงค์ชื่อมื้ออาหาร (`src/profile.js`)**: เมื่อเปลี่ยนชื่อมื้ออาหารใน **ตั้งค่า → เป้าหมายพลังงาน & มื้ออาหาร** ระบบจะอัปเดต `food_records` ที่เชื่อมโยง (`mealId` หรือชื่อมื้อเดิม) ใน Firestore แบบ `writeBatch` โดยใช้สิทธิ์ `users/{uid}/food_records` เดิม
- **จัดลำดับหน้าแรกด้วย Drag & Drop (`src/homeWidgetSettings.js`)**: รองรับทั้งเมาส์และสัมผัสโดยเก็บใน `localStorage` ของเครื่องเช่นเดิม
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงทั้งหมดใช้โครงสร้าง collection และกฎใน `firestore.rules` เดิม

## อัปเดต v5.8.0 (Weekly Planner รายสัปดาห์ & ย้ายวัน, Responsive DonutChart Tooltips & Pastel Blue Theme)

- **Weekly Planner รายสัปดาห์ จันทร์–อาทิตย์ และย้ายวันงาน (`src/planner.js`, `src/schema.js`)**: รองรับแสดงแผนทีละ 1 สัปดาห์พร้อมเลื่อนสัปดาห์ก่อนหน้า/ถัดไป, กระดาน 7 คอลัมน์ + Drag & Drop บน Desktop, แถบ 7 วัน + Modal ย้ายวันบน Mobile พร้อม Date Picker ข้ามสัปดาห์ โดยเก็บประวัติการย้ายเฉพาะสัปดาห์ใน `moves` / `skips` ภายใน `settings/planner` เดิม (อยู่ภายใต้ขีดจำกัด 30 fields ของ `firestore.rules` และรองรับข้อมูลบัญชีเดิมทั้งหมดโดยไม่ต้อง migration)
- **DonutChart Tooltip ป้องกันล้นขอบจอ & Legend (`src/donutChart.js`, `src/ui.js`, `src/home.js`, `src/food.js`)**: ใช้ DonutChart ร่วมกันระหว่างหน้าหลักและหน้าอาหาร, แสดง Legend ใต้วงแหวน, และแสดง Floating Tooltip พร้อม Collision Detection ตรวจขอบจอมือถือ
- **Pastel Blue-Primary Theme (`src/design-tokens.css`, `src/style.css`, `src/home.css`)**: ปรับชุดสีเน้นโทนฟ้าพาสเทลหลักทั้งแอปโดยคงความชัดเจนของตัวอักษรและสีสถานะเดิม
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงใช้โครงสร้าง `settings/planner` และ `workout_records` เดิมทั้งหมด

## อัปเดต v5.6.0 (Food Mobile + Desktop UX/UI Unification)

- **ปรับ UX/UI หมวดอาหารและหน้าต่างย่อยทั้งหมด**: ใช้ Brand Palette และพื้นผิว Neutral เดียวกัน (ไม่แยกสีมื้ออาหารหรือหมวดอาหาร), พื้นที่กดขั้นต่ำ `44px`, จัดเลย์เอาต์ 2 คอลัมน์บน Desktop ในสรุปด้านบน ฟอร์ม+รายการอาหาร, `foodEditor.js`, `foodsearch.js` และตาราง 6 คอลัมน์ในคลังอาหาร, แสดงปุ่ม `★ โปรด` / `แก้ไข` / `ลบ` ชัดเจนบน Desktop, เพิ่มพรีวิวภาพสแกนชั่วคราวฝั่ง Client (ไม่บันทึกรูปลง Firestore) และเพิ่มการคัดลอกมื้อ/เมนูในหน้าต่างค้นหาประวัติอาหาร
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: เปลี่ยนเฉพาะฝั่ง client UI, modal lifecycle (`onClose` cleanup) และเลขเวอร์ชัน

## อัปเดต v5.5.0 (Warm Wellness Brand & ยกเลิกตัวเลือกธีม)

- **ใช้สีประจำแอปชุดเดียว**: Semantic Tokens ใน `src/design-tokens.css` กำหนด Warm Wellness, Navigation ใช้ Charcoal/Soft Mint และสี Success/Warning/Error ยังคงใช้ตามสถานะ
- **ยกเลิกการเลือกธีมและสีประจำหมวด**: ตั้งแต่รุ่นนี้ไม่มีตัวเลือกธีมในหน้าตั้งค่าและไม่มีสีไอคอนแยกตามหมวดหมู่
- **หน้าอาหาร**: ปุ่มเครื่องมือเพิ่มเติมใช้พื้นขาว ขอบ Neutral และ Hover สี Mint อ่อน; หัวรายการอาหารทุกมื้อใช้พื้น Neutral พร้อมไอคอนแยกมื้อ โดยคงชื่อมื้อที่ผู้ใช้กำหนดและ MEAL_ORDER; แท็บบันทึก/สรุปใช้พื้นขาวนวลและ Active Mint
- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: เปลี่ยนเฉพาะ UI, style tokens และเลขเวอร์ชัน

## อัปเดต v5.4.0 (Segmented Tabs มาตรฐาน, Pie Chart & Swipe อาหาร, ย่อหน้ายาว & มุมมองสรุป)

- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงทั้งหมดอยู่ในฝั่ง client (`src/style.css`, `src/home.css`, `src/app.js`, `src/categories.js`, `src/dashboard.js`, `src/weekly.js`, `src/food.js`, `src/foodCalculations.js`, `src/body.js`, `src/symptoms.js`, `src/period.js`, `src/care.js`, `src/inventory.js`, `src/workout.js`, `src/expense.js`, `src/icons.js`, `src/version.js`)
- **Segmented Tabs (`.tm-seg`) & การย่อหน้ายาว**: ปรับตัวสลับแท็บทั่วทั้งแอปให้ใช้รูปแบบเดียวกันทั้ง 4 ธีม และแบ่งแท็บย่อยในหน้า ร่างกาย, อาการ, ประจำเดือน, ดูแล, ของใช้, ออกกำลังกาย และรายรับ-รายจ่าย พร้อมรองรับ `trackme:focus` deep-link อัตโนมัติ
- **หน้าอาหาร & มุมมองสรุป**: ใช้ Pie Chart แยกแคลอรี่รายมื้อ, เลือกทั้งมื้อ, ลากวางย้ายมื้อ (Drag & Drop), ปัดซ้ายแก้ไข/ลบ, ปัดขวารายการโปรด, ปรับคำแนะนำโภชนาการตามเกณฑ์หลายปัจจัย, เปลี่ยนชื่อ **สรุปสัปดาห์** เป็น **สรุป** พร้อมลดแถบสลับหน้าที่ซ้ำซ้อนกับหน้า **ภาพรวม**, และปรับขนาดฟอนต์บนมือถือให้กระชับขึ้น

---

## อัปเดต v5.3.0 (Planner ด้านบนหน้าหลัก, เมนู 4 แท็บ, Phosphor Duotone ทั้งแอป & ซิงค์คลังอาหาร)

- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: ปรับฝั่ง client ใน `src/home.js`, `src/planner.js`, `src/categories.js`, `src/app.js`, `src/food.js`, `src/foodCalculations.js`, `src/schema.js`, `src/style.css`, `src/home.css`, `src/icons.js`, `src/homeWidgetSettings.js`, `src/navigationSettings.js`, `src/preview.js`, `src/version.js`, `index.html` และ `vite.config.js` (เพิ่มเพียง optional field `customFoodId` ใน `food_records` ซึ่งอยู่ภายใต้ขีดจำกัด 30 fields ของ `firestore.rules` เดิม)
- **Weekly Planner ด้านบนสุด & ปรับหน้าต่างเพิ่มกิจกรรม**: แสดงการ์ด **Weekly Planner** เป็นส่วนแรกของหน้าแรกทันที พร้อมแถบวันที่เลื่อนซ้าย-ขวาได้, เมนู **วางแผน** (`กิจกรรม`, `ออกกำลังกาย`, `นัดหมาย`), เปลี่ยนคำเป็น **กิจกรรม**, และลดความซับซ้อนในหน้าต่าง **เพิ่มกิจกรรม** (ผู้ใช้ที่เคยจัดลำดับวิดเจ็ตเองไว้ในเครื่องสามารถกดรีเซ็ตลำดับได้ที่ **ตั้งค่า → ส่วนประกอบหน้าแรก**)
- **เมนูหลัก 4 แท็บ & แท็บหมวดหมู่สุขภาพ/ดูแล**: เมนูหลักแสดง **อาหาร**, **สุขภาพ**, **+**, **การเงิน**, **ดูแล** โดยแตะโลโก้ **Track Me** เพื่อกลับหน้าหลัก ส่วนแถบเมนูย่อยในกลุ่มสุขภาพและดูแลใช้การ์ดไอคอนทรงเดียวกับ **หมวดหมู่** บนหน้าหลักครบทั้ง 4 ธีม
- **Phosphor Duotone ทั้งแอป (ออฟไลน์ 100%)**: ใช้ไอคอน **Phosphor Duotone** (`@phosphor-icons/core` ใน `src/icons.js`) สำหรับทุกเมนู หมวดหมู่ ทางลัด แผ่น `+` และ UI ทั่วทั้งแอป พร้อมถอด `src/fluentEmoji.js`, `lucide` และ `@fortawesome/fontawesome-free` ออก
- **ซิงค์การแก้ไขข้อมูลจากคลังอาหาร**: เมื่อแก้ไขรายการในคลังอาหาร ระบบจะอัปเดตฟอร์มอาหารที่เลือกอยู่และรายการอาหารที่ตรงกันในวันที่เปิดอยู่โดยอัตโนมัติ

---

## อัปเดต v5.2.0 (4 ธีม, Lucide Icons, Preview Mode, Responsive Dashboard & UX)

- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การเปลี่ยนแปลงทั้งหมดอยู่ในฝั่ง client (`src/theme.js`, `src/icons.js`, `src/version.js`, `src/preview.js`, `src/home.js`, `src/home.css`, `src/dashboard.js`, `src/ui.js`, `src/util.js`, `src/design-tokens.css`, `src/style.css` และหน้า UI ต่าง ๆ)
- **ธีมแอป 4 รูปแบบ**: รองรับ **Baby Blue** (`baby-blue` ค่าเริ่มต้น), **Pastel** (`pastel`), **Cozy** (`cozy` โทนครีมน้ำตาลอบอุ่นเดิม) และ **Dark mode** (`dark`); หากเครื่องผู้ใช้เคยบันทึกค่า `'minimal'` ใน `localStorage` ระบบจะแปลงเป็น `'baby-blue'` ให้อัตโนมัติ
- **Lucide Icons, Navigation & Accessibility**: เปลี่ยนไอคอนทั่วทั้งแอปมาใช้ชุด `lucide` (`src/icons.js` แบบ inline SVG), แสดงเลขเวอร์ชันจาก `package.json` (`src/version.js`), ย้ายปุ่ม **AI Chat** ไปไว้ที่ Header, ฝัง **+** ตรงกลาง Bottom Nav, ยุบปุ่มเลื่อนหน้าจอเหลือปุ่มเดียวซ่อนอัตโนมัติ, และเพิ่ม focus trap + `Escape` + คืน focus ในหน้าต่าง dialog ต่าง ๆ
- **โหมดดูตัวอย่างโดยไม่เข้าสู่ระบบ (`src/preview.js`)**: กดปุ่ม **ดูตัวอย่างก่อนใช้งาน** ในหน้าเข้าสู่ระบบเพื่อลองสำรวจข้อมูลตัวอย่างทั้งแอปโดยไม่เชื่อม Firebase หรือแก้ไขบัญชีจริง และกดปุ่มออกจากโหมดตัวอย่างบนแถบด้านบนเพื่อล้างแคชชั่วคราวของ `preview-guest` ได้ทันที
- **Responsive Home / Dashboard & การจัดกลุ่มข้อมูล**: หน้า Home (`src/home.css`) รองรับทั้ง 4 ธีม, แดชบอร์ด (`src/dashboard.js`) มีปุ่มสลับมุมมองระหว่างแดชบอร์ด สรุปสัปดาห์ และรายงานในกลุ่มสุขภาพที่กระชับเหลือ 5 แท็บ, ส่วนหน้าอาหาร รายจ่าย และออกกำลังกายมีตัวสลับมุมมองและเมนูพับ `<details>` สำหรับเครื่องมือเสริม ช่องเสริม และประวัติที่ยาวเกิน 5 รายการ

---

## อัปเดต v5.1.0 (Responsive Layout & Desktop Navigation)

- **ไม่ต้องอัปเดต Firestore Rules หรือย้ายข้อมูล**: การปรับครั้งนี้เปลี่ยนเฉพาะ layout, sticky offsets และการแสดง summary cards ใน client
- **Tablet/desktop**: Home, อาหาร, ออกกำลังกาย และร่างกายเปลี่ยนเป็น layout เนื้อหาหลักพร้อม sidebar ตั้งแต่ความกว้าง 768px; หน้าอื่นยังคง layout เดิม
- **อัปเดตเว็บ**: ปิด/เปิดหน้าเว็บหรือ reload ให้ browser รับ assets รุ่นใหม่; ข้อมูลบัญชีไม่ต้องล้าง

---

## อัปเดต v4.8.0 (Lazy Loading & แคชแดชบอร์ดรายเดือนในเครื่อง)

- **ไม่ต้องอัปเดต `firestore.rules` เพิ่มเติม**: ไม่มีการเพิ่ม collection หรือฟิลด์ใหม่ใน Firestore; แคชแดชบอร์ดเก็บเฉพาะบนอุปกรณ์ใน `localStorage` (`trackme_overview_cache_v1`)
- **แคชยอดสรุปแดชบอร์ด (`overview`)**: เก็บข้อมูลอาหารช่วงเดือนแบบย่อและยอดสรุปรายเดือนต่อผู้ใช้/ช่วงเวลาไว้ในเครื่องเป็นเวลา 24 ชม. (สูงสุด 6 รายการ) เพื่อลดการอ่านซ้ำจาก Firestore ทุกครั้งที่เปิดแอป และล้างแคชอัตโนมัติเมื่อเพิ่ม/แก้ไข/ลบรายการอาหาร (สามารถกดปุ่ม `🔄 รีเฟรช` ในหน้าแดชบอร์ดเพื่อโหลดใหม่ได้ตลอด)
- **Lazy Loading**: หน้าและโมดูลที่ยังไม่ได้ใช้งานในหน้าแรก (รายจ่าย, แชท AI, สัตว์เลี้ยง, ของใช้, ผลแล็บ, แพลนเนอร์ ฯลฯ) จะถูกโหลดเฉพาะเมื่อคลิกเปิด/สลับเข้าใช้งาน

---

## อัปเดต v4.7.0 (ลดการเรียก AI และเพิ่มระบบแคชในเครื่อง 5 จุด)

- **ไม่ต้องอัปเดต `firestore.rules` เพิ่มเติม**: การแคชทั้งหมดเก็บไว้ฝั่งเบราว์เซอร์ใน `localStorage` ของอุปกรณ์นั้นเท่านั้น (ไม่ซิงค์ลง Firestore)
- **รายการแคชและการลดโทเค็น**:
  1. แคชผลค้นหาโภชนาการต่อ 100 กรัมจาก AI ใน `trackme_nutrition_v1` (TTL 30 วัน, จำกัด 300 รายการ) พร้อมแสดงป้าย `แคช AI ในเครื่อง`
  2. ผ่อนเกณฑ์ OCR ฉลากในเครื่อง (`tesseract.js`) เป็นอ่านค่าหลักครบอย่างน้อย 3 จาก 4 ค่า (`calories`, `protein`, `carbs`, `fat`) และคง warm worker ไว้ 60 วินาที
  3. จับคู่อาหารกับคลังในเครื่องแบบ fuzzy ด้วย `normalizeFoodName()` ตัดหน่วยน้ำหนัก/ปริมาตรท้ายชื่อ (`150g`, `120 กรัม`, `250 มล.`) ก่อนเรียก AI
  4. แคชรูปท่าออกกำลังกายใน `trackme_eximg_v1` (จำกัด 300 รายการ)
  5. แคชผลค้นหา USDA (คีย์ภาษาอังกฤษที่แปลแล้ว) และ Open Food Facts ใน `trackme_foodsearch_v1` (TTL 7 วัน, จำกัด 60 รายการ)

---

## อัปเดต v4.6.0 (Zepp CSV 3 รูปแบบ ไม่ใช้ AI)

- **ไม่ต้องอัปเดต `firestore.rules` เพิ่มเติม**: ยังบันทึกลง `body_records` (`zepp_YYYY-MM-DD`, `source: 'zepp_csv'`) ด้วยฟิลด์เดิมทั้งหมด ค่าเสริม (HR, อัตราการหายใจ, งีบ, ระยะวิ่ง) เก็บสรุปในช่อง `note`
- **วิธีใช้**: เมนู **ร่างกาย** → การ์ด **การนอน & ก้าวเดิน** → **นำเข้า Zepp CSV (3 รูปแบบ)** เลือกได้หลายไฟล์พร้อมกัน ระบบตรวจรูปแบบจากหัวตารางเอง, รวมข้อมูลวันเดียวกัน และเปิดหน้าตรวจยืนยันก่อนบันทึก ทั้งหมดประมวลผลในเบราว์เซอร์ ไม่เรียก AI และไม่ใช้ Token
- **รูปแบบที่รองรับ**:
  1. `date,time,stage,hr,respiratory_rate` — ข้อมูลรายนาทีระหว่างนอน: รวมนาทีหลับลึก/ตื้น/REM/ตื่น (รองรับ stage เป็นคำ เช่น `deep`, `light`, `rem`, `awake` หรือรหัส Zepp `5/4/8/7`), เวลาเข้านอน/ตื่น, HR เฉลี่ย/ต่ำสุด และอัตราการหายใจเฉลี่ย; แยกคืนเมื่อเว้นช่วงเกิน 3 ชั่วโมง และนับเป็นวันที่ตื่นนอน
  2. `date,deepSleepTime,shallowSleepTime,wakeTime,start,stop,REMTime,naps` — สรุปการนอนรายวัน (นาที) พร้อมเวลาเข้านอน/ตื่นจาก `start`/`stop`, นาทีตื่นระหว่างคืน และการงีบ (`naps`)
  3. `date,steps,distance,runDistance,calories` — ก้าวเดิน, ระยะทาง (แปลงเมตรเป็น กม.), ระยะวิ่ง และแคลอรี่

---

## อัปเดต v4.5.0 (แดชบอร์ดภาพรวมรายเดือน)

- **ไม่ต้องอัปเดต `firestore.rules` เพิ่มเติม**: แดชบอร์ดอ่านข้อมูลจาก `food_records`, `workout_records`, `body_records` และ `expense_records` ที่มีอยู่แล้ว ไม่ได้สร้าง collection ใหม่
- **แท็บใหม่**: เปิดได้จากกลุ่มเมนู **สุขภาพ** → แท็บ **📈 แดชบอร์ด** (เป็นแท็บแรกของกลุ่ม) แสดงกราฟเปรียบเทียบน้ำหนัก แคลอรี่ การออกกำลังกาย และค่าใช้จ่ายรายเดือนในหน้าเดียว
- เลือกช่วงเวลา 3/6/12 เดือนได้ และกดรีเฟรชเพื่อโหลดข้อมูลใหม่

---

## อัปเดต v4.4.0 (อาการน้องหมา, โน้ต/Feedback, Zepp, Cooldown รายโมเดล & Daily Push 12:15 น.)

- **ไม่ต้องอัปเดต `firestore.rules` เพิ่มเติม**: บันทึกอาการน้องหมา (`pet_care_records` แบบ `recordKind: 'symptom'`), ข้อมูลการนอน/ก้าวเดิน (`body_records` เช่น `zepp_YYYY-MM-DD`), โน้ตผู้ช่วย (`settings/note_*`) และ Feedback (`settings/feedback_*`) ใช้ collection เดิมและอยู่ภายใต้ข้อจำกัดของ `firestore.rules` ชุดปัจจุบันแล้ว
- **Daily Push (`12:15 ICT`)**: ใช้ GitHub Secrets ชุดเดิม (`FIREBASE_SERVICE_ACCOUNT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) โดย workflow ชื่อ **`Daily Push Notifications (12:15 ICT)`** และรันอัตโนมัติตาม cron `15 5 * * *` (12:15 น. เวลาประเทศไทย)
- **Zepp (การนอน & ก้าวเดิน)**: เนื่องจาก Track Me เป็นเว็บแอป (PWA) ฝั่งเบราว์เซอร์ จึงนำเข้าข้อมูลผ่านการกรอกเอง, นำเข้าไฟล์ Zepp CSV (`ACTIVITY*.csv` + `SLEEP*.csv`), หรือสแกนภาพหน้าจอแอป Zepp ด้วย AI Vision (ใช้คีย์ AI ที่ตั้งไว้ในอุปกรณ์)
- **AI Key & Lockfile**: แยก cooldown รายโมเดลใน `localStorage` เพื่อยังสลับใช้โมเดลสำรองใน provider เดียวกันได้เมื่อโมเดลหนึ่งเต็มโควตา; สำหรับนักพัฒนาที่ติดตั้งบนเครื่อง ควรใช้ `npm ci` และรัน `npm run lock:check` ก่อน commit เสมอ

---

## อัปเดต v8.2.0 Beta (ต่อยอด V1.1 Batches 1–6 + WP7–WP13)

- **ไม่ต้องอัปเดต Firestore Rules หรือทำ data migration เพิ่มเติม**: การตั้งค่าการแจ้งเตือนใหม่เก็บเป็น nested map `preferences` ภายใน `users/{uid}/settings/push`, สถานะกันแจ้งเตือนซ้ำเก็บเฉพาะใน `localStorage` แยกตาม UID (`trackme_notif_ledger_v1:${uid}`) และสลิป OCR ทำงานบนเครื่อง 100% โดยไม่เพิ่มฟิลด์นอกสคีมาใน `expense_records`
- **Dev PWA (`VITE_PWA_DEV`):** ในโหมด `npm run dev` ปิด `VitePWA` `devOptions` เป็นค่าเริ่มต้นเพื่อหลีกเลี่ยง `Error: send was called before connect` บน Vite 6 (และแอปจะล้าง `dev-sw.js` ที่ค้างให้อัตโนมัติในโหมด dev); หากต้องการทดสอบ dev Service Worker โดยตั้งใจให้กำหนด `VITE_PWA_DEV=true` ส่วน production build (`npm run build`) ยังคงสร้างและลงทะเบียน Service Worker ตามปกติ
- **ระบบแจ้งเตือน 3 ชั้น (ขอบเขตจริง):**
  1. **แจ้งเตือนในแอป (In-app):** ทำงานเมื่อเปิดแอปและโหลดข้อมูลแล้ว
  2. **Browser Notification:** ทำงานเมื่อเปิดแท็บแอปไว้และอนุญาตสิทธิ์ในเบราว์เซอร์ (จัดการได้ที่ **ตั้งค่า → การแจ้งเตือน** เพียงจุดเดียว)
  3. **Scheduled Daily Push (`12:15 น. ICT`):** ต้องตั้งค่า GitHub Actions Secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `FIREBASE_SERVICE_ACCOUNT`) ตามหัวข้อ v2.6 ด้านบน; บน GitHub Pages **ไม่รองรับ real-time custom-time background push ขณะปิดเบราว์เซอร์** และเครื่องมือล้างแจ้งเตือน/ถอดการลงทะเบียนอุปกรณ์ Web Push อยู่ที่ **ตั้งค่า → การแจ้งเตือน (`#st-push-card`)**
- **การตั้งค่าใหม่ที่ผู้ใช้ควบคุมได้:** หน้าตั้งค่าแบบ Accordion พับเริ่มต้น, ปรับแท็บนำทางล่างพร้อมตัวอย่างสดและ Save/Discard, จัดเรียงเมนูด้วย Drag & Drop + Touch/Pointer, ซ่อน/แสดงโมดูลและทางเข้าแชท AI, ซ่อน/แสดงปุ่มวอร์มสั้น/คูลดาวน์สั้น, ตั้งเวลาเตือนงานไม่ระบุเวลา (`preferredTime`) และเลือกหมวดแจ้งเตือน
- **ส่ง Feedback แอป:** ผู้ทดลองใช้งาน v8.2.0 Beta สามารถส่งรายงานหรือข้อเสนอแนะได้ที่ **ตั้งค่า → ส่ง Feedback แอป** (`#st-open-feedback`) ซึ่งบันทึกไว้ใต้บัญชีตนเอง (`settings/feedback_*`)
