// คลัง JSA: เวอร์ชันปัจจุบัน การจับคู่ตามประเภทงาน รอบทบทวน ความเสี่ยงสูงที่ยังเปิด
import { score, levelOf, isHigh } from './risk.js';
import { addMonths, daysUntil } from './dates.js';

/** เวอร์ชันปัจจุบันของแต่ละเอกสาร: ฉบับอนุมัติล่าสุด ถ้ายังไม่มีใช้ฉบับร่างล่าสุด */
export function currentVersions(jsas) {
  const by = new Map();
  for (const j of jsas) { if (!by.has(j.docKey)) by.set(j.docKey, []); by.get(j.docKey).push(j); }
  const out = [];
  for (const list of by.values()) {
    const approved = list.filter((j) => j.status === 'approved').sort((a, b) => b.version - a.version)[0];
    out.push(approved || list.filter((j) => j.status === 'draft').sort((a, b) => b.version - a.version)[0]);
  }
  return out.filter(Boolean);
}
/** JSA ที่ตรงกับประเภทงาน: ฉบับอนุมัติก่อน แล้วฉบับร่าง (ต้นแบบแสดงทั้งคู่ พร้อมป้าย) */
export function matchForWorkType(jsas, workTypeId) {
  return currentVersions(jsas).filter((j) => j.workTypeId === workTypeId).sort((a, b) => (a.status === b.status ? a.title.localeCompare(b.title, 'th') : a.status === 'approved' ? -1 : 1));
}
export function approveJsa(j, actorName, nowStr, reviewMonths) {
  const d = nowStr.slice(0, 10);
  return { ...j, status: 'approved', approvedBy: actorName, approvedAt: d, reviewDue: addMonths(d, reviewMonths) };
}
export const maxResidual = (j, matrix) => j.steps.reduce((m, s) => Math.max(m, score(s.rL, s.rS)), 0);
export const maxInitial = (j, matrix) => j.steps.reduce((m, s) => Math.max(m, score(s.L, s.S)), 0);

/** มาตรการที่ความเสี่ยงคงเหลือสูง/สูงมาก และยังไม่เสร็จ (เฉพาะเวอร์ชันปัจจุบัน) */
export function openHighRisks(jsas, matrix) {
  const out = [];
  for (const j of currentVersions(jsas)) for (const s of j.steps) {
    const lv = levelOf(score(s.rL, s.rS), matrix);
    if (isHigh(lv.id) && !s.done) out.push({ jsaId: j.id, title: j.title, step: s, level: lv });
  }
  return out.sort((a, b) => score(b.step.rL, b.step.rS) - score(a.step.rL, a.step.rS));
}
/** เอกสารอนุมัติที่ครบรอบทบทวนภายใน N วัน (รวมที่เลยกำหนดแล้ว) */
export function reviewDue(jsas, withinDays, now = new Date()) {
  return currentVersions(jsas).filter((j) => j.status === 'approved' && j.reviewDue)
    .map((j) => ({ jsa: j, days: daysUntil(j.reviewDue, now) })).filter((x) => x.days <= withinDays).sort((a, b) => a.days - b.days);
}

/** แปลง JSA ของบริษัท (คลัง) เป็นแถว JSA ของใบอนุญาต — ตัดคะแนน/ระดับความเสี่ยงออก (ใบอนุญาตใช้ JSA แบบไม่มีเมทริกซ์) */
export function jsaToRows(j, idFn = () => Math.random().toString(36).slice(2, 10)) {
  return [...j.steps].sort((a, b) => a.no - b.no).map((s) => ({ id: idFn(), step: s.step, hazard: s.hazard, cause: s.cause || '', control: s.controls }));
}
