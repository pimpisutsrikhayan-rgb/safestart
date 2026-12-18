// โมเดลเอกสารกลางของใบอนุญาต → ใช้สร้างทั้ง Excel และ Word (PDF ใช้หน้าพิมพ์ของเบราว์เซอร์)
// ฟังก์ชันล้วน ไม่แตะ DOM ทดสอบด้วย Node ได้  doc = { title, subtitle, sections: [{ id, heading, kv?, table?: { head, rows }, notes? }] }
import { fmtRange, fmtDateTime } from './dates.js';
import { ackState, extrasOf } from './permit.js';
import { typeFormOf, ppeListOf, confinedOf } from './config.js';
import { isConfined, confinedInspectItems, GAS_FIELDS, outOfStandard } from './confined.js';

const s = (v) => (v === null || v === undefined ? '' : String(v));
const dt = (v) => (v ? fmtDateTime(v) : '');
const iso = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');
const tick = (b) => (b ? '✓' : '');
export const DRAFT_FOOTER = 'เอกสารจากต้นแบบ ข้อมูลสมมติ เนื้อหาความเสี่ยง/รายการตรวจเป็นฉบับร่าง จป. ต้องตรวจก่อนใช้จริง';

/** ctx: { area, wt, statusLabel, settings, induction, preItems, actionLabel(a) } */
export function permitDoc(p, ctx) {
  const S = ctx.settings || {}; const tf = typeFormOf(S, p.workTypeId); const ownerV = p.ownerVerify || {};
  const sections = []; const X = extrasOf(ctx.extras);
  const gen = [['เลขที่ใบอนุญาต', p.no], ['สถานะ', ctx.statusLabel], ['บริษัทผู้รับเหมา', p.company?.name], ['ผู้ประสานงาน', p.company?.contact], ['โทรศัพท์', p.company?.phone],
    ['พื้นที่', ctx.area?.name], ['ประเภทงาน', ctx.wt?.name], ['รายละเอียดงาน', p.description], ['วันเวลาทำงาน', p.start && p.end ? fmtRange(p.start, p.end) : ''],
    ['ยื่นคำขอเมื่อ', dt(p.submittedAt)], ...(X.food ? [['เครื่องมือนำเข้า (ชิ้น)', p.toolsIn ?? ''], ['เครื่องมือนำออก (ชิ้น)', p.close?.toolsOut ?? '']] : [])];
  if (tf.formNo) gen.splice(2, 0, ['แบบฟอร์มอ้างอิง', `${tf.formNo}${tf.rev ? ' Rev.' + tf.rev : ''}`]);
  sections.push({ id: 'general', heading: 'ข้อมูลทั่วไป', kv: gen.map(([k, v]) => [k, s(v)]) });

  sections.push({ id: 'workers', heading: 'ผู้ปฏิบัติงาน', table: { head: ['ชื่อ', 'ตำแหน่ง/หน้าที่', 'ผลแบบทดสอบ', 'ลงชื่อรับทราบ'], rows: (p.workers || []).map((w) => {
    const a = w.ack; return [s(w.name), s(w.duty), a ? (a.score != null ? `${a.score}/${a.outOf}` : a.videoSeen === false ? 'ลงชื่อรับทราบ' : 'ยืนยันกับระบบฟอร์ม') : '-', a ? dt(a.ts) : 'ยังไม่ลงชื่อ']; }) } });

  if (tf.inspect.length) sections.push({ id: 'inspect', heading: 'ตรวจพื้นที่ก่อนเริ่มงาน (ฝ่ายช่างตรวจ)', table: { head: ['รายการตรวจ', 'ผลตรวจ'], rows: tf.inspect.map((i) => [i.text, ownerV[i.id] ? 'ตรวจแล้ว' : 'ยังไม่ตรวจ']) }, notes: tf.notes ? [tf.notes] : [] });

  const ppeAll = ppeListOf(S);
  if (ppeAll.length) sections.push({ id: 'ppe', heading: 'อุปกรณ์ป้องกันส่วนบุคคล (PPE)', table: { head: ['อุปกรณ์', 'เลือกใช้'], rows: ppeAll.map((x) => [x.text, (p.ppe || []).includes(x.id) ? 'ใช้' : '-']) } });

  if (X.jsa) sections.push({ id: 'jsa', heading: 'JSA ของงานนี้ (ผู้รับเหมาจัดทำ — จป. ต้องตรวจ)', kv: [['กิจกรรมที่ประเมิน', s(p.description)], ['ผู้วิเคราะห์', s(p.ownJsa?.analyst || p.company?.contact)], ['วันที่', dt(p.submittedAt)]],
    table: { head: ['#', 'ขั้นตอน', 'อันตรายที่อาจเกิด', 'สาเหตุ', 'มาตรการป้องกัน'], rows: (p.ownJsa?.rows || []).map((r, i) => [String(i + 1), s(r.step), s(r.hazard), s(r.cause), s(r.control)]) } });

  if (isConfined(p)) {
    const c = p.confined || {}; const cfg = confinedOf(S);
    sections.push({ id: 'confined', heading: 'งานในที่อับอากาศ', kv: [['ผู้ควบคุมงาน', s(c.supervisor)], ['ผู้ช่วย', (c.assistants || []).filter(Boolean).join(', ')], ['ผู้อนุญาต/เจ้าของงาน', s(c.grantor)]],
      table: { head: ['กลุ่ม', 'รายการ', 'ผล'], rows: confinedInspectItems(p, S).map((i) => [i.group, i.text, ownerV[i.id] ? 'ผ่าน/พร้อม' : 'ยังไม่ตรวจ']) } });
    sections.push({ id: 'gas', heading: 'บันทึกค่าก๊าซ', kv: cfg.standards.filter((x) => x.standard).map((x) => [x.label || x.key, `${x.standard}${x.unit ? ' ' + x.unit : ''}`]),
      table: { head: ['#', 'เวลา', ...GAS_FIELDS.map((f) => f.label), 'ผู้บันทึก', 'นอกเกณฑ์'], rows: (c.readings || []).map((g, i) => [String(i + 1), dt(g.time), ...GAS_FIELDS.map((f) => s(g[f.key])), s(g.by), outOfStandard(g, S).join(', ')]) } });
  }

  const pre = X.food ? (ctx.preItems || []) : [];
  if (pre.length) sections.push({ id: 'food', heading: 'เช็กลิสต์ความปลอดภัยอาหาร (ส่วนเสริมของระบบ)', table: { head: ['รายการ', 'ผู้ยื่นยืนยัน', 'ฝ่ายช่างตรวจ'], rows: pre.map((i) => [i.text, tick((p.pre || {})[i.id]), tick(ownerV[i.id])]) } });

  sections.push({ id: 'sign', heading: 'ลงนาม', table: { head: ['บทบาท', 'ชื่อ', 'วันเวลา'], rows: [
    ['ผู้ขออนุญาต', s(p.company?.contact), dt(p.submittedAt)], ['ผู้ควบคุมดูแลงานฝ่ายช่าง', s(p.approvals?.owner?.by), dt(p.approvals?.owner?.at)], ['จป./หัวหน้างานฝ่ายช่าง', s(p.approvals?.safety?.by), dt(p.approvals?.safety?.at)],
    ['ผู้ขอยืนยันพื้นที่สะอาด (ก่อนเลิกงาน)', s(p.close?.by), dt(p.close?.submittedAt)], ['ผู้ตรวจยืนยันหลังเลิกงาน', s(p.closedBy), dt(p.closedAt)]] } });

  sections.push({ id: 'history', heading: 'ลำดับการดำเนินการ', table: { head: ['เวลา', 'ผู้ทำ', 'การกระทำ'], rows: (p.timeline || []).map((t) => [dt(t.ts), s(t.actor), `${(ctx.actionLabel && ctx.actionLabel(t.action)) || t.action}${t.note ? ': ' + t.note : ''}`]) } });
  return { title: `ใบอนุญาตทำงาน ${p.no}`, subtitle: 'อุ่นใจ SafeStart', footer: DRAFT_FOOTER, sections };
}

/** ชื่อแผ่นงาน Excel: ไม่เกิน 31 ตัว ไม่มี \ / ? * [ ] : และไม่ซ้ำ */
export function sheetName(raw, used = new Set()) {
  let base = s(raw).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'แผ่นงาน'; let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase()); return n;
}
/** doc → แผ่นงาน Excel [{ name, aoa, widths }]: หัวข้อที่มี kv/table แยกเป็นแผ่นเดียวกัน (kv ก่อน แล้วเว้นบรรทัด ตามด้วยตาราง) */
export function docToSheets(doc) {
  const used = new Set();
  return doc.sections.filter((x) => (x.kv && x.kv.length) || (x.table && x.table.rows.length) || (x.notes && x.notes.length)).map((x) => {
    const aoa = [];
    if (x.kv?.length) { for (const [k, v] of x.kv) aoa.push([k, v]); if (x.table) aoa.push([]); }
    if (x.table) { aoa.push(x.table.head); for (const r of x.table.rows) aoa.push(r); }
    for (const n of x.notes || []) aoa.push([n]);
    const cols = Math.max(...aoa.map((r) => r.length), 1);
    const widths = Array.from({ length: cols }, (_, c) => Math.min(60, Math.max(8, ...aoa.map((r) => [...s(r[c])].length + 2))));
    return { name: sheetName(x.heading.replace(/\s*\(.*\)\s*/, ''), used), aoa, widths };
  });
}

/** ตารางรวมหลายใบ (สำหรับเก็บข้อมูลก่อน–หลัง/รายงาน): 1 แถวต่อ 1 ใบ; วันเวลาเป็น YYYY-MM-DD HH:mm เพื่อให้ Excel เรียง/คำนวณได้ */
export const PERMIT_LIST_HEAD = ['เลขที่', 'สถานะ', 'บริษัท', 'พื้นที่', 'ประเภทงาน', 'เริ่มทำงาน', 'สิ้นสุด', 'จำนวนคนงาน', 'ลงชื่อครบ (คน)', 'ขั้นตอน JSA', 'ยื่นคำขอ', 'ฝ่ายช่างอนุมัติ', 'จป. อนุมัติ', 'ปิดงาน', 'นาทีจากยื่นถึงอนุมัติครบ', 'ตีกลับ (ครั้ง)', 'สั่งหยุด'];
const mins = (a, b) => { if (!a || !b) return ''; const d = (new Date(b) - new Date(a)) / 60000; return Number.isFinite(d) && d >= 0 ? String(Math.round(d)) : ''; };
export function permitListRows(permits, maps, statusOf, induction) {
  return permits.map((p) => [s(p.no), statusOf(p), s(p.company?.name), s(maps.area[p.areaId]?.name), s(maps.wt[p.workTypeId]?.name), iso(p.start), iso(p.end), String((p.workers || []).length),
    String((p.workers || []).filter((w) => ackState(w, p, induction).state === 'ok').length), String((p.ownJsa?.rows || []).length), iso(p.submittedAt), iso(p.approvals?.owner?.at), iso(p.approvals?.safety?.at), iso(p.closedAt),
    mins(p.submittedAt, p.approvals?.safety?.at), String((p.timeline || []).filter((t) => t.action === 'ownerReturn' || t.action === 'safetyReturn').length), p.stoppedAt ? 'ใช่' : '']);
}
