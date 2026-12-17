// สร้างไฟล์ mockup 3 สไตล์จากเนื้อหาชุดเดียว (ข้อมูลทั้งหมดเป็นข้อมูลสมมติ)
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../mockups/', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const sprite = read('src/sprite.svg.html');
const baseCss = read('src/base.css');

const ic = (id, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const badge = (cls, icon, text) => `<span class="badge ${cls}">${ic(icon)}<span>${text}</span></span>`;
const rk = (cls, text) => `<span class="badge ${cls}">${ic('alert')}<span>${text}</span></span>`;

// risk matrix 5x5 — ค่าตั้งต้นสำหรับสาธิตเท่านั้น (ยังไม่ใช่เกณฑ์ของบริษัท)
const band = (s) => (s <= 4 ? 'rk-low' : s <= 9 ? 'rk-mid' : s <= 14 ? 'rk-high' : 'rk-xhigh');
let matrix = '<div class="matrix" role="img" aria-label="ตาราง risk matrix 5 คูณ 5 ค่าตั้งต้น">';
for (let l = 5; l >= 1; l--) for (let s = 1; s <= 5; s++) matrix += `<span class="${band(l * s)}">${l * s}</span>`;
matrix += '</div>';

const flight = (labels, current) => `<ol class="flight" aria-label="ความคืบหน้า">${labels.map((t, i) => {
  const st = i < current ? 'done' : i === current ? 'now' : 'next';
  const inner = st === 'done' ? ic('check') : st === 'now' ? ic('plane') : '';
  return `<li class="${st}"><span class="node">${inner}</span><span class="lbl">${t}</span></li>`;
}).join('')}</ol>`;

const topbar = (role) => `
<header class="topbar">
  <div class="brand"><span class="mark">${ic('plane')}</span><span class="brand-t"><b>อุ่นใจ</b> SafeStart</span></div>
  <span class="role">${ic('user')}<span>${role}</span></span>
</header>
<div class="draftbar">${ic('alert')}<span>ต้นแบบ · ข้อมูลสมมติ · เนื้อหาความเสี่ยงเป็นฉบับร่าง จป. ต้องตรวจก่อนใช้</span></div>`;

const tabs = (active) => `
<nav class="tabbar" aria-label="เมนูหลัก">
  ${[['home', 'หน้าแรก'], ['clip', 'ใบอนุญาต'], ['shield', 'คลังความเสี่ยง'], ['bell', 'แจ้งเตือน']].map(([i, t], n) =>
    `<a class="${n === active ? 'on' : ''}" href="#">${ic(i)}<span>${t}</span></a>`).join('')}
</nav>`;

const dashboard = `
<section class="phone" aria-label="ตัวอย่างหน้าแรก">
  <div class="phone-label">1 · หน้าแรก / Dashboard</div>
  <div class="app">
    ${topbar('จป. (ตัวอย่าง)')}
    <main>
      <div class="hello"><p class="small">วันจันทร์ที่ 18 ม.ค. 2570</p><h1>สวัสดี ภาพรวมวันนี้</h1></div>
      <div class="kpis">
        <a class="kpi k-run" href="#">${ic('plane', 'big')}<b>3</b><span>งานที่กำลังทำ</span></a>
        <a class="kpi k-wait" href="#">${ic('clock', 'big')}<b>5</b><span>รออนุมัติ</span></a>
        <a class="kpi k-risk" href="#">${ic('alert', 'big')}<b>2</b><span>ความเสี่ยงสูงที่ยังเปิด</span></a>
        <a class="kpi k-rev" href="#">${ic('cal', 'big')}<b>4</b><span>ใกล้รอบทบทวน</span></a>
      </div>
      <h2>รอคุณอนุมัติ</h2>
      <ul class="rows">
        <li><a href="#"><span class="r-ic">${ic('bolt')}</span><span class="r-t"><b>งานซ่อมไฟฟ้า</b><small>ห้องแช่เย็น 2 · ผู้รับเหมา ตัวอย่างช่าง</small></span>${badge('st-wait', 'clock', 'รอ จป.')}</a></li>
        <li><a href="#"><span class="r-ic">${ic('ladder')}</span><span class="r-t"><b>งานที่สูง</b><small>คลังภาชนะ · ผู้รับเหมา ตัวอย่างหลังคา</small></span>${badge('st-wait', 'clock', 'รอเจ้าของพื้นที่')}</a></li>
      </ul>
      <h2>ความเสี่ยงสูงที่ยังเปิด</h2>
      <ul class="rows">
        <li><a href="#"><span class="r-ic">${ic('flame')}</span><span class="r-t"><b>งานเชื่อมท่อ · ความเสี่ยงคงเหลือ</b><small>ผู้รับผิดชอบ: ตัวอย่าง ก. · ครบกำหนด 25 ม.ค.</small></span>${rk('rk-high', 'สูง')}</a></li>
      </ul>
      <div class="matrix-card"><div><h2>Risk matrix</h2><p class="small">ค่าตั้งต้นสำหรับสาธิต ยังไม่ใช่เกณฑ์ของบริษัท แอดมินแก้ได้</p><div class="legend">${rk('rk-low', 'ต่ำ')}${rk('rk-mid', 'ปานกลาง')}${rk('rk-high', 'สูง')}${rk('rk-xhigh', 'สูงมาก')}</div></div>${matrix}</div>
      <a class="btn primary" href="#">${ic('plus')}<span>ยื่นขอใบอนุญาตใหม่</span></a>
    </main>
    ${tabs(0)}
  </div>
</section>`;

const pass = `
<section class="phone" aria-label="ตัวอย่างใบอนุญาต">
  <div class="phone-label">2 · ใบอนุญาตแบบ boarding pass</div>
  <div class="app">
    ${topbar('เจ้าของพื้นที่ (ตัวอย่าง)')}
    <main>
      <article class="pass">
        <div class="pass-head"><span class="kicker">ใบอนุญาตทำงาน<span class="en"> · WORK PERMIT</span></span>${badge('st-ok', 'check', 'กำลังทำงาน')}</div>
        <div class="route">
          <div class="from"><small>ผู้รับเหมา</small><strong>ตัวอย่างช่าง</strong><span>คนงาน 4 คน</span></div>
          <div class="via">${ic('plane')}</div>
          <div class="to"><small>พื้นที่</small><strong>ห้องแช่เย็น 2</strong><span>งานซ่อมไฟฟ้า</span></div>
        </div>
        ${flight(['ยื่นคำขอ', 'เจ้าของพื้นที่', 'จป.', 'ทำงาน', 'ปิดงาน'], 3)}
        <dl class="meta">
          <div><dt>วันที่</dt><dd>18 ม.ค. 2570</dd></div>
          <div><dt>เวลา</dt><dd>08:00–17:00</dd></div>
          <div><dt>เลขที่</dt><dd>PTW-DEMO-0001</dd></div>
          <div><dt>แบบประเมิน</dt><dd>JSA ไฟฟ้า (ร่าง)</dd></div>
        </dl>
        <div class="tear" aria-hidden="true"></div>
        <div class="stub">
          <img src="qr.svg" alt="QR ตัวอย่างสำหรับตรวจสถานะใบอนุญาต" width="104" height="104">
          <div><p><b>สแกนเพื่อตรวจสถานะ</b></p><p class="small">หมดอายุอัตโนมัติ 17:00 น.</p><p class="small">คิวอาร์นี้เป็นตัวอย่าง ไม่ใช่ลิงก์จริง</p></div>
        </div>
      </article>
      <h2>เช็กลิสต์ความปลอดภัยอาหาร</h2>
      <ul class="checks">
        <li>${ic('check')}<span>สุขลักษณะผู้เข้าพื้นที่</span></li>
        <li>${ic('check')}<span>กั้นพื้นที่แล้ว</span></li>
        <li>${ic('check')}<span>ไม่มีสิ่งแปลกปลอมตกค้าง</span></li>
        <li class="todo">${ic('clock')}<span>นับเครื่องมือออก: 11 / 12 — ยังไม่ครบ</span></li>
      </ul>
      <div class="actions two">
        <a class="btn danger" href="#">${ic('stop')}<span>สั่งหยุดงาน</span></a>
        <a class="btn primary" href="#">${ic('camera')}<span>ปิดงาน + รูป</span></a>
      </div>
      <a class="btn ghost" href="#">${ic('print')}<span>พิมพ์ / บันทึก PDF</span></a>
    </main>
    ${tabs(1)}
  </div>
</section>`;

const tile = (i, t, on) => `<button class="tile ${on ? 'on' : ''}" type="button" aria-pressed="${!!on}">${ic(i)}<span>${t}</span>${on ? ic('check', 'tick') : ''}</button>`;
const form = `
<section class="phone" aria-label="ตัวอย่างฟอร์มยื่นคำขอ">
  <div class="phone-label">3 · ฟอร์มยื่นคำขอ (ขั้นสั้น ๆ)</div>
  <div class="app">
    ${topbar('ผู้รับเหมา (ตัวอย่าง)')}
    <main>
      <p class="step-t"><b>ขั้นที่ 3 จาก 5</b> · ลักษณะงานและเวลา</p>
      ${flight(['บริษัท', 'คนงาน', 'งาน', 'ความเสี่ยง', 'ยื่น'], 2)}
      <div class="field locked"><label>พื้นที่ (มาจาก QR ที่สแกน)</label><div class="input">${ic('qr')}<span>ห้องแช่เย็น 2</span><em>ล็อกแล้ว</em></div></div>
      <div class="field"><label>ประเภทงาน</label>
        <div class="tiles">${tile('bolt', 'ไฟฟ้า', 1)}${tile('flame', 'ความร้อน/เชื่อม')}${tile('ladder', 'ที่สูง')}${tile('gauge', 'แก๊ส')}${tile('flask', 'สารเคมี')}${tile('wrench', 'ซ่อมทั่วไป')}</div></div>
      <div class="field"><label for="d">วันที่ทำงาน</label><div class="input" id="d">${ic('cal')}<span>18 ม.ค. 2570</span></div></div>
      <div class="field half"><div><label>เริ่ม</label><div class="input">${ic('clock')}<span>08:00</span></div></div><div><label>สิ้นสุด</label><div class="input">${ic('clock')}<span>17:00</span></div></div></div>
      <div class="field"><label for="t">รายละเอียดงาน</label><div class="input area" id="t"><span>เปลี่ยนสวิตช์ตู้ควบคุมคอมเพรสเซอร์ (ตัวอย่างข้อความ)</span></div></div>
      <div class="match">${ic('shield')}<div><b>พบแบบประเมินที่ตรงกับงานนี้</b><p>JSA งานซ่อมไฟฟ้า · เวอร์ชัน 0.1 (ร่าง)</p><small>ฉบับร่าง จป. ต้องตรวจก่อนใช้</small></div>${ic('chev')}</div>
      <div class="actions two sticky">
        <a class="btn ghost" href="#">${ic('file')}<span>บันทึกร่าง</span></a>
        <a class="btn primary" href="#">${ic('chev')}<span>ถัดไป</span></a>
      </div>
    </main>
    ${tabs(1)}
  </div>
</section>`;

const statuses = `
<section class="statuses" aria-label="สีสถานะพร้อมข้อความ">
  <h2>สถานะทั้งหมด (สีต้องมีข้อความและไอคอนกำกับเสมอ)</h2>
  <div class="badges">
    ${badge('st-draft', 'file', 'ร่าง')}${badge('st-wait', 'clock', 'รออนุมัติ')}${badge('st-ok', 'check', 'อนุมัติ/กำลังทำงาน')}
    ${badge('st-return', 'return', 'ตีกลับ')}${badge('st-stop', 'stop', 'สั่งหยุดงาน')}${badge('st-expired', 'clock', 'หมดอายุ')}${badge('st-closed', 'shield', 'ปิดงานแล้ว')}
  </div>
  <div class="badges">${rk('rk-low', 'ความเสี่ยงต่ำ')}${rk('rk-mid', 'ปานกลาง')}${rk('rk-high', 'สูง')}${rk('rk-xhigh', 'สูงมาก')}</div>
  <p class="small">สีส้มอุ่นใช้เป็นสีเน้นแบรนด์/ปุ่มหลักเท่านั้น ไม่ใช้เป็นสีเตือนอันตราย</p>
</section>`;

const styles = {
  a: { name: 'A · ท้องฟ้าโปร่ง', font: 'prompt', desc: 'เบา โปร่ง มุมมน ไล่สีฟ้า–ขาว ใบอนุญาตเหมือน boarding pass เต็มรูปแบบ' },
  b: { name: 'B · หน้างานชัด', font: 'ibm-plex-sans-thai', desc: 'คอนทราสต์สูง ตัวใหญ่ ขอบหนา อ่านได้ในที่สว่าง/ใส่ถุงมือ เน้นข้อความสถานะ' },
  c: { name: 'C · ครัวอบอุ่น', font: 'noto-sans-thai-looped', desc: 'โทนเขียว–ครีม ส้มอุ่นเด่น เป็นกันเอง แต่ยังดูมืออาชีพ' },
};
const fontFace = (fam, file) => [400, 500, 600, 700].flatMap((w) => [
  ['thai', 'U+0E01-0E5B,U+200B-200D,U+25CC'],
  ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'],
].map(([s, r]) => `@font-face{font-family:'${fam}';font-weight:${w};font-display:swap;src:url(fonts/${file}-${s}-${w}-normal.woff2) format('woff2');unicode-range:${r}}`)).join('\n');

for (const [k, s] of Object.entries(styles)) {
  const css = read(`src/style-${k}.css`);
  const html = `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>อุ่นใจ SafeStart — ตัวอย่างสไตล์ ${s.name}</title>
<style>
${fontFace('UFont', s.font)}
${baseCss}
${css}
</style>
</head>
<body class="style-${k}">
${sprite}
<header class="page-head"><a class="back" href="index.html">← กลับไปเลือกสไตล์</a><h1>อุ่นใจ SafeStart · สไตล์ ${s.name}</h1><p>${s.desc}. ทุกหน้าเป็นภาพตัวอย่าง ข้อมูลสมมติทั้งหมด</p></header>
<div class="stage">${dashboard}${pass}${form}</div>
${statuses}
</body>
</html>`;
  writeFileSync(new URL(`style-${k}.html`, root), html);
}
console.log('built');
