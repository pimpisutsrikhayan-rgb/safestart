// วัน/เวลา: แสดงเป็น พ.ศ. ภาษาไทย; เก็บเป็นข้อความท้องถิ่น 'YYYY-MM-DD' และ 'YYYY-MM-DDTHH:mm'
export const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const p2 = (n) => String(n).padStart(2, '0');

export function parseLocal(s) {
  if (s instanceof Date) return new Date(s.getTime());
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(String(s || '').trim());
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return d.getMonth() !== +m[2] - 1 ? null : d; // กันวันที่ที่ไม่มีจริง เช่น 31 ก.พ.
}
export const toDateStr = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toLocalStr = (d) => `${toDateStr(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const fmtDate = (s) => { const d = parseLocal(s); return d ? `${d.getDate()} ${MONTHS_TH[d.getMonth()]} ${d.getFullYear() + 543}` : '-'; };
export const fmtTime = (s) => { const d = parseLocal(s); return d ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : '-'; };
export const fmtDateTime = (s) => (parseLocal(s) ? `${fmtDate(s)} ${fmtTime(s)} น.` : '-');
export const fmtRange = (a, b) => {
  const x = parseLocal(a), y = parseLocal(b);
  if (!x || !y) return '-';
  return toDateStr(x) === toDateStr(y) ? `${fmtDate(a)} ${fmtTime(a)}–${fmtTime(b)} น.` : `${fmtDateTime(a)} – ${fmtDateTime(b)}`;
};
export function addMonths(dateStr, n) {
  const d = parseLocal(dateStr); if (!d) return null;
  const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toDateStr(d);
}
export function addDays(dateStr, n) { const d = parseLocal(dateStr); if (!d) return null; d.setDate(d.getDate() + n); return toDateStr(d); }
export function daysUntil(dateStr, now = new Date()) {
  const d = parseLocal(dateStr); if (!d) return null;
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((b - a) / 86400000);
}
/** แปลงค่าวันที่จากไฟล์นำเข้า: Date, เลขลำดับ Excel, YYYY-MM-DD, DD/MM/YYYY, ปี พ.ศ. → 'YYYY-MM-DD' หรือ null */
export function parseFlexibleDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const fix = (y) => (y > 2400 ? y - 543 : y);
  const mk = (y, m, d) => { const x = parseLocal(`${String(fix(y)).padStart(4, '0')}-${p2(m)}-${p2(d)}`); return x ? toDateStr(x) : null; };
  if (v instanceof Date) return isNaN(v) ? null : mk(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') { // เลขลำดับวันที่ของ Excel
    if (v < 20000 || v > 80000) return null;
    const d = new Date(Math.round((v - 25569) * 86400000));
    return mk(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(v).trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return mk(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return mk(+m[3], +m[2], +m[1]);
  return null;
}
