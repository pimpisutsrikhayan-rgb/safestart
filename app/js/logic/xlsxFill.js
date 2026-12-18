// เติมข้อมูลลงไฟล์ Excel ต้นฉบับของบริษัท (.xlsx) โดยแก้เฉพาะข้อความในเซลล์ — คงเส้นขอบ ฟอนต์ โลโก้ ขนาดหน้าไว้ครบ
// ฟังก์ชันล้วน (ไม่แตะหน้าเว็บ) ทดสอบด้วย Node ได้ ตัวไฟล์ต้นฉบับไม่อยู่ใน repo — แอดมินนำเข้าเองผ่านไฟล์ตั้งค่า
import { zipStore } from './docx.js';

const dec = new TextDecoder(); const enc = new TextEncoder();

/** อ่านไฟล์ zip → [{ name, data:Uint8Array }] (รองรับ stored และ deflate) */
export async function readZip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ไฟล์ไม่ใช่ .xlsx (อ่านโครงสร้าง zip ไม่ได้)');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = [];
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('โครงสร้าง zip เสีย');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + elen + clen;
    const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true); const start = off + 30 + lnl + lel;
    const raw = u8.subarray(start, start + csize); let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else throw new Error(`รูปแบบบีบอัดที่ไม่รองรับ (${method})`);
    if (!name.endsWith('/')) out.push({ name, data });
  }
  return out;
}

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
export const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** shared strings → รายการข้อความ (รวมข้อความที่แบ่งเป็นหลาย run) */
export function parseSharedStrings(xml) {
  const out = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) out.push(unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  return out;
}

const CELL = (ref) => new RegExp(`<c r="${ref}"((?:\\s[^>]*?)?)(?:/>|>[\\s\\S]*?</c>)`);
const DOTS = /[.…]{2,}/;

/** ข้อความของเซลล์ตามไฟล์เดิม */
export function cellText(sheet, shared, ref) {
  const m = sheet.match(CELL(ref)); if (!m) return null;
  const whole = m[0]; const t = /t="([^"]+)"/.exec(m[1])?.[1]; const v = /<v>([\s\S]*?)<\/v>/.exec(whole)?.[1];
  if (t === 's') return shared[Number(v)] ?? '';
  if (t === 'inlineStr') return unesc([...whole.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
  return v === undefined ? '' : unesc(v);
}

/**
 * คำสั่งเติม: { ref:'B7', mode:'fill'|'tick'|'set', value }
 *  fill = แทนที่จุดไข่ปลาชุดแรกด้วยค่า (ไม่มีจุดก็ต่อท้าย) · tick = เปลี่ยน □ แรกเป็น ☑ · set = ใช้ค่าตามที่ให้
 */
export function applyOps(sheet, shared, ops) {
  let xml = sheet; const missing = [];
  for (const op of ops) {
    const m = xml.match(CELL(op.ref));
    if (!m) { missing.push(op.ref); continue; }
    const style = /\ss="(\d+)"/.exec(m[1])?.[0] || '';
    const old = cellText(xml, shared, op.ref) ?? '';
    let text;
    if (op.mode === 'tick') text = old.includes('□') ? old.replace('□', '☑') : '☑';
    else if (op.mode === 'set') text = String(op.value ?? '');
    else {
      if (Array.isArray(op.value)) { // หลายช่องในเซลล์เดียว (เช่น วันที่ …/…/…) แทนจุดไข่ปลาทีละชุดตามลำดับ
        let i = 0; text = old.replace(new RegExp(DOTS.source, 'g'), (m0) => { const v = String(op.value[i++] ?? '').trim(); return v ? ` ${v} ` : m0; });
      } else {
        const v = String(op.value ?? '').trim();
        if (!v) continue; // ไม่มีข้อมูล → คงช่องว่างตามต้นฉบับ
        text = DOTS.test(old) ? old.replace(DOTS, ` ${v} `) : `${old.replace(/\s+$/, '')} ${v}`;
      }
    }
    const cell = `<c r="${op.ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escXml(text)}</t></is></c>`;
    xml = xml.replace(m[0], () => cell);
  }
  return { xml, missing };
}

/** เติมไฟล์ xlsx ต้นฉบับ (Uint8Array) ด้วยคำสั่ง ops → { bytes, missing } */
export async function fillXlsx(u8, ops, sheetPath = 'xl/worksheets/sheet1.xml') {
  const files = await readZip(u8);
  const sh = files.find((f) => f.name === sheetPath); if (!sh) throw new Error('ไม่พบแผ่นงานแรกในไฟล์ Excel');
  const ssf = files.find((f) => f.name === 'xl/sharedStrings.xml');
  const shared = ssf ? parseSharedStrings(dec.decode(ssf.data)) : [];
  const { xml, missing } = applyOps(dec.decode(sh.data), shared, ops);
  sh.data = enc.encode(xml);
  return { bytes: zipStore(files.map((f) => ({ name: f.name, data: f.data }))), missing };
}
