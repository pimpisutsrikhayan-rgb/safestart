import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { score, levelOf, validateMatrix, DEFAULT_MATRIX } from '../app/js/logic/risk.js';
import { parseFlexibleDate, fmtDate, addMonths, daysUntil, parseLocal, fmtRange } from '../app/js/logic/dates.js';
import { transition, can, canView, validateSubmit, effectiveStatus, applyExpiry, RuleError, flightIndex, recordAck, ackState, ackSummary, validateJsaRows, INDUCTION_DEFAULTS, readiness, clonePermitDraft } from '../app/js/logic/permit.js';
import { buildImportPlan, plansToDocs, issuesToRows, readTable, normHeader } from '../app/js/logic/jsaImport.js';
import { currentVersions, matchForWorkType, openHighRisks, reviewDue, approveJsa } from '../app/js/logic/jsa.js';
import { computeDashboard } from '../app/js/logic/dashboard.js';
import { toCsv } from '../app/js/logic/csv.js';
import { buildTemplateWorkbook } from '../app/js/logic/jsaTemplate.js';
import { buildSeed, DEFAULT_WORK_TYPES, DEFAULT_CHECKLISTS, DEFAULT_AREAS, DEMO_USERS } from '../app/js/data/seed.js';
import { buildVerifyUrl, parseVerifyResponse, verifyWorker, checkVerifyUrl, verifyLabel } from '../app/js/logic/verifyTest.js';
import { validateConfig, applyConfig, exampleConfig, typeFormOf, ppeListOf, inspectItemsFor } from '../app/js/logic/config.js';
import { confinedInspectItems, validateConfinedForm, buildReading, outOfStandard, isConfined, blankConfined, groupItems } from '../app/js/logic/confined.js';
import { permitDoc, docToSheets, sheetName, permitListRows, PERMIT_LIST_HEAD } from '../app/js/logic/exportPermit.js';
import { buildDocx, zipStore, crc32, docToXml } from '../app/js/logic/docx.js';
import { STATUS, ACTION_LABEL } from '../app/js/logic/permit.js';
import vm from 'node:vm';
import { sampleRows, sampleRowsWithErrors } from '../app/js/data/sampleJsa.js';

const XLSX = createRequire(import.meta.url)('../app/vendor/xlsx.full.min.js');
const NOW = new Date(2027, 0, 18, 10, 0);
const U = Object.fromEntries(DEMO_USERS.map((u) => [u.id, u]));
const ctx = (extra = {}) => ({ areas: DEFAULT_AREAS, workTypes: DEFAULT_WORK_TYPES, jsas: seed.jsas, preItems: DEFAULT_CHECKLISTS.pre, closeItems: DEFAULT_CHECKLISTS.close, induction: INDUCTION_DEFAULTS, now: NOW, ...extra });
const seed = buildSeed(NOW);
const impCtx = { workTypes: DEFAULT_WORK_TYPES, matrix: DEFAULT_MATRIX, existing: [], now: NOW };

// ---------- ความเสี่ยง ----------
test('คะแนนและระดับความเสี่ยงตามขอบเขตค่าตั้งต้น', () => {
  assert.equal(score(3, 4), 12);
  assert.equal(levelOf(4).id, 'low'); assert.equal(levelOf(5).id, 'mid'); assert.equal(levelOf(9).id, 'mid');
  assert.equal(levelOf(10).id, 'high'); assert.equal(levelOf(14).id, 'high'); assert.equal(levelOf(15).id, 'xhigh'); assert.equal(levelOf(25).id, 'xhigh');
});
test('ตรวจค่าตั้งค่าเกณฑ์: ถูกต้อง/ผิด', () => {
  assert.deepEqual(validateMatrix(DEFAULT_MATRIX), []);
  const bad = structuredClone(DEFAULT_MATRIX); bad.bands[1].max = 3;
  assert.ok(validateMatrix(bad).some((m) => m.includes('มากกว่าระดับก่อนหน้า')));
  const bad2 = structuredClone(DEFAULT_MATRIX); bad2.bands[3].max = 20;
  assert.ok(validateMatrix(bad2).some((m) => m.includes('25')));
  const bad3 = structuredClone(DEFAULT_MATRIX); bad3.likelihood[0].label = ' ';
  assert.ok(validateMatrix(bad3).length > 0);
});

// ---------- วันที่ ----------
test('อ่านวันที่หลายรูปแบบ รวมปี พ.ศ. และเลขลำดับ Excel', () => {
  assert.equal(parseFlexibleDate('31/03/2570'), '2027-03-31');
  assert.equal(parseFlexibleDate('2027-03-31'), '2027-03-31');
  assert.equal(parseFlexibleDate('31-03-2027'), '2027-03-31');
  assert.equal(parseFlexibleDate(new Date(2027, 2, 31)), '2027-03-31');
  assert.equal(parseFlexibleDate(Math.round(Date.UTC(2027, 2, 31) / 86400000) + 25569), '2027-03-31');
  assert.equal(parseFlexibleDate('31/02/2570'), null); assert.equal(parseFlexibleDate('31/13/2570'), null);
  assert.equal(parseFlexibleDate('พรุ่งนี้'), null); assert.equal(parseFlexibleDate(''), null); assert.equal(parseFlexibleDate(5), null);
});
test('แสดงวันที่ พ.ศ. และคำนวณเดือน/วัน', () => {
  assert.equal(fmtDate('2027-01-18'), '18 ม.ค. 2570');
  assert.equal(fmtRange('2027-01-18T08:00', '2027-01-18T17:00'), '18 ม.ค. 2570 08:00–17:00 น.');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2027-01-18', 12), '2028-01-18');
  assert.equal(daysUntil('2027-01-20', NOW), 2); assert.equal(daysUntil('2027-01-17', NOW), -1);
  assert.equal(parseLocal('2027-02-31'), null);
});

// ---------- ใบอนุญาต ----------
const ackOf = (workTypeId, name, over = {}) => ({ workTypeId, name, videoSeen: true, score: 9, outOf: 10, passMark: 8, evidenceFileId: 'f-ev', manual: { name: 'คู่มือ', version: '' }, signature: 'data:image/png;base64,AAAA', ts: '2027-01-18T09:00', ...over });
const draftPermit = (over = {}) => ({
  id: 'p1', no: 'PTW-DEMO-9001', status: 'draft', createdBy: 'u-con', areaId: 'a-cold', workTypeId: 'electrical',
  company: { name: 'ผู้รับเหมาตัวอย่าง A', contact: 'สมชาย', phone: '0800000000' },
  workers: [{ id: 'w1', name: 'ช่าง 1', duty: 'ช่าง', ack: ackOf('electrical', 'ช่าง 1') }], description: 'เปลี่ยนสวิตช์',
  start: '2027-01-19T08:00', end: '2027-01-19T17:00', ownJsa: { rows: [{ id: 'r1', step: 'ตัดไฟ', hazard: 'ไฟดูด', control: 'ล็อกเอาต์/แท็กเอาต์' }] }, jsaAck: true, toolsIn: 10,
  pre: Object.fromEntries(DEFAULT_CHECKLISTS.pre.map((i) => [i.id, true])), timeline: [], ...over,
});
const verifyAll = Object.fromEntries(DEFAULT_CHECKLISTS.pre.map((i) => [i.id, true]));
const closeAll = Object.fromEntries(DEFAULT_CHECKLISTS.close.map((i) => [i.id, true]));

test('เส้นทางปกติ: ยื่น → ฝ่ายช่าง → จป. → ปิดงาน', () => {
  let p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx());
  assert.equal(p.status, 'pending_owner'); assert.equal(p.jsaSnapshot.rows, 1);
  p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, ctx());
  assert.equal(p.status, 'pending_so'); assert.equal(p.approvals.owner.by, U['u-owner1'].name);
  p = transition(p, 'safetyApprove', U['u-so'], {}, ctx());
  assert.equal(p.status, 'approved');
  p = transition(p, 'requestClose', U['u-con'], { close: { toolsOut: 10, checks: closeAll, photoIds: ['f1'], note: '' } }, ctx());
  assert.equal(p.status, 'closing');
  p = transition(p, 'confirmClose', U['u-owner1'], {}, ctx());
  assert.equal(p.status, 'closed');
  assert.equal(p.timeline.length, 5);
});
test('สิทธิ์ตามบทบาท: ผู้อื่นทำแทนไม่ได้ แอดมิน/ผู้บริหารอนุมัติไม่ได้', () => {
  const p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx());
  assert.throws(() => transition(p, 'ownerApprove', U['u-owner2'], { verify: verifyAll }, ctx()), RuleError); // ฝ่ายช่างคนละโซน
  assert.throws(() => transition(p, 'ownerApprove', U['u-admin'], { verify: verifyAll }, ctx()), RuleError);
  assert.throws(() => transition(p, 'safetyApprove', U['u-so'], {}, ctx()), RuleError); // ข้ามขั้นไม่ได้
  assert.equal(can('ownerApprove', p, U['u-exec']).ok, false);
  assert.equal(can('submit', draftPermit(), { ...U['u-con'], id: 'someone-else' }).ok, false);
});
test('การมองเห็น: ผู้รับเหมาเห็นเฉพาะของตน ฝ่ายช่างเห็นเฉพาะพื้นที่ตน', () => {
  const p = draftPermit();
  assert.ok(canView(U['u-con'], p)); assert.ok(!canView({ ...U['u-con'], id: 'x' }, p));
  assert.ok(canView(U['u-owner1'], p)); assert.ok(!canView(U['u-owner2'], p));
  for (const u of ['u-so', 'u-exec', 'u-admin']) assert.ok(canView(U[u], p));
});
test('ตีกลับ/สั่งหยุด ต้องมีเหตุผล และตีกลับแล้วยื่นใหม่ได้', () => {
  let p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx());
  assert.throws(() => transition(p, 'ownerReturn', U['u-owner1'], { reason: ' ' }, ctx()), /เหตุผล/);
  p = transition(p, 'ownerReturn', U['u-owner1'], { reason: 'ยังไม่ระบุที่เก็บสารเคมี' }, ctx());
  assert.equal(p.status, 'returned'); assert.equal(p.returnedReason, 'ยังไม่ระบุที่เก็บสารเคมี');
  p = transition(p, 'submit', U['u-con'], {}, ctx());
  assert.equal(p.status, 'pending_owner'); assert.equal(p.returnedReason, '');
  p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, ctx());
  p = transition(p, 'safetyReturn', U['u-so'], { reason: 'ต้องแนบเอกสารอบรม' }, ctx());
  assert.equal(p.status, 'returned');
  p = transition(p, 'submit', U['u-con'], {}, ctx()); p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, ctx()); p = transition(p, 'safetyApprove', U['u-so'], {}, ctx());
  assert.throws(() => transition(p, 'stop', U['u-so'], { reason: '' }, ctx()), /เหตุผล/);
  assert.throws(() => transition(p, 'stop', U['u-con'], { reason: 'ทดสอบ' }, ctx()), RuleError);
  p = transition(p, 'stop', U['u-owner1'], { reason: 'พบสิ่งแปลกปลอมในพื้นที่' }, ctx());
  assert.equal(p.status, 'stopped');
});
test('ฝ่ายช่างต้องตรวจหน้างานครบทุกข้อก่อนอนุมัติ', () => {
  const p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx());
  const partial = { ...verifyAll, 'p-bar1': false };
  assert.throws(() => transition(p, 'ownerApprove', U['u-owner1'], { verify: partial }, ctx()), /ตรวจหน้างานให้ครบ/);
});
test('ตรวจก่อนยื่น: แสดงรายการที่ขาดครบถ้วน', () => {
  const errs = validateSubmit(draftPermit({ company: { name: '', contact: '', phone: 'abc' }, workers: [], description: ' ', ownJsa: { rows: [] }, jsaAck: false, toolsIn: null, pre: {}, end: '2027-01-17T10:00', start: '2027-01-17T08:00' }), ctx());
  const fields = errs.map((e) => e.field);
  for (const f of ['company.name', 'company.contact', 'company.phone', 'workers', 'description', 'ownJsa', 'jsaAck', 'toolsIn', 'pre.p-hyg1', 'end']) assert.ok(fields.includes(f), 'ควรแจ้ง ' + f);
  assert.deepEqual(validateSubmit(draftPermit(), ctx()), []);
  assert.ok(validateSubmit(draftPermit({ end: '2027-01-19T07:00' }), ctx()).some((e) => e.field === 'end')); // สิ้นสุดก่อนเริ่ม
  assert.ok(validateSubmit(draftPermit({ workTypeId: 'height' }), ctx()).some((e) => e.field === 'workers.0.ack')); // เปลี่ยนประเภทงาน → ต้องลงชื่อใหม่
});
test('หมดอายุอัตโนมัติ และปิดงานได้หลังหมดอายุ/สั่งหยุด', () => {
  const live = { ...draftPermit({ status: 'approved' }), end: '2027-01-18T09:00' };
  assert.equal(effectiveStatus(live, NOW), 'expired');
  assert.equal(effectiveStatus({ ...live, end: '2027-01-18T18:00' }, NOW), 'approved');
  const { permits, changed } = applyExpiry([live, { ...live, id: 'p2', end: '2027-01-18T18:00' }], NOW);
  assert.deepEqual(changed, ['p1']); assert.equal(permits[0].status, 'expired'); assert.equal(permits[0].timeline.at(-1).actor, 'ระบบ');
  assert.equal(applyExpiry(permits, NOW).changed.length, 0); // ไม่ทำซ้ำ
  assert.equal(can('requestClose', permits[0], U['u-con'], NOW).ok, true);
  assert.equal(can('stop', permits[0], U['u-so'], NOW).ok, false); // หมดอายุแล้วสั่งหยุดไม่ได้
});
test('ปิดงาน: เครื่องมือต้องครบ เช็กลิสต์ครบ มีรูป; ไม่รับปิดงานแล้วย้อนสถานะเดิม', () => {
  const live = draftPermit({ status: 'approved', end: '2027-01-18T18:00', toolsIn: 10 });
  const ok = { toolsOut: 10, checks: closeAll, photoIds: ['f1'] };
  assert.throws(() => transition(live, 'requestClose', U['u-con'], { close: { ...ok, toolsOut: 9 } }, ctx()), /ไม่ตรงกัน/);
  assert.throws(() => transition(live, 'requestClose', U['u-con'], { close: { ...ok, checks: { ...closeAll, 'c-cln1': false } } }, ctx()), /ครบทุกข้อ/);
  assert.throws(() => transition(live, 'requestClose', U['u-con'], { close: { ...ok, photoIds: [] } }, ctx()), /รูปถ่าย/);
  assert.throws(() => transition(live, 'requestClose', U['u-con'], { close: { ...ok, toolsOut: null } }, ctx()), /ตัวเลข/);
  let p = transition(live, 'requestClose', U['u-con'], { close: ok }, ctx());
  assert.throws(() => transition(p, 'rejectClose', U['u-so'], { reason: '' }, ctx()), /เหตุผล/);
  p = transition(p, 'rejectClose', U['u-so'], { reason: 'พื้นที่ยังไม่สะอาด' }, ctx());
  assert.equal(p.status, 'approved'); assert.equal(p.closeRejectReason, 'พื้นที่ยังไม่สะอาด');
  const stopped = transition(live, 'stop', U['u-so'], { reason: 'ทดสอบ' }, ctx());
  p = transition(stopped, 'requestClose', U['u-con'], { close: ok }, ctx());
  assert.equal(transition(p, 'rejectClose', U['u-so'], { reason: 'ยังไม่ครบ' }, ctx()).status, 'stopped');
});
test('ลำดับเส้นทางบิน', () => {
  assert.deepEqual(['draft', 'pending_owner', 'pending_so', 'approved', 'closing', 'closed'].map(flightIndex), [0, 1, 2, 3, 4, 5]);
});

// ---------- นำเข้า JSA ----------
test('ไฟล์ตัวอย่างที่ถูกต้อง: ทุกแถวผ่าน จัดกลุ่มเป็น 6 JSA', () => {
  const plan = buildImportPlan(sampleRows(NOW), impCtx);
  assert.deepEqual(plan.fileErrors, []);
  assert.equal(plan.summary.error, 0); assert.equal(plan.groups.length, 6); assert.equal(plan.summary.groupsOk, 6);
  assert.equal(plan.summary.rowsToImport, 20);
  const docs = plansToDocs(plan, { idFn: () => 'x', nowStr: '2027-01-18T10:00', actorName: 'ทดสอบ' });
  assert.ok(docs.every((d) => d.status === 'draft' && d.version === 1));
});
test('ไฟล์ที่มีข้อผิดพลาด: แจ้งแถว/คอลัมน์/เหตุผล และข้ามทั้ง JSA ที่มีแถวผิด', () => {
  const plan = buildImportPlan(sampleRowsWithErrors(), impCtx);
  const msg = (rowNo) => plan.rows.find((r) => r.rowNo === rowNo).issues.map((i) => `${i.col}:${i.msg}`).join('|');
  assert.match(msg(4), /ไม่รู้จักประเภทงาน "เครน"/);
  assert.match(msg(5), /โอกาส \(1-5\):ต้องเป็นจำนวนเต็ม 1–5 \(พบ "7"\)/);
  assert.match(msg(6), /ความรุนแรง \(1-5\):ต้องเป็นจำนวนเต็ม 1–5 \(พบ "สูง"\)/);
  assert.match(msg(7), /ผู้รับผิดชอบ:ห้ามเว้นว่าง/); assert.match(msg(7), /อ่านวันที่ไม่ได้/);
  assert.match(msg(9), /ลำดับขั้น 1 ซ้ำกับแถว 8/);
  assert.equal(plan.rows.find((r) => r.rowNo === 10).status, 'warn'); // เตือนความเสี่ยงคงเหลือสูงกว่า แต่ยังนำเข้าได้
  assert.match(msg(10), /สูงกว่าความเสี่ยงเริ่มต้น/);
  const okTitles = plan.groups.filter((g) => g.status === 'ok').map((g) => g.title).sort();
  assert.deepEqual(okTitles, ['ตัวอย่างถูกต้อง (ตัวอย่าง)', 'เตือนความเสี่ยงคงเหลือสูงกว่า (ตัวอย่าง)']);
  assert.ok(plan.groups.find((g) => g.title.startsWith('ตัวเลขผิด')).status === 'error'); // แถว 5 ผิด → ทั้ง JSA ถูกข้าม แม้แถว 6 ผิดคนละแบบ
  assert.ok(issuesToRows(plan).length > 5);
});
test('หัวคอลัมน์ไม่ครบ/ไม่ใช่แม่แบบ → แจ้งระดับไฟล์', () => {
  assert.match(buildImportPlan([['ก', 'ข'], [1, 2]], impCtx).fileErrors[0], /ไม่พบแถวหัวตาราง/);
  const rows = sampleRows(NOW).map((r) => r.slice(0, 10)); // ตัดคอลัมน์ท้ายออก
  assert.match(buildImportPlan(rows, impCtx).fileErrors[0], /ขาดคอลัมน์.*"โอกาสคงเหลือ"|ขาดคอลัมน์.*"ผู้รับผิดชอบ"/);
  assert.equal(normHeader(' โอกาส (1-5) '), 'โอกาส');
});
test('นำเข้าซ้ำชื่อเดิม → เวอร์ชันใหม่ ฉบับร่าง', () => {
  const first = plansToDocs(buildImportPlan(sampleRows(NOW), impCtx), { idFn: (() => { let i = 0; return () => 'd' + i++; })(), nowStr: 'x', actorName: 'a' });
  const again = buildImportPlan(sampleRows(NOW), { ...impCtx, existing: first });
  assert.ok(again.groups.every((g) => g.existingVersion === 1 && g.newVersion === 2));
});
test('อ่านไฟล์ Excel และ CSV จริงด้วยไลบรารี ได้ผลเหมือนกัน', () => {
  const f = (n) => fileURLToPath(new URL('../sample-data/' + n, import.meta.url));
  const x = readTable(XLSX, new Uint8Array(readFileSync(f('jsa-sample-valid.xlsx'))));
  const c = readTable(XLSX, readFileSync(f('jsa-sample-valid.csv'), 'utf8'), { isCsv: true });
  const px = buildImportPlan(x.aoa, impCtx), pc = buildImportPlan(c.aoa, impCtx);
  assert.equal(px.summary.error, 0); assert.equal(pc.summary.error, 0);
  assert.equal(px.groups.length, 6); assert.equal(pc.groups.length, 6);
  const e = buildImportPlan(readTable(XLSX, new Uint8Array(readFileSync(f('jsa-sample-with-errors.xlsx')))).aoa, impCtx);
  assert.ok(e.summary.error >= 5 && e.summary.groupsOk === 2);
});
test('แม่แบบที่ดาวน์โหลด: นำกลับมานำเข้าได้ (ว่างเปล่า → ไม่มีแถว)', () => {
  const wb = buildTemplateWorkbook(XLSX, { workTypes: DEFAULT_WORK_TYPES, matrix: DEFAULT_MATRIX });
  assert.deepEqual(wb.SheetNames, ['แม่แบบ JSA', 'คำอธิบาย', 'ตัวอย่างการกรอก']);
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const plan = buildImportPlan(readTable(XLSX, buf).aoa, impCtx);
  assert.deepEqual(plan.fileErrors, []); assert.equal(plan.rows.length, 0);
});
test('CSV: ใส่ BOM, escape และกันสูตร Excel', () => {
  const s = toCsv([['a', 'b,c'], ['=SUM(A1)', 'ข้อความ "อ้าง"']]);
  assert.ok(s.startsWith('﻿')); assert.ok(s.includes('"b,c"')); assert.ok(s.includes("'=SUM(A1)")); assert.ok(s.includes('"ข้อความ ""อ้าง"""'));
});

// ---------- คลัง JSA / Dashboard ----------
test('เวอร์ชันปัจจุบัน การจับคู่ รอบทบทวน และความเสี่ยงสูงที่ยังเปิด', () => {
  const j = seed.jsas.find((x) => x.workTypeId === 'chemical');
  const v2 = { ...j, id: 'v2', version: 2 };
  assert.equal(currentVersions([j, v2]).length, 1); assert.equal(currentVersions([j, v2])[0].version, 2);
  const approved = { ...j, status: 'approved' };
  assert.equal(currentVersions([approved, v2])[0].version, 1); // ฉบับอนุมัติมาก่อนฉบับร่างที่ใหม่กว่า
  const m = matchForWorkType(seed.jsas, 'electrical'); assert.equal(m.length, 1); assert.equal(m[0].status, 'approved');
  assert.equal(matchForWorkType(seed.jsas, 'gas').length, 0);
  const a = approveJsa(j, 'จป.', '2027-01-18T10:00', 12); assert.equal(a.reviewDue, '2028-01-18'); assert.equal(a.status, 'approved');
  const due = reviewDue(seed.jsas, 30, NOW); assert.ok(due.length >= 2 && due[0].days <= due.at(-1).days);
  const risks = openHighRisks(seed.jsas, DEFAULT_MATRIX);
  assert.ok(risks.length > 0 && risks.every((r) => ['high', 'xhigh'].includes(r.level.id) && !r.step.done));
});
test('Dashboard ตามสิทธิ์: ผู้รับเหมาเห็นของตน ฝ่ายช่างเห็นของโซนตน', () => {
  const state = { permits: seed.permits, jsas: seed.jsas, matrix: DEFAULT_MATRIX, settings: seed.settings };
  const con = computeDashboard(state, U['u-con'], NOW);
  assert.equal(con.running.length, 1); assert.equal(con.waiting.length, 2); // รอ จป. + รอฝ่ายช่าง
  const o2 = computeDashboard(state, U['u-owner2'], NOW); // โซน 2: ห้องบรรจุภัณฑ์ (รอ จป.) + ล้างภาชนะ (ตีกลับ)
  assert.equal(o2.waiting.length, 1); assert.equal(o2.running.length, 0);
  const so = computeDashboard(state, U['u-so'], NOW); assert.equal(so.mineToAct.length, 1);
  assert.ok(con.risks.length > 0 && con.reviews.length >= 2);
});
test('ข้อมูลตัวอย่างสอดคล้อง: ไม่มีชื่อ/อีเมลจริง และทุกใบอ้าง JSA ที่มีอยู่', () => {
  for (const p of seed.permits.filter((x) => x.status !== 'draft')) assert.ok(p.ownJsa.rows.length > 0 && p.workers.every((w) => ackState(w, p, seed.settings.induction).state === 'ok'), p.no);
  const dump = JSON.stringify(seed);
  assert.ok(!/@[a-z0-9-]+\./i.test(dump), 'ไม่ควรมีอีเมล');
  assert.ok(seed.permits.every((p) => /^PTW-DEMO-\d{4}$/.test(p.no)));
});

// ---------- ลูกน้องลงชื่อรับทราบ + JSA ของผู้รับเหมา ----------
const U_W = U['u-worker'];
const inputOk = (over = {}) => ({ videoSeen: true, score: 8, evidenceFileId: 'f1', manualAck: true, signature: 'data:image/png;base64,AAAA', ...over });
const blankWorker = () => draftPermit({ workers: [{ id: 'w1', name: 'ช่าง 1', duty: 'ช่าง' }, { id: 'w2', name: 'ช่าง 2', duty: 'ผู้ช่วย' }] });
test('ลูกน้อง: เกณฑ์ผ่านคือ 8/10 ขึ้นไป (7 ไม่ผ่าน, 8 ผ่าน)', () => {
  const p = blankWorker();
  assert.throws(() => recordAck(p, 'w1', inputOk({ score: 7 }), U_W, ctx()), /8/);
  const q = recordAck(p, 'w1', inputOk({ score: 8 }), U_W, ctx());
  assert.equal(ackState(q.workers[0], q, INDUCTION_DEFAULTS).state, 'ok');
  assert.equal(q.workers[0].ack.score, 8); assert.equal(q.timeline.at(-1).action, 'ack');
  assert.ok(!p.workers[0].ack, 'ต้องไม่แก้ข้อมูลเดิม (immutable)');
  assert.throws(() => recordAck(p, 'w1', inputOk({ score: 11 }), U_W, ctx()), RuleError); // เกินคะแนนเต็ม
  assert.throws(() => recordAck(p, 'w1', inputOk({ score: NaN }), U_W, ctx()), RuleError);
});
test('ลูกน้อง: ต้องดูวิดีโอ แนบหลักฐาน รับทราบคู่มือ และเซ็นชื่อ ครบทุกอย่าง', () => {
  const p = blankWorker();
  for (const bad of [{ videoSeen: false }, { evidenceFileId: '' }, { manualAck: false }, { signature: '' }]) assert.throws(() => recordAck(p, 'w1', inputOk(bad), U_W, ctx()), RuleError);
  assert.throws(() => recordAck(p, 'nope', inputOk(), U_W, ctx()), RuleError);
  assert.throws(() => recordAck(draftPermit({ workTypeId: '', workers: [{ id: 'w1', name: 'ช่าง 1' }] }), 'w1', inputOk(), U_W, ctx()), RuleError); // ยังไม่เลือกประเภทงาน
});
test('หัวหน้ายื่นไม่ได้จนกว่าลูกน้องทุกคนลงชื่อครบ', () => {
  let p = blankWorker();
  assert.ok(validateSubmit(p, ctx()).some((e) => e.step === 2 && e.field.endsWith('.ack')));
  assert.throws(() => transition(p, 'submit', U['u-con'], {}, ctx()), /ยังยื่นไม่ได้/);
  p = recordAck(p, 'w1', inputOk(), U_W, ctx());
  assert.equal(ackSummary(p, INDUCTION_DEFAULTS).ok, 1); assert.ok(validateSubmit(p, ctx()).some((e) => e.field === 'workers.1.ack'));
  p = recordAck(p, 'w2', inputOk({ score: 10 }), U_W, ctx());
  assert.deepEqual(validateSubmit(p, ctx()), []); assert.equal(transition(p, 'submit', U['u-con'], {}, ctx()).status, 'pending_owner');
});
test('ทำใหม่ทุกครั้ง: ผลของใบเก่าใช้กับใบใหม่/ประเภทงานใหม่/ชื่อใหม่ไม่ได้', () => {
  const p = draftPermit();
  assert.equal(ackState(p.workers[0], p, INDUCTION_DEFAULTS).state, 'ok');
  assert.equal(ackState(p.workers[0], { ...p, workTypeId: 'height' }, INDUCTION_DEFAULTS).state, 'stale');
  assert.equal(ackState({ ...p.workers[0], name: 'คนอื่น' }, p, INDUCTION_DEFAULTS).state, 'stale');
  assert.equal(ackState({ ...p.workers[0], ack: { ...p.workers[0].ack, score: 5 } }, p, INDUCTION_DEFAULTS).state, 'low');
  assert.equal(ackState({ ...p.workers[0], ack: { ...p.workers[0].ack, signature: '' } }, p, INDUCTION_DEFAULTS).state, 'none');
  const copy = { ...p, id: 'p-new', workers: p.workers.map(({ ack, ...w }) => w) }; // ใบใหม่ไม่รับ ack เดิม
  assert.equal(ackState(copy.workers[0], copy, INDUCTION_DEFAULTS).state, 'none');
});
test('ลูกน้องลงชื่อได้เฉพาะก่อนยื่น (ร่าง/ตีกลับ) และเกณฑ์ผ่านเปลี่ยนได้ในตั้งค่า', () => {
  assert.throws(() => recordAck(draftPermit({ status: 'pending_owner' }), 'w1', inputOk(), U_W, ctx()), RuleError);
  const strict = { ...INDUCTION_DEFAULTS, passMark: 9 };
  assert.throws(() => recordAck(blankWorker(), 'w1', inputOk({ score: 8 }), U_W, ctx({ induction: strict })), /9/);
  assert.equal(ackState(draftPermit().workers[0], draftPermit(), { ...INDUCTION_DEFAULTS, passMark: 10 }).state, 'low');
});
test('JSA ผู้รับเหมา: ทุกแถวต้องมี ขั้นตอน อันตราย มาตรการ และเก็บสำเนาตอนยื่น', () => {
  assert.equal(validateJsaRows([]).length, 1);
  assert.equal(validateJsaRows([{ step: 'ก', hazard: '', control: ' ' }]).length, 2);
  assert.deepEqual(validateJsaRows([{ step: 'ก', hazard: 'ข', control: 'ค' }]), []);
  const p = transition(draftPermit({ ownJsa: { rows: [{ id: 'r1', step: 'ก', hazard: 'ข', control: 'ค' }], basedOn: { title: 'ตัวอย่าง', version: 1, status: 'draft' } } }), 'submit', U['u-con'], {}, ctx());
  assert.equal(p.jsaSnapshot.rows, 1); assert.equal(p.jsaSnapshot.basedOn.title, 'ตัวอย่าง');
});
test('บทบาทลูกน้องไม่เห็น/อนุมัติ/ยื่นใบอนุญาตไม่ได้', () => {
  const p = draftPermit();
  assert.equal(canView(U_W, p), false); assert.equal(can('submit', p, U_W).ok, false);
  assert.equal(can('safetyApprove', transition(p, 'submit', U['u-con'], {}, ctx()), U_W).ok, false);
});
test('มีประเภทงาน 6 ประเภทตามประกาศ และไม่มีลิงก์/ชื่อบริษัทจริงใน seed', () => {
  assert.deepEqual(DEFAULT_WORK_TYPES.map((w) => w.id).sort(), ['chemical', 'confined', 'electrical', 'general', 'height', 'hot_work']);
  const dump = JSON.stringify(seed);
  assert.ok(!/docs\.google|forms\.gle|drive\.google|https?:\/\//i.test(dump), 'ไม่ควรมีลิงก์ใน seed');
  assert.deepEqual(seed.settings.induction.byType, {});
});

// ---------- เช็กผลสอบกับระบบฟอร์ม (โมดูลเสริม) ----------
const VCFG = { url: 'https://script.example.test/exec', token: 'tk', mode: 'advisory', windowDays: '' };
test('ลิงก์สคริปต์: ต้อง https (localhost ใช้ http ได้) ห้ามฝังรหัสผ่าน', () => {
  assert.equal(checkVerifyUrl(''), ''); assert.equal(checkVerifyUrl('https://a.example/x'), '');
  assert.equal(checkVerifyUrl('http://localhost:8124/check'), ''); assert.match(checkVerifyUrl('http://evil.example/x'), /https/);
  assert.match(checkVerifyUrl('javascript:alert(1)'), /https/); assert.match(checkVerifyUrl('https://u:p@a.example/'), /รหัสผ่าน/); assert.ok(checkVerifyUrl('ไม่ใช่ลิงก์'));
});
test('ประกอบลิงก์เรียกสคริปต์: ไม่ใช้พารามิเตอร์สงวน c/sid, ส่ง since เฉพาะเมื่อกำหนดอายุ', () => {
  const u = new URL(buildVerifyUrl(VCFG.url, { name: ' ช่าง 1 ', code: '1234', workTypeId: 'electrical', token: 'tk', now: new Date(2027, 0, 18, 10) }));
  assert.equal(u.searchParams.get('name'), 'ช่าง 1'); assert.equal(u.searchParams.get('wt'), 'electrical'); assert.equal(u.searchParams.get('key'), 'tk');
  assert.ok(!u.searchParams.has('since') && !u.searchParams.has('c') && !u.searchParams.has('sid'));
  const w = new URL(buildVerifyUrl(VCFG.url, { name: 'a', code: 'b', workTypeId: 'x', windowDays: '2', now: new Date(2027, 0, 18, 10) }));
  assert.equal(w.searchParams.get('since'), '2027-01-16'); assert.ok(!w.searchParams.has('key'));
  assert.throws(() => buildVerifyUrl('', { name: 'a' }), /ลิงก์/); assert.throws(() => buildVerifyUrl('http://evil.example/', { name: 'a' }), /https/);
});
test('แปลงคำตอบสคริปต์: เข้มงวด — ไม่ใช่ boolean ที่ชัดเจน = error', () => {
  assert.equal(parseVerifyResponse({ found: true, pass: true }), 'pass'); assert.equal(parseVerifyResponse({ found: true, pass: false }), 'fail');
  assert.equal(parseVerifyResponse({ found: false, pass: false }), 'notfound'); assert.equal(parseVerifyResponse({ found: false }), 'notfound');
  for (const bad of [null, undefined, [], 'pass', 1, {}, { error: 'unauthorized' }, { found: 'true', pass: true }, { found: true }, { found: true, pass: 'yes' }]) assert.equal(parseVerifyResponse(bad), 'error', JSON.stringify(bad));
});
test('verifyWorker: ผ่าน/ไม่ผ่าน/ไม่พบ/HTTP พัง/JSON พัง/หมดเวลา → คืนสถานะเสมอ ไม่โยนข้อผิดพลาด', async () => {
  const mk = (res) => async () => res; const inp = { name: 'ช่าง 1', code: '1', workTypeId: 'electrical' };
  assert.equal((await verifyWorker(mk({ ok: true, json: async () => ({ found: true, pass: true }) }), VCFG, inp)).status, 'pass');
  assert.equal((await verifyWorker(mk({ ok: true, json: async () => ({ found: true, pass: false }) }), VCFG, inp)).status, 'fail');
  assert.equal((await verifyWorker(mk({ ok: true, json: async () => ({ found: false, pass: false }) }), VCFG, inp)).status, 'notfound');
  assert.equal((await verifyWorker(mk({ ok: false, json: async () => ({}) }), VCFG, inp)).status, 'error');
  assert.equal((await verifyWorker(mk({ ok: true, json: async () => { throw new Error('html'); } }), VCFG, inp)).status, 'error');
  assert.equal((await verifyWorker(async () => { throw new TypeError('network'); }, VCFG, inp)).status, 'error');
  assert.equal((await verifyWorker(mk({ ok: true, json: async () => ({}) }), { ...VCFG, url: '' }, inp)).status, 'error'); // ยังไม่ได้ตั้งลิงก์
  const slow = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('abort'))));
  const t0 = Date.now(); assert.equal((await verifyWorker(slow, VCFG, inp, { timeoutMs: 50 })).status, 'error'); assert.ok(Date.now() - t0 < 2000);
});
test('โหมดเช็กผลสอบ: off/advisory ไม่เปลี่ยนกติกาเดิม, required ต้องผ่านการยืนยัน', () => {
  const adv = { ...INDUCTION_DEFAULTS, verify: { ...VCFG, mode: 'advisory' } }, req = { ...INDUCTION_DEFAULTS, verify: { ...VCFG, mode: 'required' } };
  const p = blankWorker(); const inp = (v) => inputOk(v ? { verify: v } : {});
  assert.ok(recordAck(p, 'w1', inp(), U_W, ctx()), 'off: ลงชื่อได้ตามเดิม');
  assert.ok(recordAck(p, 'w1', inp({ status: 'error', at: 'x' }), U_W, ctx({ induction: adv })), 'advisory: เชื่อมต่อไม่ได้ก็ลงชื่อได้');
  assert.equal(recordAck(p, 'w1', inp({ status: 'fail', at: 'x' }), U_W, ctx({ induction: adv })).workers[0].ack.verify.status, 'fail');
  assert.throws(() => recordAck(p, 'w1', inp(), U_W, ctx({ induction: req })), /ยังไม่ได้ยืนยัน/);
  assert.throws(() => recordAck(p, 'w1', inp({ status: 'notfound', at: 'x' }), U_W, ctx({ induction: req })), /ไม่พบผลสอบ/);
  const ok = recordAck(p, 'w1', inp({ status: 'pass', at: '2027-01-18T10:00' }), U_W, ctx({ induction: req }));
  assert.equal(ackState(ok.workers[0], ok, req).state, 'ok'); assert.equal(verifyLabel(ok.workers[0].ack.verify), 'ยืนยันกับระบบฟอร์มแล้ว');
  assert.equal(ackState(draftPermit().workers[0], draftPermit(), req).state, 'none', 'required: ลงชื่อแบบเดิมที่ไม่มีผลยืนยัน ต้องทำใหม่');
  assert.equal(ackState(draftPermit().workers[0], draftPermit(), adv).state, 'ok');
  assert.ok(!JSON.stringify(ok).includes('1234'), 'ไม่เก็บรหัสยืนยันในใบอนุญาต');
});
test('โหมดบังคับ: ไม่ต้องกรอกคะแนน/แนบรูป ผ่านด้วยผลยืนยันอย่างเดียว (โหมดอื่นยังต้องมีเหมือนเดิม)', () => {
  const req = { ...INDUCTION_DEFAULTS, verify: { ...VCFG, mode: 'required' } };
  const p = blankWorker(); const v = { status: 'pass', at: '2027-01-18T10:00' };
  const bare = { videoSeen: true, manualAck: true, signature: 'data:image/png;base64,AAAA', verify: v };
  const ok = recordAck(p, 'w1', bare, U_W, ctx({ induction: req }));
  assert.equal(ackState(ok.workers[0], ok, req).state, 'ok');
  assert.ok(!('score' in ok.workers[0].ack) && !('evidenceFileId' in ok.workers[0].ack), 'ไม่เก็บคะแนน/รูปเมื่อระบบฟอร์มยืนยันแทน');
  assert.throws(() => recordAck(p, 'w1', { ...bare, verify: undefined }, U_W, ctx({ induction: req })), RuleError);
  assert.throws(() => recordAck(p, 'w1', { ...bare, verify: undefined }, U_W, ctx()), /คะแนน/, 'โหมดปิด: ยังต้องกรอกคะแนน');
  const off = { ...INDUCTION_DEFAULTS, verify: { ...VCFG, mode: 'advisory' } };
  assert.throws(() => recordAck(p, 'w1', { ...bare, verify: v }, U_W, ctx({ induction: off })), /คะแนน/, 'advisory: ยังต้องกรอกคะแนน+รูป');
});
test('ฟอร์ม 4 ขั้น: เลขขั้นของข้อผิดพลาด (1 ทั่วไป · 2 คนงาน · 3 JSA/เช็กลิสต์)', () => {
  const e = validateSubmit(draftPermit({ company: { name: '', contact: '', phone: '' }, description: '', workers: [{ id: 'w1', name: '' }], ownJsa: { rows: [] }, jsaAck: false, toolsIn: null, pre: {} }), ctx());
  const by = (re) => e.filter((x) => re.test(x.field)).map((x) => x.step);
  assert.deepEqual([...new Set(by(/^(company|description)/))], [1]);
  assert.deepEqual([...new Set(by(/^workers/))], [2]);
  assert.deepEqual([...new Set(by(/^(ownJsa|jsaAck|toolsIn|pre\.)/))], [3]);
  assert.ok(e.every((x) => x.step >= 1 && x.step <= 3));
});
test('การ์ดพร้อมยื่น: ตรงกับ validateSubmit ทุกหัวข้อ', () => {
  const full = draftPermit(); const R = readiness(full, ctx());
  assert.deepEqual(R.map((r) => r.key), ['company', 'work', 'workers', 'jsa', 'checklist']); assert.ok(R.every((r) => r.done)); assert.deepEqual(validateSubmit(full, ctx()), []);
  const p = draftPermit({ company: { name: 'x', contact: 'y', phone: '' }, jsaAck: false, toolsIn: null, workers: [{ id: 'w1', name: 'ช่าง 1', ack: undefined }, { id: 'w2', name: 'ช่าง 2', ack: ackOf('electrical', 'ช่าง 2') }] });
  const r = Object.fromEntries(readiness(p, ctx()).map((x) => [x.key, x]));
  assert.equal(r.company.done, false); assert.equal(r.work.done, true); assert.equal(r.workers.done, false); assert.equal(r.workers.detail, '1/2 คน');
  assert.equal(r.jsa.done, false); assert.equal(r.checklist.done, false);
  assert.equal(readiness(p, ctx()).every((x) => x.done), validateSubmit(p, ctx()).length === 0);
});
test('คัดลอกจากใบก่อน: เอาเฉพาะข้อมูลที่ใช้ซ้ำได้ ล้างลงชื่อ/อนุมัติ/ไทม์ไลน์/เช็กลิสต์', () => {
  let n = 0; const idFn = (x) => `${x}-n${n++}`;
  const src = transition(draftPermit({ ownJsa: { rows: [{ id: 'r1', step: 'ก', hazard: 'ข', control: 'ค', cause: 'สาเหตุ ก' }], analyst: 'ผู้วิเคราะห์ ก', basedOn: { title: 'ตัวอย่าง', version: 1, status: 'draft' } } }), 'submit', U['u-con'], {}, ctx());
  const c = clonePermitDraft(src, U['u-con'], idFn, new Date('2027-02-01T09:00:00'));
  assert.equal(c.status, 'draft'); assert.equal(c.no, ''); assert.notEqual(c.id, src.id); assert.equal(c.createdBy, 'u-con'); assert.equal(c.copiedFrom, src.no);
  assert.equal(c.company.name, src.company.name); assert.equal(c.workTypeId, src.workTypeId); assert.equal(c.areaId, src.areaId);
  assert.equal(c.workers[0].name, 'ช่าง 1'); assert.ok(!('ack' in c.workers[0]), 'ลูกน้องต้องลงชื่อใหม่'); assert.notEqual(c.workers[0].id, src.workers[0].id);
  assert.equal(c.ownJsa.rows[0].hazard, 'ข'); assert.equal(c.ownJsa.rows[0].cause, 'สาเหตุ ก'); assert.equal(c.ownJsa.analyst, 'ผู้วิเคราะห์ ก'); assert.notEqual(c.ownJsa.rows[0].id, 'r1'); assert.equal(c.ownJsa.basedOn.title, 'ตัวอย่าง');
  assert.deepEqual([c.start, c.end, c.jsaAck, c.toolsIn, c.pre, c.approvals, c.timeline, c.close, c.submittedAt], ['', '', false, null, {}, {}, [], null, '']);
  assert.ok(!('returnedReason' in c) && !('jsaSnapshot' in c) && !('ownerVerify' in c && c.ownerVerify));
  assert.equal(ackSummary(c, INDUCTION_DEFAULTS).ok, 0, 'ใบใหม่ยังไม่มีใครลงชื่อ');
  assert.ok(validateSubmit(c, ctx()).length > 0, 'ยื่นทันทีไม่ได้');
  src.workers[0].name = 'เปลี่ยน'; assert.equal(c.workers[0].name, 'ช่าง 1', 'ไม่ผูกกับต้นฉบับ');
});
// สคริปต์ตัวอย่างของ จป. (docs/apps-script/check-test.gs) — รันในแซนด์บ็อกซ์ด้วยบริการ Google จำลอง
function loadGs(rowsByTab, { token = 'sec', cfg = {} } = {}) {
  const logs = []; const cache = {}; const sandbox = {
    console, Date, JSON, Math, Number, String, Error, Array, Object,
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => token }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => (n === 'LOG' ? { appendRow: (r) => logs.push(r) } : rowsByTab[n] ? { getDataRange: () => ({ getValues: () => rowsByTab[n] }) } : null), insertSheet: () => ({ appendRow: (r) => logs.push(r) }) }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(fileURLToPath(new URL('../docs/apps-script/check-test.gs', import.meta.url)), 'utf8'), sandbox);
  Object.assign(sandbox.CONFIG, { SHEET_NAME: 'ตอบ', LOG_SHEET: 'LOG', COL: { timestamp: 'ts', name: 'ชื่อ', code: 'รหัส', workType: 'งาน', score: 'Score' }, WORKTYPE_LABELS: { electrical: 'งานไฟฟ้า', height: 'งานบนที่สูง' }, MAX_AGE_DAYS: 1, ...cfg });
  return { call: (q) => JSON.parse(sandbox.doGet({ parameter: q }).t), logs, sandbox };
}
const nowGs = Date.now(); const rowsGs = [['ts', 'ชื่อ', 'รหัส', 'งาน', 'Score'],
  [new Date(nowGs - 3600e3), 'สมชาย  ใจดี', '1234', 'งานไฟฟ้า', '9 / 10'], [new Date(nowGs - 3600e3), 'สมหญิง', '5555', 'งานไฟฟ้า', '7 / 10'],
  [new Date(nowGs - 5 * 86400e3), 'เก่า', '1111', 'งานไฟฟ้า', '10 / 10'], [new Date(nowGs - 3600e3), 'สมชาย ใจดี', '1234', 'งานบนที่สูง', 6]];
test('สคริปต์ตัวอย่างของ จป.: ผ่าน/ไม่ผ่าน/ไม่พบ/ผลสอบเก่า/ผิดประเภทงาน และตอบแค่ found/pass', () => {
  const g = loadGs({ 'ตอบ': rowsGs }); const q = (o) => g.call({ key: 'sec', wt: 'electrical', ...o });
  assert.deepEqual(q({ name: 'สมชาย ใจดี', code: '1234' }), { found: true, pass: true }); // ช่องว่างซ้ำ/พิมพ์ต่างกันเล็กน้อยยังตรง
  assert.deepEqual(q({ name: 'สมหญิง', code: '5555' }), { found: true, pass: false }); // 7/10 < 8
  assert.deepEqual(q({ name: 'ไม่มีคนนี้', code: '1' }), { found: false, pass: false });
  assert.deepEqual(q({ name: 'สมชาย ใจดี', code: '9999' }), { found: false, pass: false }); // รหัสไม่ตรง
  assert.deepEqual(q({ name: 'เก่า', code: '1111' }), { found: false, pass: false }); // เกินอายุสูงสุดของสคริปต์ (ผลสอบเก่า)
  assert.deepEqual(q({ name: 'เก่า', code: '1111', since: '2000-01-01' }), { found: false, pass: false }); // แอปขอให้ย้อนไกลกว่าที่สคริปต์อนุญาตไม่ได้
  assert.deepEqual(g.call({ key: 'sec', wt: 'height', name: 'สมชาย ใจดี', code: '1234' }), { found: true, pass: false }); // งานบนที่สูง 6 < 8
  assert.deepEqual(g.call({ key: 'sec', wt: 'chemical', name: 'สมชาย ใจดี', code: '1234' }), { found: false, pass: false }); // ประเภทงานที่ไม่มีในฟอร์ม
  assert.deepEqual(Object.keys(q({ name: 'สมชาย ใจดี', code: '1234' })).sort(), ['found', 'pass']);
  assert.ok(g.logs.length >= 5 && g.logs.every((r) => r.length === 3 && !JSON.stringify(r).includes('สมชาย')), 'log ไม่เก็บชื่อ/รหัส');
});
test('สคริปต์ตัวอย่างของ จป.: โทเค็นผิด/ไม่ตั้งโทเค็น ถูกปฏิเสธ, จำกัดจำนวนครั้งต่อนาที, ข้อผิดพลาดไม่รั่วรายละเอียด', () => {
  const g = loadGs({ 'ตอบ': rowsGs });
  assert.deepEqual(g.call({ key: 'wrong', wt: 'electrical', name: 'สมชาย ใจดี', code: '1234' }), { error: 'unauthorized' });
  assert.deepEqual(g.call({ wt: 'electrical', name: 'สมชาย ใจดี', code: '1234' }), { error: 'unauthorized' });
  assert.deepEqual(loadGs({ 'ตอบ': rowsGs }, { token: null }).call({ key: 'x', wt: 'electrical', name: 'a', code: 'b' }), { error: 'unauthorized' });
  const lim = loadGs({ 'ตอบ': rowsGs }, { cfg: { RATE_LIMIT_PER_MIN: 2 } }); const f = () => lim.call({ key: 'sec', wt: 'electrical', name: 'a', code: 'b' });
  f(); f(); assert.deepEqual(f(), { error: 'busy' });
  const bad = loadGs({ 'ตอบ': [['ผิดหัว'], ['x']] }); assert.deepEqual(bad.call({ key: 'sec', wt: 'electrical', name: 'a', code: 'b' }), { error: 'server' });
});
test('สคริปต์ตัวอย่างของ จป.: ไม่มีค่าจริง/ลิงก์ในไฟล์ (มีแต่ตัวแทน < >)', () => {
  const src = readFileSync(fileURLToPath(new URL('../docs/apps-script/check-test.gs', import.meta.url)), 'utf8');
  assert.ok(!/https?:\/\/|@[a-z0-9-]+\./i.test(src)); assert.ok(src.includes('<ชื่อแท็บคำตอบฟอร์ม>'));
});

// ---------- รอบเอกสาร: รายการตรวจตามประเภทงาน / PPE / ไฟล์ตั้งค่า ----------
const mkId = () => { let n = 0; return (x) => `${x}-t${++n}`; };
test('ค่าตั้งต้น: มี PPE กลางและรายการตรวจตัวอย่างครบทุกประเภทงาน แต่ไม่มีข้อความจริง/รหัสฟอร์ม', () => {
  const S = seed.settings;
  assert.ok(ppeListOf(S).length >= 5);
  for (const w of DEFAULT_WORK_TYPES) { const t = typeFormOf(S, w.id); assert.ok(t.inspect.length >= 1, w.id); assert.equal(t.formNo, ''); assert.ok(t.inspect.every((i) => i.text.includes('ตัวอย่าง'))); }
  assert.deepEqual(typeFormOf({}, 'general'), { formNo: '', rev: '', notes: '', title: '', inspect: [], ppe: [] }, 'ข้อมูลเก่าที่ไม่มีค่านี้ใช้ได้');
});
test('ยื่นต้องเลือก PPE อย่างน้อย 1 ถ้ามีรายการ PPE; ไม่มีรายการก็ไม่บังคับ', () => {
  const list = ppeListOf(seed.settings);
  const errs = validateSubmit(draftPermit(), ctx({ ppeList: list })); assert.ok(errs.some((e) => e.field === 'ppe' && e.step === 3));
  assert.deepEqual(validateSubmit(draftPermit({ ppe: [list[0].id] }), ctx({ ppeList: list })), []);
  assert.deepEqual(validateSubmit(draftPermit({ ppe: ['ไม่มีจริง'] }), ctx({ ppeList: list })).map((e) => e.field), ['ppe'], 'id ที่ไม่อยู่ในรายการไม่นับ');
  assert.deepEqual(validateSubmit(draftPermit(), ctx()), []);
  const R = readiness(draftPermit(), ctx({ ppeList: list })); assert.equal(R.find((r) => r.key === 'checklist').done, false);
});
test('จป. ต้องติ๊กข้อตรวจส่วนที่ 2 ตามประเภทงานครบจึงอนุมัติได้ (ฝ่ายช่างไม่ต้องติ๊ก)', () => {
  const insp = inspectItemsFor(seed.settings, 'electrical');
  let p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx());
  p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, ctx({ inspectItems: insp })); assert.equal(p.status, 'pending_so');
  if (insp.length) assert.throws(() => transition(p, 'safetyApprove', U['u-so'], {}, ctx({ inspectItems: insp })), /ส่วนที่ 2/);
  const q = transition(p, 'safetyApprove', U['u-so'], { verify: Object.fromEntries(insp.map((i) => [i.id, true])) }, ctx({ inspectItems: insp }));
  assert.equal(q.status, 'approved'); if (insp.length) assert.equal(q.ownerVerify[insp[0].id], true);
});
test('จป. ต้องติ๊กรายการส่วนที่ 2 (ใช้ inspectItems ตัวอย่าง) ครบ', () => {
  const insp = [{ id: 'x1', text: 'ข้อทดสอบ 1' }, { id: 'x2', text: 'ข้อทดสอบ 2' }];
  let p = transition(draftPermit(), 'submit', U['u-con'], {}, ctx()); p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, ctx({ inspectItems: insp }));
  assert.throws(() => transition(p, 'safetyApprove', U['u-so'], { verify: { x1: true } }, ctx({ inspectItems: insp })), /ข้อทดสอบ 2/);
  const q = transition(p, 'safetyApprove', U['u-so'], { verify: { x1: true, x2: true } }, ctx({ inspectItems: insp }));
  assert.equal(q.ownerVerify.x2, true); assert.equal(q.ownerVerify['p-bar1'] ?? true, true);
});
test('คัดลอกใบเก่า: เก็บ PPE ไว้ให้ ส่วนผลลงชื่อ/อนุมัติยังล้าง', () => {
  const c = clonePermitDraft(draftPermit({ ppe: ['ppe-1', 'ppe-2'] }), U['u-con'], (x) => x + '-n', NOW);
  assert.deepEqual(c.ppe, ['ppe-1', 'ppe-2']);
});
test('ไฟล์ตั้งค่า: ตรวจโครง รายงานข้อผิดพลาดเป็นภาษาไทย', () => {
  assert.deepEqual(validateConfig(exampleConfig(DEFAULT_WORK_TYPES), DEFAULT_WORK_TYPES), []);
  assert.ok(validateConfig(null, DEFAULT_WORK_TYPES)[0].includes('ไม่ใช่'));
  assert.ok(validateConfig({ app: 'อื่น', version: 1 }, DEFAULT_WORK_TYPES).some((m) => m.includes('ไม่ใช่ไฟล์ตั้งค่าของระบบนี้')));
  assert.ok(validateConfig({ app: 'safestart-config', version: 9 }, DEFAULT_WORK_TYPES).some((m) => m.includes('เวอร์ชัน')));
  assert.ok(validateConfig({ app: 'safestart-config', version: 1, typeForms: { xx: {} } }, DEFAULT_WORK_TYPES).some((m) => m.includes('ไม่รู้จักประเภทงาน')));
  assert.ok(validateConfig({ app: 'safestart-config', version: 1, typeForms: { general: { inspect: 'x' } } }, DEFAULT_WORK_TYPES).some((m) => m.includes('รายการข้อความ')));
  assert.ok(validateConfig({ app: 'safestart-config', version: 1, confined: { maxReadings: 0 } }, DEFAULT_WORK_TYPES).some((m) => m.includes('maxReadings')));
  assert.throws(() => applyConfig(seed.settings, { app: 'x' }, DEFAULT_WORK_TYPES, mkId()), /ไม่ใช่ไฟล์ตั้งค่า/);
});
test('นำเข้าไฟล์ตั้งค่า: แทนที่เฉพาะส่วนที่ระบุ รักษา id เดิมเมื่อข้อความเหมือนเดิม ไม่แก้ settings เดิม', () => {
  const before = JSON.stringify(seed.settings);
  const cfg = { app: 'safestart-config', version: 1, ppeList: ['ชุด ก', 'ชุด ข'], typeForms: { electrical: { formNo: 'X-1', rev: '2', inspect: ['ข้อ ก', ' ข้อ ข ', ''], ppe: ['ชุด ข', 'ไม่มีในรายการ'] } } };
  const r1 = applyConfig(seed.settings, cfg, DEFAULT_WORK_TYPES, mkId());
  assert.equal(JSON.stringify(seed.settings), before, 'ไม่แก้ของเดิม');
  assert.deepEqual(ppeListOf(r1.settings).map((i) => i.text), ['ชุด ก', 'ชุด ข']);
  const t = typeFormOf(r1.settings, 'electrical');
  assert.deepEqual(t.inspect.map((i) => i.text), ['ข้อ ก', 'ข้อ ข']); assert.equal(t.formNo, 'X-1'); assert.equal(t.rev, '2');
  assert.deepEqual(t.ppe, [ppeListOf(r1.settings)[1].id], 'PPE ที่ไม่อยู่ในรายการกลางถูกตัดทิ้ง');
  assert.equal(typeFormOf(r1.settings, 'general').inspect.length, typeFormOf(seed.settings, 'general').inspect.length, 'ประเภทที่ไม่อยู่ในไฟล์คงเดิม');
  assert.deepEqual(r1.summary, { ppe: 2, types: 1, inspect: 2, confined: false, templates: 0, jsa: false });
  // นำเข้าซ้ำ: id เดิมต้องคงอยู่ (ผลตรวจในใบเก่ายังอ้างถึงได้)
  const r2 = applyConfig(r1.settings, { ...cfg, typeForms: { electrical: { inspect: ['ข้อ ข', 'ข้อ ค'] } } }, DEFAULT_WORK_TYPES, mkId());
  const t2 = typeFormOf(r2.settings, 'electrical');
  assert.equal(t2.inspect[0].id, t.inspect[1].id); assert.notEqual(t2.inspect[1].id, t.inspect[0].id); assert.equal(t2.formNo, 'X-1', 'ช่องที่ไม่ระบุคงเดิม');
  assert.equal(ppeListOf(r2.settings)[0].id, ppeListOf(r1.settings)[0].id);
});
test('ไฟล์ตั้งค่าตัวอย่างใน repo ไม่มีข้อความจริง และตั้งค่างานอับอากาศแบบไม่มีตัวเลขมาตรฐาน', () => {
  const ex = exampleConfig(DEFAULT_WORK_TYPES);
  const raw = JSON.stringify(ex);
  assert.ok(!/\bFM-[A-Z]{2}-\d{3}|ใบอนุญาต/.test(raw));
  assert.ok(ex.confined.standards.every((s) => s.standard.startsWith('(')), 'ค่ามาตรฐานเป็นตัวแทน ไม่ใช่ตัวเลขจริง');
});

// ---------- งานอับอากาศ ----------
const confP = (over = {}) => draftPermit({ workTypeId: 'confined', workers: [{ id: 'w1', name: 'ช่าง 1', ack: ackOf('confined', 'ช่าง 1') }, { id: 'w2', name: 'ช่าง 2', ack: ackOf('confined', 'ช่าง 2') }], confined: { supervisor: 'หน.', grantor: 'ผอ.', assistants: ['ผช.', '', ''], readings: [] }, ...over });
const confCtx = (extra = {}) => ctx({ settings: seed.settings, ...extra });
test('อับอากาศ: ต้องมีผู้ควบคุมงาน ผู้ช่วย ≥1 และผู้อนุญาต ก่อนยื่น; ผู้ปฏิบัติงานไม่เกิน 6 คน', () => {
  assert.deepEqual(validateSubmit(confP(), confCtx()), []);
  const f = (c, extra) => validateSubmit(confP({ confined: c, ...extra }), confCtx()).map((e) => e.field);
  assert.ok(f({ supervisor: '', grantor: 'ก', assistants: ['ก'] }).includes('confined.supervisor'));
  assert.ok(f({ supervisor: 'ก', grantor: 'ก', assistants: ['', '', ''] }).includes('confined.assistants'));
  assert.ok(f({ supervisor: 'ก', grantor: '', assistants: ['ก'] }).includes('confined.grantor'));
  const seven = Array.from({ length: 7 }, (_, i) => ({ id: 'w' + i, name: 'ช่าง ' + i, ack: ackOf('confined', 'ช่าง ' + i) }));
  assert.ok(f({ supervisor: 'ก', grantor: 'ก', assistants: ['ก'] }, { workers: seven }).includes('workers'));
  assert.deepEqual(validateConfinedForm(draftPermit()), [], 'ประเภทอื่นไม่ถูกตรวจ');
});
test('อับอากาศ: จป. ต้องติ๊กใบรับรองรายคน + รายการความพร้อมครบ จึงอนุมัติได้', () => {
  const items = confinedInspectItems(confP(), seed.settings);
  assert.equal(items.filter((i) => i.id.startsWith('cert:')).length, 2); assert.ok(items.length > 2);
  assert.deepEqual(confinedInspectItems(draftPermit(), seed.settings), []);
  const p = transition(confP(), 'submit', U['u-con'], {}, confCtx());
  const po = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, confCtx({ inspectItems: items }));
  assert.throws(() => transition(po, 'safetyApprove', U['u-so'], { verify: {} }, confCtx({ inspectItems: items })), /ส่วนที่ 2/);
  const all = Object.fromEntries(items.map((i) => [i.id, true]));
  assert.equal(transition(po, 'safetyApprove', U['u-so'], { verify: all }, confCtx({ inspectItems: items })).status, 'approved');
  assert.ok(groupItems(items).length >= 2);
});
test('อับอากาศ: บันทึกค่าก๊าซ — สิทธิ์ ตรวจตัวเลข จำกัดจำนวน และห้ามปิดงานถ้ายังไม่มีบันทึก', () => {
  let p = transition(confP(), 'submit', U['u-con'], {}, confCtx());
  assert.equal(can('recordGas', p, U['u-con'], NOW).ok, false, 'ใบยังไม่อนุมัติ');
  const items = confinedInspectItems(p, seed.settings); const all = { ...verifyAll, ...Object.fromEntries(items.map((i) => [i.id, true])) };
  p = transition(p, 'ownerApprove', U['u-owner1'], { verify: verifyAll }, confCtx({ inspectItems: items }));
  p = transition(p, 'safetyApprove', U['u-so'], { verify: all }, confCtx({ inspectItems: items }));
  p = { ...p, start: '2027-01-18T08:00', end: '2027-01-18T17:00' };
  const G = (u) => can('recordGas', p, U[u], NOW).ok;
  assert.equal(G('u-con'), true); assert.equal(G('u-owner1'), true); assert.equal(G('u-owner2'), false); assert.equal(G('u-so'), true); assert.equal(G('u-exec'), false); assert.equal(G('u-worker'), false);
  assert.throws(() => transition(p, 'recordGas', U['u-con'], { reading: {} }, confCtx({ now: NOW })), /อย่างน้อย 1 ช่อง/);
  assert.throws(() => transition(p, 'recordGas', U['u-con'], { reading: { o2: 'abc' } }, confCtx({ now: NOW })), /ตัวเลข/);
  assert.throws(() => transition(p, 'recordGas', U['u-con'], { reading: { co: '-1' } }, confCtx({ now: NOW })), /ตัวเลข/);
  const close = { toolsOut: 10, checks: closeAll, photoIds: ['f1'] };
  assert.throws(() => transition(p, 'requestClose', U['u-con'], { close }, confCtx({ now: NOW })), /ค่าก๊าซ/);
  p = transition(p, 'recordGas', U['u-con'], { reading: { o2: '20,5', co: '0', h2s: '', lel: '1.2' } }, confCtx({ now: NOW }));
  assert.equal(p.confined.readings.length, 1); assert.equal(p.confined.readings[0].o2, '20.5'); assert.equal(p.confined.readings[0].h2s, ''); assert.equal(p.confined.readings[0].by, U['u-con'].name);
  assert.equal(p.timeline.at(-1).action, 'recordGas');
  p = transition(p, 'requestClose', U['u-con'], { close }, confCtx({ now: NOW })); assert.equal(p.status, 'closing');
  // เกินจำนวนครั้งสูงสุด
  const full = { ...p, status: 'approved', confined: { ...p.confined, readings: Array.from({ length: 15 }, (_, i) => ({ id: 'g' + i, o2: '1' })) } };
  assert.throws(() => transition(full, 'recordGas', U['u-con'], { reading: { o2: '1' } }, confCtx({ now: NOW })), /ครบ 15 ครั้ง/);
});
test('อับอากาศ: เทียบค่ากับเกณฑ์เฉพาะที่ จป. ตั้งค่า min/max ไว้ ค่าตั้งต้นไม่มีตัวเลขมาตรฐาน', () => {
  assert.ok(seed.settings.confined.standards.every((s) => s.standard === '' && s.min === undefined && s.max === undefined));
  assert.deepEqual(outOfStandard({ o2: '5', co: '9' }, seed.settings), [], 'ไม่ตั้งเกณฑ์ = ไม่ตัดสิน');
  const st = { confined: { standards: [{ key: 'o2', min: 10, max: 20 }, { key: 'co', max: 5 }] } };
  assert.deepEqual(outOfStandard({ o2: '9', co: '6', h2s: '99' }, st), ['o2', 'co']);
  assert.deepEqual(outOfStandard({ o2: '15', co: '5' }, st), []);
});
test('อับอากาศ: คัดลอกใบเก่าเก็บชื่อผู้ควบคุมงานแต่ล้างค่าก๊าซ; นำเข้าไฟล์ตั้งค่าอับอากาศ', () => {
  const src = confP({ confined: { supervisor: 'หน.', grantor: 'ผอ.', assistants: ['ผช.'], readings: [{ id: 'g1', o2: '1' }] } });
  const c = clonePermitDraft(src, U['u-con'], (x) => x + '-n', NOW);
  assert.equal(c.confined.supervisor, 'หน.'); assert.deepEqual(c.confined.assistants, ['ผช.', '', '']); assert.deepEqual(c.confined.readings, []);
  assert.equal(clonePermitDraft(draftPermit(), U['u-con'], (x) => x + '-n', NOW).confined, undefined);
  const r = applyConfig(seed.settings, { app: 'safestart-config', version: 1, confined: { maxReadings: 8, standards: [{ key: 'o2', label: 'O2', standard: 'ตัวอย่าง', min: 1, max: '2' }], checks: { ppe: ['ก', 'ข'] } } }, DEFAULT_WORK_TYPES, mkId());
  assert.equal(r.settings.confined.maxReadings, 8); assert.equal(r.settings.confined.standards[0].max, 2); assert.equal(r.settings.confined.checks.ppe.length, 2);
  assert.equal(r.settings.confined.checks.rescue.length, 1, 'กลุ่มที่ไม่ระบุคงเดิม'); assert.equal(r.settings.confined.intervalMin, 30);
  assert.ok(validateConfig({ app: 'safestart-config', version: 1, confined: { standards: [{ key: 'o2', min: 'x' }] } }, DEFAULT_WORK_TYPES).some((m) => m.includes('min')));
});

// ---------- ส่งออก Excel / Word ----------
const expCtx = (p) => ({ area: DEFAULT_AREAS.find((a) => a.id === p.areaId), wt: DEFAULT_WORK_TYPES.find((w) => w.id === p.workTypeId), statusLabel: 'ทดสอบ', settings: seed.settings, preItems: DEFAULT_CHECKLISTS.pre, actionLabel: (a) => ACTION_LABEL[a] });
test('โมเดลเอกสารใบอนุญาต: ครบหัวข้อตามโครงฟอร์ม และใส่ข้อมูลตรงกับใบ', () => {
  const p = confP({ ppe: ['ppe-1'], approvals: { owner: { by: 'วิภา', at: '2027-01-18T09:00' } }, ownJsa: { analyst: 'ผู้วิเคราะห์', rows: [{ id: 'r', step: 'ขั้น <1>', hazard: 'ก & ข', cause: 'ค', control: 'ง' }] }, timeline: [{ ts: '2027-01-18T09:00', actor: 'ก', action: 'submit', note: 'ทดสอบ' }] });
  const doc = permitDoc(p, expCtx(p)); const ids = doc.sections.map((x) => x.id);
  for (const k of ['general', 'workers', 'inspect', 'ppe', 'jsa', 'confined', 'gas', 'food', 'sign', 'history']) assert.ok(ids.includes(k), k);
  assert.equal(doc.sections.find((x) => x.id === 'general').kv[0][1], p.no);
  assert.deepEqual(doc.sections.find((x) => x.id === 'jsa').table.rows[0], ['1', 'ขั้น <1>', 'ก & ข', 'ค', 'ง']);
  assert.equal(doc.sections.find((x) => x.id === 'ppe').table.rows[0][1], 'ใช้');
  const plain = permitDoc(draftPermit(), expCtx(draftPermit())).sections.map((x) => x.id); assert.ok(!plain.includes('confined') && !plain.includes('gas'), 'ประเภทอื่นไม่มีส่วนอับอากาศ');
  assert.ok(!/\bFM-[A-Z]{2}-\d{3}/.test(JSON.stringify(doc)), 'ไม่มีรหัสแบบฟอร์มจริงในโค้ด');
});
test('Excel: แผ่นงานชื่อถูกต้อง ไม่ซ้ำ และอ่านกลับได้จริงด้วยไลบรารี xlsx', () => {
  assert.equal(sheetName('a/b?c*[d]:e'), 'a b c  d  e', 'ตัวอักษรที่ Excel ไม่รับถูกแทนด้วยช่องว่าง');
  const used = new Set(); const n1 = sheetName('JSA', used), n2 = sheetName('JSA', used); assert.notEqual(n1, n2); assert.ok(sheetName('ก'.repeat(60)).length <= 31);
  const p = confP(); const sheets = docToSheets(permitDoc(p, expCtx(p)));
  const wb = XLSX.utils.book_new(); for (const sh of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh.aoa), sh.name);
  const back = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  assert.equal(back.SheetNames.length, sheets.length); assert.ok(back.SheetNames.every((x) => x.length <= 31));
  const gen = XLSX.utils.sheet_to_json(back.Sheets[back.SheetNames[0]], { header: 1 }); assert.equal(gen[0][0], 'เลขที่ใบอนุญาต'); assert.equal(gen[0][1], p.no);
});
test('Excel ตารางรวม: 1 แถวต่อใบ คอลัมน์ตรงหัวตาราง วัดนาทีจากยื่นถึงอนุมัติครบ', () => {
  const p = confP({ submittedAt: '2027-01-18T08:00', approvals: { owner: { by: 'ก', at: '2027-01-18T09:00' }, safety: { by: 'ข', at: '2027-01-18T10:30' } }, timeline: [{ action: 'ownerReturn' }, { action: 'submit' }] });
  const maps = { area: Object.fromEntries(DEFAULT_AREAS.map((a) => [a.id, a])), wt: Object.fromEntries(DEFAULT_WORK_TYPES.map((w) => [w.id, w])) };
  const rows = permitListRows([p, draftPermit()], maps, () => 'x', INDUCTION_DEFAULTS);
  assert.equal(rows.length, 2); assert.ok(rows.every((r) => r.length === PERMIT_LIST_HEAD.length));
  const idx = (h) => PERMIT_LIST_HEAD.indexOf(h);
  assert.equal(rows[0][idx('นาทีจากยื่นถึงอนุมัติครบ')], '150'); assert.equal(rows[0][idx('ตีกลับ (ครั้ง)')], '1'); assert.equal(rows[0][idx('จำนวนคนงาน')], '2'); assert.equal(rows[0][idx('ลงชื่อครบ (คน)')], '2');
  assert.equal(rows[1][idx('นาทีจากยื่นถึงอนุมัติครบ')], '');
});
test('Word: ไฟล์ .docx เป็น zip ที่ถูกต้อง (CRC ตรง) มีภาษาไทยครบ และ escape อักขระพิเศษ', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const p = confP({ ownJsa: { rows: [{ id: 'r', step: '<b>ขั้น</b> & "ก"', hazard: 'ข', cause: '', control: 'ค' }] } });
  const bytes = buildDocx(permitDoc(p, expCtx(p)), new Date(2027, 0, 18, 9, 0, 0));
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50, 'หัวไฟล์ zip');
  const eocd = bytes.length - 22; assert.equal(dv.getUint32(eocd, true), 0x06054b50); const n = dv.getUint16(eocd + 10, true); assert.equal(n, 5);
  let off = dv.getUint32(eocd + 16, true); const names = {};
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint16(off + 28, true), crc = dv.getUint32(off + 16, true), size = dv.getUint32(off + 24, true), lo = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(off + 46, off + 46 + nl)); const ln = dv.getUint16(lo + 26, true); const data = bytes.subarray(lo + 30 + ln, lo + 30 + ln + size);
    assert.equal(crc32(data), crc, 'CRC ตรง ' + name); names[name] = new TextDecoder().decode(data); off += 46 + nl;
  }
  assert.deepEqual(Object.keys(names).sort(), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml'].sort());
  const x = names['word/document.xml']; assert.ok(x.includes('ใบอนุญาตทำงาน ' + p.no)); assert.ok(x.includes('&lt;b&gt;ขั้น&lt;/b&gt; &amp; &quot;ก&quot;'), 'escape'); assert.ok(!x.includes('<b>ขั้น</b>'));
  assert.ok(x.includes('<w:tblHeader/>')); assert.ok(x.includes('ลงนาม'));
  assert.ok(x.startsWith('<?xml') && x.endsWith('</w:document>'));
});

test('ไฟล์ตั้งค่า: ชื่อหน่วยงานบนหัวใบพิมพ์และชื่อใบแต่ละประเภทนำเข้าได้ และไม่ใส่ค่าจริงในตัวอย่าง', async () => {
  const { applyConfig, printOrgOf, typeFormOf: tfo, validateConfig: vc, exampleConfig: ex } = await import('../app/js/logic/config.js');
  const WT = [{ id: 'general' }];
  const { settings } = applyConfig({}, { app: 'safestart-config', version: 1, printOrg: ' ชื่อทดสอบ ', typeForms: { general: { title: 'หัวกระดาษทดสอบ' } } }, WT);
  assert.equal(printOrgOf(settings), 'ชื่อทดสอบ');
  assert.equal(tfo(settings, 'general').title, 'หัวกระดาษทดสอบ');
  assert.equal(printOrgOf({}), '');
  assert.ok(vc({ app: 'safestart-config', version: 1, printOrg: 5 }, WT).length > 0);
  assert.ok(vc(ex(WT), WT).length === 0);
});

// ── เติมข้อมูลลงไฟล์ฟอร์มต้นฉบับ (.xlsx) — ใช้ไฟล์สมมติที่สร้างเองในเทสต์ ไม่มีไฟล์/ข้อความจริงของบริษัท ──
const miniXlsx = async () => {
  const { zipStore } = await import('../app/js/logic/docx.js');
  const sst = '<?xml version="1.0"?><sst><si><t>ชื่อ.........</t></si><si><t>วันที่......../......../........</t></si><si><t>□ รายการ A</t></si><si><t>□</t></si></sst>';
  const sheet = '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" s="3" t="s"><v>0</v></c><c r="B1" s="4"/></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="A3" t="s"><v>2</v></c><c r="A4" s="9" t="s"><v>3</v></c></row></sheetData></worksheet>';
  return zipStore([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'xl/worksheets/sheet1.xml', data: sheet }, { name: 'xl/sharedStrings.xml', data: sst }, { name: 'xl/media/logo.png', data: new Uint8Array([1, 2, 3]) }]);
};
test('xlsxFill: เติมค่าแทนจุดไข่ปลา ติ๊ก □ เติมวันที่หลายช่อง คงสไตล์และไฟล์อื่นในแพ็กเกจ', async () => {
  const { fillXlsx, readZip, cellText, parseSharedStrings } = await import('../app/js/logic/xlsxFill.js');
  const { bytes, missing } = await fillXlsx(await miniXlsx(), [
    { ref: 'A1', mode: 'fill', value: 'สมชาย <&>' }, { ref: 'A2', mode: 'fill', value: ['19', '12', '2569'] }, { ref: 'A3', mode: 'tick' }, { ref: 'A4', mode: 'tick' }, { ref: 'B1', mode: 'fill', value: '' }, { ref: 'Z9', mode: 'set', value: 'x' }]);
  assert.deepEqual(missing, ['Z9']);
  const files = await readZip(bytes); const dec = new TextDecoder();
  const sheet = dec.decode(files.find((f) => f.name === 'xl/worksheets/sheet1.xml').data); const sst = parseSharedStrings(dec.decode(files.find((f) => f.name === 'xl/sharedStrings.xml').data));
  assert.equal(cellText(sheet, sst, 'A1'), 'ชื่อ สมชาย <&> ');
  assert.equal(cellText(sheet, sst, 'A2'), 'วันที่ 19 / 12 / 2569 ');
  assert.equal(cellText(sheet, sst, 'A3'), '☑ รายการ A'); assert.equal(cellText(sheet, sst, 'A4'), '☑');
  assert.ok(sheet.includes('<c r="A1" s="3" t="inlineStr">'), 'คงสไตล์เซลล์'); assert.ok(sheet.includes('<c r="B1" s="4"/>'), 'ค่าว่างไม่แตะ');
  assert.deepEqual([...files.find((f) => f.name === 'xl/media/logo.png').data], [1, 2, 3]);
  assert.throws(() => { throw new Error('x'); });
  await assert.rejects(() => readZip(new Uint8Array(40)), /zip/);
});
test('templateFill: สร้างคำสั่งตามแผนที่ฟิลด์ ติ๊กเฉพาะข้อที่ตรวจแล้ว/PPE ที่เลือก และตรวจ map', async () => {
  const { buildOps, validateMap, shortDate } = await import('../app/js/logic/templateFill.js');
  const map = { company: 'B7', workers: ['I7', 'I8'], inspect: ['K14', 'K15'], ppe: { 'หมวก / นิรภัย': 'B22', 'อื่น': 'B23' }, sign: { requesterDate: 'B33' } };
  assert.deepEqual(validateMap(map), []); assert.ok(validateMap({ company: 'xx' }).length > 0); assert.ok(validateMap({ ppe: { a: 'b' } }).length > 0);
  const ops = buildOps(map, { company: 'บริษัททดสอบ', workers: ['ก'], inspectYes: [true, false], ppeTexts: ['หมวก/นิรภัย'], requesterAt: '2026-12-16T10:00' });
  assert.deepEqual(ops.map((o) => o.ref + ':' + o.mode), ['B7:fill', 'I7:fill', 'K14:tick', 'B22:tick', 'B33:fill']);
  assert.deepEqual(ops[4].value, ['16', '12', '2569']); assert.equal(shortDate('2026-12-19T08:00'), '19/12/2569');
});
test('ไฟล์ตั้งค่า: templates ต้องเป็น base64 และ map ถูกต้อง · นำเข้าแล้วได้รายการไฟล์ให้บันทึก', async () => {
  const { validateConfig, applyConfig } = await import('../app/js/logic/config.js');
  const WT = [{ id: 'general' }]; const b64 = 'QUJD'.repeat(40);
  const ok = { app: 'safestart-config', version: 1, templates: { general: { xlsx: b64, map: { company: 'B7' } } } };
  assert.deepEqual(validateConfig(ok, WT), []);
  assert.ok(validateConfig({ ...ok, templates: { general: { xlsx: 'x', map: {} } } }, WT).length > 0);
  assert.ok(validateConfig({ ...ok, templates: { general: { xlsx: b64, map: { company: 'zz' } } } }, WT).length > 0);
  const r = applyConfig({}, ok, WT); assert.equal(r.settings.templates.general.fileId, 'tpl-general'); assert.equal(r.files.length, 1); assert.equal(r.summary.templates, 1);
});

test('PDF ประทับ: validatePdfMap + buildPdfOps (ข้อความ/ช่องติ๊ก/วันที่ 3 ช่อง/ค่าว่างไม่วาง)', async () => {
  const { validatePdfMap, buildPdfOps, splitRuns } = await import('../app/js/logic/pdfFill.js');
  const m = { size: 10, company: { x: 50, y: 100, w: 200 }, workers: [{ x: 1, y: 2 }, { x: 1, y: 3 }], inspect: [{ x: 5, y: 6 }, { x: 5, y: 7 }], ppe: { 'หมวก นิรภัย': { x: 9, y: 9 } },
    sign: { requesterName: { x: 1, y: 1 }, requesterDate: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }], closeCheck: [{ x: 1, y: 1 }, { x: 2, y: 1 }] } };
  assert.deepEqual(validatePdfMap(m), []);
  assert.ok(validatePdfMap({ company: { x: 'a', y: 1 } }).length > 0);
  assert.ok(validatePdfMap({ sign: { requesterDate: [{ x: 1, y: 1 }] } }).length > 0);
  const ops = buildPdfOps(m, { company: 'ก', workers: ['ข'], inspectYes: [true, false], ppeTexts: ['หมวกนิรภัย'], requester: 'ค', requesterAt: '2026-12-18T09:00', closedAt: '2026-12-19T16:45' });
  assert.equal(ops.filter((o) => o.kind === 'tick').length, 2); // inspect[0] + PPE
  assert.deepEqual(ops.filter((o) => o.kind === 'text' && o.y === 1).map((o) => o.text), ['ค', '18', '12', '2569', '19/12/2569', '16:45']);
  assert.equal(ops.find((o) => o.text === 'ก').size, 10);
  assert.deepEqual(splitRuns('ก12/ข').map((r) => r.thai), [true, false, true]);
});

test('ไฟล์ตั้งค่า: templates.pdf ต้องมี pdfMap ที่ถูกต้อง · นำเข้าแล้วได้ไฟล์ PDF แยก', async () => {
  const { validateConfig, applyConfig } = await import('../app/js/logic/config.js'); const WT = [{ id: 'general' }];
  const b64 = Buffer.from('x'.repeat(200)).toString('base64');
  const base = { app: 'safestart-config', version: 1 };
  const t = (extra) => ({ ...base, templates: { general: { xlsx: b64, map: { company: 'B7' }, ...extra } } });
  assert.deepEqual(validateConfig(t({ pdf: b64, pdfMap: { company: { x: 1, y: 2 } } }), WT), []);
  assert.ok(validateConfig(t({ pdf: b64 }), WT).length > 0); // ไม่มี pdfMap
  assert.ok(validateConfig(t({ pdf: 'x', pdfMap: {} }), WT).length > 0);
  const r = applyConfig({}, t({ pdf: b64, pdfMap: { company: { x: 1, y: 2 } } }), WT);
  assert.equal(r.settings.templates.general.pdfFileId, 'tplpdf-general'); assert.deepEqual(r.files.map((f) => f.kind), ['xlsx', 'pdf']);
});

test('ฟอร์มที่มี "ตำแหน่ง…วันที่" ในเซลล์เดียว: Excel ใส่ [ตำแหน่ง,วว,ดด,ปปปป] · PDF ใช้ 4 พิกัด', async () => {
  const { buildOps, validateMap } = await import('../app/js/logic/templateFill.js');
  const { buildPdfOps, validatePdfMap } = await import('../app/js/logic/pdfFill.js');
  const map = { sign: { requesterDate: 'B33', safetyDate: 'B38' }, withPos: { requesterDate: true } };
  assert.deepEqual(validateMap(map), []); assert.ok(validateMap({ withPos: { a: 1 } }).length > 0);
  const d = { requesterAt: '2026-12-18T09:00', requesterPos: 'ผู้รับเหมา', safetyAt: '2026-12-18T11:00' };
  const ops = buildOps(map, d);
  assert.deepEqual(ops.find((o) => o.ref === 'B33').value, ['ผู้รับเหมา', '18', '12', '2569']);
  assert.deepEqual(ops.find((o) => o.ref === 'B38').value, ['18', '12', '2569']);
  const pt = (x) => ({ x, y: 1 }); const pm = { sign: { requesterDate: [pt(1), pt(2), pt(3), pt(4)], safetyDate: [pt(5), pt(6), pt(7)] } };
  assert.deepEqual(validatePdfMap(pm), []);
  assert.deepEqual(buildPdfOps(pm, d).map((o) => o.text), ['ผู้รับเหมา', '18', '12', '2569', '18', '12', '2569']);
});

test('ตำแหน่งแบบแยกบรรทัด (requesterPos/ownerPos/safetyPos): ทั้ง Excel และ PDF', async () => {
  const { buildOps } = await import('../app/js/logic/templateFill.js');
  const { buildPdfOps, validatePdfMap } = await import('../app/js/logic/pdfFill.js');
  const d = { requesterPos: 'ผู้รับเหมา', safetyPos: 'Safety' };
  const ops = buildOps({ sign: { requesterPos: 'B34', safetyPos: 'B39' } }, d);
  assert.deepEqual(ops.map((o) => [o.ref, o.value]), [['B34', 'ผู้รับเหมา'], ['B39', 'Safety']]);
  const pm = { sign: { requesterPos: { x: 1, y: 2 }, safetyPos: { x: 3, y: 4 } } };
  assert.deepEqual(validatePdfMap(pm), []);
  assert.deepEqual(buildPdfOps(pm, d).map((o) => o.text), ['ผู้รับเหมา', 'Safety']);
});

test('งานอับอากาศ: เติมคน/ใบรับรอง/ตารางใช่-ไม่ใช่/ลงนาม ทั้ง Excel และ PDF', async () => {
  const { buildOps, validateMap } = await import('../app/js/logic/templateFill.js');
  const { buildPdfOps, validatePdfMap } = await import('../app/js/logic/pdfFill.js');
  const cell = (a, b) => ({ yes: a, no: b });
  const map = { confined: { grantor: 'I12', supervisor: 'I13', assistants: ['I15'], certPass: ['G21', 'M21'], certFail: ['H21', 'N21'],
    checks: { ppe: [cell('C29', 'D29'), cell('C30', 'D30')], rescue: [], safety: [] }, sign: { owner: 'K58', supervisor: 'K60', safety: 'K62' } } };
  assert.deepEqual(validateMap(map), []);
  assert.ok(validateMap({ confined: { grantor: 'ไม่ใช่เซลล์' } }).length);
  const c = { grantor: 'ก', supervisor: 'ข', assistants: ['ค'], certs: [true, false], decided: true, checks: { ppe: [true, false] }, signOwner: 'ฝ่ายช่าง', signSafety: 'จป' };
  const ops = buildOps(map, { confined: c });
  const get = (ref) => ops.find((o) => o.ref === ref);
  assert.equal(get('I12').value, 'ก'); assert.equal(get('G21').value, '✓'); assert.equal(get('N21').value, '✓'); assert.equal(get('H21'), undefined);
  assert.equal(get('C29').value, '✓'); assert.equal(get('D30').value, '✓'); assert.equal(get('D29'), undefined);
  assert.match(get('K58').value, /ฝ่ายช่าง/); assert.match(get('K60').value, /ข/);
  // ยังไม่พิจารณา: ไม่ติ๊กช่อง "ไม่"
  assert.equal(buildOps(map, { confined: { ...c, decided: false } }).find((o) => o.ref === 'D30'), undefined);
  // PDF: ก๊าซ ครั้งแรก = คอลัมน์ก่อนทำงาน
  const pt = (x, y) => ({ x, y });
  const pm = { confined: { grantor: pt(1, 2), checks: { ppe: [{ yes: pt(3, 4), no: pt(5, 4) }] }, gas: { cols: [10, 40], rows: { o2: 100, co: 110 }, timeY: 90 } } };
  assert.deepEqual(validatePdfMap(pm), []);
  assert.ok(validatePdfMap({ confined: { gas: { cols: 'x' } } }).length);
  const pops = buildPdfOps(pm, { confined: { grantor: 'ก', checks: { ppe: [false] }, decided: true, readings: [{ time: '2026-12-18T09:00', o2: '20.9' }, { time: '2026-12-18T09:30', o2: '20.8', co: '1' }] } });
  assert.ok(pops.some((o) => o.kind === 'tick' && o.x === 5));
  assert.deepEqual(pops.filter((o) => o.kind === 'text' && o.y === 100).map((o) => o.text), ['20.9', '20.8']);
  assert.ok(pops.some((o) => o.text === '9:30' && o.y === 90));
});

test('ฟอร์ม JSA ของบริษัท: ตรวจ map, เติมหัวฟอร์ม+แถว, ตัดที่จำนวนแถวของฟอร์ม, ตัดบรรทัด', async () => {
  const { validateJsaMap, validateJsaPdfMap, buildJsaOps, buildJsaPdfOps } = await import('../app/js/logic/jsaFill.js');
  const { wrapText } = await import('../app/js/logic/pdfFill.js');
  const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ step: f('B', i), hazard: f('E', i), cause: f('H', i), control: f('K', i) }));
  const map = { desc: 'B5', analyst: 'B7', date: 'K7', rows: mk(2, (c, i) => `${c}${10 + i}`) };
  assert.deepEqual(validateJsaMap(map), []); assert.ok(validateJsaMap({ rows: [] }).length); assert.ok(validateJsaMap({ desc: 'x', rows: map.rows }).length);
  const d = { desc: 'งานทดสอบ', analyst: 'ก', date: '2026-12-18T09:00', rows: [{ step: 's1', hazard: 'h1', cause: '', control: 'c1' }, { step: 's2', hazard: 'h2', control: 'c2' }, { step: 's3', hazard: 'h3', control: 'c3' }] };
  const r = buildJsaOps(map, d); assert.equal(r.extra, 1);
  assert.equal(r.ops.find((o) => o.ref === 'B5').mode, 'fill'); assert.match(r.ops.find((o) => o.ref === 'K7').value, /2569/);
  assert.equal(r.ops.find((o) => o.ref === 'B10').mode, 'set'); assert.equal(r.ops.find((o) => o.ref === 'H10'), undefined); assert.equal(r.ops.find((o) => o.ref === 'B12'), undefined);
  const pm = { desc: { x: 1, y: 2 }, rows: mk(2, (c, i) => ({ x: 5, y: 10 + i, w: 40 })) }; assert.deepEqual(validateJsaPdfMap(pm), []); assert.ok(validateJsaPdfMap({ rows: [{ step: { x: 1 } }] }).length);
  const p = buildJsaPdfOps(pm, d); assert.equal(p.extra, 1); assert.ok(p.ops.filter((o) => o.maxLines === 2).length >= 6);
  const m = (s) => [...s].length * 3; const w = wrapText('abcdefghijklmnopqrstuvwxyz', m, 30, 2);
  assert.equal(w.length, 2); assert.ok(w[1].endsWith('…')); assert.deepEqual(wrapText('abc', m, 30, 2), ['abc']);
});
