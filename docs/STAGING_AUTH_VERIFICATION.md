# คู่มือยืนยัน Google Sign-In และการแยกบัญชีบน Staging (Two-Account Isolation)

เอกสารนี้ใช้สำหรับยืนยันการทำงานจริงของ **Google Sign-In**, การคืนค่า Session และความสะอาดของข้อมูลเมื่อสลับบัญชีระหว่าง **Account A** และ **Account B** บนสภาพแวดล้อม Staging ที่แยกจาก Production โดยสิ้นเชิง

> **ขอบเขตความปลอดภัย:** ห้ามใช้โปรเจกต์ `trackme-2829` (Production) ข้อมูลผู้ใช้จริง หรือบัญชี Production สำหรับการทดสอบนี้ และห้ามแก้ไข `firestore.rules` เพื่อลดความเข้มงวดของสิทธิ์เพื่อให้ทดสอบผ่าน

---

## 1) การตั้งค่า Firebase Staging Project

สร้าง Firebase project แยกต่างหากสำหรับ Staging (เช่น `trackme-staging-xxxx`, แผน Spark) และเตรียมค่า Web App Config:

1. เปิด [Firebase Console](https://console.firebase.google.com) → เลือกโปรเจกต์ **Staging** เท่านั้น
2. ไปที่ **Project settings → General → Your apps → Web app** เพื่อคัดลอกค่า public web config:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID` (ต้อง **ไม่ใช่** `trackme-2829`)
   - `VITE_FIREBASE_STORAGE_BUCKET` (ตัวเลือก)
   - `VITE_FIREBASE_MESSAGING_SENDER_ID` (ตัวเลือก)
   - `VITE_FIREBASE_APP_ID`
3. ไปที่ **Build → Firestore Database** สร้างฐานข้อมูล Staging แล้วทดสอบ/เผยแพร่ `firestore.rules` ของ repository บน Staging project เท่านั้น (ตรวจสอบ Project ID ให้ถูกต้องก่อนกด Publish)

---

## 2) การตั้งค่า Google OAuth บน Staging

1. ใน Firebase Console (โปรเจกต์ Staging) → **Build → Authentication → Get started**
2. แท็บ **Sign-in method** → เปิด **Google** → ตั้งค่า *Project support email* → **Save**
3. แท็บ **Settings → Authorized domains** → เพิ่มโดเมนที่ใช้ทดสอบ:
   - `localhost` (มักมีอยู่แล้วสำหรับ `npm run dev` / `npm run preview`)
   - โดเมน staging ของคุณ (ถ้า deploy staging แยก)
4. ตรวจสอบว่าไม่มี OAuth error ต่อไปนี้ขณะทดสอบ:
   - `auth/unauthorized-domain`: ยังไม่ได้เพิ่มโดเมนใน Authorized domains
   - `auth/operation-not-allowed`: ยังไม่ได้เปิด Google provider
   - `auth/configuration-not-found`: ยังไม่ได้เปิดใช้ Firebase Authentication ในโปรเจกต์ Staging

> แอปตั้งค่า `prompt: 'select_account'` ใน `src/firebase.js` เพื่อให้หน้าเลือกบัญชี Google แสดงทุกครั้งที่กดล็อกอิน ช่วยลดโอกาสล็อกอินซ้ำบัญชีเดิมโดยไม่ได้ตั้งใจระหว่างสลับ Account A ↔ Account B

---

## 3) การกำหนดค่าโดยไม่เปิดเผย Secrets

1. คัดลอกไฟล์ `.env.example` ไปเป็น `.env.local` (ไฟล์ `.env.local` ถูก ignore ใน `.gitignore` แล้ว — **ห้าม commit `.env*` ยกเว้น `.env.example`**):
   ```bash
   cp .env.example .env.local
   ```
2. กรอกค่าจากโปรเจกต์ Staging ใน `.env.local` และตั้งค่า fail-closed เพื่อป้องกัน fallback กลับไปยังค่าเริ่มต้นของ Production:
   ```ini
   VITE_FIREBASE_REQUIRE_ENV=true
   VITE_FIREBASE_API_KEY=<staging-web-api-key>
   VITE_FIREBASE_AUTH_DOMAIN=<staging-project>.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=<staging-project>
   VITE_FIREBASE_APP_ID=<staging-app-id>
   ```
3. พฤติกรรมที่ implement จริงใน `src/firebase.js`:
   - หากไม่ตั้งค่า `VITE_FIREBASE_*` เลยและไม่ได้ตั้ง `VITE_FIREBASE_REQUIRE_ENV=true` ระบบจะใช้ค่าเริ่มต้นของโปรเจกต์ที่กำหนดไว้ในโค้ด
   - หากตั้งค่า `VITE_FIREBASE_*` ตัวใดตัวหนึ่งหรือตั้ง `VITE_FIREBASE_REQUIRE_ENV=true` ระบบจะ **ไม่นำค่า fallback ของ Production มาผสม** และจะ fail closed (`auth/invalid-config`) พร้อมแสดงข้อความแจ้งบนหน้า Login ทันทีเมื่อขาดค่าบังคับ (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`) หรือพบค่า placeholder
4. ค่าที่ขึ้นต้น `VITE_` ถูกฝังลง client bundle ตอน build — ห้ามใส่ private key, `FIREBASE_SERVICE_ACCOUNT`, `VAPID_PRIVATE_KEY` หรือ OAuth client secret ลงใน `.env.local` เด็ดขาด

---

## 4) การเตรียมบัญชีทดสอบ 2 บัญชี (Synthetic Test Accounts)

1. เตรียมบัญชี Google สำหรับทดสอบที่แยกจากบัญชีใช้งานจริง 2 บัญชี:
   - **Account A** (เช่น `trackme-qa-a@...`) — สำหรับบันทึกข้อมูลสังเคราะห์ชุด A
   - **Account B** (เช่น `trackme-qa-b@...`) — สำหรับบันทึกข้อมูลสังเคราะห์ชุด B
2. ใช้ข้อมูลสังเคราะห์ที่ไม่ใช่ข้อมูลสุขภาพหรือการเงินจริง เช่น ชื่ออาหาร `"QA-Meal-A"`, รายจ่าย `"QA-Coffee-A 55 บาท"`, โน้ต `"QA-Note-A"`
3. รันแอปด้วย config Staging บนพอร์ต 3000:
   ```bash
   npm run dev
   ```
   *(หรือทดสอบกับ production bundle ด้วย `npm run build && npm run preview` โดยยังมี `.env.local` ของ Staging อยู่)*

---

## 5) ขั้นตอนการทดสอบ `Account A → Logout → Account B` และกรณีขอบ

1. **Pre-check Project ID:** เปิด DevTools Console / Network ยืนยันว่า request ไปยัง `identitytoolkit` และ Firestore ชี้ไปยังโปรเจกต์ Staging เท่านั้น ไม่ใช่ `trackme-2829`
2. **Google Sign-In ยกเลิก / Error (ถ้าสะดวกจำลอง):**
   - กด **เข้าสู่ระบบด้วย Google** แล้วปิด popup → ต้องไม่แสดง error และไม่ส่ง runtime error report
   - ทดสอบเปิดโหมดออฟไลน์ชั่วคราวแล้วกดล็อกอิน → ต้องแสดงข้อความให้เชื่อมต่ออินเทอร์เน็ต
3. **Account A Login & Restore:**
   - ล็อกอินด้วย **Account A**
   - เพิ่มข้อมูลสังเคราะห์ชุด A อย่างน้อยในหน้า **อาหาร**, **การเงิน (รายจ่าย)**, **น้ำหนัก**, **บันทึกเตือน**, และสร้างรายงาน/ดูช่วงวันที่ใน **ประวัติ & รายงาน**
   - รีเฟรชหน้าเว็บเต็มรูปแบบ (`Reload`) → Session ของ Account A ต้องคืนค่าอัตโนมัติ และข้อมูลชุด A ยังอยู่ครบ
4. **Account A → Logout → Account B:**
   - กด **ตั้งค่า → ออกจากระบบ** (ทดลองกดยกเลิกในกล่องยืนยันก่อน → ต้องยังคงอยู่ในระบบ; จากนั้นกดยืนยัน)
   - หลังออกจากระบบ: หน้าจอต้องกลับไปที่ `#login-screen`, ข้อมูล Account A หายจาก DOM และ `summary_cache_<uidA>` ถูกลบจาก `localStorage`
   - ล็อกอินด้วย **Account B** (เลือก Account B จาก Google account chooser)
   - ตรวจทุกหน้าสำคัญ (**หน้าแรก**, **อาหาร**, **การเงิน**, **สุขภาพ**, **ประวัติ & รายงาน**, **ตั้งค่า → ชื่อบัญชี/Sync Log/โน้ตผู้ช่วย**)
5. **Preview Mode Isolation:**
   - ออกจากระบบ Account B → กด **ดูตัวอย่างโดยไม่เข้าสู่ระบบ**
   - ตรวจว่าขึ้นแบนเนอร์โหมดตัวอย่าง, ปิดการบันทึกจริง, ไม่มีการเรียก Google Sign-In/Firestore, และเมื่อกด **เข้าสู่ระบบ Google** เพื่อออกจากตัวอย่าง ข้อมูล preview (`preview-guest`) ต้องถูกล้างก่อนล็อกอินบัญชีจริง
   - (ตัวเลือก) ล็อกอิน Account A แล้วกดเข้า Preview Mode → ต้องไม่เห็นข้อมูล A และระบบจะ sign out session พื้นหลังอัตโนมัติ
6. **Delayed Async / Offline Simulation:**
   - ขณะอยู่ Account A เปิด **การบันทึก/ลบรายการ** หรือ **แชทผู้ช่วย (บันทึกโน้ต/ยืนยันคำสั่ง)** ระหว่างเครือข่ายช้า (`Slow 3G` ใน DevTools) แล้วรีบออกจากระบบ → เข้า Account B
   - ยืนยันว่าเมื่อคำขอของ A สำเร็จหรือล้มเหลวทีหลัง ไม่มี toast/DOM/state ของ A มาทับหน้าจอของ B
7. **Direct Cross-Account Rules Check (ถ้ามี Console access):**
   - ตรวจใน DevTools ว่า query Firestore ของ Account B อ่านได้เฉพาะ `/users/{uidB}/...` เท่านั้น และไม่พบเอกสารของ `uidA`

---

## 6) ผลลัพธ์ที่คาดหวัง (Pass) และเงื่อนไขที่ถือว่าล้มเหลว (Fail)

| รายการตรวจ | ผลลัพธ์ที่คาดหวัง (PASS) | เงื่อนไขที่ถือว่าล้มเหลว (FAIL) |
|---|---|---|
| Project target | Network requests ชี้ไปยัง Staging project เท่านั้น | พบ request ไปยัง `trackme-2829` (Production) |
| Google Sign-In & Cancel | เลือกบัญชีได้ทุกครั้ง; ปิด popup ไม่มี error ค้าง | ปิด popup แล้วขึ้น error หรือกดซ้ำแล้วยิง popup ซ้อน |
| Session Restore | Reload แล้วกลับเข้าบัญชีเดิมพร้อมข้อมูลเดิม | หลุดกลับหน้า Login หรือแสดงข้อมูลคนละบัญชี |
| Sign-Out Cleanup | ชื่อบัญชี, `#r-name`, รายงานตัวอย่าง และ `summary_cache_<uidA>` ถูกล้าง | ยังเห็นชื่อ/อีเมลหรือข้อมูล A หลัง Logout |
| Account A → Account B | Account B เห็นเฉพาะข้อมูล B (หรือว่างถ้าเป็นบัญชีใหม่) | พบรายการอาหาร/รายจ่าย/โน้ต/รายงาน/sync error ของ A ใน B |
| Preview Isolation | ข้อมูล Preview แยกขาดและถูกล้างเมื่อออก | ข้อมูล `preview-guest` ค้างหลังเข้า Account B หรือ Preview เขียนข้อมูลลง Firestore |
| Delayed Async | คำขอค้างของ A ไม่แสดง toast หรือทับ state ของ B | ข้อมูล/error/rollback ของ A โผล่ระหว่างใช้งาน Account B |

---

## 7) การแยกหลักฐาน Automated Mock/Emulator กับ Live Staging

| ประเภทหลักฐาน | สิ่งที่พิสูจน์ได้ | สิ่งที่ **ยังไม่สามารถ** ยืนยันแทนได้ |
|---|---|---|
| **Automated Unit / Mock Tests** (`src/auth.test.js`, `src/accountIsolation.test.js`, `src/sync.test.js`, `src/storageInventory.test.js`, `src/runtimeErrorMonitor.test.js`) | Config fail-closed, `select_account` parameter, concurrent sign-in/sign-out locks, error/cancellation/redirect handling, Auth Epoch guards, listener/cache/`syncState.error` cleanup, delayed rollback isolation, Preview isolation | OAuth popup/redirect จริงกับ Google servers, Authorized domains จริง, Persistent IndexedDB ของ Firebase SDK บนเบราว์เซอร์จริง, Multi-tab real session sync |
| **Firestore Emulator Suites** (`npm run test:rules`, `npm run test:persistence`) | Firestore Rules ปฏิเสธ unauthenticated/cross-user และ schema validation บน Emulator ในเครื่อง/CI (ต้องใช้ Java 21+) | Parity กับ Production Firestore Rules จริงและพฤติกรรม latency/network บนอินเทอร์เน็ตจริง |
| **Playwright E2E** (`npm run test:e2e`) | UI/UX flows ใน Preview mode และ persistence across reload (ต้องมี Playwright Chromium binary) | Live Google Sign-In และ live Staging Firestore |
| **Live Staging Two-Account QA** (เอกสารนี้) | ยืนยัน end-to-end Google Sign-In จริง, session restore, cross-account isolation, และ Preview ↔ Real Auth บน Staging | ไม่แทนที่ Production Rules parity snapshot, Production deployment approval, หรือ Physical-device QA |

**สถานะ Live Staging ปัจจุบัน: `BLOCKED`** จนกว่าจะได้รับ:
1. Staging Firebase project และค่า `VITE_FIREBASE_*` ที่แยกจาก Production (`trackme-2829`)
2. การเปิด Google Sign-in และ Authorized domains บนโปรเจกต์ Staging
3. บัญชีทดสอบ Google 2 บัญชี (Account A และ Account B) ที่อนุญาตให้ใช้ทดสอบ
4. การเผยแพร่ `firestore.rules` ลงบนโปรเจกต์ Staging (ไม่แตะต้อง Production)
