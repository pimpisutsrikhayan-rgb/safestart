// ข้อมูลตั้งต้น/ข้อมูลสมมติ — ห้ามใส่ข้อมูลจริง ชื่อบริษัทจริง หรือรหัสผ่านในไฟล์นี้
import { DEFAULT_MATRIX } from '../logic/risk.js';
import { buildImportPlan, plansToDocs } from '../logic/jsaImport.js';
import { approveJsa, jsaToRows } from '../logic/jsa.js';
import { INDUCTION_DEFAULTS } from '../logic/permit.js';
import { toDateStr, toLocalStr, addDays } from '../logic/dates.js';
import { sampleRows } from './sampleJsa.js';

// ประเภทงาน 6 ประเภทตามประกาศขั้นตอนเข้าปฏิบัติงานของผู้รับเหมาที่ผู้ใช้ให้มา (ชื่อ/เกณฑ์ละเอียดให้ จป. ยืนยัน)
export const DEFAULT_WORK_TYPES = [
  { id: 'general', name: 'งานทั่วไป', icon: 'wrench' },
  { id: 'confined', name: 'งานอับอากาศ', icon: 'gauge' },
  { id: 'hot_work', name: 'งานความร้อน/ก่อประกายไฟ', icon: 'flame' },
  { id: 'electrical', name: 'งานไฟฟ้า', icon: 'bolt' },
  { id: 'chemical', name: 'งานสารเคมี', icon: 'flask' },
  { id: 'height', name: 'งานบนที่สูง', icon: 'ladder' },
];
export const CHECK_CATS = { hygiene: 'สุขลักษณะ', barrier: 'การกั้นพื้นที่', foreign: 'สิ่งแปลกปลอม', chemical: 'สารเคมี', tools: 'เครื่องมือ', cleaning: 'ทำความสะอาด' };
// รายการเช็กลิสต์ฉบับร่าง — จป./ฝ่ายประกันคุณภาพต้องตรวจและปรับให้ตรงกับระบบของบริษัท แอดมินแก้ได้
export const DEFAULT_CHECKLISTS = {
  pre: [
    { id: 'p-hyg1', cat: 'hygiene', text: 'คนงานทุกคนแต่งกายและสวมอุปกรณ์ตามกฎสุขลักษณะของพื้นที่ผลิต' },
    { id: 'p-hyg2', cat: 'hygiene', text: 'คนงานล้างมือแล้ว และไม่มีแผลเปิดหรืออาการป่วยที่เสี่ยงปนเปื้อนอาหาร' },
    { id: 'p-bar1', cat: 'barrier', text: 'มีการกั้นพื้นที่ทำงานแยกจากพื้นที่ผลิตและอาหาร' },
    { id: 'p-bar2', cat: 'barrier', text: 'คลุมหรือย้ายวัตถุดิบ ภาชนะ และอุปกรณ์ที่อยู่ใกล้ก่อนเริ่มงาน' },
    { id: 'p-for1', cat: 'foreign', text: 'ไม่นำเครื่องประดับหรือของใช้ส่วนตัวที่หลุดร่วงง่ายเข้าพื้นที่' },
    { id: 'p-for2', cat: 'foreign', text: 'เครื่องมือและวัสดุอยู่ในสภาพดี ไม่มีชิ้นส่วนหลวมหรือหลุดง่าย' },
    { id: 'p-chm1', cat: 'chemical', text: 'สารเคมี/น้ำมัน/สารหล่อลื่นที่นำเข้า ระบุชนิดและเก็บแยกจากอาหาร' },
    { id: 'p-chm2', cat: 'chemical', text: 'ใช้เฉพาะสารที่ได้รับอนุญาตสำหรับพื้นที่ที่เกี่ยวข้องกับอาหาร (ถ้ามี)' },
  ],
  close: [
    { id: 'c-tol1', cat: 'tools', text: 'เก็บเครื่องมือและวัสดุออกจากพื้นที่ครบแล้ว' },
    { id: 'c-for1', cat: 'foreign', text: 'เก็บเศษวัสดุ ขยะ และสิ่งแปลกปลอมทั้งหมดแล้ว' },
    { id: 'c-cln1', cat: 'cleaning', text: 'ทำความสะอาดพื้นที่ทำงานและอุปกรณ์ที่เกี่ยวข้องแล้ว' },
    { id: 'c-bar1', cat: 'barrier', text: 'ถอดการกั้นพื้นที่และการล็อกพลังงานที่ใช้ในงาน และคืนสภาพพื้นที่แล้ว' },
    { id: 'c-hand1', cat: 'cleaning', text: 'แจ้งฝ่ายช่างให้ตรวจก่อนกลับมาผลิต' },
  ],
};
export const DEFAULT_AREAS = [
  { id: 'a-prep', name: 'ห้องเตรียมอาหารเย็น', zone: 'โซนผลิต 1', ownerId: 'u-owner1' },
  { id: 'a-cold', name: 'ห้องแช่เย็น 2', zone: 'โซนผลิต 1', ownerId: 'u-owner1' },
  { id: 'a-pack', name: 'ห้องบรรจุภัณฑ์', zone: 'โซนผลิต 2', ownerId: 'u-owner2' },
  { id: 'a-wash', name: 'พื้นที่ล้างภาชนะ', zone: 'โซนสนับสนุน', ownerId: 'u-owner2' },
];
// ผู้ใช้สมมติสำหรับสลับบทบาทในต้นแบบ (ไม่ใช่ระบบล็อกอินจริง — ระบบจริงเป็นเฟสต่อฐานข้อมูล)
export const DEMO_USERS = [
  { id: 'u-con', role: 'contractor', name: 'สมชาย (ผู้รับเหมาตัวอย่าง)', company: 'ผู้รับเหมาตัวอย่าง A' },
  { id: 'u-worker', role: 'worker', name: 'ลูกน้อง (ผู้รับเหมาตัวอย่าง)', company: 'ผู้รับเหมาตัวอย่าง A' },
  { id: 'u-owner1', role: 'area_owner', name: 'วิภา (ฝ่ายช่าง โซนผลิต 1)', areaIds: ['a-prep', 'a-cold'] },
  { id: 'u-owner2', role: 'area_owner', name: 'ประสิทธิ์ (ฝ่ายช่าง โซนผลิต 2)', areaIds: ['a-pack', 'a-wash'] },
  { id: 'u-so', role: 'safety', name: 'จป. ตัวอย่าง' },
  { id: 'u-exec', role: 'executive', name: 'ผู้บริหารตัวอย่าง' },
  { id: 'u-admin', role: 'admin', name: 'แอดมินตัวอย่าง' },
];
// รายการ PPE กลาง (ชื่ออุปกรณ์ทั่วไป ฉบับร่าง) — จป. ปรับให้ตรงกับบริษัท หรือนำเข้าจาก "ไฟล์ตั้งค่า" ในหน้าแอดมิน
export const DEFAULT_PPE = [
  'หมวกนิรภัย', 'แว่นตานิรภัย', 'ถุงมือ', 'รองเท้านิรภัย', 'ที่อุดหู/ที่ครอบหู', 'หน้ากาก/อุปกรณ์ป้องกันระบบหายใจ', 'เข็มขัดนิรภัยกันตก', 'ชุดป้องกันสารเคมี', 'อุปกรณ์ป้องกันใบหน้า/ความร้อน',
].map((text, i) => ({ id: `ppe-${i + 1}`, text }));
// รายการตรวจหน้างานตามประเภทงาน: ในโค้ดมีเฉพาะข้อความตัวอย่าง — ข้อความจริงของบริษัทนำเข้าจากไฟล์ตั้งค่า (ไม่ขึ้น repo)
export const DEFAULT_TYPE_FORMS = Object.fromEntries(DEFAULT_WORK_TYPES.map((w) => [w.id, {
  formNo: '', rev: '', notes: '', ppe: [],
  inspect: [1, 2].map((n) => ({ id: `ins-${w.id}-${n}`, text: `ข้อตรวจหน้างานตัวอย่าง ${n} (ฉบับร่าง — แอดมินใส่รายการจริงในหน้าตั้งค่า)` })),
}]));
export const DEFAULT_SETTINGS = {
  matrix: DEFAULT_MATRIX,
  extras: { jsa: true, food: false }, // JSA ผู้รับเหมาต้องทำทุกใบ; เช็กลิสต์อาหาร/สอบ/เครื่องมือเข้า-ออก ปิดไว้ให้เรียบง่าย (แอดมินเปิดได้)
  induction: { ...INDUCTION_DEFAULTS, exam: false }, // การอบรมก่อนเข้าพื้นที่: เกณฑ์ผ่าน ลิงก์วิดีโอ/แบบทดสอบ คู่มือ — แอดมินตั้งเอง
  reviewMonths: 12,        // ค่าตั้งต้นสำหรับสาธิต บริษัทกำหนดรอบทบทวนเอง
  reviewWarnDays: 30,      // เตือนล่วงหน้ากี่วันก่อนครบรอบ — ค่าตั้งต้น
  permitCounter: 0,
  checklists: DEFAULT_CHECKLISTS,
  ppeList: DEFAULT_PPE,
  // งานอับอากาศ: ค่ามาตรฐานก๊าซ "ไม่ฝังตัวเลข" — จป. กรอกเอง (ช่อง min/max ว่าง = ไม่ตัดสินค่า แค่บันทึก)
  confined: {
    maxReadings: 15, intervalMin: 30,
    standards: [{ key: 'o2', label: 'ออกซิเจน (O₂)' }, { key: 'co', label: 'CO' }, { key: 'h2s', label: 'H₂S' }, { key: 'lel', label: 'LEL' }].map((s) => ({ ...s, standard: '', unit: '' })),
    checks: Object.fromEntries(['ppe', 'rescue', 'safety'].map((g) => [g, [{ id: `cc-${g}-1`, text: 'รายการความพร้อมตัวอย่าง (ฉบับร่าง — จป. ใส่รายการจริงในไฟล์ตั้งค่า)' }]])),
  },
  typeForms: DEFAULT_TYPE_FORMS,
  seeded: true,
};

let n = 0;
export const newId = (pre = 'id') => `${pre}-${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const permitNo = (k) => `PTW-DEMO-${String(k).padStart(4, '0')}`;

/** สร้างข้อมูลตัวอย่างทั้งหมดเทียบกับเวลาปัจจุบัน */
export function buildSeed(now = new Date()) {
  const plan = buildImportPlan(sampleRows(now), { workTypes: DEFAULT_WORK_TYPES, matrix: DEFAULT_MATRIX, existing: [], now });
  const today = toDateStr(now), nowStr = toLocalStr(now);
  let jsas = plansToDocs(plan, { idFn: () => newId('jsa'), nowStr, actorName: 'ข้อมูลตัวอย่าง', fileName: 'seed' });
  // ให้บางฉบับเป็น "อนุมัติ" (ร่างตัวอย่าง) และมีรอบทบทวนหลายแบบ เพื่อให้ Dashboard มีข้อมูล
  const plus = (iso, d) => addDays(iso, d);
  jsas = jsas.map((j) => {
    if (j.workTypeId === 'electrical') return { ...approveJsa(j, 'จป. ตัวอย่าง', nowStr, 12), approvedAt: plus(today, -350), reviewDue: plus(today, 15) };
    if (j.workTypeId === 'height') return { ...approveJsa(j, 'จป. ตัวอย่าง', nowStr, 12), approvedAt: plus(today, -200), reviewDue: plus(today, 165) };
    if (j.workTypeId === 'general') return { ...approveJsa(j, 'จป. ตัวอย่าง', nowStr, 12), approvedAt: plus(today, -380), reviewDue: plus(today, -5) };
    return j;
  });
  const jsaBy = (wt) => jsas.find((j) => j.workTypeId === wt);
  const at = (dayOffset, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + dayOffset); d.setHours(h, m, 0, 0); return toLocalStr(d); };
  const base = (k, over) => ({
    id: newId('ptw'), no: permitNo(k), createdBy: 'u-con', createdAt: at(-2, 9), updatedAt: at(-1, 9), submittedAt: at(-2, 10),
    company: { name: 'ผู้รับเหมาตัวอย่าง A', contact: 'สมชาย (ตัวอย่าง)', phone: '0800000000' },
    workers: [{ id: newId('w'), name: 'ช่างตัวอย่าง 1', duty: 'ช่าง' },
      { id: newId('w'), name: 'ช่างตัวอย่าง 2', duty: 'ผู้ช่วยช่าง' }],
    jsaAck: true, toolsIn: 12, pre: Object.fromEntries(DEFAULT_CHECKLISTS.pre.map((i) => [i.id, true])),
    ppe: ['ppe-1', 'ppe-2', 'ppe-3'], ownerVerify: null, approvals: {}, timeline: [], close: null, ...over,
  });
  const snap = (j) => ({ title: j.title, version: j.version, status: j.status });
  const tl = (...e) => e.map(([ts, actor, role, action, note]) => ({ ts, actor, role, action, note: note || '' }));
  const ok = { owner: { by: 'วิภา (ตัวอย่าง)', at: at(-1, 9) }, safety: { by: 'จป. ตัวอย่าง', at: at(-1, 11) } };
  const verified = Object.fromEntries(DEFAULT_CHECKLISTS.pre.map((i) => [i.id, true]));
  const permits = [
    base(1, { status: 'approved', areaId: 'a-cold', workTypeId: 'electrical', description: 'เปลี่ยนสวิตช์ตู้ควบคุมคอมเพรสเซอร์ (ข้อมูลตัวอย่าง)', start: at(0, 8), end: at(0, 23, 59), jsaId: jsaBy('electrical').id, jsaSnapshot: snap(jsaBy('electrical')), approvals: ok, ownerVerify: verified,
      timeline: tl([at(-2, 10), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'submit', 'ยื่นคำขอ'], [at(-1, 9), 'วิภา (ตัวอย่าง)', 'area_owner', 'ownerApprove', 'ฝ่ายช่างอนุมัติ'], [at(-1, 11), 'จป. ตัวอย่าง', 'safety', 'safetyApprove', 'จป. อนุมัติ']) }),
    base(2, { status: 'pending_so', areaId: 'a-pack', workTypeId: 'height', description: 'ซ่อมแผ่นหลังคาเหนือห้องบรรจุภัณฑ์ (ข้อมูลตัวอย่าง)', start: at(1, 8), end: at(1, 17), jsaId: jsaBy('height').id, jsaSnapshot: snap(jsaBy('height')), approvals: { owner: ok.owner }, ownerVerify: verified,
      timeline: tl([at(-1, 10), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'submit', 'ยื่นคำขอ'], [at(0, 8), 'ประสิทธิ์ (ตัวอย่าง)', 'area_owner', 'ownerApprove', 'ฝ่ายช่างอนุมัติ']) }),
    base(3, { status: 'pending_owner', areaId: 'a-prep', workTypeId: 'general', description: 'ซ่อมท่อน้ำใต้พื้นห้องเตรียมอาหาร (ข้อมูลตัวอย่าง)', start: at(2, 8), end: at(2, 17), jsaId: jsaBy('general').id, jsaSnapshot: snap(jsaBy('general')),
      timeline: tl([at(0, 7), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'submit', 'ยื่นคำขอ']) }),
    base(4, { status: 'returned', areaId: 'a-wash', workTypeId: 'chemical', description: 'เปลี่ยนสารหล่อลื่นสายพาน (ข้อมูลตัวอย่าง)', start: at(1, 13), end: at(1, 16), jsaId: jsaBy('chemical').id, jsaSnapshot: snap(jsaBy('chemical')), returnedReason: 'ยังไม่ระบุชนิดสารหล่อลื่นและที่เก็บ (ข้อมูลตัวอย่าง)', returnedBy: 'ประสิทธิ์ (ตัวอย่าง)',
      timeline: tl([at(-1, 14), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'submit', 'ยื่นคำขอ'], [at(0, 9), 'ประสิทธิ์ (ตัวอย่าง)', 'area_owner', 'ownerReturn', 'ยังไม่ระบุชนิดสารหล่อลื่นและที่เก็บ (ข้อมูลตัวอย่าง)']) }),
    base(5, { status: 'closed', areaId: 'a-prep', workTypeId: 'hot_work', description: 'เชื่อมซ่อมโครงชั้นวาง (ข้อมูลตัวอย่าง)', start: at(-6, 8), end: at(-6, 16), jsaId: jsaBy('hot_work').id, jsaSnapshot: snap(jsaBy('hot_work')), approvals: ok, ownerVerify: verified,
      close: { toolsOut: 12, checks: Object.fromEntries(DEFAULT_CHECKLISTS.close.map((i) => [i.id, true])), photoIds: [], note: 'เก็บงานเรียบร้อย (ข้อมูลตัวอย่าง)', submittedAt: at(-6, 16, 30), by: 'สมชาย (ผู้รับเหมาตัวอย่าง)' }, closedBy: 'วิภา (ตัวอย่าง)', closedAt: at(-6, 17),
      timeline: tl([at(-8, 10), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'submit', 'ยื่นคำขอ'], [at(-7, 9), 'วิภา (ตัวอย่าง)', 'area_owner', 'ownerApprove', 'ฝ่ายช่างอนุมัติ'], [at(-7, 11), 'จป. ตัวอย่าง', 'safety', 'safetyApprove', 'จป. อนุมัติ'], [at(-6, 16, 30), 'สมชาย (ผู้รับเหมาตัวอย่าง)', 'contractor', 'requestClose', 'เก็บงานเรียบร้อย (ข้อมูลตัวอย่าง)'], [at(-6, 17), 'วิภา (ตัวอย่าง)', 'area_owner', 'confirmClose', 'ตรวจและยืนยันปิดงาน']) }),
    base(6, { status: 'draft', areaId: 'a-cold', workTypeId: 'electrical', description: '', start: '', end: '', jsaAck: false, pre: {}, toolsIn: null, submittedAt: '', createdAt: at(0, 8), updatedAt: at(0, 8), workers: [
      { id: newId('w'), name: 'ช่างตัวอย่าง 3', duty: 'ช่างไฟฟ้า' },
      { id: newId('w'), name: 'ผู้ช่วยตัวอย่าง 4', duty: 'ผู้ช่วยช่าง' }], timeline: [] }),
  ];
  // ใบที่ยื่นแล้ว: คนงานทุกคนมีการลงชื่อรับทราบ (ข้อมูลสมมติ) และมี JSA ของผู้รับเหมาแบบไม่มีเมทริกซ์ (คัดจากแบบของบริษัท)
  const SIG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><path d="M10 40 C 40 5, 60 55, 90 25 S 150 45, 190 15" fill="none" stroke="#14284B" stroke-width="3"/></svg>');
  for (const p of permits) {
    if (p.status === 'draft') continue;
    p.workers = p.workers.map((w) => ({ ...w, ack: { workTypeId: p.workTypeId, name: w.name, videoSeen: true, score: 9, outOf: 10, passMark: 8, evidenceFileId: 'seed-demo', manual: { name: INDUCTION_DEFAULTS.manual.name, version: '' }, signature: SIG, ts: p.submittedAt || at(-1, 9) } }));
    const j = jsas.find((x) => x.id === p.jsaId) || jsaBy(p.workTypeId);
    if (j) { p.jsaId = j.id; p.ownJsa = { rows: jsaToRows(j, () => newId('r')), basedOn: snap(j) }; p.jsaSnapshot = { rows: p.ownJsa.rows.length, basedOn: snap(j) }; }
  }
  return { permits, jsas, settings: { ...DEFAULT_SETTINGS, permitCounter: permits.length }, areas: DEFAULT_AREAS, workTypes: DEFAULT_WORK_TYPES, sources: [], audit: [{ ts: nowStr, actor: 'ระบบ', role: 'system', action: 'seed', target: '-', note: 'สร้างข้อมูลตัวอย่าง (ข้อมูลสมมติ)' }] };
}
