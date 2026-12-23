// ประทับข้อมูลลงไฟล์ PDF ต้นฉบับของบริษัท ตาม "แผนที่พิกัด" (pdfMap) ที่มากับไฟล์ตั้งค่า
// ในโค้ดไม่มีข้อความ/พิกัดจริงของบริษัท — ฟังก์ชัน buildPdfOps ล้วน (ทดสอบด้วย Node ได้) ส่วน fillPdf รับไลบรารีเข้ามา
// พิกัดเป็นจุด (pt) นับจากมุมซ้ายบนของหน้า: y ของข้อความ = เส้นฐานตัวอักษร, y ของช่องติ๊ก = กึ่งกลางช่อง
import { shortDate, shortTime } from './templateFill.js';
import { parseLocal } from './dates.js';

const p2 = (n) => String(n).padStart(2, '0');
const norm = (s) => String(s || '').replace(/\s+/g, '');
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 3000;
const isPt = (v) => !!v && typeof v === 'object' && num(v.x) && num(v.y) && (v.w === undefined || num(v.w)) && (v.size === undefined || num(v.size));
/** ไล่เก็บพิกัด {x,y} ในโครงที่ซ้อนกัน */
const ptLeaves = (o) => (o && typeof o === 'object' && !('x' in o && 'y' in o) ? Object.values(o).flatMap(ptLeaves) : [o]);
const isPts = (v, n) => Array.isArray(v) && v.length === n && v.every(isPt);

/** ตรวจ pdfMap → รายการข้อผิดพลาด (ว่าง = ใช้ได้) */
export function validatePdfMap(m) {
  const e = []; if (!m || typeof m !== 'object') return ['pdfMap ต้องเป็นอ็อบเจ็กต์'];
  if (m.size !== undefined && !num(m.size)) e.push('pdfMap.size ต้องเป็นตัวเลข');
  for (const k of ['company', 'dateFrom', 'dateTo', 'phone', 'timeFrom', 'timeTo', 'place', 'desc']) if (m[k] !== undefined && !isPt(m[k])) e.push(`pdfMap.${k} ต้องเป็น {x,y}`);
  for (const k of ['workers', 'inspect']) if (m[k] !== undefined && !(Array.isArray(m[k]) && m[k].every(isPt))) e.push(`pdfMap.${k} ต้องเป็นรายการ {x,y}`);
  if (m.inspectNo !== undefined && !(Array.isArray(m.inspectNo) && m.inspectNo.every(isPt))) e.push('pdfMap.inspectNo ต้องเป็นรายการ {x,y}');
  if (m.ppe !== undefined && !(m.ppe && typeof m.ppe === 'object' && Object.values(m.ppe).every(isPt))) e.push('pdfMap.ppe ต้องเป็น {ข้อความ PPE: {x,y}}');
  if (m.sign !== undefined) {
    if (!m.sign || typeof m.sign !== 'object') e.push('pdfMap.sign ต้องเป็นอ็อบเจ็กต์');
    else for (const [k, v] of Object.entries(m.sign)) { if (/Date$/.test(k) ? !(isPts(v, 3) || isPts(v, 4)) : k === 'closeCheck' ? !isPts(v, 2) : !isPt(v)) e.push(`pdfMap.sign.${k} รูปแบบไม่ถูกต้อง`); }
  }
  if (m.confined !== undefined) {
    const c = m.confined; if (!c || typeof c !== 'object') e.push('pdfMap.confined ต้องเป็นอ็อบเจ็กต์');
    else {
      const { gas, ...rest } = c; if (!ptLeaves(rest).every(isPt)) e.push('pdfMap.confined ต้องมีแต่พิกัด {x,y}');
      if (gas !== undefined && !(gas && Array.isArray(gas.cols) && gas.cols.every(num) && gas.rows && typeof gas.rows === 'object' && Object.values(gas.rows).every(num) && (gas.timeY === undefined || num(gas.timeY)))) e.push('pdfMap.confined.gas ต้องเป็น {cols:[x…], rows:{o2:y…}, timeY}');
    }
  }
  return e;
}

/** d เหมือน buildOps (templateFill) → [{kind:'text',x,y,w,size,text} | {kind:'tick',x,y}] */
export function buildPdfOps(m, d) {
  const ops = []; const size0 = m.size || 11;
  const text = (pt, v) => { const t = String(v ?? '').trim(); if (pt && t) ops.push({ kind: 'text', x: pt.x, y: pt.y, w: pt.w, size: pt.size || size0, text: t }); };
  const tick = (pt) => { if (pt) ops.push({ kind: 'tick', x: pt.x, y: pt.y }); };
  text(m.company, d.company); text(m.dateFrom, shortDate(d.start)); text(m.dateTo, shortDate(d.end)); text(m.phone, d.phone);
  text(m.timeFrom, shortTime(d.start)); text(m.timeTo, shortTime(d.end)); text(m.place, d.place); text(m.desc, d.desc);
  (m.workers || []).forEach((pt, i) => text(pt, (d.workers || [])[i]));
  (m.inspect || []).forEach((pt, i) => { if ((d.inspectYes || [])[i]) tick(pt); });
  const want = new Set((d.ppeTexts || []).map(norm));
  for (const [t, pt] of Object.entries(m.ppe || {})) if (want.has(norm(t))) tick(pt);
  const s = m.sign || {};
  const dated = (pts, at, pos) => { const dt = parseLocal(at); if (!pts || !dt) return; const vals = [p2(dt.getDate()), p2(dt.getMonth() + 1), String(dt.getFullYear() + 543)]; if (pts.length === 4) { text(pts[0], pos); pts = pts.slice(1); } vals.forEach((v, i) => text(pts[i], v)); }; // 4 พิกัด = [ตำแหน่ง, วว, ดด, ปปปป]
  text(s.requesterPos, d.requesterPos); text(s.ownerPos, d.ownerPos); text(s.safetyPos, d.safetyPos); // ตำแหน่งแบบแยกบรรทัด
  text(s.requesterName, d.requester); dated(s.requesterDate, d.requesterAt, d.requesterPos);
  text(s.ownerName, d.owner); dated(s.ownerDate, d.ownerAt, d.ownerPos);
  text(s.safetyName, d.safety); dated(s.safetyDate, d.safetyAt, d.safetyPos);
  text(s.closeRequester, d.closeBy); text(s.closeSafety, d.closedBy);
  if (s.closeCheck && d.closedAt) { text(s.closeCheck[0], shortDate(d.closedAt)); text(s.closeCheck[1], shortTime(d.closedAt)); }
  if (m.confined && d.confined) ops.push(...confinedPdfOps(m.confined, d.confined, size0));
  return ops;
}

const GAS_KEYS = ['o2', 'co', 'h2s', 'lel', 'other1', 'other2', 'other3'];
/** งานอับอากาศ → คำสั่งประทับ (ค่าก๊าซ: ครั้งที่ 1 = คอลัมน์ "ก่อนทำงาน", ครั้งต่อไปเรียงไปทางขวา) */
export function confinedPdfOps(m, c, size0 = 11) {
  const ops = []; const text = (pt, v, size) => { const t = String(v ?? '').trim(); if (pt && t) ops.push({ kind: 'text', x: pt.x, y: pt.y, w: pt.w, size: pt.size || size || size0, text: t }); };
  const tick = (pt) => { if (pt) ops.push({ kind: 'tick', x: pt.x, y: pt.y }); };
  text(m.grantor, c.grantor); text(m.supervisor, c.supervisor);
  (m.assistants || []).forEach((pt, i) => text(pt, (c.assistants || [])[i]));
  (c.certs || []).forEach((ok, i) => { if (ok) tick((m.certPass || [])[i]); else if (c.decided) tick((m.certFail || [])[i]); });
  for (const g of ['ppe', 'rescue', 'safety']) (m.checks?.[g] || []).forEach((cell, i) => { const ok = (c.checks?.[g] || [])[i]; if (ok) tick(cell.yes); else if (c.decided) tick(cell.no); });
  text(m.sign?.owner, c.signOwner); text(m.sign?.supervisor, c.supervisor); text(m.sign?.safety, c.signSafety);
  const gas = m.gas;
  if (gas) (c.readings || []).slice(0, gas.cols.length).forEach((r, i) => {
    const x = gas.cols[i]; const w = gas.colW || 22;
    if (i > 0 && gas.timeY) text({ x: x + 0.5, y: gas.timeY, w: 12, size: 5.5 }, shortTime(r.time).replace(/^0/, ''));
    GAS_KEYS.forEach((k) => { const v = String(r[k] ?? '').trim(); if (v && gas.rows[k] !== undefined) text({ x: x - Math.min(w, 4 + v.length * 2) / 2, y: gas.rows[k], w, size: 7 }, v); });
  });
  return ops;
}

/** ตัดข้อความเป็นบรรทัดตามความกว้าง (วัดด้วย measure) ไม่เกิน maxLines — บรรทัดสุดท้ายที่ล้นตัดแล้วต่อ "…" */
export function wrapText(text, measure, maxW, maxLines) {
  const lines = []; let cur = '';
  for (const ch of String(text)) {
    if (!cur || measure(cur + ch) <= maxW) { cur += ch; continue; }
    if (lines.length === maxLines - 1) { let t = cur; while (t && measure(t + '…') > maxW) t = t.slice(0, -1); return [...lines, t + '…']; }
    lines.push(cur.trimEnd()); cur = ch.trimStart();
  }
  return [...lines, cur];
}

const isThai = (ch) => /[\u0E00-\u0E7F]/.test(ch);
/** แบ่งข้อความเป็นช่วงไทย/อื่น ๆ (ฟอนต์ที่แนบมาแยกชุดอักษร ไทย กับ ละติน) */
export const splitRuns = (s) => { const out = []; for (const ch of s) { const t = isThai(ch); if (out.length && out[out.length - 1].thai === t) out[out.length - 1].s += ch; else out.push({ thai: t, s: ch }); } return out; };

/**
 * ประทับลง PDF  lib = { PDFDocument, rgb, fontkit, ops: {beginText,endText,setFontAndSize,setTextMatrix,showText,setFillingColor}, PDFHexString }
 * fonts = { thai: Uint8Array(TTF), latin: Uint8Array(TTF) } — คืน { bytes }
 * วางทีละ glyph ตามตำแหน่งที่ fontkit คำนวณ (GPOS) เพื่อให้สระ/วรรณยุกต์ไทยซ้อนกันถูกที่
 */
export async function fillPdf(pdfBytes, ops, lib, fonts) {
  const { PDFDocument, rgb, PDFHexString, ops: O } = lib; const doc = await PDFDocument.load(pdfBytes); doc.registerFontkit(lib.fontkit);
  const mk = async (bytes) => ({ pdf: await doc.embedFont(bytes, { subset: false }), fk: lib.fontkit.create(bytes) });
  const F = { thai: await mk(fonts.thai), latin: await mk(fonts.latin) };
  const page = doc.getPages()[0]; const H = page.getHeight(); const ink = rgb(0.05, 0.1, 0.45);
  const layout = (r) => { const f = F[r.thai ? 'thai' : 'latin']; const l = f.fk.layout(r.s); return { f, l, k: 1 / f.fk.unitsPerEm }; };
  const widthOf = (runs, size) => runs.reduce((a, r) => { const { l, k } = layout(r); return a + l.positions.reduce((s, p) => s + p.xAdvance, 0) * k * size; }, 0);
  for (const o of ops) {
    if (o.kind === 'tick') { // ✓ วาดด้วยเส้น ไม่พึ่งฟอนต์
      const s = 4.2; const y = H - o.y;
      page.drawLine({ start: { x: o.x - s, y: y + 0.2 * s }, end: { x: o.x - s * 0.35, y: y - s * 0.75 }, thickness: 1.5, color: ink });
      page.drawLine({ start: { x: o.x - s * 0.35, y: y - s * 0.75 }, end: { x: o.x + s, y: y + s * 0.95 }, thickness: 1.5, color: ink });
      continue;
    }
    const draw = (str, y, size) => {
      let x = o.x;
      for (const r of splitRuns(str)) {
        const { f, l, k } = layout(r); page.setFont(f.pdf);
        l.glyphs.forEach((g, i) => {
          const p = l.positions[i]; const gx = x + p.xOffset * k * size; const gy = H - y + p.yOffset * k * size;
          page.pushOperators(O.beginText(), O.setFillingColor(ink), O.setFontAndSize(page.fontKey, size), O.setTextMatrix(1, 0, 0, 1, gx, gy), O.showText(PDFHexString.of(g.id.toString(16).padStart(4, '0'))), O.endText());
          x += p.xAdvance * k * size;
        });
      }
    };
    const runs = splitRuns(o.text); let size = o.size; const w0 = widthOf(runs, size);
    if (o.maxLines > 1 && o.w) { // ช่องแคบ: ย่อไม่ต่ำกว่า 6.5 ก่อน ถ้ายังล้นให้ตัดเป็นสองบรรทัดตัวเล็ก (ล้นอีกตัดด้วย …)
      const fit = size * o.w / w0;
      if (w0 <= o.w) draw(o.text, o.y, size);
      else if (fit >= 6.5) draw(o.text, o.y, fit);
      else { const s2 = 6.2; const lines = wrapText(o.text, (s) => widthOf(splitRuns(s), s2), o.w, o.maxLines); lines.forEach((ln, i) => draw(ln, o.y - 3.7 + i * 6.4, s2)); }
      continue;
    }
    if (o.w && w0 > o.w) size = Math.max(6, size * o.w / w0);
    draw(o.text, o.y, size);
  }
  return { bytes: await doc.save() };
}
