import { store } from '../data/store.js';
import { html, raw, ic, badge, riskBadge } from '../ui.js';
import { effectiveStatus } from '../logic/permit.js';
import { fmtRange, fmtDate } from '../logic/dates.js';
import { score, levelOf } from '../logic/risk.js';

export const maps = () => {
  const s = store.state;
  return { area: Object.fromEntries(s.areas.map((a) => [a.id, a])), wt: Object.fromEntries(s.workTypes.map((w) => [w.id, w])) };
};
export const permitTitle = (p, m = maps()) => `งาน${m.wt[p.workTypeId]?.name || 'ยังไม่เลือกประเภท'}`;

export function permitItem(p, now = new Date()) {
  const m = maps(); const st = effectiveStatus(p, now);
  return html`<a class="item" href="#/permit/${p.id}">
    <span class="ico">${ic(m.wt[p.workTypeId]?.icon || 'file')}</span>
    <span class="tx"><b>${permitTitle(p, m)} · ${m.area[p.areaId]?.name || 'ยังไม่เลือกพื้นที่'}</b><small>${p.no} · ${p.start ? fmtRange(p.start, p.end) : 'ยังไม่ระบุเวลา'}</small></span>
    ${badge(st)}</a>`;
}
export function jsaItem(j, extra = '') {
  const m = maps(); const mx = store.state.settings.matrix;
  const top = Math.max(...j.steps.map((s) => score(s.rL, s.rS)));
  const lv = levelOf(top, mx);
  return html`<a class="item" href="#/jsa/${j.id}">
    <span class="ico">${ic(m.wt[j.workTypeId]?.icon || 'shield')}</span>
    <span class="tx"><b>${j.title}</b><small>${m.wt[j.workTypeId]?.name} · ${j.dept} · เวอร์ชัน ${j.version} ${extra}</small></span>
    <span class="row-flex" style="gap:6px;justify-content:flex-end">${j.status === 'approved' ? html`<span class="badge st-ok">${ic('check')}<span>อนุมัติ</span></span>` : html`<span class="badge st-draft">${ic('file')}<span>ร่าง</span></span>`}${riskBadge(lv.id, 'คงเหลือสูงสุด: ' + lv.label)}</span></a>`;
}
export function matrixView(matrix) {
  let cells = '';
  for (let l = 5; l >= 1; l--) for (let s = 1; s <= 5; s++) { const sc = l * s; cells += `<span class="rk-${levelOf(sc, matrix).id}" title="โอกาส ${l} × ความรุนแรง ${s}">${sc}</span>`; }
  return html`<div class="matrix-wrap"><div class="matrix" role="img" aria-label="ตารางความเสี่ยง 5 คูณ 5 (แถวบน = โอกาสสูง, คอลัมน์ขวา = ความรุนแรงสูง)">${raw(cells)}</div>
    <div class="stack" style="gap:8px"><div class="legend">${matrix.bands.map((b, i) => riskBadge(b.id, `${b.label}: ${i ? matrix.bands[i - 1].max + 1 : 1}–${b.max}`))}</div>
    <p class="small">คะแนน = โอกาส × ความรุนแรง${matrix.isDefault ? ' · ค่าตั้งต้นสำหรับสาธิต ยังไม่ใช่เกณฑ์ของบริษัท (แอดมินแก้ได้)' : ''}</p></div></div>`;
}
export const empty = (msg, extra = '') => html`<div class="card soft empty">${msg}${extra}</div>`;
export const DRAFT_NOTE = html`<div class="notice warn">${ic('alert')}<span>ฉบับร่าง จป. ต้องตรวจก่อนใช้ — เนื้อหาตัวอย่างในต้นแบบไม่ใช่คำแนะนำด้านความปลอดภัยและไม่ได้อ้างอิงกฎหมาย</span></div>`;
export { fmtDate };
