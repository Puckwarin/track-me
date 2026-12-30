# รายงานผลการปรับประสิทธิภาพ — PHASE 2

## วิธีวัด

เปรียบเทียบผล `npm run build` บน Vite version เดียวกัน โดยใช้ขนาด JavaScript หลักหลัง minify, ขนาด gzip จาก build output และจำนวน/ขนาด precache ที่ Vite PWA สร้างให้ Workbox ค่าเป็นผลจาก build ไม่ใช่การวัดเวลาโหลดบนอุปกรณ์จริง

## ผลเปรียบเทียบ

| รายการ | ก่อน Phase 2 | หลัง Phase 2 | เปลี่ยนแปลง |
|---|---:|---:|---:|
| JavaScript หลัก (minified) | 1,408.21 kB | 1,286.75 kB | ลด 121.46 kB (ประมาณ 8.6%) |
| JavaScript หลัก (gzip) | 371.07 kB | 335.02 kB | ลด 36.05 kB (ประมาณ 9.7%) |
| PWA precache | 29 รายการ / 3,959.05 KiB | 34 รายการ / 3,962.79 KiB | เพิ่ม 5 รายการ / 3.74 KiB |

ไฟล์ `reports`, `workout`, `workoutActive`, `aiAssistant` และ Tesseract ถูกแยกเป็น chunk ที่โหลดเมื่อเรียกใช้ตามฟีเจอร์ แทนการรวมทั้งหมดไว้ใน JavaScript entry หลัก การแยก Tesseract ทำให้ OCR ไม่ต้องโหลดจนกว่าจะเริ่มอ่านสลิปหรือฉลาก

## PWA และ offline

ยังคงใช้ `vite-plugin-pwa` แบบ `generateSW` และ `registerType: 'autoUpdate'` พร้อม precache ไฟล์ JavaScript ทุก chunk ตาม `globPatterns` เดิม ดังนั้น chunk ที่ถูก precache ยังใช้ต่อได้ออฟไลน์หลัง Service Worker ติดตั้งและ cache เสร็จ การเปลี่ยนเป็น lazy import ไม่ได้ตัดฟีเจอร์ออกจาก offline cache; ขนาด precache รวมจึงใกล้เคียงเดิม

การเปลี่ยนชื่อไฟล์แบบ content-hash ช่วยให้ Workbox ตรวจพบ asset ชุดใหม่ และเพิ่มการกู้คืนเมื่อ Vite โหลด dynamic chunk เก่าที่ไม่มีอยู่แล้ว โดยรีเฟรชอัตโนมัติหนึ่งครั้งต่อช่วงเวลาเพื่อป้องกัน reload loop

## ข้อจำกัดและสิ่งที่ยังไม่วัด

- หลัง Phase 2 JavaScript หลักยังมีขนาด 1,286.75 kB และเกินคำเตือน Vite 500 kB; source map แสดงว่า Firebase Firestore/Auth เป็น dependency ส่วนใหญ่ และยังจำเป็นกับ data listeners หลัก
- Build ของ v4.1.0 วัดได้ 1,326.07 kB minified / 345.60 kB gzip และ precache 34 รายการ / 4,003.03 KiB; ส่วนที่เพิ่มมาจาก UI/logic การเงินรุ่นใหม่ ขนาดยังเกิน threshold และยังไม่แยก Firebase listeners ตามที่ตั้งใจให้เป็นงานใหญ่แยกต่างหาก
- การย้าย listener หรือ refactor data architecture เพื่อแยก Firebase ออกจาก entry หลักมีผลต่อการโหลด/แสดงข้อมูลหลายหน้า จึงไม่ทำใน Phase นี้
- ไม่ได้วัด First Contentful Paint, Largest Contentful Paint, การใช้งานบนอุปกรณ์มือถือจริง หรือการติดตั้ง PWA บนทุก browser
- การตรวจ PWA รอบนี้ยืนยันว่า build สร้าง Service Worker และ precache manifest ได้; ไม่ได้ทดสอบ offline end-to-end กับบัญชี Firebase จริง

---

## ผลหลังปรับ Lazy Loading ใน v4.8.0

ขยายการทำ dynamic `import()` ให้ครอบคลุมหน้าและฟีเจอร์ที่ยังไม่ได้ใช้ตอนเปิดหน้า Home แรก (รายจ่าย, แชท AI, สัตว์เลี้ยง, ของใช้, ผลแล็บ, แพลนเนอร์, อาหาร, สรุปสัปดาห์, แจ้งเตือน, ตั้งค่า เพิ่มเติมจากแดชบอร์ด, รายงาน และออกกำลังกาย) พร้อมเพิ่มแคชข้อมูลรายเดือนของแดชบอร์ดลง `localStorage` (`trackme_overview_cache_v1`)

| รายการ (`vite v6.4.6`) | v4.1.0 | v4.8.0 | เปลี่ยนแปลง |
|---|---:|---:|---:|
| JavaScript หลัก (`index`) minified | 1,326.07 kB | 1,035.97 kB | ลด 290.10 kB (ประมาณ 21.9%) |
| JavaScript หลัก (`index`) gzip | 345.60 kB | 273.19 kB | ลด 72.41 kB (ประมาณ 21.0%) |
| PWA precache | 34 รายการ / 4,003.03 KiB | 49 รายการ / 4,278.17 KiB | แยก chunk เพิ่ม 15 รายการ |

### ขนาด Lazy Chunks หลักที่แยกออกจาก Entry (`v4.8.0`)

- `workout`: `124.14 kB` (`33.00 kB` gzip) · `food`: `95.10 kB` (`25.86 kB` gzip) · `expense`: `73.50 kB` (`20.04 kB` gzip)
- `aiAssistant`: `59.25 kB` (`16.76 kB` gzip) · `chatWidget`: `49.29 kB` (`13.31 kB` gzip) · `settings`: `33.24 kB` (`9.42 kB` gzip)
- `planner`: `31.21 kB` (`9.21 kB` gzip) · `care`: `31.12 kB` (`9.28 kB` gzip) · `lab`: `29.01 kB` (`8.62 kB` gzip)
- `remindLog`: `23.86 kB` (`6.79 kB` gzip) · `inventory`: `23.25 kB` (`7.31 kB` gzip) · `localAssistant`: `21.17 kB` (`7.06 kB` gzip)
- `foodsearch`: `18.89 kB` (`6.98 kB` gzip) · `weekly`: `17.60 kB` (`5.78 kB` gzip) · `overview`: `13.31 kB` (`4.45 kB` gzip) · `reports`: `12.53 kB` (`4.42 kB` gzip)

### ข้อสังเกตที่ยังคงอยู่หลัง v4.8.0

- Entry หลัก (`1,035.97 kB` minified) ยังเกินคำเตือน Vite `500 kB` เนื่องจาก Firebase Auth/Firestore SDK ยังโหลดตั้งแต่เริ่มเพื่อคง data listeners และ offline cache หลัก
- Vite ยังคงแจ้งเตือนเดิมว่า `src/workoutActive.js` ถูกทั้ง static และ dynamic import ภายใน `src/workout.js` (พฤติกรรมเดิมก่อน v4.8.0)
- ค่าทั้งหมดเป็นผลจาก production build; ยังไม่ได้วัดเวลา FCP/LCP จริงบนอุปกรณ์มือถือหรือทดสอบ offline end-to-end กับบัญชี Firebase จริง

---

## ผลหลังอัปเดต v5.3.0 (Phosphor Duotone ทั้งแอป)

เปลี่ยนจาก `lucide` เป็น **Phosphor Duotone** (`@phosphor-icons/core`) แบบ tree-shaken inline SVG ใน `src/icons.js` สำหรับทั้งเมนู หมวดหมู่ ทางลัด แผ่น `+` และ UI ทั่วทั้งแอป (ถอด `src/fluentEmoji.js`, `lucide`, `@fortawesome/fontawesome-free` และ `@iconify-json/fluent-emoji-flat` ออก) โดยยังคงใช้งานออฟไลน์และ precache ครบทั้งแอป

| รายการ (`vite v6.4.6`) | v5.3.0 (ก่อนเปลี่ยนชุดไอคอน / `lucide`) | v5.3.0 (หลังปรับเป็น Phosphor Duotone ทั้งแอป) | เปลี่ยนแปลง |
|---|---:|---:|---:|
| JavaScript หลัก (`index`) minified | 1,133.04 kB | 1,167.67 kB | +34.63 kB |
| JavaScript หลัก (`index`) gzip | 297.47 kB | 312.04 kB | +14.57 kB |
| PWA precache | 49 รายการ / 6,509.88 KiB | 49 รายการ / 6,530.35 KiB | +20.47 KiB |

- ขนาดเพิ่มขึ้น +14.57 kB (gzip) สำหรับชุดไอคอน Phosphor Duotone ทั้งแอปโดยไม่มีการเรียกเครือข่ายหรือ CDN ภายนอก

---

## ผลหลังปรับ Dynamic `import()` & Vendor Chunking ใน v5.10.0

แยกโมดูลคำนวณสถิติแบบ pure (`src/periodStats.js`, `src/bodyStats.js`), เปลี่ยนฟีเจอร์รอง (`period.js`, `symptoms.js`, `body.js`, `reminders.js`, `onboarding.js`, `slipOcr.js`) เป็น dynamic `import()`, และกำหนด `manualChunks` ใน `vite.config.js` เพื่อแยก Firebase SDK (`firebase` / `@firebase`) เป็น `vendor-firebase`

| รายการ (`vite v6.4.6`) | v5.10.0 (ก่อนแยกเพิ่ม) | v5.10.0 (หลังปรับ Code-Splitting) | เปลี่ยนแปลง |
|---|---:|---:|---:|
| Application Entry (`index`) minified | 1,208.83 kB | 241.02 kB | ลด 967.81 kB (-80.1%) |
| Application Entry (`index`) gzip | 323.26 kB | 74.68 kB | ลด 248.58 kB (-76.9%) |
| `vendor-firebase` (`firebase`/`@firebase`) | รวมอยู่ใน `index` | 804.93 kB (`204.65 kB` gzip) | แยก cache ออกจากโค้ดแอป |
| PWA precache | 49 รายการ | 62 รายการ (`5,313.85 KiB`) | แยก chunk รายฟีเจอร์ |

### ขนาด Lazy Chunks ใหม่ที่แยกออกจาก Entry (`v5.10.0`)

- `body`: `51.56 kB` (`14.61 kB` gzip) · `reminders`: `15.89 kB` (`4.99 kB` gzip) · `onboarding`: `15.81 kB` (`5.23 kB` gzip)
- `symptoms`: `15.59 kB` (`4.34 kB` gzip) · `period`: `15.06 kB` (`5.01 kB` gzip) · `slipOcr`: `10.61 kB` (`4.45 kB` gzip)

### ข้อสังเกตที่ยังคงอยู่หลัง v5.10.0

- `vendor-firebase` (`804.93 kB` minified / `204.65 kB` gzip) ยังเกินคำเตือน Vite `500 kB` และยังคงโหลดเมื่อเริ่มต้นเนื่องจากระบบ Authentication (`auth.js`) และ Firestore listeners หลัก (`app.js`/`sync.js`) ต้องใช้งานตั้งแต่เริ่ม session แต่ถูกแยกออกจากโค้ดฟีเจอร์ของแอปเพื่อให้ browser cache Firebase SDK แยกได้เมื่ออัปเดตเวอร์ชันแอป
- ค่าทั้งหมดวัดจาก `npm run build` บนเครื่องพัฒนา; ยังไม่ได้วัดเวลาโหลด FCP/LCP จริงบนอุปกรณ์มือถือ

## ผลหลังแยก Firestore ออกจาก JavaScript เริ่มต้น (v6.7.0) และสถานะล่าสุด (v6.8.0 – v7.0.0)

ย้ายการสร้าง Firestore และการเชื่อมต่อ listener ไปโหลดเมื่อเริ่มซิงค์ข้อมูลหลังยืนยัน session, ให้การบันทึกตั้งค่า Push และการจัดการ/ย้ายมื้ออาหารใน `src/profile.js` โหลด Firestore เมื่อถูกเรียกใช้ และเปลี่ยน Service Worker ให้ลงทะเบียนหลังหน้าโหลดเสร็จ แทนการเริ่ม precache พร้อม JavaScript หลัก โดยยังคง precache chunk ทั้งหมดสำหรับการใช้งานออฟไลน์

| รายการ (`vite v6.4.6`) | v6.7.0 | v6.10.2 | v7.0.0 |
|---|---:|---:|---:|
| JavaScript Entry (`index`) | 480.95 kB minified / 130.83 kB gzip | 540.49 kB minified / 148.24 kB gzip | 561.09 kB minified / 154.19 kB gzip |
| Firestore SDK chunk (โหลดแบบ dynamic) | 698.58 kB minified / 182.53 kB gzip | 698.58 kB minified / 182.43 kB gzip | 698.58 kB minified / 182.43 kB gzip |
| CSS (`index.css`) | — | 175.74 kB minified / 32.97 kB gzip | 175.77 kB minified / 32.98 kB gzip |
| PWA precache | 63 รายการ / 5,579.21 KiB | 68 รายการ / 3,036.80 KiB | 68 รายการ / 3,079.45 KiB |

- ใน `v6.8.0` entry เพิ่มขึ้นจาก `src/inputToolbar.js` และส่วนจัดการ/ย้ายมื้ออาหารใน `src/profile.js` โดยยังคงแยก Firestore SDK ออกเป็น dynamic chunk เช่นเดิม และใน `v6.9.0`–`v6.10.0` ชุดวอร์มสั้น/คูลดาวน์สั้นและการแจ้งเตือน/เอฟเฟกต์จับเวลาพักเพิ่มใน lazy chunks (`workout`, `workoutActive`) ส่วน `v7.0.0` เพิ่มระบบความเสถียรข้อมูล, batched writes, migration safety, auth epoch guards และทะเบียนคลัง Storage 27 รายการ ส่งผลให้ Entry เพิ่มขึ้นราว `+20.60 kB` minified (`+5.95 kB` gzip) จาก `v6.10.2` ขณะที่ยังแยก Firestore SDK เป็น dynamic chunk เช่นเดิม
- Lazy Chunks ใหญ่สุดใน `v7.0.0`: `workout` (`153.11 kB` / `39.06 kB` gz), `food` (`134.64 kB` / `36.78 kB` gz), `expense` (`79.44 kB` / `20.01 kB` gz), `aiAssistant` (`61.72 kB`), `settings` (`59.53 kB`), `body` (`56.71 kB`), `chatWidget` (`51.00 kB`)
- HTML ไม่มี `modulepreload` ของ Firestore SDK; หน้าเริ่มต้นจึงไม่ต้องโหลด SDK ก้อนนี้ก่อนแสดงแอป ส่วน session ที่เข้าสู่ระบบจะโหลด SDK เมื่อเริ่มซิงค์ข้อมูล เพราะ listener และข้อมูลบน Home ยังต้องใช้ Firestore
- ลงทะเบียน Service Worker หลังโหลดหน้าเสร็จ เพื่อลดการแย่งเครือข่ายกับการโหลดหน้าแรก แต่ยังคงดาวน์โหลด asset ที่ precache ทั้งหมดเพื่อรองรับออฟไลน์ครบทุกหน้าหลังติดตั้ง/cache เสร็จ ดังนั้นยอดดาวน์โหลดรวมช่วงติดตั้ง PWA ไม่ได้ลดลงตามขนาด Entry
- ขนาดเป็นผลจาก production build ไม่ใช่การวัดเครือข่ายหรือเวลาแสดงผลจริงบนอุปกรณ์; ยังไม่ได้ทดสอบ FCP/LCP, การติดตั้ง PWA และการใช้งานออฟไลน์ end-to-end บนอุปกรณ์จริง

---

## ผลวัด Production Build รุ่น v8.0.0 Beta (2026-12-29)

ผลจากคำสั่ง `npm run build` จริงบน branch `feature/product-enhancement-v1-1` (หลังรวม V1.1 Batches 1–6 และอัปเดตเวอร์ชันเป็น `8.0.0`):

| รายการ (`vite v6.4.6`) | v7.0.0 | v8.0.0 Beta (ก่อนแก้ import) | v8.0.0 Beta (หลังแก้) |
|---|---:|---:|---:|
| Modules transformed | 262 | 286 | **286** |
| JavaScript Entry (`index`) | 561.09 kB / 154.19 kB gzip | 1,331.25 kB / 355.72 kB gzip | **629.42 kB / 172.88 kB gzip** |
| Firestore SDK dynamic chunk (`index.esm`) | 698.58 kB / 182.43 kB gzip | รวมเข้า `index-*.js` | **698.58 kB / 182.43 kB gzip** |
| `firestore.js` / `firestoreRecordStore.js` chunks | — | รวมเข้า `index-*.js` | **0.46 kB** / **3.25 kB** |
| CSS (`index.css`) | 175.77 kB / 32.98 kB gzip | 213.29 kB / 38.79 kB gzip | **213.29 kB / 38.79 kB gzip** |
| PWA precache | 68 รายการ / 3,079.45 KiB | 67 รายการ / 3,580.67 KiB | **70 รายการ / 3,584.82 KiB** |

- **ผลลัพธ์การแก้ Static/Dynamic Import:** เปลี่ยนการ import `src/repositories/firestoreRecordStore.js` ใน `src/app.js`, `src/home.js` และ `src/profile.js` เป็น dynamic `import()` แบบ cached promise ทำให้ Entry Chunk ลดลง **`701.83 kB` minified (`-52.7%`) / `182.84 kB` gzip (`-51.4%`)**, `dist/index.html` ไม่มี `modulepreload` ของ Firestore SDK และ **ไม่พบ Vite/Rollup warnings** (0 static/dynamic warnings, 0 chunk-size warnings)
- **Lazy Chunks ใหญ่สุดใน `v8.0.0 Beta`:** `expense` (`308.92 kB` / `74.57 kB` gzip), `workout` (`195.88 kB` / `49.42 kB` gzip), `food` (`153.42 kB` / `41.80 kB` gzip), `settings` (`92.68 kB` / `23.09 kB` gzip), `aiAssistant` (`67.03 kB` / `18.94 kB` gzip), `body` (`64.26 kB` / `17.22 kB` gzip), `care` (`57.07 kB` / `15.15 kB` gzip), `chatWidget` (`55.30 kB` / `14.96 kB` gzip)
- ค่าทั้งหมดเป็นผลจาก build output ในเครื่องพัฒนา ไม่ใช่การวัด FCP/LCP จริงบนอุปกรณ์มือถือ

---

## ผลวัด Production Build รุ่น v8.2.0 Beta (2026-12-30)

ผลจากคำสั่ง `npm run build` จริงหลังอัปเดตเวอร์ชันเป็น **`8.2.0`** (`vite v6.4.6`):

| รายการ | v8.0.0 Beta | v8.2.0 Beta |
|---|---:|---:|
| Modules transformed | 286 | **287** |
| JavaScript Entry (`index`) | 629.42 kB / 172.88 kB gzip | **646.05 kB / 177.41 kB gzip** |
| Firestore SDK dynamic chunk (`index.esm`) | 698.58 kB / 182.43 kB gzip | **698.58 kB / 182.43 kB gzip** |
| `firestore.js` / `firestoreRecordStore.js` chunks | 0.46 kB / 3.25 kB | **0.46 kB / 3.25 kB** |
| CSS (`index.css`) | 213.29 kB / 38.79 kB gzip | **218.78 kB / 39.63 kB gzip** |
| PWA precache | 70 รายการ / 3,584.82 KiB | **69 รายการ / 3,644.62 KiB** |

- **Lazy Chunks ใหญ่สุดใน `v8.2.0 Beta`:** `expense` (`310.14 kB` / `74.89 kB` gzip), `workout` (`196.82 kB` / `49.80 kB` gzip), `food` (`153.93 kB` / `42.10 kB` gzip), `settings` (`118.88 kB` / `28.55 kB` gzip — เพิ่มขึ้นจากการรวมศูนย์เครื่องมือล้างแจ้งเตือนและจัดการอุปกรณ์ Web Push ไว้ในตั้งค่า), `aiAssistant` (`67.03 kB` / `18.94 kB` gzip), `body` (`64.26 kB` / `17.22 kB` gzip), `care` (`57.07 kB` / `15.15 kB` gzip), `chatWidget` (`55.30 kB` / `14.96 kB` gzip)
- **Warnings:** 0 static/dynamic import warnings, 0 chunk-size warnings
- ค่าทั้งหมดเป็นผลจาก build output ในเครื่องพัฒนา ไม่ใช่การวัด FCP/LCP จริงบนอุปกรณ์มือถือ
