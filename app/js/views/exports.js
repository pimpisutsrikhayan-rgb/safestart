// ปุ่มดาวน์โหลดเอกสารจากใบอนุญาต: Excel (.xlsx) และ Word (.docx) — สร้างในเบราว์เซอร์ ไม่ส่งข้อมูลออกไปที่ไหน
// PDF ใช้ปุ่ม "พิมพ์ / บันทึกเป็น PDF" ของเบราว์เซอร์ (หน้าพิมพ์ตามโครงฟอร์ม)
import { store } from '../data/store.js';
import { app } from '../app.js';
import { STATUS, ACTION_LABEL, effectiveStatus, inductionOf } from '../logic/permit.js';
import { permitDoc, docToSheets, PERMIT_LIST_HEAD, permitListRows } from '../logic/exportPermit.js';
import { buildDocx, DOCX_MIME } from '../logic/docx.js';
import { maps } from './common.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const safeName = (s) => String(s || 'ใบอนุญาต').replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 60);

export function docFor(p) {
  const S = store.state; const m = maps();
  return permitDoc(p, { area: m.area[p.areaId], wt: m.wt[p.workTypeId], statusLabel: STATUS[effectiveStatus(p)].label, settings: S.settings, preItems: S.settings.checklists.pre, actionLabel: (a) => ACTION_LABEL[a] });
}
export async function downloadPermitXlsx(p) {
  const X = await app.xlsx(); const wb = X.utils.book_new();
  for (const sh of docToSheets(docFor(p))) { const ws = X.utils.aoa_to_sheet(sh.aoa); ws['!cols'] = sh.widths.map((wch) => ({ wch })); X.utils.book_append_sheet(wb, ws, sh.name); }
  app.download(`${safeName(p.no)}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME }));
}
export function downloadPermitDocx(p) { app.download(`${safeName(p.no)}.docx`, new Blob([buildDocx(docFor(p))], { type: DOCX_MIME })); }
/** ตารางรวมหลายใบ (1 แถวต่อ 1 ใบ) สำหรับเก็บข้อมูลก่อน–หลัง */
export async function downloadListXlsx(permits, name = 'safestart-permits') {
  const X = await app.xlsx(); const S = store.state; const m = maps(); const I = inductionOf(S.settings.induction);
  const rows = permitListRows(permits, m, (p) => STATUS[effectiveStatus(p)].label, I);
  const ws = X.utils.aoa_to_sheet([PERMIT_LIST_HEAD, ...rows]); ws['!cols'] = PERMIT_LIST_HEAD.map((h) => ({ wch: Math.max(12, [...h].length + 2) }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'ใบอนุญาต');
  app.download(`${name}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: XLSX_MIME }));
}
