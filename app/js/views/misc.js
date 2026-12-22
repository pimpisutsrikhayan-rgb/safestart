import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, ic, esc } from '../ui.js';
import { ROLES } from '../logic/permit.js';
import { fmtDateTime, fmtDate } from '../logic/dates.js';
import { toCsv } from '../logic/csv.js';
import { newId, DEMO_USERS } from '../data/seed.js';
import { persistence } from '../data/store.js';
import { maps } from './common.js';

export function menu({ user }) {
  const link = (href, icon, t, s) => html`<a class="item" href="${href}"><span class="ico">${ic(icon)}</span><span class="tx"><b>${t}</b><small>${s}</small></span><span class="go">${ic('chev')}</span></a>`;
  const items = [];
  if (['safety', 'admin'].includes(user.role)) items.push(link('#/jsa/import', 'upload', 'นำเข้า JSA จาก Excel', 'ดาวน์โหลดแม่แบบ ตรวจไฟล์ ก่อนบันทึก'));
  if (user.role === 'admin') items.push(link('#/admin', 'settings', 'ตั้งค่าระบบ', 'เกณฑ์คะแนน พื้นที่ เช็กลิสต์ สำรองข้อมูล'), link('#/admin/qr', 'qr', 'QR ประจำพื้นที่', 'พิมพ์ติดที่ทางเข้า'));
  if (['admin', 'safety', 'executive'].includes(user.role)) items.push(link('#/archive', 'file', 'แฟ้มเอกสาร', 'ใบที่ปิดงานแล้ว จัดตามเดือน ดาวน์โหลด ZIP เก็บสำรอง'));
  if (['admin', 'safety', 'executive'].includes(user.role)) items.push(link('#/audit', 'clock', 'ประวัติการแก้ไข', 'ใครทำอะไร เมื่อไร'));
  items.push(link('#/sources', 'book', 'แหล่งอ้างอิง', 'กฎหมาย/มาตรฐานที่ จป. ตรวจสอบแล้ว'), link('#/pdpa', 'lock', 'ข้อมูลส่วนบุคคล (PDPA)', 'เก็บอะไร ใช้ทำอะไร สิทธิของเจ้าของข้อมูล'), link('#/next', 'plane', 'เฟสถัดไป', 'สิ่งที่ยังไม่อยู่ในรอบแรก'));
  return { html: html`<div class="page-h"><h1>เมนู</h1></div><div class="list menu">${items}</div>
    <div class="section-h"><h2>ต้นแบบนี้</h2></div><div class="card stack">
      <p>บทบาทปัจจุบัน: <b>${user.name}</b> (${ROLES[user.role]})</p>
      <button class="btn blue" id="sw">${ic('user')}<span>สลับบทบาท (สำหรับสาธิต)</span></button>
      <p class="small">ตัวสลับบทบาทมีไว้ทดลองใช้เท่านั้น ไม่ใช่ระบบล็อกอินจริง — ระบบจริงจะมีการล็อกอินและจำกัดสิทธิ์ที่ฐานข้อมูล (เฟสถัดไป)</p>
      ${persistence.ok ? '' : html`<div class="notice err">${ic('alert')}<span>เบราว์เซอร์นี้ไม่อนุญาตให้เก็บข้อมูลถาวร — ข้อมูลจะหายเมื่อปิดหน้านี้</span></div>`}</div>`,
    mount(el) { el.querySelector('#sw').addEventListener('click', () => app.openRoles()); } };
}

export function pdpa() {
  return { html: html`<a class="link" href="#/menu">← เมนู</a><div class="stack narrow" style="margin-top:10px"><h1>ข้อมูลส่วนบุคคล (PDPA)</h1>
    <div class="notice warn">${ic('alert')}<span>ข้อความร่างเพื่อประกอบการพิจารณา — ผู้รับผิดชอบด้านข้อมูลส่วนบุคคล (DPO)/ฝ่ายกฎหมายของบริษัทต้องตรวจและยืนยันก่อนใช้จริง ไม่ใช่คำปรึกษาทางกฎหมาย</span></div>
    <div class="card stack"><h2>ต้นแบบนี้เก็บข้อมูลที่ไหน</h2><p>ข้อมูลทั้งหมดเก็บในเบราว์เซอร์ของเครื่องที่คุณใช้เท่านั้น ไม่ส่งไปเซิร์ฟเวอร์ใด ๆ และเป็นข้อมูลสมมติ — ห้ามกรอกข้อมูลจริงของบุคคลในต้นแบบสาธารณะ</p></div>
    <div class="card stack"><h2>ระบบจริงจะเก็บข้อมูลอะไร</h2><ul style="padding-left:20px;list-style:disc"><li><b>ผู้รับเหมา:</b> ชื่อบริษัท ผู้ประสานงาน เบอร์โทร</li><li><b>คนงาน:</b> ชื่อ-สกุล หน้าที่ คะแนนแบบทดสอบ รูปหลักฐานผลสอบ <b>ลายเซ็น</b> และวัน-เวลาที่ลงชื่อรับทราบ (ทำใหม่ทุกครั้งที่เข้า)</li><li><b>รูปถ่ายปิดงาน:</b> ควรถ่ายพื้นที่/อุปกรณ์ ไม่ถ่ายใบหน้าบุคคลโดยไม่จำเป็น</li><li><b>บันทึกการใช้งาน:</b> ผู้ทำรายการ เวลา และสิ่งที่ทำ (ประวัติการแก้ไข)</li></ul>
      <p><b>ไม่เก็บ:</b> เลขบัตรประชาชน ข้อมูลสุขภาพรายบุคคล (เช็กลิสต์สุขลักษณะเป็นเพียงการยืนยันว่า "ผ่าน/ไม่ผ่าน" ไม่บันทึกอาการ)</p></div>
    <div class="card stack"><h2>ใช้ทำอะไร / ใครเห็น</h2><p>ใช้เพื่อควบคุมความปลอดภัยของคนและอาหารในพื้นที่ผลิต และตรวจสอบย้อนหลังเท่านั้น</p><ul style="padding-left:20px;list-style:disc"><li>ผู้รับเหมาเห็นเฉพาะใบอนุญาตของตน</li><li>ฝ่ายช่างเห็นเฉพาะพื้นที่ที่ดูแล</li><li>จป. แอดมิน เห็นทั้งหมด · ผู้บริหารดูอย่างเดียว</li><li>หน้าตรวจสถานะจาก QR ไม่แสดงรายชื่อคนงาน</li></ul></div>
    <div class="card stack"><h2>ระยะเก็บ สิทธิ และผู้ติดต่อ</h2><ul style="padding-left:20px;list-style:disc"><li>ระยะเวลาเก็บรักษา: <b>ให้บริษัท/DPO กำหนด</b> (ระบบยังไม่ได้ตั้งตัวเลข)</li><li>เจ้าของข้อมูลขอเข้าถึง แก้ไข หรือลบข้อมูลได้ผ่านแอดมิน — ระบบมีส่งออกข้อมูล (CSV/JSON) และลบได้</li><li>ผู้ติดต่อด้านข้อมูลส่วนบุคคล: <b>ให้บริษัทกำหนด</b></li></ul></div></div>` };
}

export function sources({ user }) {
  const list = store.state.sources || []; const can = ['safety', 'admin'].includes(user.role);
  return { html: html`<a class="link" href="#/menu">← เมนู</a><div class="stack narrow" style="margin-top:10px"><h1>แหล่งอ้างอิง</h1>
    <div class="notice info">${ic('book')}<span>ระบบนี้ไม่ได้อ้างอิงกฎหมายหรือตัวเลขทางกฎหมายด้วยตัวเอง — เมื่อ จป. ตรวจสอบแล้ว ให้บันทึกแหล่งที่มา (ชื่อเอกสาร เลขที่/ฉบับ วันที่ตรวจ) ไว้ที่นี่เพื่อใช้อ้างอิงในแบบประเมินและเช็กลิสต์</span></div>
    ${can ? html`<button class="btn primary" id="add">${ic('plus')}<span>เพิ่มแหล่งอ้างอิง</span></button>` : ''}
    <div class="list">${list.length ? list.map((s) => html`<div class="item" style="box-shadow:none;align-items:flex-start"><span class="ico">${ic('book')}</span><span class="tx"><b>${s.title}</b><small>${s.kind} · ${s.ref}</small><small>ใช้กับ: ${s.usedFor || '-'} · ตรวจโดย ${s.checkedBy} เมื่อ ${fmtDate(s.checkedAt)}</small></span>${can ? html`<button class="btn sm" data-del="${s.id}" type="button" aria-label="ลบ">${ic('trash')}</button>` : ''}</div>`) : html`<div class="card soft empty">ยังไม่มีรายการ${can ? ' — กดเพิ่มเมื่อ จป. ตรวจสอบแล้ว' : ''}</div>`}</div></div>`,
    mount(el) {
      el.querySelector('#add')?.addEventListener('click', () => app.ask({ title: 'เพิ่มแหล่งอ้างอิง', submit: 'บันทึก', tone: 'good',
        body: `<div class="field"><label>ชื่อเอกสาร *</label><input class="input" name="title"></div><div class="field"><label>ประเภท</label><select class="input" name="kind"><option>กฎหมาย/ประกาศ</option><option>มาตรฐาน</option><option>นโยบาย/ระเบียบบริษัท</option><option>อื่น ๆ</option></select></div><div class="field"><label>เลขที่/ฉบับ/ลิงก์ *</label><input class="input" name="ref"></div><div class="field"><label>ใช้กับเรื่อง</label><input class="input" name="used"></div>`,
        onSubmit: (f) => { if (!f.title.value.trim() || !f.ref.value.trim()) throw new Error('กรอกชื่อเอกสารและเลขที่/ลิงก์');
          const rec = { id: newId('src'), title: f.title.value.trim(), kind: f.kind.value, ref: f.ref.value.trim(), usedFor: f.used.value.trim(), checkedBy: user.name, checkedAt: new Date().toISOString().slice(0, 10) };
          store.commit({ sources: [...(store.state.sources || []), rec] }, [{ actor: user.name, role: user.role, action: 'sourceAdd', target: rec.title, note: rec.ref }]); app.refresh(); } }));
      el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => app.ask({ title: 'ลบรายการ?', submit: 'ลบ', tone: 'danger', onSubmit: () => { store.commit({ sources: store.state.sources.filter((x) => x.id !== b.dataset.del) }, [{ actor: user.name, role: user.role, action: 'sourceDel', target: b.dataset.del }]); app.refresh(); } })));
    } };
}

export function audit({ user, query }) {
  if (!['admin', 'safety', 'executive'].includes(user.role)) return noAccess('เฉพาะแอดมิน จป. และผู้บริหาร');
  const q = (query.q || '').toLowerCase(); const all = store.state.audit;
  const list = all.filter((a) => !q || [a.actor, a.action, a.target, a.note].join(' ').toLowerCase().includes(q)).slice(0, 200);
  return { html: html`<a class="link" href="#/menu">← เมนู</a><div class="page-h row-flex" style="margin-top:8px"><h1 class="grow">ประวัติการแก้ไข</h1>${user.role !== 'executive' ? html`<button class="btn sm" id="ex">${ic('download')}<span>ส่งออก CSV</span></button>` : ''}</div>
    <p class="small" style="margin-bottom:8px">บันทึกอัตโนมัติทุกการเปลี่ยนแปลง (ล่าสุดก่อน แสดง 200 รายการแรก จากทั้งหมด ${all.length})</p>
    <div class="field"><label class="sr" for="q">ค้นหา</label><input class="input" id="q" type="search" placeholder="ค้นหา ผู้ทำ / การกระทำ / เป้าหมาย" value="${query.q || ''}"></div>
    <div class="list">${list.map((a) => html`<div class="item" style="box-shadow:none;align-items:flex-start;min-height:0"><span class="tx"><b>${a.action} · ${a.target}</b><small>${fmtDateTime(a.ts)} · ${a.actor}${a.note ? ' — ' + a.note : ''}</small></span></div>`)}</div>`,
    mount(el) { el.querySelector('#q').addEventListener('change', (e) => app.nav(`/audit?q=${encodeURIComponent(e.target.value)}`));
      el.querySelector('#ex')?.addEventListener('click', () => app.download('safestart-audit-log.csv', toCsv([['เวลา', 'ผู้ทำ', 'บทบาท', 'การกระทำ', 'เป้าหมาย', 'หมายเหตุ'], ...all.map((a) => [a.ts, a.actor, a.role, a.action, a.target, a.note])]), 'text/csv;charset=utf-8')); } };
}

/** แฟ้มเอกสาร: ใบที่ปิดงานแล้ว จัดตามเดือน → ค้นหา → ดาวน์โหลด ZIP ต่อใบ/ต่อเดือน (เก็บสำรองในเครื่องจริง) */
export function archive({ user, query }) {
  if (!['admin', 'safety', 'executive'].includes(user.role)) return noAccess('เฉพาะแอดมิน จป. และผู้บริหาร');
  const q = (query.q || '').trim().toLowerCase(); const m = maps(); const THAI = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const when = (p) => (p.closedAt || p.end || p.submittedAt || '').slice(0, 7);
  const label = (k) => (k ? `${THAI[Number(k.slice(5, 7)) - 1]} ${Number(k.slice(0, 4)) + 543}` : 'ไม่ระบุเดือน');
  const hit = (p) => !q || [p.no, p.company?.name, m.area[p.areaId]?.name, m.wt[p.workTypeId]?.name].join(' ').toLowerCase().includes(q);
  const closed = store.state.permits.filter((p) => p.status === 'closed' && hit(p)).sort((a, b) => when(b).localeCompare(when(a)) || b.no.localeCompare(a.no));
  const groups = new Map(); for (const p of closed) { const k = when(p); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const canZip = user.role !== 'executive';
  return { html: html`<a class="link" href="#/menu">← เมนู</a><div class="page-h" style="margin-top:8px"><h1>แฟ้มเอกสาร</h1><p class="small">ใบที่ปิดงานแล้ว จัดตามเดือน — แต่ละใบมีฟอร์มบริษัท (PDF/Excel) ข้อมูลทั้งหมด และรูปหลังเสร็จงาน · ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้ กด ZIP เก็บสำรองเป็นประจำ</p></div>
    <div class="field"><label class="sr" for="q">ค้นหา</label><input class="input" id="q" type="search" placeholder="ค้นหา เลขที่ใบ / บริษัท / พื้นที่ / ประเภทงาน" value="${esc(query.q || '')}"></div>
    ${groups.size ? [...groups.entries()].map(([k, list]) => html`<div class="stack" style="margin-top:14px"><div class="row-flex"><h2 class="grow" style="margin:0">${label(k)} <small class="muted">· ${list.length} ใบ</small></h2>${canZip ? html`<button class="btn sm" data-zipm="${k}">${ic('file')}<span>ZIP ทั้งเดือน</span></button>` : ''}</div>
      <div class="list">${list.map((p) => html`<div class="item" style="box-shadow:none"><a class="tx" href="#/permit/${p.id}" style="flex:1"><b>${p.no} · งาน${m.wt[p.workTypeId]?.name || ''}</b><small>${esc(p.company?.name || '')} · ${m.area[p.areaId]?.name || ''}</small></a>${canZip ? html`<button class="btn sm" data-zip="${p.id}" aria-label="ดาวน์โหลด ZIP ${p.no}">${ic('file')}<span>ZIP</span></button>` : ''}</div>`)}</div></div>`) : html`<div class="card soft empty">ยังไม่มีใบที่ปิดงานแล้ว${q ? ' ที่ตรงกับคำค้น' : ''}</div>`}`,
    mount(el) {
      el.querySelector('#q').addEventListener('change', (e) => app.nav(`/archive?q=${encodeURIComponent(e.target.value)}`));
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-zip],[data-zipm]'); if (!b) return;
        try { const X = await import('./exports.js'); b.disabled = true;
          if (b.dataset.zip) { const p = closed.find((x) => x.id === b.dataset.zip); await X.downloadPermitZip(p); store.audit(user, 'export', p.no, 'แฟ้มเอกสาร ZIP'); }
          else { const list = groups.get(b.dataset.zipm); await X.downloadPermitsZip(list, `แฟ้มเอกสาร-${label(b.dataset.zipm)}`); store.audit(user, 'export', label(b.dataset.zipm), `แฟ้มเอกสาร ZIP ${list.length} ใบ`); }
          app.toast('ดาวน์โหลดแล้ว'); } catch (x) { app.toast(x.message || 'ดาวน์โหลดไม่สำเร็จ', 'err'); } finally { b.disabled = false; }
      }); } };
}

export function next() {
  const rows = [
    ['ทำแล้วในรอบแรก', 'st-ok', 'check', ['ยื่น/อนุมัติ/ตีกลับ/สั่งหยุด/ปิดงานพร้อมรูป/หมดอายุอัตโนมัติ', 'ใบอนุญาตแบบ boarding pass + QR + พิมพ์ PDF', 'เช็กลิสต์ความปลอดภัยอาหาร + นับเครื่องมือเข้า–ออก', 'นำเข้า JSA จาก Excel/CSV พร้อมแจ้งแถวที่ผิด', 'Dashboard, risk matrix, ประวัติการแก้ไข, ส่งออก/สำรองข้อมูล']],
    ['เฟสถัดไป', 'st-wait', 'clock', ['ฐานข้อมูลจริง + ล็อกอิน + จำกัดสิทธิ์ตามบทบาท (ต้องผ่านพี่เลี้ยง/IT/DPO ก่อน)', 'แบบประเมินประเภทอื่น: ความร้อน ไฟฟ้า ที่สูง แก๊ส สารเคมี และการยศาสตร์ (REBA/RULA)', 'กรอกประเมินใหม่ในระบบ (ไม่ต้องนำเข้าไฟล์) และเวอร์ชัน/เปรียบเทียบเวอร์ชันเต็มรูปแบบ', 'แนบ PDF/Word เดิมและค้นจากชื่อ แผนก ประเภทงาน', 'เตือนรอบทบทวนอัตโนมัติ (แจ้งเตือน)', 'หน้าคำนวณความคุ้มทุน: ก่อน–หลัง ROI ระยะคืนทุน (แยกมูลค่าเวลาออกจากเงินที่ลดได้จริง)']],
  ];
  return { html: html`<a class="link" href="#/menu">← เมนู</a><div class="stack narrow" style="margin-top:10px"><h1>เฟสถัดไป</h1>${rows.map(([t, c, i, l]) => html`<div class="card stack"><span class="badge ${c}" style="align-self:flex-start">${ic(i)}<span>${t}</span></span><ul style="padding-left:20px;list-style:disc">${l.map((x) => html`<li>${x}</li>`)}</ul></div>`)}</div>` };
}
