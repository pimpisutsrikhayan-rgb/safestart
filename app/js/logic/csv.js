// สร้าง CSV (UTF-8 มี BOM ให้ Excel อ่านภาษาไทยได้) พร้อมกันสูตร Excel แทรก (CSV injection)
const guard = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
export function toCsv(rows) {
  return '﻿' + rows.map((r) => r.map((v) => { const s = guard(v).replace(/"/g, '""'); return /[",\n\r]/.test(s) ? `"${s}"` : s; }).join(',')).join('\r\n');
}
