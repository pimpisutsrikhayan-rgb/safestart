// นำเข้า JSA จาก Excel/CSV: ตรวจทุกแถว → รายงานแถวที่ผิดเป็นภาษาไทย → สร้างแผนนำเข้า (ยังไม่บันทึกอะไร)
import { parseFlexibleDate, daysUntil } from './dates.js';
import { score, isScale, levelOf } from './risk.js';

export const COLUMNS = [
  { key: 'workType', header: 'ประเภทงาน', note: 'เลือกจากรายการประเภทงานของระบบ (ดูแผ่น "คำอธิบาย")' },
  { key: 'title', header: 'ชื่อแบบประเมิน (JSA)', note: 'แถวที่ชื่อเดียวกัน ประเภทงานและแผนกเดียวกัน จะรวมเป็น JSA ฉบับเดียว' },
  { key: 'dept', header: 'แผนก', note: 'แผนก/พื้นที่ที่เกี่ยวข้อง' },
  { key: 'stepNo', header: 'ลำดับขั้น', note: 'ตัวเลขจำนวนเต็ม เริ่มที่ 1 ห้ามซ้ำใน JSA เดียวกัน' },
  { key: 'step', header: 'ขั้นตอนงาน', note: '' },
  { key: 'hazard', header: 'อันตราย', note: '' },
  { key: 'L', header: 'โอกาส (1-5)', note: 'ก่อนใช้มาตรการ ตามเกณฑ์ของบริษัท' },
  { key: 'S', header: 'ความรุนแรง (1-5)', note: 'ก่อนใช้มาตรการ ตามเกณฑ์ของบริษัท' },
  { key: 'controls', header: 'มาตรการควบคุม', note: '' },
  { key: 'rL', header: 'โอกาสคงเหลือ (1-5)', note: 'หลังใช้มาตรการ' },
  { key: 'rS', header: 'ความรุนแรงคงเหลือ (1-5)', note: 'หลังใช้มาตรการ' },
  { key: 'owner', header: 'ผู้รับผิดชอบ', note: 'ชื่อ/ตำแหน่ง (ไม่ต้องใส่เลขบัตรประชาชน)' },
  { key: 'due', header: 'กำหนดเสร็จ', note: 'วันที่ เช่น 31/03/2570 หรือ 2027-03-31 (รับทั้ง พ.ศ. และ ค.ศ.)' },
  { key: 'done', header: 'สถานะมาตรการ', note: 'เว้นว่างได้ — "เสร็จแล้ว" หรือ "ยังไม่เสร็จ"', optional: true },
];
const REQUIRED = COLUMNS.filter((c) => !c.optional).map((c) => c.key);
export const normHeader = (h) => String(h ?? '').replace(/[（(\[].*?[）)\]]/g, '').replace(/\s+/g, '').trim();
const HEADER_KEYS = Object.fromEntries(COLUMNS.map((c) => [normHeader(c.header), c.key]));
const HEADER_OF = Object.fromEntries(COLUMNS.map((c) => [c.key, c.header]));
const MAX_LEN = 1000;
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
const isEmpty = (v) => v === null || v === undefined || String(v).trim() === '';

export const docKeyOf = (workTypeId, dept, title) => [workTypeId, dept, title].map((x) => String(x).trim().toLowerCase().replace(/\s+/g, ' ')).join('|');

function toInt(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  const s = clean(v); return /^\d+$/.test(s) ? parseInt(s, 10) : (/^\d+\.0+$/.test(s) ? parseInt(s, 10) : NaN);
}
function parseDone(v) {
  const s = clean(v).toLowerCase();
  if (s === '') return false;
  if (['เสร็จแล้ว', 'เสร็จ', 'ใช่', 'yes', 'y', '1', 'true'].includes(s)) return true;
  if (['ยังไม่เสร็จ', 'ไม่เสร็จ', 'ไม่', 'no', 'n', '0', 'false'].includes(s)) return false;
  return null;
}

/**
 * aoa: ตารางจากไฟล์ (แถวแรกที่มีหัวคอลัมน์ที่รู้จัก = หัวตาราง)
 * ctx: { workTypes:[{id,name}], matrix, existing:[{docKey,version}], now }
 */
export function buildImportPlan(aoa, ctx) {
  const now = ctx.now || new Date();
  const plan = { fileErrors: [], rows: [], groups: [], summary: { total: 0, ok: 0, warn: 0, error: 0, groupsOk: 0, groupsSkipped: 0 } };
  const table = Array.isArray(aoa) ? aoa : [];
  let hi = table.findIndex((r) => Array.isArray(r) && r.filter((c) => HEADER_KEYS[normHeader(c)]).length >= 3);
  if (hi < 0) { plan.fileErrors.push('ไม่พบแถวหัวตาราง — ให้ใช้แม่แบบที่ดาวน์โหลดจากระบบ (ต้องมีหัวคอลัมน์ เช่น "ประเภทงาน", "ขั้นตอนงาน", "อันตราย")'); return plan; }
  const colOf = {}; table[hi].forEach((c, i) => { const k = HEADER_KEYS[normHeader(c)]; if (k && !(k in colOf)) colOf[k] = i; });
  const missing = REQUIRED.filter((k) => !(k in colOf));
  if (missing.length) { plan.fileErrors.push(`ขาดคอลัมน์: ${missing.map((k) => `"${HEADER_OF[k]}"`).join(', ')} — ให้ใช้แม่แบบที่ดาวน์โหลดจากระบบ`); return plan; }

  const wtByName = new Map(ctx.workTypes.map((w) => [w.name.replace(/\s+/g, ''), w]));
  const seenRow = new Map(); const seenStep = new Map(); const groups = new Map();

  for (let r = hi + 1; r < table.length; r++) {
    const raw = table[r] || [];
    if (raw.every(isEmpty)) continue;
    const rowNo = r + 1; const cells = {}; const issues = [];
    for (const c of COLUMNS) if (c.key in colOf) cells[c.key] = raw[colOf[c.key]];
    const bad = (key, msg, level = 'error') => issues.push({ key, col: HEADER_OF[key], msg, level });

    for (const k of ['title', 'dept', 'step', 'hazard', 'controls', 'owner']) {
      if (isEmpty(cells[k])) bad(k, 'ห้ามเว้นว่าง');
      else if (clean(cells[k]).length > MAX_LEN) bad(k, `ยาวเกิน ${MAX_LEN} ตัวอักษร`);
    }
    const wt = wtByName.get(clean(cells.workType).replace(/\s+/g, ''));
    if (isEmpty(cells.workType)) bad('workType', 'ห้ามเว้นว่าง');
    else if (!wt) bad('workType', `ไม่รู้จักประเภทงาน "${clean(cells.workType)}" (ที่ใช้ได้: ${ctx.workTypes.map((w) => w.name).join(', ')})`);

    const stepNo = toInt(cells.stepNo);
    if (!(stepNo >= 1)) bad('stepNo', 'ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
    const num = {};
    for (const k of ['L', 'S', 'rL', 'rS']) {
      num[k] = toInt(cells[k]);
      if (isEmpty(cells[k])) bad(k, 'ห้ามเว้นว่าง');
      else if (!isScale(num[k])) bad(k, `ต้องเป็นจำนวนเต็ม 1–5 (พบ "${clean(cells[k])}")`);
    }
    const due = isEmpty(cells.due) ? null : parseFlexibleDate(cells.due);
    if (isEmpty(cells.due)) bad('due', 'ห้ามเว้นว่าง');
    else if (!due) bad('due', `อ่านวันที่ไม่ได้ (พบ "${clean(cells.due)}") — ใช้รูปแบบ 31/03/2570 หรือ 2027-03-31`);
    const done = 'done' in colOf ? parseDone(cells.done) : false;
    if (done === null) bad('done', 'ใส่ "เสร็จแล้ว" หรือ "ยังไม่เสร็จ" หรือเว้นว่าง');

    if ([num.L, num.S, num.rL, num.rS].every(isScale) && score(num.rL, num.rS) > score(num.L, num.S)) {
      bad('rL', `ความเสี่ยงคงเหลือ (${score(num.rL, num.rS)}) สูงกว่าความเสี่ยงเริ่มต้น (${score(num.L, num.S)}) — ตรวจว่ากรอกถูกหรือไม่`, 'warn');
    }
    if (due && done === false && daysUntil(due, now) < 0) bad('due', 'กำหนดเสร็จผ่านไปแล้วแต่มาตรการยังไม่เสร็จ', 'warn');

    let docKey = null;
    if (wt && !isEmpty(cells.title) && !isEmpty(cells.dept)) {
      docKey = docKeyOf(wt.id, clean(cells.dept), clean(cells.title));
      if (stepNo >= 1) {
        const sk = `${docKey}#${stepNo}`;
        if (seenStep.has(sk)) bad('stepNo', `ลำดับขั้น ${stepNo} ซ้ำกับแถว ${seenStep.get(sk)} ใน JSA เดียวกัน`);
        else seenStep.set(sk, rowNo);
      }
    }
    const fp = JSON.stringify(COLUMNS.map((c) => clean(cells[c.key])));
    if (seenRow.has(fp)) bad('step', `แถวนี้ซ้ำกับแถว ${seenRow.get(fp)} ทุกช่อง`);
    else seenRow.set(fp, rowNo);

    const errs = issues.filter((i) => i.level === 'error').length;
    const row = { rowNo, issues, status: errs ? 'error' : issues.length ? 'warn' : 'ok', docKey, cells };
    if (!errs) {
      row.step = {
        no: stepNo, step: clean(cells.step), hazard: clean(cells.hazard), L: num.L, S: num.S, controls: clean(cells.controls),
        rL: num.rL, rS: num.rS, owner: clean(cells.owner), due, done: !!done,
      };
    }
    plan.rows.push(row);
    if (docKey) {
      if (!groups.has(docKey)) groups.set(docKey, { docKey, workTypeId: wt.id, workTypeName: wt.name, title: clean(cells.title), dept: clean(cells.dept), rows: [] });
      groups.get(docKey).rows.push(row);
    }
  }

  for (const g of groups.values()) {
    const hasErr = g.rows.some((x) => x.status === 'error');
    const prev = (ctx.existing || []).filter((e) => e.docKey === g.docKey).map((e) => e.version);
    g.status = hasErr ? 'error' : 'ok';
    g.rowNos = g.rows.map((x) => x.rowNo);
    g.existingVersion = prev.length ? Math.max(...prev) : 0;
    g.newVersion = g.existingVersion + 1;
    if (!hasErr) {
      g.steps = g.rows.map((x) => x.step).sort((a, b) => a.no - b.no);
      g.steps.forEach((s) => { s.initial = levelOf(score(s.L, s.S), ctx.matrix).id; s.residual = levelOf(score(s.rL, s.rS), ctx.matrix).id; });
      const nums = g.steps.map((s) => s.no);
      if (nums[0] !== 1 || nums.some((n, i) => i && n !== nums[i - 1] + 1)) g.note = 'ลำดับขั้นไม่ต่อเนื่อง/ไม่เริ่มที่ 1 (ยังนำเข้าได้)';
    }
    plan.groups.push(g);
  }
  const s = plan.summary;
  s.total = plan.rows.length;
  for (const r of plan.rows) s[r.status]++;
  s.groupsOk = plan.groups.filter((g) => g.status === 'ok').length;
  s.groupsSkipped = plan.groups.length - s.groupsOk;
  // แถวที่ไม่มีกลุ่ม (ผิดจนจัดกลุ่มไม่ได้) นับว่าถูกข้ามด้วย
  s.rowsToImport = plan.groups.filter((g) => g.status === 'ok').reduce((n, g) => n + g.rows.length, 0);
  return plan;
}

/** แปลงแผนเป็นเอกสาร JSA ฉบับร่าง (เฉพาะกลุ่มที่ทุกแถวถูกต้อง) */
export function plansToDocs(plan, { idFn, nowStr, actorName, fileName }) {
  return plan.groups.filter((g) => g.status === 'ok').map((g) => ({
    id: idFn(), docKey: g.docKey, workTypeId: g.workTypeId, title: g.title, dept: g.dept, version: g.newVersion,
    status: 'draft', steps: g.steps, source: 'import', fileName: fileName || '', importedAt: nowStr, importedBy: actorName,
    approvedAt: null, approvedBy: null, reviewDue: null,
  }));
}

/** รายงานแถวที่มีปัญหา (CSV) ให้ผู้ใช้กลับไปแก้ไฟล์ */
export function issuesToRows(plan) {
  const out = [['แถวในไฟล์', 'คอลัมน์', 'ระดับ', 'ปัญหา']];
  for (const r of plan.rows) for (const i of r.issues) out.push([r.rowNo, i.col, i.level === 'error' ? 'ผิด (ไม่นำเข้า)' : 'เตือน', i.msg]);
  plan.fileErrors.forEach((m) => out.push(['-', '-', 'ผิด', m]));
  return out;
}

/** อ่านไฟล์ด้วยไลบรารี XLSX (ฉีดเข้ามา) → ตาราง; อ่าน CSV/Excel ได้ทั้งคู่ */
export function readTable(XLSX, data, { isCsv = false } = {}) {
  const wb = isCsv ? XLSX.read(data, { type: 'string', cellDates: true }) : XLSX.read(data, { type: 'array', cellDates: true });
  const name = wb.SheetNames.find((n) => !/คำอธิบาย|ตัวอย่าง/.test(n)) || wb.SheetNames[0];
  return { sheetName: name, aoa: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }) };
}
export function templateAoa() { return [COLUMNS.map((c) => c.header)]; }
