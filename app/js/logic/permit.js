// ใบอนุญาตทำงาน: สถานะ สิทธิ์ตามบทบาท และการเปลี่ยนสถานะ (ฟังก์ชันล้วน ไม่แตะหน้าจอ/ที่เก็บข้อมูล)
import { parseLocal, toLocalStr } from './dates.js';
import { VERIFY_DEFAULTS, verifyLabel } from './verifyTest.js';
import { isConfined, validateConfinedForm, buildReading } from './confined.js';

export const ROLES = {
  contractor: 'ผู้รับเหมา (หัวหน้า)',
  worker: 'ผู้รับเหมา (ลูกน้อง)',
  area_owner: 'ผู้ควบคุมดูแลงานฝ่ายช่าง',
  safety: 'จป.',
  executive: 'ผู้บริหาร (ดูอย่างเดียว)',
  admin: 'แอดมิน',
};

// สีสถานะต้องมีข้อความและไอคอนกำกับเสมอ (ใช้คลาส st-* ใน CSS)
export const STATUS = {
  draft: { label: 'ร่าง', cls: 'st-draft', icon: 'file' },
  pending_owner: { label: 'รอฝ่ายช่าง', cls: 'st-wait', icon: 'clock' },
  pending_so: { label: 'รอ จป.', cls: 'st-wait', icon: 'clock' },
  returned: { label: 'ตีกลับ', cls: 'st-return', icon: 'return' },
  approved: { label: 'กำลังทำงาน', cls: 'st-ok', icon: 'check' },
  expired: { label: 'หมดอายุ', cls: 'st-expired', icon: 'clock' },
  stopped: { label: 'สั่งหยุดงาน', cls: 'st-stop', icon: 'stop' },
  closing: { label: 'รอตรวจปิดงาน', cls: 'st-wait', icon: 'camera' },
  closed: { label: 'ปิดงานแล้ว', cls: 'st-closed', icon: 'shield' },
};
// ขั้นบนแถบเส้นทางบิน
export const FLIGHT_STEPS = ['ยื่นคำขอ', 'ฝ่ายช่าง', 'จป.', 'ทำงาน', 'ปิดงาน'];
export function flightIndex(status) {
  return { draft: 0, returned: 0, pending_owner: 1, pending_so: 2, approved: 3, expired: 3, stopped: 3, closing: 4, closed: 5 }[status] ?? 0;
}

export const OPEN_STATUSES = ['pending_owner', 'pending_so', 'approved', 'closing'];

export class RuleError extends Error {}
const need = (cond, msg) => { if (!cond) throw new RuleError(msg); };
const text = (s) => String(s ?? '').trim();

/** สถานะ ณ เวลานี้: ใบที่อนุมัติแล้วแต่เลยเวลาสิ้นสุด = หมดอายุอัตโนมัติ */
export function effectiveStatus(p, now = new Date()) {
  if (p.status === 'approved') { const e = parseLocal(p.end); if (e && now > e) return 'expired'; }
  return p.status;
}
/** บันทึกการหมดอายุจริงลงใบอนุญาต (เรียกตอนเปิดแอป/ทุกนาที) */
export function applyExpiry(permits, now = new Date()) {
  const changed = [];
  const out = permits.map((p) => {
    if (effectiveStatus(p, now) === 'expired' && p.status === 'approved') {
      changed.push(p.id);
      return { ...p, status: 'expired', updatedAt: toLocalStr(now), timeline: [...(p.timeline || []), { ts: toLocalStr(now), actor: 'ระบบ', action: 'expire', note: 'หมดอายุอัตโนมัติ' }] };
    }
    return p;
  });
  return { permits: out, changed };
}

// ---- การอบรมก่อนเข้าพื้นที่ (ลูกน้องทุกคน ทำใหม่ทุกครั้งที่เข้า = ต่อใบอนุญาต 1 ใบ) ----
// ค่าตั้งต้น: เกณฑ์ผ่าน 8/10 ตามประกาศขั้นตอนของบริษัทที่ผู้ใช้ให้มา — แอดมิน/จป. ยืนยันและแก้ได้ในตั้งค่า
/** ส่วนเสริมของระบบที่ฟอร์มบริษัทไม่มี (JSA ของผู้รับเหมา, เช็กลิสต์อาหาร+เครื่องมือเข้า–ออก) — ไม่ระบุ = เปิดทั้งหมด (พฤติกรรมเดิม); ค่าตั้งต้นของแอปปิดไว้ให้เรียบง่ายตามกระดาษ */
export const extrasOf = (x) => ({ jsa: true, food: true, ...(x || {}) });
export const INDUCTION_DEFAULTS = {
  exam: true, // false = ลูกน้องแค่เลือกชื่อ + เซ็นรับทราบ (ไม่ต้องดูวิดีโอ/กรอกคะแนน/แนบรูป)
  passMark: 8, outOf: 10,
  manual: { name: 'คู่มือสิ่งแวดล้อม อาชีวอนามัย และความปลอดภัยสำหรับผู้รับเหมา', version: '', url: '', fileId: '', fileName: '' },
  byType: {}, // { [workTypeId]: { videoUrl, testUrl } } แอดมินตั้งเอง — ไม่ฝังลิงก์จริงในโค้ด
  verify: VERIFY_DEFAULTS, // เช็กผลสอบกับระบบฟอร์มของบริษัท (ปิดเป็นค่าตั้งต้น) — ดู logic/verifyTest.js
};
export const inductionOf = (s) => ({ ...INDUCTION_DEFAULTS, ...(s || {}), manual: { ...INDUCTION_DEFAULTS.manual, ...((s || {}).manual || {}) }, byType: { ...((s || {}).byType || {}) }, verify: { ...VERIFY_DEFAULTS, ...((s || {}).verify || {}) } });

/** สถานะการลงชื่อของคนงานหนึ่งคนในใบนี้ → { state: 'ok'|'none'|'stale'|'low', label } */
export function ackState(w, p, ind) {
  const I = inductionOf(ind); const a = w.ack; const strict = I.verify.mode === 'required'; // โหมดบังคับ: ระบบฟอร์มของบริษัทยืนยันผลแทน ไม่ต้องกรอกคะแนน/แนบรูป
  if (!a) return { state: 'none', label: 'รอลงชื่อ' };
  if (a.workTypeId !== p.workTypeId) return { state: 'stale', label: 'ต้องทำใหม่ (เปลี่ยนประเภทงาน)' };
  if (a.name !== text(w.name)) return { state: 'stale', label: 'ต้องทำใหม่ (ชื่อเปลี่ยน)' };
  if (I.exam === false) return a.signature ? { state: 'ok', label: 'ลงชื่อแล้ว' } : { state: 'none', label: 'ข้อมูลไม่ครบ ต้องลงชื่อใหม่' };
  if (strict) {
    if (a.verify?.status !== 'pass') return { state: 'none', label: `${verifyLabel(a.verify)} — ต้องลงชื่อใหม่` };
    if (!a.signature) return { state: 'none', label: 'ข้อมูลไม่ครบ ต้องลงชื่อใหม่' };
    return { state: 'ok', label: 'ผ่าน (ยืนยันกับระบบฟอร์ม) · ลงชื่อแล้ว' };
  }
  if (!(a.score >= I.passMark)) return { state: 'low', label: `คะแนนไม่ถึงเกณฑ์ ${I.passMark}/${I.outOf}` };
  if (!a.signature || !a.evidenceFileId) return { state: 'none', label: 'ข้อมูลไม่ครบ ต้องลงชื่อใหม่' };
  return { state: 'ok', label: `ผ่าน ${a.score}/${I.outOf} · ลงชื่อแล้ว` };
}
export const ackSummary = (p, ind) => { const ws = p.workers || []; const ok = ws.filter((w) => ackState(w, p, ind).state === 'ok').length; return { ok, total: ws.length, all: ws.length > 0 && ok === ws.length }; };

/** แถวของ JSA ผู้รับเหมา (ไม่มีการให้คะแนนความเสี่ยง): ต้องมี ขั้นตอน อันตราย มาตรการ ครบทุกแถว */
export function validateJsaRows(rows) {
  const out = [];
  if (!rows || rows.length < 1) { out.push({ field: 'ownJsa', msg: 'ทำ JSA อย่างน้อย 1 ขั้นตอน (ขั้นตอนงาน – อันตราย – มาตรการควบคุม)' }); return out; }
  rows.forEach((r, i) => {
    if (!text(r.step)) out.push({ field: `ownJsa.${i}.step`, msg: `JSA ขั้นที่ ${i + 1}: กรอกขั้นตอนงาน` });
    if (!text(r.hazard)) out.push({ field: `ownJsa.${i}.hazard`, msg: `JSA ขั้นที่ ${i + 1}: กรอกอันตราย` });
    if (!text(r.control)) out.push({ field: `ownJsa.${i}.control`, msg: `JSA ขั้นที่ ${i + 1}: กรอกมาตรการควบคุม` });
  });
  return out;
}

const ownsArea = (user, p) => user.role === 'area_owner' && (user.areaIds || []).includes(p.areaId);

/** ดูได้ไหม */
export function canView(user, p) {
  if (user.role === 'contractor') return p.createdBy === user.id;
  if (user.role === 'area_owner') return ownsArea(user, p);
  return ['safety', 'executive', 'admin'].includes(user.role);
}

/** ทำ action นี้ได้ไหม → { ok, reason } */
export function can(action, p, user, now = new Date()) {
  const st = effectiveStatus(p, now);
  const mine = user.role === 'contractor' && p.createdBy === user.id;
  const res = (ok, reason = '') => ({ ok, reason: ok ? '' : reason });
  switch (action) {
    case 'edit': case 'submit': case 'delete':
      return res(mine && (st === 'draft' || st === 'returned') && (action !== 'delete' || st === 'draft'), 'ผู้ยื่นเท่านั้นที่แก้ไขใบที่เป็นร่างหรือถูกตีกลับได้');
    case 'ownerApprove': case 'ownerReturn':
      return res(ownsArea(user, p) && st === 'pending_owner', 'เฉพาะผู้ควบคุมงานฝ่ายช่างของพื้นที่นี้ ตอนที่ใบอยู่ในขั้น "รอฝ่ายช่าง"');
    case 'safetyApprove': case 'safetyReturn':
      return res(user.role === 'safety' && st === 'pending_so', 'เฉพาะ จป. ตอนที่ใบอยู่ในขั้น "รอ จป."');
    case 'stop':
      return res((ownsArea(user, p) || user.role === 'safety') && st === 'approved', 'เฉพาะฝ่ายช่างหรือ จป. และต้องเป็นใบที่กำลังทำงาน');
    case 'requestClose':
      return res(mine && ['approved', 'expired', 'stopped'].includes(st), 'ผู้ยื่นขอปิดงานได้เมื่อใบกำลังทำงาน หมดอายุ หรือถูกสั่งหยุด');
    case 'recordGas':
      return res(isConfined(p) && st === 'approved' && (mine || ownsArea(user, p) || user.role === 'safety'), 'บันทึกค่าก๊าซได้เมื่อเป็นงานอับอากาศที่กำลังทำงาน (โดยผู้ยื่น ฝ่ายช่างของพื้นที่ หรือ จป.)');
    case 'confirmClose': case 'rejectClose':
      return res((ownsArea(user, p) || user.role === 'safety') && st === 'closing', 'เฉพาะฝ่ายช่างหรือ จป. ตอนที่ใบอยู่ในขั้น "รอตรวจปิดงาน"');
    default: return res(false, 'ไม่รู้จักการกระทำนี้');
  }
}

/** ตรวจข้อมูลก่อนยื่น → [{ step, field, msg }] ว่าง = ยื่นได้ ctx: { areas, workTypes, preItems, induction, now }
 *  ขั้นที่: 1 ข้อมูลทั่วไป (บริษัท + งาน/พื้นที่/เวลา) · 2 คนงานและการลงชื่อรับทราบ · 3 JSA และเช็กลิสต์ · 4 ทบทวนและยื่น */
export function validateSubmit(p, ctx) {
  const e = []; const add = (step, field, msg) => e.push({ step, field, msg });
  const now = ctx.now || new Date();
  const c = p.company || {};
  if (!text(c.name)) add(1, 'company.name', 'กรอกชื่อบริษัทผู้รับเหมา');
  if (!text(c.contact)) add(1, 'company.contact', 'กรอกชื่อผู้ประสานงาน');
  if (!/^[0-9+\-\s]{9,15}$/.test(text(c.phone))) add(1, 'company.phone', 'กรอกเบอร์โทรให้ถูกต้อง (ตัวเลข 9–15 หลัก)');
  if (!ctx.areas.some((a) => a.id === p.areaId)) add(1, 'areaId', 'เลือกพื้นที่ทำงาน');
  if (!ctx.workTypes.some((w) => w.id === p.workTypeId)) add(1, 'workTypeId', 'เลือกประเภทงาน');
  if (!text(p.description)) add(1, 'description', 'อธิบายลักษณะงานสั้น ๆ');
  const s = parseLocal(p.start), en = parseLocal(p.end);
  if (!s) add(1, 'start', 'ระบุวันเวลาเริ่มงาน');
  if (!en) add(1, 'end', 'ระบุวันเวลาสิ้นสุดงาน');
  if (s && en && en <= s) add(1, 'end', 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม');
  if (en && en <= now) add(1, 'end', 'เวลาสิ้นสุดผ่านไปแล้ว');
  if (!p.workers || p.workers.length < 1) add(2, 'workers', 'เพิ่มคนงานอย่างน้อย 1 คน');
  (p.workers || []).forEach((w, i) => {
    if (!text(w.name)) add(2, `workers.${i}.name`, `คนงานคนที่ ${i + 1}: กรอกชื่อ`);
    else { const a = ackState(w, p, ctx.induction); if (a.state !== 'ok') add(2, `workers.${i}.ack`, `${text(w.name)}: ${a.label} — ต้องลงชื่อรับทราบและผ่านแบบทดสอบก่อนยื่นคำขอ`); }
  });
  const X = extrasOf(ctx.extras);
  if (X.jsa) { for (const r of validateJsaRows(p.ownJsa?.rows)) add(3, r.field, r.msg); if (!p.jsaAck) add(3, 'jsaAck', 'ยืนยันว่าทำ JSA ของงานนี้และแจ้งคนงานทุกคนแล้ว'); }
  if (X.food) {
    if (!Number.isInteger(p.toolsIn) || p.toolsIn < 0) add(3, 'toolsIn', 'ระบุจำนวนเครื่องมือที่นำเข้า (ตัวเลข)');
    for (const it of ctx.preItems) if (!(p.pre || {})[it.id]) add(3, `pre.${it.id}`, `ยืนยันข้อ: ${it.text}`);
  }
  for (const r of validateConfinedForm(p)) add(3, r.field, r.msg);
  const ppeList = ctx.ppeList || [];
  if (ppeList.length && !(p.ppe || []).some((id) => ppeList.some((x) => x.id === id))) add(3, 'ppe', 'เลือกอุปกรณ์ป้องกันส่วนบุคคล (PPE) อย่างน้อย 1 รายการ');
  return e;
}

/** การ์ด "พร้อมยื่นหรือยัง": สรุปทีละหัวข้อจากผลของ validateSubmit (ไม่มีกฎซ้ำซ้อน) → [{ key, label, detail, done, step }] */
export function readiness(p, ctx) {
  const errs = validateSubmit(p, ctx);
  const has = (re) => errs.some((x) => re.test(x.field));
  const sm = ackSummary(p, ctx.induction);
  const pre = ctx.preItems || []; const preDone = pre.filter((it) => (p.pre || {})[it.id]).length;
  const rows = (p.ownJsa?.rows || []).length; const X = extrasOf(ctx.extras);
  return [
    { key: 'company', label: 'ข้อมูลบริษัท', detail: '', done: !has(/^company\./), step: 1 },
    { key: 'work', label: 'พื้นที่ ประเภทงาน เวลา', detail: '', done: !has(/^(areaId|workTypeId|description|start|end)$/), step: 1 },
    { key: 'workers', label: 'คนงานลงชื่อรับทราบ', detail: `${sm.ok}/${sm.total} คน`, done: !has(/^workers/), step: 2 },
    ...(X.jsa ? [{ key: 'jsa', label: 'JSA ของงานนี้', detail: `${rows} ขั้นตอน`, done: !has(/^(ownJsa|jsaAck)/), step: 3 }] : []),
    X.food ? { key: 'checklist', label: 'เช็กลิสต์ + PPE + เครื่องมือเข้า', detail: `${preDone}/${pre.length} ข้อ`, done: !has(/^(pre\.|toolsIn|ppe$)/), step: 3 }
      : { key: 'checklist', label: 'อุปกรณ์ป้องกัน (PPE)', detail: '', done: !has(/^(ppe$)/), step: 3 },
  ];
}

/** คัดลอกร่างใหม่จากใบก่อนหน้าของหัวหน้าคนเดิม: เอาเฉพาะข้อมูลที่ใช้ซ้ำได้ — ไม่เอาผลลงชื่อ/อนุมัติ/ไทม์ไลน์ และให้ยืนยัน JSA/เช็กลิสต์ใหม่ทุกครั้ง */
export function clonePermitDraft(src, user, idFn, now = new Date()) {
  const t = toLocalStr(now);
  return {
    id: idFn('ptw'), no: '', status: 'draft', createdBy: user.id, createdAt: t, updatedAt: t, submittedAt: '',
    company: { name: text(src.company?.name), contact: text(src.company?.contact), phone: text(src.company?.phone) },
    workers: (src.workers || []).filter((w) => text(w.name)).map((w) => ({ id: idFn('w'), name: text(w.name), duty: text(w.duty) })),
    areaId: src.areaId || '', workTypeId: src.workTypeId || '', description: text(src.description), start: '', end: '',
    ownJsa: { rows: (src.ownJsa?.rows || []).map((r) => ({ id: idFn('r'), step: r.step || '', hazard: r.hazard || '', cause: r.cause || '', control: r.control || '' })), analyst: text(src.ownJsa?.analyst), ...(src.ownJsa?.basedOn ? { basedOn: { ...src.ownJsa.basedOn } } : {}) },
    ...(isConfined(src) ? { confined: { supervisor: text(src.confined?.supervisor), grantor: text(src.confined?.grantor), assistants: [0, 1, 2].map((i) => text(src.confined?.assistants?.[i])), readings: [] } } : {}),
    jsaAck: false, toolsIn: null, pre: {}, ppe: [...(src.ppe || [])], ownerVerify: null, approvals: {}, timeline: [], close: null,
    copiedFrom: src.no || '',
  };
}

const stamp = (p, now, actor, action, note, extra = {}) => ({
  ...p, ...extra, updatedAt: toLocalStr(now),
  timeline: [...(p.timeline || []), { ts: toLocalStr(now), actor: actor.name, role: actor.role, action, note: note || '' }],
});

/**
 * เปลี่ยนสถานะ — โยน RuleError (ข้อความภาษาไทย) ถ้าทำไม่ได้
 * action: submit | ownerApprove | ownerReturn | safetyApprove | safetyReturn | stop | requestClose | confirmClose | rejectClose
 */
export function transition(p, action, actor, payload = {}, ctx = {}) {
  const now = ctx.now || new Date();
  const g = can(action, p, actor, now);
  need(g.ok, g.reason);
  switch (action) {
    case 'submit': {
      const errs = validateSubmit(p, ctx);
      need(errs.length === 0, `ยังยื่นไม่ได้: ${errs[0]?.msg}`);
      return stamp(p, now, actor, 'submit', p.status === 'returned' ? 'ยื่นใหม่หลังแก้ไข' : 'ยื่นคำขอ', {
        status: 'pending_owner', submittedAt: toLocalStr(now), returnedReason: '', ownerVerify: null, approvals: {},
        jsaSnapshot: { rows: p.ownJsa.rows.length, basedOn: p.ownJsa.basedOn || null },
      });
    }
    case 'ownerApprove': {
      const v = payload.verify || {};
      for (const it of ctx.preItems || []) need(v[it.id], `ต้องตรวจหน้างานให้ครบทุกข้อ (ขาด: ${it.text})`); // ส่วนที่ 2 ของฟอร์มให้ จป. ติ๊กตอนอนุมัติ
      return stamp(p, now, actor, 'ownerApprove', text(payload.note) || 'ฝ่ายช่างอนุมัติ', {
        status: 'pending_so', ownerVerify: { ...v }, approvals: { ...(p.approvals || {}), owner: { by: actor.name, at: toLocalStr(now) } },
      });
    }
    case 'safetyApprove': {
      const v = payload.verify || {};
      for (const it of ctx.inspectItems || []) need(v[it.id], `จป. ต้องตรวจส่วนที่ 2 ให้ครบทุกข้อ (ขาด: ${it.text})`);
      return stamp(p, now, actor, 'safetyApprove', text(payload.note) || 'จป. อนุมัติ', {
        status: 'approved', ownerVerify: { ...(p.ownerVerify || {}), ...v }, ppe: Array.isArray(payload.ppe) ? payload.ppe : p.ppe, approvals: { ...(p.approvals || {}), safety: { by: actor.name, at: toLocalStr(now) } },
      });
    }
    case 'ownerReturn': case 'safetyReturn': {
      const reason = text(payload.reason);
      need(reason.length >= 3, 'ต้องระบุเหตุผลที่ตีกลับ (อย่างน้อย 3 ตัวอักษร)');
      return stamp(p, now, actor, action, reason, { status: 'returned', returnedReason: reason, returnedBy: actor.name, approvals: {}, ownerVerify: null });
    }
    case 'stop': {
      const reason = text(payload.reason);
      need(reason.length >= 3, 'ต้องระบุเหตุผลที่สั่งหยุดงาน (อย่างน้อย 3 ตัวอักษร)');
      return stamp(p, now, actor, 'stop', reason, { status: 'stopped', stopReason: reason, stoppedBy: actor.name, stoppedAt: toLocalStr(now) });
    }
    case 'requestClose': {
      const cl = payload.close || {};
      const Xc = extrasOf(ctx.extras);
      if (Xc.food) need(Number.isInteger(cl.toolsOut) && cl.toolsOut >= 0, 'ระบุจำนวนเครื่องมือที่นำออก (ตัวเลข)');
      if (Xc.food) need(cl.toolsOut === p.toolsIn, `จำนวนเครื่องมือไม่ตรงกัน: นำเข้า ${p.toolsIn} ชิ้น แต่นำออก ${cl.toolsOut} ชิ้น — ต้องตามหาให้ครบก่อนปิดงาน และแจ้ง จป./ฝ่ายช่างทันทีหากหาไม่พบ`);
      if (isConfined(p)) need((p.confined?.readings || []).length >= 1, 'งานอับอากาศต้องมีบันทึกค่าก๊าซอย่างน้อย 1 ครั้งก่อนปิดงาน');
      for (const it of ctx.closeItems) need((cl.checks || {})[it.id], `ต้องยืนยันให้ครบทุกข้อ (ขาด: ${it.text})`);
      need((cl.photoIds || []).length >= 1, 'ต้องแนบรูปถ่ายหลังเสร็จงานอย่างน้อย 1 รูป');
      return stamp(p, now, actor, 'requestClose', text(cl.note) || 'ขอปิดงาน', {
        prevStatus: p.status, status: 'closing', closeRejectReason: '',
        close: { toolsOut: cl.toolsOut, checks: cl.checks, photoIds: cl.photoIds, note: text(cl.note), submittedAt: toLocalStr(now), by: actor.name },
      });
    }
    case 'recordGas': {
      const old = p.confined?.readings || [];
      const { errors, reading } = buildReading({ ...(payload.reading || {}), existing: old.length }, actor, toLocalStr(now), ctx.idFn || ((x) => `${x}-${Math.random().toString(36).slice(2, 8)}`), ctx.settings);
      need(errors.length === 0, errors[0]);
      return stamp(p, now, actor, 'recordGas', `บันทึกค่าก๊าซครั้งที่ ${old.length + 1}`, { confined: { ...(p.confined || {}), readings: [...old, reading] } });
    }
    case 'confirmClose':
      return stamp(p, now, actor, 'confirmClose', text(payload.note) || 'ตรวจและยืนยันปิดงาน', { status: 'closed', closedBy: actor.name, closedAt: toLocalStr(now) });
    case 'rejectClose': {
      const reason = text(payload.reason);
      need(reason.length >= 3, 'ต้องระบุเหตุผลที่ไม่รับปิดงาน (อย่างน้อย 3 ตัวอักษร)');
      return stamp(p, now, actor, 'rejectClose', reason, { status: p.prevStatus || 'approved', closeRejectReason: reason, close: null });
    }
    default: throw new RuleError('ไม่รู้จักการกระทำนี้');
  }
}
/**
 * ลูกน้องลงชื่อรับทราบ (ต่อใบอนุญาต = ต่อการเข้าแต่ละครั้ง) — โยน RuleError ภาษาไทยถ้าไม่ผ่านเงื่อนไข
 * input: { videoSeen, score, evidenceFileId, manualAck, signature, verify? }  ctx: { induction, now }
 */
export function recordAck(p, workerId, input, actor, ctx = {}) {
  const now = ctx.now || new Date(); const I = inductionOf(ctx.induction);
  need(['draft', 'returned'].includes(p.status), 'ใบนี้ยื่นคำขอแล้ว — ลงชื่อรับทราบได้เฉพาะก่อนยื่นคำขอ');
  need(text(p.workTypeId), 'หัวหน้ายังไม่ได้เลือกประเภทงานของใบนี้');
  const w = (p.workers || []).find((x) => x.id === workerId);
  need(w && text(w.name), 'ไม่พบชื่อนี้ในรายชื่อคนงานของใบอนุญาต');
  const simple = I.exam === false; // ไม่ต้องสอบ: เลือกชื่อ + ติ๊กรับทราบ + เซ็นเท่านั้น
  if (!simple) need(input.videoSeen, 'ต้องยืนยันว่าดูวิดีโอความปลอดภัยของประเภทงานนี้แล้ว');
  const strict = !simple && I.verify.mode === 'required'; // โหมดบังคับ: ผ่านเมื่อระบบฟอร์มของบริษัทยืนยัน — ไม่ต้องกรอกคะแนน/แนบรูป
  if (simple) { /* ไม่ตรวจคะแนน */ } else if (strict) need(input.verify?.status === 'pass', `${verifyLabel(input.verify)} — โหมดบังคับต้องผ่านการยืนยันกับระบบฟอร์มก่อนลงชื่อ`);
  else {
    need(Number.isInteger(input.score) && input.score >= 0 && input.score <= I.outOf, `กรอกคะแนนสอบเป็นจำนวนเต็ม 0–${I.outOf}`);
    need(input.score >= I.passMark, `คะแนน ${input.score}/${I.outOf} ยังไม่ถึงเกณฑ์ผ่าน ${I.passMark}/${I.outOf} — ต้องทำแบบทดสอบใหม่ แล้วกรอกคะแนนอีกครั้ง`);
    need(text(input.evidenceFileId), 'ต้องแนบรูปหลักฐานผลสอบ');
  }
  need(input.manualAck, 'ต้องติ๊กรับทราบคู่มือสำหรับผู้รับเหมา');
  need(text(input.signature), 'ต้องเซ็นชื่อในช่องลายเซ็น');
  const ack = { workTypeId: p.workTypeId, name: text(w.name), videoSeen: !simple, ...(strict || simple ? {} : { score: input.score, outOf: I.outOf, passMark: I.passMark, evidenceFileId: input.evidenceFileId }), manual: { name: I.manual.name, version: I.manual.version }, signature: input.signature, ts: toLocalStr(now), ...(input.verify ? { verify: { status: input.verify.status, at: input.verify.at } } : {}) };
  return stamp({ ...p, workers: p.workers.map((x) => (x.id === workerId ? { ...x, ack } : x)) }, now, actor, 'ack', simple ? `${text(w.name)} ลงชื่อรับทราบ` : strict ? `${text(w.name)} ผ่านการยืนยันกับระบบฟอร์ม และลงชื่อรับทราบ` : `${text(w.name)} ผ่านแบบทดสอบ ${input.score}/${I.outOf} และลงชื่อรับทราบ`);
}
export const ACTION_LABEL = {
  ack: 'ลูกน้องลงชื่อรับทราบ',
  submit: 'ยื่นคำขอ', ownerApprove: 'ฝ่ายช่างอนุมัติ', safetyApprove: 'จป. อนุมัติ', ownerReturn: 'ฝ่ายช่างตีกลับ',
  recordGas: 'บันทึกค่าก๊าซ', safetyReturn: 'จป. ตีกลับ', stop: 'สั่งหยุดงาน', requestClose: 'ขอปิดงาน', confirmClose: 'ยืนยันปิดงาน', rejectClose: 'ไม่รับปิดงาน', expire: 'หมดอายุอัตโนมัติ',
};
