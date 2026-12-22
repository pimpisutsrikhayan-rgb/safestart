// แปลงข้อมูลใบอนุญาต → คำสั่งเติมลงไฟล์ต้นฉบับของบริษัท ตาม "แผนที่ฟิลด์" (map) ที่มากับไฟล์ตั้งค่า
// ในโค้ดไม่มีข้อความ/ตำแหน่งเซลล์จริงของบริษัท — ทุกอย่างมาจาก map ที่แอดมินนำเข้า (ฟังก์ชันล้วน)
import { parseLocal } from './dates.js';

const p2 = (n) => String(n).padStart(2, '0');
/** วว/ดด/ปปปป (พ.ศ.) — สั้นพอดีช่องแคบของฟอร์ม */
export const shortDate = (s) => { const d = parseLocal(s); return d ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear() + 543}` : ''; };
export const shortTime = (s) => { const d = parseLocal(s); return d ? `${p2(d.getHours())}:${p2(d.getMinutes())}` : ''; };
const norm = (s) => String(s || '').replace(/\s+/g, '');

/** ตรวจ map ที่มากับไฟล์ตั้งค่า → รายการข้อผิดพลาด (ว่าง = ใช้ได้) */
export function validateMap(map) {
  const e = []; const ref = (v) => typeof v === 'string' && /^[A-Z]{1,3}[0-9]{1,5}$/.test(v);
  if (!map || typeof map !== 'object') return ['map ต้องเป็นอ็อบเจ็กต์'];
  for (const k of ['company', 'dateFrom', 'dateTo', 'phone', 'timeFrom', 'timeTo', 'place', 'desc']) if (map[k] !== undefined && !ref(map[k])) e.push(`map.${k} ต้องเป็นชื่อเซลล์ เช่น B7`);
  for (const k of ['workers', 'inspect']) if (map[k] !== undefined && !(Array.isArray(map[k]) && map[k].every(ref))) e.push(`map.${k} ต้องเป็นรายการชื่อเซลล์`);
  if (map.ppe !== undefined && !(map.ppe && typeof map.ppe === 'object' && Object.values(map.ppe).every(ref))) e.push('map.ppe ต้องเป็น {ข้อความ PPE: ชื่อเซลล์}');
  if (map.sign !== undefined && !(map.sign && typeof map.sign === 'object' && Object.values(map.sign).every(ref))) e.push('map.sign ต้องเป็น {ชื่อช่อง: ชื่อเซลล์}');
  if (map.withPos !== undefined && !(map.withPos && typeof map.withPos === 'object' && Object.values(map.withPos).every((v) => typeof v === 'boolean'))) e.push('map.withPos ต้องเป็น {ชื่อช่องวันที่: true/false}');
  return e;
}

/**
 * d = { company, phone, start, end, place, desc, workers:[ชื่อ], inspectYes:[bool], ppeTexts:[ข้อความ PPE ที่เลือก],
 *       requester, requesterAt, safety, safetyAt, closeBy, closeAt, closedBy, closedAt }
 */
export function buildOps(map, d) {
  const ops = []; const fill = (ref, value) => { if (ref && String(value ?? '').trim()) ops.push({ ref, mode: 'fill', value }); };
  const set = (ref, value) => { if (ref && String(value ?? '').trim()) ops.push({ ref, mode: 'set', value }); };
  fill(map.company, d.company); fill(map.dateFrom, shortDate(d.start)); fill(map.dateTo, shortDate(d.end)); fill(map.phone, d.phone);
  fill(map.timeFrom, shortTime(d.start)); fill(map.timeTo, shortTime(d.end)); fill(map.place, d.place); fill(map.desc, d.desc);
  (map.workers || []).forEach((ref, i) => fill(ref, (d.workers || [])[i] ? (d.workers[i]) : ''));
  (map.inspect || []).forEach((ref, i) => { if ((d.inspectYes || [])[i]) ops.push({ ref, mode: 'tick' }); });
  const want = new Set((d.ppeTexts || []).map(norm));
  for (const [text, ref] of Object.entries(map.ppe || {})) if (want.has(norm(text))) ops.push({ ref, mode: 'tick' });
  const s = map.sign || {};
  const parts = (at) => { const d = parseLocal(at); return d ? [p2(d.getDate()), p2(d.getMonth() + 1), String(d.getFullYear() + 543)] : null; };
  const wp = map.withPos || {}; // ฟอร์มบางแบบมี "ตำแหน่ง……วันที่…/…/…" ในเซลล์เดียว → [ตำแหน่ง, วว, ดด, ปปปป]
  const dated = (ref, at, key, pos) => { const v = parts(at); if (ref && v) ops.push({ ref, mode: 'fill', value: wp[key] ? [pos || '', ...v] : v }); };
  fill(s.requesterPos, d.requesterPos); fill(s.ownerPos, d.ownerPos); fill(s.safetyPos, d.safetyPos); // ตำแหน่งแบบแยกบรรทัด
  fill(s.requesterName, d.requester); dated(s.requesterDate, d.requesterAt, 'requesterDate', d.requesterPos);
  fill(s.ownerName, d.owner); dated(s.ownerDate, d.ownerAt, 'ownerDate', d.ownerPos);
  fill(s.safetyName, d.safety); dated(s.safetyDate, d.safetyAt, 'safetyDate', d.safetyPos);
  fill(s.closeRequester, d.closeBy); fill(s.closeSafety, d.closedBy);
  if (s.closeCheck && d.closedAt) ops.push({ ref: s.closeCheck, mode: 'fill', value: [shortDate(d.closedAt), shortTime(d.closedAt)] });
  return ops;
}
