// สร้างภาพ QR ตัวอย่าง (SVG) สำหรับ mockup — ใช้ URL สมมติ ไม่ใช่ลิงก์จริง
import qrcode from './vendor/qrcode.mjs';
import { writeFileSync } from 'node:fs';
const qr = qrcode(0, 'M');
qr.addData('https://example.invalid/permit/DEMO-0001');
qr.make();
const n = qr.getModuleCount(), q = 2;
let d = '';
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
const s = n + q * 2;
writeFileSync(new URL('../mockups/qr.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#0b1f33"/></svg>`);
console.log('ok', n);
