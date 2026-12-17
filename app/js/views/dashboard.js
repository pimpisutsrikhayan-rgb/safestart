import { store } from '../data/store.js';
import { html, ic } from '../ui.js';
import { computeDashboard } from '../logic/dashboard.js';
import { effectiveStatus, ROLES } from '../logic/permit.js';
import { fmtDate, daysUntil } from '../logic/dates.js';
import { permitItem, matrixView, empty, jsaItem } from './common.js';

export function dashboard({ user }) {
  const now = new Date(); const s = store.state;
  const d = computeDashboard({ permits: s.permits, jsas: s.jsas, matrix: s.settings.matrix, settings: s.settings }, user, now);
  const mine = d.mineToAct.slice(0, 5);
  const jsaById = Object.fromEntries(s.jsas.map((j) => [j.id, j]));
  return {
    html: html`<div class="page-h"><p class="small">${fmtDate(new Date().toISOString().slice(0, 10))} · ${ROLES[user.role]}</p><h1>สวัสดี ${user.name.split(' ')[0]}</h1></div>
      ${user.role === 'contractor' ? html`<a class="btn primary" href="#/permit/new" style="margin-bottom:14px">${ic('plus')}<span>ยื่นขอใบอนุญาตใหม่</span></a>` : ''}
      <div class="kpis">
        <a class="kpi k-run" href="#/permits?f=running"><span class="ico">${ic('plane')}</span><b>${d.running.length}</b><span class="t">งานที่กำลังทำ</span></a>
        <a class="kpi k-wait" href="#/permits?f=waiting"><span class="ico">${ic('clock')}</span><b>${d.waiting.length}</b><span class="t">รออนุมัติ / รอตรวจปิดงาน</span></a>
        <a class="kpi k-risk" href="#/jsa?f=highrisk"><span class="ico">${ic('alert')}</span><b>${d.risks.length}</b><span class="t">ความเสี่ยงสูงที่ยังเปิด</span></a>
        <a class="kpi k-rev" href="#/jsa?f=review"><span class="ico">${ic('cal')}</span><b>${d.reviews.length}</b><span class="t">เอกสารใกล้รอบทบทวน</span></a>
      </div>
      ${user.role !== 'executive' ? html`<div class="section-h"><h2>${user.role === 'contractor' ? 'ต้องทำต่อ / ถูกตีกลับ' : 'รอคุณดำเนินการ'}</h2><a href="#/permits?f=mine">ดูทั้งหมด</a></div>
        <div class="list">${mine.length ? mine.map((p) => permitItem(p, now)) : empty('ไม่มีรายการรอคุณตอนนี้')}</div>` : ''}
      <div class="section-h"><h2>กำลังทำงานอยู่</h2><a href="#/permits?f=running">ดูทั้งหมด</a></div>
      <div class="list">${d.running.length ? d.running.slice(0, 4).map((p) => permitItem(p, now)) : empty('ไม่มีงานที่กำลังทำ')}</div>
      <div class="section-h"><h2>ความเสี่ยงสูงที่ยังเปิด</h2><a href="#/jsa?f=highrisk">ดูทั้งหมด</a></div>
      <div class="list">${d.risks.length ? d.risks.slice(0, 3).map((r) => html`<a class="item" href="#/jsa/${r.jsaId}"><span class="ico">${ic('alert')}</span><span class="tx"><b>${r.step.hazard}</b><small>${r.title} · ขั้น ${r.step.no} · ผู้รับผิดชอบ ${r.step.owner} · กำหนด ${fmtDate(r.step.due)}</small></span><span class="badge rk-${r.level.id}">${ic('alert')}<span>คงเหลือ: ${r.level.label}</span></span></a>`) : empty('ไม่มีความเสี่ยงสูงที่ยังเปิด')}</div>
      <div class="section-h"><h2>เอกสารใกล้ถึงรอบทบทวน</h2><a href="#/jsa?f=review">ดูทั้งหมด</a></div>
      <div class="list">${d.reviews.length ? d.reviews.slice(0, 3).map((x) => jsaItem(x.jsa, x.days < 0 ? `· เลยกำหนดทบทวน ${-x.days} วัน` : `· ครบทบทวนใน ${x.days} วัน`)) : empty('ไม่มีเอกสารใกล้ครบรอบทบทวน')}</div>
      <div class="section-h"><h2>ตาราง Risk matrix</h2></div>
      <div class="card">${matrixView(s.settings.matrix)}</div>`,
  };
}
