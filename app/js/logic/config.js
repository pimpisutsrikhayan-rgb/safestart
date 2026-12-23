// ไฟล์ตั้งค่าที่แอดมินนำเข้า (JSON) — ข้อความจริงของบริษัท (รายการตรวจตามประเภทงาน, PPE, ค่ามาตรฐาน) อยู่ในไฟล์นี้
// ไม่ได้ฝังในโค้ด จึงไม่ขึ้น repo สาธารณะ  ฟังก์ชันทั้งหมดเป็นฟังก์ชันล้วน ทดสอบด้วย Node ได้
import { validateMap } from './templateFill.js';
import { validatePdfMap } from './pdfFill.js';
import { validateJsaMap, validateJsaPdfMap } from './jsaFill.js';
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const lines = (v) => (Array.isArray(v) ? v : []).map(text).filter(Boolean);

export const CONFIG_APP = 'safestart-config';
export const CONFIG_VERSION = 1;

/** ค่าอ่านปลอดภัยจาก settings (ข้อมูลเก่าที่ยังไม่มีค่านี้ใช้ได้ปกติ) */
export function typeFormOf(settings, workTypeId) {
  const t = settings?.typeForms?.[workTypeId] || {};
  return {
    formNo: text(t.formNo), rev: text(t.rev), notes: text(t.notes), title: text(t.title),
    inspect: (Array.isArray(t.inspect) ? t.inspect : []).filter((i) => i && i.id && text(i.text)),
    ppe: Array.isArray(t.ppe) ? t.ppe : [],
  };
}
/** ชื่อหน่วยงานบนหัวใบพิมพ์ (ข้อความล้วน ไม่ใส่โลโก้) — ตั้งผ่านไฟล์ตั้งค่า ไม่ฝังในโค้ด */
export const printOrgOf = (settings) => text(settings?.printOrg);
export const inspectItemsFor = (settings, workTypeId) => typeFormOf(settings, workTypeId).inspect;
export const ppeListOf = (settings) => (Array.isArray(settings?.ppeList) ? settings.ppeList.filter((i) => i && i.id && text(i.text)) : []);
const CHECK_KEYS = ['ppe', 'rescue', 'safety'];
export const confinedOf = (settings) => {
  const c = settings?.confined || {}; const ch = c.checks || {};
  return {
    standards: (Array.isArray(c.standards) ? c.standards : []).filter((s) => s && text(s.key)),
    checks: Object.fromEntries(CHECK_KEYS.map((k) => [k, (Array.isArray(ch[k]) ? ch[k] : []).filter((i) => i && i.id && text(i.text))])),
    maxReadings: Number.isInteger(c.maxReadings) && c.maxReadings > 0 ? c.maxReadings : 15,
    intervalMin: Number.isInteger(c.intervalMin) && c.intervalMin > 0 ? c.intervalMin : 30,
  };
};

/** ใช้ id เดิมถ้าข้อความเหมือนเดิม (ผลตรวจในใบเก่ายังอ้างถึงได้) ไม่งั้นสร้างใหม่ */
function withIds(prev, texts, prefix, idFn) {
  const byText = new Map((prev || []).map((i) => [text(i.text), i.id]));
  const used = new Set();
  return texts.map((t) => {
    let id = byText.get(t); if (!id || used.has(id)) id = idFn(prefix); used.add(id);
    return { id, text: t };
  });
}

/** ตรวจโครงไฟล์ตั้งค่า → รายการข้อผิดพลาดภาษาไทย (ว่าง = ใช้ได้) */
export function validateConfig(cfg, workTypes) {
  const e = [];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return ['ไฟล์ไม่ใช่รูปแบบไฟล์ตั้งค่า (JSON)'];
  if (cfg.app !== CONFIG_APP) e.push(`ไม่ใช่ไฟล์ตั้งค่าของระบบนี้ (ต้องมี "app": "${CONFIG_APP}")`);
  if (cfg.version !== CONFIG_VERSION) e.push(`เวอร์ชันไฟล์ไม่รองรับ (ต้องเป็น ${CONFIG_VERSION})`);
  if (cfg.printOrg !== undefined && typeof cfg.printOrg !== 'string') e.push('"printOrg" ต้องเป็นข้อความ');
  if (cfg.ppeList !== undefined && !Array.isArray(cfg.ppeList)) e.push('"ppeList" ต้องเป็นรายการข้อความ');
  const ids = new Set((workTypes || []).map((w) => w.id));
  if (cfg.typeForms !== undefined) {
    if (!cfg.typeForms || typeof cfg.typeForms !== 'object' || Array.isArray(cfg.typeForms)) e.push('"typeForms" ต้องเป็นอ็อบเจ็กต์ที่ใช้รหัสประเภทงานเป็นคีย์');
    else for (const [k, v] of Object.entries(cfg.typeForms)) {
      if (ids.size && !ids.has(k)) { e.push(`ไม่รู้จักประเภทงาน "${k}"`); continue; }
      if (!v || typeof v !== 'object') { e.push(`typeForms.${k} ต้องเป็นอ็อบเจ็กต์`); continue; }
      if (v.inspect !== undefined && !Array.isArray(v.inspect)) e.push(`typeForms.${k}.inspect ต้องเป็นรายการข้อความ`);
      if (v.ppe !== undefined && !Array.isArray(v.ppe)) e.push(`typeForms.${k}.ppe ต้องเป็นรายการข้อความ`);
    }
  }
  if (cfg.templates !== undefined) {
    if (!cfg.templates || typeof cfg.templates !== 'object' || Array.isArray(cfg.templates)) e.push('"templates" ต้องเป็นอ็อบเจ็กต์ที่ใช้รหัสประเภทงานเป็นคีย์');
    else for (const [k, v] of Object.entries(cfg.templates)) {
      if (ids.size && !ids.has(k)) { e.push(`templates: ไม่รู้จักประเภทงาน "${k}"`); continue; }
      if (!v || typeof v.xlsx !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(v.xlsx) || v.xlsx.length < 100) { e.push(`templates.${k}.xlsx ต้องเป็นไฟล์ .xlsx แบบ base64`); continue; }
      for (const m of validateMap(v.map)) e.push(`templates.${k}.${m}`);
      if (v.pdf !== undefined) {
        if (typeof v.pdf !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(v.pdf) || v.pdf.length < 100) e.push(`templates.${k}.pdf ต้องเป็นไฟล์ .pdf แบบ base64`);
        for (const m of validatePdfMap(v.pdfMap)) e.push(`templates.${k}.${m}`);
      }
    }
  }
  if (cfg.jsaTemplate !== undefined) {
    const j = cfg.jsaTemplate; const b64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(s) && s.length >= 100;
    if (!j || typeof j !== 'object') e.push('"jsaTemplate" ต้องเป็นอ็อบเจ็กต์');
    else {
      if (!b64(j.xlsx)) e.push('jsaTemplate.xlsx ต้องเป็นไฟล์ .xlsx แบบ base64');
      for (const m of validateJsaMap(j.map)) e.push(`jsaTemplate.${m}`);
      if (j.pdf !== undefined) { if (!b64(j.pdf)) e.push('jsaTemplate.pdf ต้องเป็นไฟล์ .pdf แบบ base64'); for (const m of validateJsaPdfMap(j.pdfMap)) e.push(`jsaTemplate.${m}`); }
    }
  }
  if (cfg.confined !== undefined) {
    const c = cfg.confined;
    if (!c || typeof c !== 'object') e.push('"confined" ต้องเป็นอ็อบเจ็กต์');
    else {
      if (c.standards !== undefined && !Array.isArray(c.standards)) e.push('confined.standards ต้องเป็นรายการ');
      for (const s of Array.isArray(c.standards) ? c.standards : []) {
        if (!s || !text(s.key)) { e.push('confined.standards: แต่ละรายการต้องมี "key" (o2, co, h2s, lel, other1…)'); continue; }
        for (const k of ['min', 'max']) if (s[k] !== undefined && s[k] !== null && s[k] !== '' && !Number.isFinite(Number(s[k]))) e.push(`confined.standards.${s.key}.${k} ต้องเป็นตัวเลข`);
      }
      if (c.checks !== undefined) {
        if (!c.checks || typeof c.checks !== 'object') e.push('confined.checks ต้องเป็นอ็อบเจ็กต์ (ppe, rescue, safety)');
        else for (const k of CHECK_KEYS) if (c.checks[k] !== undefined && !Array.isArray(c.checks[k])) e.push(`confined.checks.${k} ต้องเป็นรายการข้อความ`);
      }
      for (const k of ['maxReadings', 'intervalMin']) if (c[k] !== undefined && !(Number.isInteger(c[k]) && c[k] > 0)) e.push(`confined.${k} ต้องเป็นจำนวนเต็มบวก`);
    }
  }
  return e;
}

/** นำเข้าไฟล์ตั้งค่า → { settings, summary } (ไม่แก้ settings เดิม) — ส่วนที่ไม่มีในไฟล์คงค่าเดิม */
export function applyConfig(settings, cfg, workTypes, idFn) {
  const errs = validateConfig(cfg, workTypes);
  if (errs.length) { const x = new Error(errs[0]); x.errors = errs; throw x; }
  const next = { ...settings };
  const sum = { ppe: 0, types: 0, inspect: 0, confined: false, templates: 0, jsa: false }; const files = [];
  if (cfg.printOrg !== undefined) next.printOrg = text(cfg.printOrg);
  if (cfg.ppeList !== undefined) { next.ppeList = withIds(settings.ppeList, lines(cfg.ppeList), 'ppe', idFn); sum.ppe = next.ppeList.length; }
  if (cfg.typeForms !== undefined) {
    const ppeByText = new Map(ppeListOf(next).map((i) => [i.text, i.id]));
    next.typeForms = { ...(settings.typeForms || {}) };
    for (const [k, v] of Object.entries(cfg.typeForms)) {
      const prev = typeFormOf(settings, k);
      const ppeIds = lines(v.ppe).map((t) => ppeByText.get(t)).filter(Boolean);
      next.typeForms[k] = {
        formNo: v.formNo !== undefined ? text(v.formNo) : prev.formNo,
        rev: v.rev !== undefined ? text(v.rev) : prev.rev,
        notes: v.notes !== undefined ? text(v.notes) : prev.notes,
        title: v.title !== undefined ? text(v.title) : prev.title,
        inspect: v.inspect !== undefined ? withIds(prev.inspect, lines(v.inspect), 'ins', idFn) : prev.inspect,
        ppe: v.ppe !== undefined ? ppeIds : prev.ppe,
      };
      sum.types += 1; sum.inspect += next.typeForms[k].inspect.length;
    }
  }
  if (cfg.templates !== undefined) {
    next.templates = { ...(settings.templates || {}) };
    for (const [k, v] of Object.entries(cfg.templates)) { next.templates[k] = { map: v.map, fileId: `tpl-${k}` }; files.push({ id: `tpl-${k}`, b64: v.xlsx.replace(/\s+/g, ''), kind: 'xlsx' }); sum.templates += 1; if (v.pdf) { next.templates[k].pdfFileId = `tplpdf-${k}`; next.templates[k].pdfMap = v.pdfMap; files.push({ id: `tplpdf-${k}`, b64: v.pdf.replace(/\s+/g, ''), kind: 'pdf' }); } }
  }
  if (cfg.jsaTemplate !== undefined) {
    const j = cfg.jsaTemplate; next.jsaTemplate = { map: j.map, fileId: 'tpl-jsa' }; files.push({ id: 'tpl-jsa', b64: j.xlsx.replace(/\s+/g, ''), kind: 'xlsx' }); sum.jsa = true;
    if (j.pdf) { next.jsaTemplate.pdfFileId = 'tplpdf-jsa'; next.jsaTemplate.pdfMap = j.pdfMap; files.push({ id: 'tplpdf-jsa', b64: j.pdf.replace(/\s+/g, ''), kind: 'pdf' }); }
  }
  if (cfg.confined !== undefined) {
    const c = cfg.confined; const prev = confinedOf(settings);
    next.confined = {
      standards: c.standards !== undefined ? c.standards.map((s) => ({ key: text(s.key), label: text(s.label), standard: text(s.standard), unit: text(s.unit), ...(s.min !== undefined && s.min !== null && s.min !== '' ? { min: Number(s.min) } : {}), ...(s.max !== undefined && s.max !== null && s.max !== '' ? { max: Number(s.max) } : {}) })) : prev.standards,
      checks: c.checks !== undefined ? Object.fromEntries(CHECK_KEYS.map((k) => [k, c.checks[k] !== undefined ? withIds(prev.checks[k], lines(c.checks[k]), `chk-${k}`, idFn) : prev.checks[k]])) : prev.checks,
      maxReadings: c.maxReadings ?? prev.maxReadings, intervalMin: c.intervalMin ?? prev.intervalMin,
    };
    sum.confined = true;
  }
  return { settings: next, summary: sum, files };
}

/** โครงไฟล์ตัวอย่าง "ไม่มีข้อความจริง" ให้แอดมินดาวน์โหลดไปกรอก */
export function exampleConfig(workTypes) {
  const typeForms = {};
  for (const w of workTypes || []) typeForms[w.id] = { formNo: '(รหัสแบบฟอร์ม)', rev: '(Rev.)', title: '(ชื่อใบขออนุญาตที่พิมพ์บนหัวกระดาษ)', inspect: ['(ข้อตรวจหน้างานข้อ 1)', '(ข้อตรวจหน้างานข้อ 2)'], ppe: ['(ชื่ออุปกรณ์ PPE ข้อ 1)'], notes: '' };
  return {
    app: CONFIG_APP, version: CONFIG_VERSION,
    printOrg: '(ชื่อหน่วยงานที่พิมพ์บนหัวกระดาษ)',
    ppeList: ['(ชื่ออุปกรณ์ PPE ข้อ 1)', '(ชื่ออุปกรณ์ PPE ข้อ 2)'],
    typeForms,
    confined: { maxReadings: 15, intervalMin: 30, checks: { ppe: ['(ข้อความรายการ PPE ที่ต้องพร้อม)'], rescue: ['(ข้อความรายการอุปกรณ์ช่วยเหลือ)'], safety: ['(ข้อความมาตรการความปลอดภัย)'] }, standards: [
      { key: 'o2', label: 'ออกซิเจน (O₂)', standard: '(ค่ามาตรฐานจาก จป.)', unit: '(หน่วย)' },
      { key: 'co', label: 'CO', standard: '(ค่ามาตรฐานจาก จป.)', unit: '(หน่วย)' },
      { key: 'h2s', label: 'H₂S', standard: '(ค่ามาตรฐานจาก จป.)', unit: '(หน่วย)' },
      { key: 'lel', label: 'LEL', standard: '(ค่ามาตรฐานจาก จป.)', unit: '(หน่วย)' },
    ] },
  };
}
