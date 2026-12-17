// งานในที่อับอากาศ: ผู้ควบคุมงาน/ผู้ช่วย ใบรับรองรายคน รายการความพร้อม และตารางบันทึกค่าก๊าซ
// ไม่มีตัวเลขมาตรฐานในโค้ด — ค่ามาตรฐานมาจากการตั้งค่า (จป. กรอก/นำเข้าจากไฟล์ตั้งค่า) ฟังก์ชันล้วน ทดสอบด้วย Node ได้
import { confinedOf } from './config.js';

const text = (v) => (typeof v === 'string' ? v.trim() : '');
export const CONFINED_TYPE = 'confined';
export const isConfined = (p) => p?.workTypeId === CONFINED_TYPE;
export const CHECK_GROUPS = { ppe: 'อุปกรณ์ป้องกันส่วนบุคคล', rescue: 'อุปกรณ์ช่วยเหลือ/ช่วยชีวิต', safety: 'มาตรการความปลอดภัย' };
export const GAS_FIELDS = [
  { key: 'o2', label: 'O₂' }, { key: 'co', label: 'CO' }, { key: 'h2s', label: 'H₂S' }, { key: 'lel', label: 'LEL' },
  { key: 'other1', label: 'ก๊าซอื่น 1' }, { key: 'other2', label: 'ก๊าซอื่น 2' }, { key: 'other3', label: 'ก๊าซอื่น 3' },
];
export const MAX_ASSISTANTS = 3;
export const MAX_WORKERS = 6;

export const blankConfined = () => ({ supervisor: '', grantor: '', assistants: ['', '', ''], readings: [] });

/** รายการที่ฝ่ายช่างต้องติ๊กตอนอนุมัติ: ใบรับรองรายคน + รายการความพร้อม 3 กลุ่ม → [{ id, text, group }] */
export function confinedInspectItems(p, settings) {
  if (!isConfined(p)) return [];
  const out = (p.workers || []).filter((w) => text(w.name)).map((w) => ({ id: `cert:${w.id}`, group: 'ใบรับรองผู้ปฏิบัติงาน', text: `ตรวจใบรับรองแล้ว: ${text(w.name)}` }));
  const checks = confinedOf(settings).checks;
  for (const [g, label] of Object.entries(CHECK_GROUPS)) for (const it of checks[g] || []) out.push({ id: it.id, group: label, text: it.text });
  return out;
}
/** จัดกลุ่มรายการตามหัวข้อ (รายการที่ไม่มี group อยู่หัวข้อ '') */
export function groupItems(items) {
  const m = new Map();
  for (const it of items) { const g = it.group || ''; if (!m.has(g)) m.set(g, []); m.get(g).push(it); }
  return [...m.entries()];
}

/** ตรวจข้อมูลเฉพาะงานอับอากาศก่อนยื่น → [{ field, msg }] */
export function validateConfinedForm(p) {
  if (!isConfined(p)) return [];
  const c = p.confined || {}; const e = [];
  if (!text(c.supervisor)) e.push({ field: 'confined.supervisor', msg: 'ระบุชื่อผู้ควบคุมงานในที่อับอากาศ (ต้องอยู่หน้างานตลอด)' });
  const n = (c.assistants || []).filter(text).length;
  if (n < 1) e.push({ field: 'confined.assistants', msg: 'ระบุผู้ช่วยอย่างน้อย 1 คน' });
  if (!text(c.grantor)) e.push({ field: 'confined.grantor', msg: 'ระบุชื่อผู้อนุญาต/เจ้าของงานฝั่งผู้รับเหมา' });
  const w = (p.workers || []).filter((x) => text(x.name)).length;
  if (w > MAX_WORKERS) e.push({ field: 'workers', msg: `งานอับอากาศมีผู้ปฏิบัติงานได้ไม่เกิน ${MAX_WORKERS} คนต่อใบ` });
  return e;
}

/** ตรวจค่าที่กรอกในตารางก๊าซ → { errors, reading } */
export function buildReading(input, actor, now, idFn, settings) {
  const cfg = confinedOf(settings); const errors = [];
  const reading = { id: idFn('gas'), time: now, by: text(input.by) || actor.name };
  let any = false;
  for (const f of GAS_FIELDS) {
    const raw = text(String(input[f.key] ?? '')).replace(',', '.');
    if (raw === '') { reading[f.key] = ''; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) { errors.push(`${f.label}: กรอกเป็นตัวเลข (ไม่ติดลบ)`); continue; }
    reading[f.key] = raw; any = true;
  }
  if (!any && !errors.length) errors.push('กรอกค่าอย่างน้อย 1 ช่อง');
  if (!errors.length && (input.existing || 0) >= cfg.maxReadings) errors.push(`บันทึกครบ ${cfg.maxReadings} ครั้งแล้ว — ต้องยื่นใบใหม่ถ้างานยังไม่เสร็จ`);
  return { errors, reading };
}

/** เทียบค่ากับเกณฑ์ที่ตั้งไว้ (ถ้ามี min/max เป็นตัวเลข) → รายการช่องที่ "นอกเกณฑ์" */
export function outOfStandard(reading, settings) {
  const out = [];
  for (const s of confinedOf(settings).standards) {
    const v = reading[s.key]; if (v === '' || v == null) continue;
    const n = Number(v); const lo = Number.isFinite(s.min) ? s.min : null; const hi = Number.isFinite(s.max) ? s.max : null;
    if ((lo !== null && n < lo) || (hi !== null && n > hi)) out.push(s.key);
  }
  return out;
}
