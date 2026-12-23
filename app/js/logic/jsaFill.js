// เติม JSA ของผู้รับเหมาลงฟอร์ม JSA ของบริษัท (ไฟล์ + แผนที่ช่องมากับไฟล์ตั้งค่า: "jsaTemplate")
// ในโค้ดไม่มีข้อความ/ตำแหน่งจริงของบริษัท — ฟังก์ชันล้วน ทดสอบด้วย Node ได้
import { shortDate } from './templateFill.js';

export const JSA_ROWS_MAX = 27; // จำนวนแถวที่ฟอร์มรับได้ (กำหนดโดยตารางในไฟล์ต้นฉบับ — ตรวจจาก map.rows.length ด้วย)
const ref = (v) => typeof v === 'string' && /^[A-Z]{1,3}[0-9]{1,5}$/.test(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 3000;
const isPt = (v) => !!v && typeof v === 'object' && num(v.x) && num(v.y) && (v.w === undefined || num(v.w)) && (v.size === undefined || num(v.size));
const HEAD = ['desc', 'activity', 'analyst', 'date']; const COLS = ['step', 'hazard', 'cause', 'control'];

/** ตรวจแผนที่ Excel ของฟอร์ม JSA */
export function validateJsaMap(m) {
  if (!m || typeof m !== 'object') return ['map ต้องเป็นอ็อบเจ็กต์'];
  const e = [];
  for (const k of HEAD) if (m[k] !== undefined && !ref(m[k])) e.push(`map.${k} ต้องเป็นชื่อเซลล์ เช่น B5`);
  if (!Array.isArray(m.rows) || !m.rows.length || !m.rows.every((r) => r && COLS.every((c) => ref(r[c])))) e.push('map.rows ต้องเป็นรายการแถว {step,hazard,cause,control} เป็นชื่อเซลล์');
  return e;
}
/** ตรวจแผนที่พิกัด PDF ของฟอร์ม JSA */
export function validateJsaPdfMap(m) {
  if (!m || typeof m !== 'object') return ['pdfMap ต้องเป็นอ็อบเจ็กต์'];
  const e = [];
  for (const k of HEAD) if (m[k] !== undefined && !isPt(m[k])) e.push(`pdfMap.${k} ต้องเป็น {x,y}`);
  if (!Array.isArray(m.rows) || !m.rows.length || !m.rows.every((r) => r && COLS.every((c) => isPt(r[c])))) e.push('pdfMap.rows ต้องเป็นรายการแถว {step,hazard,cause,control} เป็นพิกัด {x,y}');
  return e;
}

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** d = { desc, activity, analyst, date, rows:[{step,hazard,cause,control}] } → { ops, extra } (extra = จำนวนขั้นตอนที่เกินแถวของฟอร์ม) */
export function buildJsaOps(map, d) {
  const ops = []; const fill = (r, v) => { if (r && clean(v)) ops.push({ ref: r, mode: 'fill', value: clean(v) }); };
  fill(map.desc, d.desc); fill(map.activity, d.activity); fill(map.analyst, d.analyst); fill(map.date, shortDate(d.date));
  const rows = d.rows || [];
  rows.slice(0, map.rows.length).forEach((row, i) => { for (const c of COLS) if (clean(row[c])) ops.push({ ref: map.rows[i][c], mode: 'set', value: clean(row[c]) }); });
  return { ops, extra: Math.max(0, rows.length - map.rows.length) };
}
export function buildJsaPdfOps(m, d) {
  const ops = []; const size0 = m.size || 9;
  const text = (pt, v, extra = {}) => { const t = clean(v); if (pt && t) ops.push({ kind: 'text', x: pt.x, y: pt.y, w: pt.w, size: pt.size || size0, text: t, ...extra }); };
  text(m.desc, d.desc); text(m.activity, d.activity); text(m.analyst, d.analyst); text(m.date, shortDate(d.date));
  const rows = d.rows || [];
  rows.slice(0, m.rows.length).forEach((row, i) => { for (const c of COLS) text(m.rows[i][c], row[c], { maxLines: 2 }); });
  return { ops, extra: Math.max(0, rows.length - m.rows.length) };
}
