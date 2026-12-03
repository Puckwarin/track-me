import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const BASE = process.env.GITHUB_ACTIONS ? '/track-me/' : '/';
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || '5.3.0')
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true
  },
  plugins: [
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.ico',
        'favicon-16x16.png',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
        'icon.svg',
        'push-sw.js'
      ],
      manifest: {
        id: BASE,
        name: 'Track Me — อาหาร ประจำเดือน น้ำหนัก & Planner',
        short_name: 'Track Me',
        description: 'บันทึกอาหาร ออกกำลังกาย ประจำเดือน น้ำหนัก สัตว์เลี้ยง และตารางกิจวัตรประจำวัน',
        lang: 'th',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#EAF3FD',
        theme_color: '#EAF3FD',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        share_target: {
          action: `${BASE}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'slip',
                accept: ['image/*', '.jpg', '.jpeg', '.png', '.webp', '.heic']
              }
            ]
          }
        }
      },
      devOptions: {
        // ปิด dev-sw เป็นค่าเริ่มต้น เพราะ vite-plugin-pwa ส่ง import.meta.hot.send ก่อน WS เชื่อมต่อ (หรือเมื่อปิด HMR) จนเกิด Error: send was called before connect บน Vite 6
        enabled: process.env.VITE_PWA_DEV === 'true'
      },
      workbox: {
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,woff}'],
        globIgnores: ['**/assets/aistudio/**'],
        navigateFallback: BASE + 'index.html',
        // ไม่ยุ่งกับ Firestore / Auth / Gemini / Share Target POST — ให้จัดการเอง
        navigateFallbackDenylist: [/^\/__\//, /\/__\/auth\//, /\/share-target$/],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
      }
    })
  ],
  build: {
    // The Firestore SDK is deferred; keep warnings useful for non-lazy app chunks.
    chunkSizeWarningLimit: 750
  }
});
