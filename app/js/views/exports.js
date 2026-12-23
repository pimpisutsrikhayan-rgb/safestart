// ปุ่มดาวน์โหลดเอกสารจากใบอนุญาต: Excel (.xlsx) และ Word (.docx) — สร้างในเบราว์เซอร์ ไม่ส่งข้อมูลออกไปที่ไหน
// PDF ใช้ปุ่ม "พิมพ์ / บันทึกเป็น PDF" ของเบราว์เซอร์ (หน้าพิมพ์ตามโครงฟอร์ม)
import { store } from '../data/store.js';
import { app } from '../app.js';
import { STATUS, ACTION_LABEL, effectiveStatus, inductionOf } from '../logic/permit.js';
import { permitDoc, docToSheets, PERMIT_LIST_HEAD, permitListRows } from '../logic/exportPermit.js';
import { buildDocx, DOCX_MIME, zipStore } from '../logic/docx.js';
import { maps } from './common.js';
import { getFile } from '../data/files.js';
import { typeFormOf, ppeListOf, confinedOf } from '../logic/config.js';
import { isConfined } from '../logic/confined.js';
import { buildOps } from '../logic/templateFill.js';
import { fillXlsx } from '../logic/xlsxFill.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const safeName = (s) => String(s || 'ใบอนุญาต').replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 60);

export function docFor(p) {
  const S = store.state; const m = maps();
  return permitDoc(p, { area: m.area[p.areaId], wt: m.wt[p.workTypeId], statusLabel: STATUS[effectiveStatus(p)].label, settings: S.settings, extras: S.settings.extras, preItems: S.settings.checklists.pre, actionLabel: (a) => ACTION_LABEL[a] });
}
async function permitXlsxBytes(p) {
  const X = await app.xlsx(); const wb = X.utils.book_new();
  for (const sh of docToSheets(docFor(p))) { const ws = X.utils.aoa_to_sheet(sh.aoa); ws['!cols'] = sh.widths.map((wch) => ({ wch })); X.utils.book_append_sheet(wb, ws, sh.name); }
  return X.write(wb, { type: 'array', bookType: 'xlsx' });
}
export async function downloadPermitXlsx(p) { app.download(`${safeName(p.no)}.xlsx`, new Blob([await permitXlsxBytes(p)], { type: XLSX_MIME })); }
/** แฟ้มเอกสารของใบเดียว: ฟอร์มบริษัท (PDF/Excel) + ข้อมูลทั้งหมด + รูปหลังเสร็จงาน → รายการไฟล์สำหรับ zip */
export async function permitPackageFiles(p, prefix = '') {
  const files = []; const add = (name, data) => files.push({ name: `${prefix}${name}`, data });
  if (hasPdfTemplate(p)) { try { add('ฟอร์มบริษัท.pdf', await buildFilledPdf(p)); } catch { /* ข้ามถ้าไฟล์ต้นฉบับหาย */ } }
  if (hasTemplate(p)) { try { const meta = store.state.settings.templates[p.workTypeId]; const rec = await getFile(meta.fileId); if (rec) add('ฟอร์มบริษัท.xlsx', (await fillXlsx(new Uint8Array(await rec.blob.arrayBuffer()), buildOps(meta.map, templateData(p)))).bytes); } catch { /* ข้าม */ } }
  if (store.state.settings.jsaTemplate && (p.ownJsa?.rows || []).length) {
    if (hasJsaPdf()) { try { add('JSA-ฟอร์มบริษัท.pdf', (await buildJsaPdf(p)).bytes); } catch { /* ข้ามถ้าไฟล์ต้นฉบับหาย */ } }
    if (hasJsaXlsx()) { try { add('JSA-ฟอร์มบริษัท.xlsx', (await buildJsaXlsx(p)).bytes); } catch { /* ข้าม */ } }
  }
  add('ข้อมูลทั้งหมด.xlsx', new Uint8Array(await permitXlsxBytes(p)));
  for (const [i, id] of (p.close?.photoIds || []).entries()) { const rec = await getFile(id); if (rec) add(`รูปหลังเสร็จงาน-${i + 1}${(rec.name || '').match(/\.[A-Za-z0-9]+$/)?.[0] || ''}`, new Uint8Array(await rec.blob.arrayBuffer())); }
  return files;
}
export async function downloadPermitZip(p) { app.download(`${safeName(p.no)}.zip`, new Blob([zipStore(await permitPackageFiles(p, `${safeName(p.no)}/`))], { type: 'application/zip' })); }
export async function downloadPermitsZip(list, name) { const files = []; for (const p of list) files.push(...await permitPackageFiles(p, `${safeName(p.no)}/`)); app.download(`${safeName(name)}.zip`, new Blob([zipStore(files)], { type: 'application/zip' })); }
export function downloadPermitDocx(p) { app.download(`${safeName(p.no)}.docx`, new Blob([buildDocx(docFor(p))], { type: DOCX_MIME })); }
/** ตารางรวมหลายใบ (1 แถวต่อ 1 ใบ) สำหรับเก็บข้อมูลก่อน–หลัง */
export async function downloadListXlsx(permits, name = 'safestart-permits') {
  const X = await app.xlsx(); const S = store.state; const m = maps(); const I = inductionOf(S.settings.induction);
  const rows = permitListRows(permits, m, (p) => STATUS[effectiveStatus(p)].label, I);
  const ws = X.utils.aoa_to_sheet([PERMIT_LIST_HEAD, ...rows]); ws['!cols'] = PERMIT_LIST_HEAD.map((h) => ({ wch: Math.max(12, [...h].length + 2) }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'ใบอนุญาต');
  app.download(`${name}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME }));
}

/** มีไฟล์ฟอร์มต้นฉบับของประเภทงานนี้ไหม (แอดมินนำเข้าผ่านไฟล์ตั้งค่า) */
export const hasTemplate = (p) => !!store.state.settings.templates?.[p.workTypeId]?.fileId;
/** ข้อมูลใบอนุญาตในรูปที่ buildOps ใช้ */
/** ข้อมูลเฉพาะงานอับอากาศ สำหรับเติมลงฟอร์ม (ช่อง "ไม่" ติ๊กเมื่อฝ่ายช่างพิจารณาแล้วแต่ไม่ได้ติ๊ก "ใช่") */
function confinedData(p, settings) {
  const c = p.confined || {}; const ov = p.ownerVerify || {}; const cks = confinedOf(settings).checks;
  return {
    supervisor: c.supervisor, grantor: c.grantor, assistants: c.assistants || [], readings: c.readings || [], decided: !!p.approvals?.safety,
    certs: (p.workers || []).filter((w) => w.name).map((w) => !!ov[`cert:${w.id}`]),
    checks: Object.fromEntries(['ppe', 'rescue', 'safety'].map((g) => [g, (cks[g] || []).map((i) => !!ov[i.id])])),
    signOwner: p.approvals?.owner?.by, signSafety: p.approvals?.safety?.by,
  };
}
export function templateData(p) {
  const S = store.state; const m = maps(); const tf = typeFormOf(S.settings, p.workTypeId); const area = m.area[p.areaId];
  const ppeAll = ppeListOf(S.settings);
  return {
    company: p.company?.name, phone: p.company?.phone, start: p.start, end: p.end, place: area ? `${area.name} (${area.zone})` : '', desc: p.description,
    workers: (p.workers || []).map((w) => w.name).filter(Boolean),
    inspectYes: tf.inspect.map((i) => !!(p.ownerVerify || {})[i.id]),
    ppeTexts: ppeAll.filter((x) => (p.ppe || []).includes(x.id)).map((x) => x.text),
    requester: p.company?.contact, requesterPos: 'ผู้รับเหมา', ownerPos: 'ฝ่ายช่าง', safetyPos: 'Safety & Security', requesterAt: p.submittedAt, owner: p.approvals?.owner?.by, ownerAt: p.approvals?.owner?.at, safety: p.approvals?.safety?.by, safetyAt: p.approvals?.safety?.at,
    closeBy: p.close?.by, closedBy: p.closedBy, closedAt: p.closedAt,
    confined: isConfined(p) ? confinedData(p, S.settings) : undefined,
  };
}
/** มีไฟล์ PDF ต้นฉบับ + แผนที่พิกัดของประเภทงานนี้ไหม */
export const hasPdfTemplate = (p) => { const t = store.state.settings.templates?.[p.workTypeId]; return !!(t?.pdfFileId && t.pdfMap); };
/** ประทับข้อมูลลงไฟล์ PDF ต้นฉบับของบริษัท (โหลดไลบรารี PDF เฉพาะตอนกดปุ่ม) */
export async function buildFilledPdf(p) {
  const meta = store.state.settings.templates?.[p.workTypeId]; if (!meta?.pdfFileId) throw new Error('ยังไม่ได้นำเข้าไฟล์ PDF ต้นฉบับของประเภทงานนี้');
  const rec = await getFile(meta.pdfFileId); if (!rec) throw new Error('ไม่พบไฟล์ PDF ต้นฉบับในเครื่องนี้ — นำเข้าไฟล์ตั้งค่าอีกครั้ง');
  const [P, FK, { buildPdfOps, fillPdf }] = await Promise.all([import('../../vendor/pdf-lib.esm.min.mjs'), import('../../vendor/fontkit.bundle.mjs'), import('../logic/pdfFill.js')]);
  const buf = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  const fonts = { thai: await buf(new URL('../../fonts/pdf-ibm-plex-sans-thai-thai-400.ttf', import.meta.url)), latin: await buf(new URL('../../fonts/pdf-ibm-plex-sans-thai-latin-400.ttf', import.meta.url)) };
  const lib = { PDFDocument: P.PDFDocument, rgb: P.rgb, PDFHexString: P.PDFHexString, fontkit: FK.default, ops: { beginText: P.beginText, endText: P.endText, setFontAndSize: P.setFontAndSize, setTextMatrix: P.setTextMatrix, showText: P.showText, setFillingColor: P.setFillingColor } };
  const { bytes } = await fillPdf(new Uint8Array(await rec.blob.arrayBuffer()), buildPdfOps(meta.pdfMap, templateData(p)), lib, fonts);
  return bytes;
}
export async function downloadFilledPdf(p) { app.download(`${safeName(p.no)}-ฟอร์ม.pdf`, new Blob([await buildFilledPdf(p)], { type: 'application/pdf' })); }
/** ฟอร์ม JSA ของบริษัท (jsaTemplate) — ข้อมูลจาก JSA ที่ผู้รับเหมาทำในใบ */
export const hasJsaPdf = () => { const t = store.state.settings.jsaTemplate; return !!(t?.pdfFileId && t.pdfMap); };
export const hasJsaXlsx = () => !!store.state.settings.jsaTemplate?.fileId;
export const jsaFormData = (p) => { const m = maps(); return { desc: p.description, activity: m.wt[p.workTypeId]?.name || '', analyst: p.ownJsa?.analyst || p.company?.contact, date: p.submittedAt || p.createdAt, rows: p.ownJsa?.rows || [] }; };
export async function buildJsaPdf(p) {
  const meta = store.state.settings.jsaTemplate; if (!meta?.pdfFileId) throw new Error('ยังไม่ได้นำเข้าไฟล์ PDF ของฟอร์ม JSA');
  const rec = await getFile(meta.pdfFileId); if (!rec) throw new Error('ไม่พบไฟล์ PDF ของฟอร์ม JSA ในเครื่องนี้ — นำเข้าไฟล์ตั้งค่าอีกครั้ง');
  const [P, FK, { fillPdf }, { buildJsaPdfOps }] = await Promise.all([import('../../vendor/pdf-lib.esm.min.mjs'), import('../../vendor/fontkit.bundle.mjs'), import('../logic/pdfFill.js'), import('../logic/jsaFill.js')]);
  const buf = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  const fonts = { thai: await buf(new URL('../../fonts/pdf-ibm-plex-sans-thai-thai-400.ttf', import.meta.url)), latin: await buf(new URL('../../fonts/pdf-ibm-plex-sans-thai-latin-400.ttf', import.meta.url)) };
  const lib = { PDFDocument: P.PDFDocument, rgb: P.rgb, PDFHexString: P.PDFHexString, fontkit: FK.default, ops: { beginText: P.beginText, endText: P.endText, setFontAndSize: P.setFontAndSize, setTextMatrix: P.setTextMatrix, showText: P.showText, setFillingColor: P.setFillingColor } };
  const { ops, extra } = buildJsaPdfOps(meta.pdfMap, jsaFormData(p));
  const { bytes } = await fillPdf(new Uint8Array(await rec.blob.arrayBuffer()), ops, lib, fonts);
  return { bytes, extra };
}
export async function buildJsaXlsx(p) {
  const meta = store.state.settings.jsaTemplate; if (!meta?.fileId) throw new Error('ยังไม่ได้นำเข้าไฟล์ Excel ของฟอร์ม JSA');
  const rec = await getFile(meta.fileId); if (!rec) throw new Error('ไม่พบไฟล์ Excel ของฟอร์ม JSA ในเครื่องนี้ — นำเข้าไฟล์ตั้งค่าอีกครั้ง');
  const { buildJsaOps } = await import('../logic/jsaFill.js'); const { ops, extra } = buildJsaOps(meta.map, jsaFormData(p));
  const { bytes, missing } = await fillXlsx(new Uint8Array(await rec.blob.arrayBuffer()), ops);
  return { bytes, extra, missing };
}
export async function downloadJsaPdf(p) { const r = await buildJsaPdf(p); app.download(`${safeName(p.no)}-JSA.pdf`, new Blob([r.bytes], { type: 'application/pdf' })); return r; }
export async function downloadJsaXlsx(p) { const r = await buildJsaXlsx(p); app.download(`${safeName(p.no)}-JSA.xlsx`, new Blob([r.bytes], { type: XLSX_MIME })); return r; }
/** ลิงก์ชั่วคราวสำหรับดูตัวอย่าง PDF ก่อนดาวน์โหลด */
export async function previewFilledPdfUrl(p) { return URL.createObjectURL(new Blob([await buildFilledPdf(p)], { type: 'application/pdf' })); }
/** เติมข้อมูลลงไฟล์ Excel ต้นฉบับของบริษัท แล้วดาวน์โหลด — คืน { missing } ช่องที่ไม่พบในไฟล์ */
export async function downloadFilledTemplate(p) {
  const meta = store.state.settings.templates?.[p.workTypeId]; if (!meta) throw new Error('ยังไม่ได้นำเข้าไฟล์ฟอร์มต้นฉบับของประเภทงานนี้');
  const rec = await getFile(meta.fileId); if (!rec) throw new Error('ไม่พบไฟล์ฟอร์มต้นฉบับในเครื่องนี้ — นำเข้าไฟล์ตั้งค่าอีกครั้ง');
  const u8 = new Uint8Array(await rec.blob.arrayBuffer());
  const { bytes, missing } = await fillXlsx(u8, buildOps(meta.map, templateData(p)));
  app.download(`${safeName(p.no)}-ฟอร์ม.xlsx`, new Blob([bytes], { type: XLSX_MIME }));
  return { missing };
}
