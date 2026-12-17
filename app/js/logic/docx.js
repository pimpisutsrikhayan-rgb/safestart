// สร้างไฟล์ Word (.docx) ในเบราว์เซอร์ ไม่ใช้ไลบรารีภายนอก: .docx คือไฟล์ zip ของ XML
// ฟังก์ชันล้วน (ข้อความเข้า → ไบต์ออก) ทดสอบด้วย Node ได้  doc = โมเดลจาก logic/exportPermit.js

const enc = new TextEncoder();
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// ---------- zip (แบบ store ไม่บีบอัด) ----------
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** files: [{ name, data: string|Uint8Array }] → Uint8Array ของไฟล์ zip */
export function zipStore(files, now = new Date()) {
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name); const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)]; const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0)); let o = 0;
  for (const x of all) { out.set(x, o); o += x.length; }
  return out;
}

// ---------- WordprocessingML ----------
const FONT = '<w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma" w:eastAsia="Tahoma"/>';
const run = (t, o = {}) => `<w:r><w:rPr>${FONT}${o.b ? '<w:b/><w:bCs/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${o.sz || 21}"/><w:szCs w:val="${o.sz || 21}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (t, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}<w:spacing w:before="${o.before ?? 40}" w:after="${o.after ?? 40}"/>${o.keep ? '<w:keepNext/>' : ''}</w:pPr>${run(t, o)}</w:p>`;
const cell = (t, w, o = {}) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ''}</w:tcPr>${String(t ?? '') === '' ? '<w:p/>' : String(t).split('\n').map((ln) => para(ln, { b: o.b, before: 20, after: 20, sz: 19 })).join('')}</w:tc>`;
const BORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="9AA7B5"/>`).join('');
const PAGE_W = 9638; // ความกว้างพื้นที่พิมพ์ A4 (twips) เมื่อขอบ 1.5 ซม. ซ้ายขวา — ปัดเพื่อความเรียบง่าย

function table(head, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0); const ws = widths.map((w) => Math.round((w / total) * PAGE_W));
  const tr = (cells, o) => `<w:tr>${o?.header ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells.map((c, i) => cell(c, ws[i], o)).join('')}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${PAGE_W}" w:type="dxa"/><w:tblBorders>${BORDER}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${ws.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tr(head, { header: true, b: true, fill: 'DCEBFA' })}${rows.map((r) => tr(r)).join('')}</w:tbl>`;
}
const colWidths = (head, rows) => head.map((h, c) => Math.min(40, Math.max(6, ...[h, ...rows.map((r) => r[c])].map((v) => Math.min(40, [...String(v ?? '')].length)))));

export function docToXml(doc) {
  const body = [];
  body.push(para(doc.title, { style: 'Title', sz: 36, b: true, color: '17406B', after: 60 }));
  if (doc.subtitle) body.push(para(doc.subtitle, { color: '5B6B7B', after: 160 }));
  for (const sec of doc.sections) {
    const has = (sec.kv && sec.kv.length) || (sec.table && sec.table.rows.length) || (sec.notes && sec.notes.length);
    if (!has) continue;
    body.push(para(sec.heading, { style: 'Heading1', sz: 26, b: true, color: '17406B', before: 220, after: 80, keep: true }));
    if (sec.kv?.length) body.push(table(['หัวข้อ', 'รายละเอียด'], sec.kv, [28, 72]));
    if (sec.kv?.length && sec.table) body.push(para('', { after: 60 }));
    if (sec.table) body.push(sec.table.rows.length ? table(sec.table.head, sec.table.rows, colWidths(sec.table.head, sec.table.rows)) : para('ยังไม่มีข้อมูล', { color: '5B6B7B' }));
    for (const n of sec.notes || []) body.push(para(n, { sz: 19 }));
  }
  if (doc.footer) body.push(para(doc.footer, { color: '5B6B7B', sz: 18, before: 240 }));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="1134" w:bottom="850" w:left="1134" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${FONT}<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="th-TH" w:eastAsia="th-TH" w:bidi="th-TH"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`;
const CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
const DOC_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';

/** doc → ไบต์ของไฟล์ .docx */
export function buildDocx(doc, now = new Date()) {
  return zipStore([
    { name: '[Content_Types].xml', data: CT }, { name: '_rels/.rels', data: RELS },
    { name: 'word/document.xml', data: docToXml(doc) }, { name: 'word/styles.xml', data: STYLES }, { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
  ], now);
}
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
