import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, raw, ic, badge, riskBadge, permitFlight, qrSvg, esc } from '../ui.js';
import { STATUS, ROLES, ACTION_LABEL, readiness, can, canView, effectiveStatus, transition, RuleError, ackState, ackSummary, inductionOf, extrasOf } from '../logic/permit.js';
import { fmtRange, fmtDateTime, fmtDate, fmtTime } from '../logic/dates.js';
import { verifyLabel } from '../logic/verifyTest.js';
import { putFile, getFile, deleteFile, prepareUpload } from '../data/files.js';
import { newId } from '../data/seed.js';
import { CHECK_CATS } from '../data/seed.js';
import { ppeListOf, typeFormOf, confinedOf, printOrgOf } from '../logic/config.js';
import { isConfined, confinedInspectItems, groupItems, GAS_FIELDS, outOfStandard } from '../logic/confined.js';
import { maps, permitItem, permitTitle, empty, DRAFT_NOTE } from './common.js';

const FILTERS = [
  ['all', 'ทั้งหมด'], ['mine', 'ต้องดำเนินการ'], ['waiting', 'รออนุมัติ'], ['running', 'กำลังทำงาน'], ['ended', 'หมดอายุ/หยุด'], ['closed', 'ปิดงานแล้ว'],
];
function matchFilter(f, p, user, now) {
  const st = effectiveStatus(p, now);
  switch (f) {
    case 'mine': return ['draft', 'returned', 'pending_owner', 'pending_so', 'closing'].includes(st) && (
      (user.role === 'contractor' && ['draft', 'returned'].includes(st)) || (user.role === 'area_owner' && ['pending_owner', 'closing'].includes(st)) || (user.role === 'safety' && ['pending_so', 'closing'].includes(st)));
    case 'waiting': return ['pending_owner', 'pending_so', 'closing'].includes(st);
    case 'running': return st === 'approved';
    case 'ended': return ['expired', 'stopped'].includes(st);
    case 'closed': return st === 'closed';
    default: return true;
  }
}

export function permitList({ user, query }) {
  const now = new Date(); const f = FILTERS.some((x) => x[0] === query.f) ? query.f : 'all';
  const q = (query.q || '').trim().toLowerCase(); const m = maps();
  const list = store.state.permits.filter((p) => canView(user, p) && matchFilter(f, p, user, now))
    .filter((p) => !q || [p.no, p.company?.name, m.area[p.areaId]?.name, m.wt[p.workTypeId]?.name, p.description].join(' ').toLowerCase().includes(q))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return {
    html: html`<div class="page-h row-flex"><h1 class="grow">ใบอนุญาตทำงาน</h1>${user.role === 'contractor' ? html`<a class="btn primary sm" href="#/permit/new">${ic('plus')}<span>ขอใหม่</span></a>` : ''}</div>
      <div class="chips" role="group" aria-label="กรองสถานะ">${FILTERS.map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${k === f}">${t}</button>`)}</div>
      <div class="field"><label class="sr" for="q">ค้นหา</label><input id="q" class="input" type="search" placeholder="ค้นหา เลขที่ / บริษัท / พื้นที่ / ประเภทงาน" value="${query.q || ''}"></div>
      <p class="small" style="margin-bottom:10px">พบ ${list.length} รายการ${user.role === 'contractor' ? ' (เฉพาะของคุณ)' : user.role === 'area_owner' ? ' (เฉพาะพื้นที่ของคุณ)' : ''}</p>
      <div class="list">${list.length ? list.map((p) => permitItem(p, now)) : empty('ไม่พบใบอนุญาตตามเงื่อนไข')}</div>
      ${list.length && user.role !== 'contractor' && user.role !== 'worker' ? html`<button class="btn" id="xl" style="margin-top:12px">${ic('download')}<span>ส่งออกรายการนี้เป็น Excel</span></button>` : ''}`,
    mount(el) {
      el.querySelector('#xl')?.addEventListener('click', async () => { try { const X = await import('./exports.js'); await X.downloadListXlsx(list); store.audit(user, 'export', 'รายการใบอนุญาต', `Excel ${list.length} ใบ`); } catch (x) { app.toast(x.message || 'ส่งออกไม่สำเร็จ', 'err'); } });
      el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => app.nav(`/permits?f=${b.dataset.f}${q ? '&q=' + encodeURIComponent(q) : ''}`)));
      el.querySelector('#q').addEventListener('change', (e) => app.nav(`/permits?f=${f}&q=${encodeURIComponent(e.target.value)}`));
    },
  };
}

const statusMsg = (p, st) => ({
  draft: 'ยังเป็นร่าง — ยังไม่ได้ยื่น', pending_owner: 'รอ จป. ตรวจหน้างานและอนุมัติ', pending_so: 'ฝ่ายช่างอนุมัติแล้ว — รอ จป. อนุมัติ',
  returned: `ตีกลับให้แก้ไข: ${p.returnedReason || '-'}`, approved: `อนุญาตให้ทำงานได้ ถึง ${fmtDateTime(p.end)}`,
  expired: 'ใบอนุญาตหมดอายุแล้ว — ห้ามทำงานต่อ ให้ปิดงานหรือขอใบใหม่', stopped: `สั่งหยุดงาน: ${p.stopReason || '-'}`,
  closing: 'ผู้รับเหมาส่งปิดงานแล้ว — รอตรวจก่อนกลับมาผลิต', closed: `ปิดงานเรียบร้อย ${fmtDateTime(p.closedAt)}`,
}[st]);

export function permitDetail({ user, params }) {
  const p = store.state.permits.find((x) => x.id === params.id);
  if (!p) return { html: html`<div class="card empty stack"><h2>ไม่พบใบอนุญาต</h2><a class="btn blue" href="#/permits">กลับรายการ</a></div>` };
  if (!canView(user, p)) return noAccess('ใบอนุญาตนี้ไม่ใช่ของคุณ หรือไม่ได้อยู่ในพื้นที่ที่คุณดูแล');
  const now = new Date(); const st = effectiveStatus(p, now); const m = maps(); const S = store.state;
  const area = m.area[p.areaId], wt = m.wt[p.workTypeId];
  const rows = p.ownJsa?.rows || []; const base = p.jsaSnapshot?.basedOn; const I = inductionOf(S.settings.induction); const sm = ackSummary(p, I);
  const Xo = extrasOf(S.settings.extras); const pre = Xo.food ? S.settings.checklists.pre : [], close = Xo.food ? S.settings.checklists.close : [];
  const tf = typeFormOf(S.settings, p.workTypeId); const inspect = [...tf.inspect, ...confinedInspectItems(p, S.settings)]; const conf = isConfined(p); const cc = p.confined || {}; const cfgC = confinedOf(S.settings); const gas = cc.readings || []; const ppeAll = ppeListOf(S.settings);
  const ppeSel = (p.ppe || []).map((id) => ppeAll.find((x) => x.id === id)?.text).filter(Boolean);
  const ctxx = { areas: S.areas, workTypes: S.workTypes, jsas: S.jsas, extras: S.settings.extras, preItems: pre, inspectItems: inspect, settings: S.settings, ppeList: ppeAll, closeItems: close, now };
  const A = (a) => can(a, p, user, now).ok;
  const verifyUrl = `${app.baseUrl()}#/verify/${p.id}`;
  const act = [];
  if (A('submit')) act.push(html`<a class="btn primary" href="#/permit/edit/${p.id}">${ic('file')}<span>${st === 'returned' ? 'แก้ไขแล้วยื่นใหม่' : 'แก้ไขและยื่นคำขอ'}</span></a>`);
  if (A('delete')) act.push(html`<button class="btn danger" data-act="delete">${ic('trash')}<span>ลบร่าง</span></button>`);
  if (A('ownerApprove')) act.push(html`<div class="btn-row"><button class="btn good" data-act="ownerApprove">${ic('check')}<span>ตรวจหน้างาน + อนุมัติ</span></button><button class="btn" data-act="ownerReturn">${ic('return')}<span>ตีกลับ</span></button></div>`);
  if (A('safetyApprove')) act.push(html`<div class="btn-row"><button class="btn good" data-act="safetyApprove">${ic('shield')}<span>จป. อนุมัติ</span></button><button class="btn" data-act="safetyReturn">${ic('return')}<span>ตีกลับ</span></button></div>`);
  if (A('stop')) act.push(html`<button class="btn danger" data-act="stop">${ic('stop')}<span>สั่งหยุดงาน</span></button>`);
  if (A('requestClose')) act.push(html`<button class="btn primary" data-act="requestClose">${ic('camera')}<span>ปิดงาน + แนบรูป</span></button>`);
  if (A('confirmClose')) act.push(html`<div class="btn-row"><button class="btn good" data-act="confirmClose">${ic('check')}<span>ยืนยันปิดงาน</span></button><button class="btn" data-act="rejectClose">${ic('return')}<span>ไม่รับปิดงาน</span></button></div>`);

  const catGroup = (items, ticks, ownerTicks) => Object.entries(CHECK_CATS).map(([cat, label]) => {
    const its = items.filter((i) => i.cat === cat); if (!its.length) return '';
    return html`<h3 style="margin:10px 0 6px">${label}</h3><ul class="checks">${its.map((i) => html`<li class="${ticks[i.id] ? '' : 'todo'}">${ic(ticks[i.id] ? 'check' : 'clock')}<span>${i.text}${ownerTicks ? html` <small class="muted">(${ownerTicks[i.id] ? 'ฝ่ายช่างตรวจแล้ว' : 'รอ จป. ตรวจ'})</small>` : ''}</span></li>`)}</ul>`;
  });
  const tone = { approved: 'st-ok', stopped: 'st-stop', expired: 'st-expired', returned: 'st-return', closed: 'st-closed', draft: 'st-draft' }[st] || 'st-wait';
  const photos = p.close?.photoIds || []; const tplOk = !!S.settings.templates?.[p.workTypeId]?.fileId; const tplPdf = !!S.settings.templates?.[p.workTypeId]?.pdfFileId; const hasJ = Xo.jsa && (p.ownJsa?.rows || []).length > 0; const jsaPdf = hasJ && !!S.settings.jsaTemplate?.pdfFileId; const jsaXls = hasJ && !!S.settings.jsaTemplate?.fileId;

  const sg = (title, by, at) => html`<div><span class="sl">ลงชื่อ ${by ? html`<b>(ลงนามในระบบแล้ว)</b>` : '..........................................'}</span><br>${title}<br>(${by || '..........................................'})<br>วันที่ ${at ? fmtDateTime(at) : '......../......../........'}</div>`;
  const page = html`
    <a class="link no-print" href="#/permits">← รายการใบอนุญาต</a>
    <div class="stack" style="margin-top:10px">
    <article class="pass" aria-label="ใบอนุญาต ${p.no}">
      <div class="pass-head"><span class="kicker">ใบอนุญาตทำงาน · WORK PERMIT</span>${badge(st)}</div>
      <div class="pass-no">${p.no}</div>
      <div class="route"><div class="from"><small>ผู้รับเหมา</small><strong>${p.company?.name || '-'}</strong><span class="sub">คนงาน ${p.workers?.length || 0} คน</span></div>
        <div class="via">${ic('plane')}</div><div class="to"><small>พื้นที่</small><strong>${area?.name || '-'}</strong><span class="sub">${wt ? 'งาน' + wt.name : ''}</span></div></div>
      <div class="status-banner ${tone}">${ic(STATUS[st].icon)}<div>${STATUS[st].label}<p>${statusMsg(p, st)}</p></div></div>
      ${permitFlight(st)}
      <dl class="meta"><div><dt>วันเวลา</dt><dd>${p.start ? fmtRange(p.start, p.end) : '-'}</dd></div>${Xo.jsa ? html`<div><dt>JSA ของงานนี้</dt><dd>${rows.length} ขั้นตอน (ผู้รับเหมาจัดทำ)</dd></div>` : ''}
        ${Xo.food ? html`<div><dt>เครื่องมือนำเข้า</dt><dd>${p.toolsIn ?? '-'} ชิ้น</dd></div>` : ''}<div><dt>ยื่นเมื่อ</dt><dd>${p.submittedAt ? fmtDateTime(p.submittedAt) : '-'}</dd></div></dl>
      <div class="tear" aria-hidden="true"></div>
      <div class="stub">${qrSvg(app.makeQr, verifyUrl, 112)}<div><p><b>สแกนเพื่อตรวจสถานะ</b></p><p class="small">ตรวจได้ว่ายังใช้ได้หรือไม่ (ต้นแบบ: ใช้ได้เฉพาะเครื่องนี้ จนกว่าจะต่อฐานข้อมูล)</p></div></div>
    </article>
    ${A('submit') ? (() => { const R = readiness(p, { ...ctxx, induction: S.settings.induction }); const left = R.filter((r) => !r.done).length; return html`<div class="card ready no-print"><div class="row-flex" style="justify-content:space-between"><b>พร้อมยื่นหรือยัง</b><span class="badge ${left ? 'st-wait' : 'st-ok'}">${ic(left ? 'clock' : 'check')}<span>${left ? 'ขาดอีก ' + left + ' หัวข้อ' : 'ครบ พร้อมยื่น'}</span></span></div><ul class="ready-l">${R.map((r) => html`<li><a href="#/permit/edit/${p.id}?step=${r.step}" class="${r.done ? 'done' : 'todo'}">${ic(r.done ? 'check' : 'clock')}<span>${r.label}${r.detail ? ` · ${r.detail}` : ''}</span><small>${r.done ? 'ครบ' : 'ไปกรอก'}</small></a></li>`)}</ul></div>`; })() : ''}
    ${act.length ? html`<div class="stack no-print">${act}</div>` : (user.role === 'executive' ? html`<div class="notice info">${ic('lock')}<span>บทบาทผู้บริหาร: ดูอย่างเดียว</span></div>` : '')}
    <button class="btn no-print" data-act="print">${ic('print')}<span>พิมพ์ / บันทึกเป็น PDF</span></button>
    <div class="btn-row no-print">${tplPdf ? html`<button class="btn" data-act="previewpdf">${ic('search')}<span>ดูตัวอย่างฟอร์มบริษัท</span></button>` : ''}${tplPdf ? html`<button class="btn blue" data-act="tplpdf">${ic('file')}<span>ดาวน์โหลดฟอร์มบริษัท (PDF)</span></button>` : ''}${tplOk ? html`<button class="btn blue" data-act="tpl">${ic('file')}<span>ดาวน์โหลดฟอร์มบริษัท (Excel)</span></button>` : ''}${jsaPdf ? html`<button class="btn blue" data-act="jsapdf">${ic('file')}<span>ดาวน์โหลด JSA ฟอร์มบริษัท (PDF)</span></button>` : ''}${jsaXls ? html`<button class="btn blue" data-act="jsaxlsx">${ic('file')}<span>ดาวน์โหลด JSA ฟอร์มบริษัท (Excel)</span></button>` : ''}<button class="btn" data-act="xlsx">${ic('file')}<span>ดาวน์โหลด Excel (ข้อมูลทั้งหมด)</span></button><button class="btn" data-act="docx">${ic('file')}<span>ดาวน์โหลด Word</span></button></div>

    <details class="acc" open><summary>ผู้รับเหมาและคนงาน</summary><div>
      <dl class="kv"><dt>บริษัท</dt><dd>${p.company?.name}</dd><dt>ผู้ประสานงาน</dt><dd>${p.company?.contact} · ${p.company?.phone}</dd><dt>งาน</dt><dd>${p.description || '-'}</dd></dl>
      <h3 style="margin:12px 0 6px">คนงาน (${p.workers?.length || 0}) · ลงชื่อรับทราบแล้ว ${sm.ok}/${sm.total}</h3>
      <p class="small">แต่ละคนต้องดูวิดีโอ ทำแบบทดสอบให้ได้ ${I.passMark}/${I.outOf} ขึ้นไป และเซ็นชื่อใหม่ทุกครั้งที่เข้า — ${I.verify.mode === 'required' ? 'ผลสอบถูกยืนยันกับระบบฟอร์มของบริษัท (ไม่ต้องแนบรูป)' : 'คะแนนเป็นการแจ้งเองพร้อมรูปหลักฐาน ผู้อนุมัติควรเปิดดูหลักฐาน'}</p>
      <div class="list">${(p.workers || []).map((w) => { const a = ackState(w, p, I); return html`<div class="item" style="box-shadow:none;flex-wrap:wrap"><span class="ico">${ic('user')}</span><span class="tx"><b>${w.name}</b><small>${w.duty || '-'}${w.ack ? ` · ลงชื่อ ${fmtDateTime(w.ack.ts)}` : ''}</small></span><span class="badge ${a.state === 'ok' ? 'st-ok' : 'st-wait'}">${ic(a.state === 'ok' ? 'check' : 'alert')}<span>${a.label}</span></span>${w.ack && (I.verify.mode !== 'off' || w.ack.verify) ? html`<span class="badge ${w.ack.verify?.status === 'pass' ? 'st-ok' : w.ack.verify?.status === 'fail' ? 'st-stop' : 'st-wait'}">${ic(w.ack.verify?.status === 'pass' ? 'check' : 'alert')}<span>${verifyLabel(w.ack.verify)}</span></span>` : ''}${w.ack?.evidenceFileId ? html`<button class="btn sm" data-file="${w.ack.evidenceFileId}">${ic('file')}<span>ดูหลักฐานผลสอบ</span></button>` : ''}${w.ack?.signature ? html`<img alt="ลายเซ็นของ ${w.name}" src="${w.ack.signature}" style="height:40px;background:#fff;border:1px solid var(--bd-soft);border-radius:8px">` : ''}</div>`; })}</div>
    </div></details>

    ${Xo.jsa ? html`<details class="acc" open><summary>JSA ของงานนี้ (${rows.length} ขั้นตอน)</summary><div class="stack">
      <div class="notice warn">${ic('alert')}<span>ผู้รับเหมาจัดทำเอง — จป./ฝ่ายช่างต้องอ่านและตรวจความเหมาะสมก่อนอนุมัติ${base ? ` · เริ่มจากแบบตัวอย่าง "${esc(base.title)}"${base.status === 'approved' ? '' : ' (ฉบับร่าง)'}` : ''}</span></div>
      ${rows.length ? html`<div class="table-wrap"><table class="jsa-t"><thead><tr><th>#</th><th>ขั้นตอนงาน</th><th>อันตรายที่อาจเกิด</th><th>สาเหตุ</th><th>มาตรการป้องกัน</th></tr></thead><tbody>${rows.map((r, i) => html`<tr><td>${i + 1}</td><td>${r.step}</td><td>${r.hazard}</td><td>${r.cause || '-'}</td><td>${r.control}</td></tr>`)}</tbody></table></div>` : html`<p>ยังไม่มีข้อมูล JSA</p>`}
      <p class="small">${p.jsaAck ? 'ผู้ยื่นยืนยันแล้วว่าจัดทำ JSA และแจ้งคนงานทุกคน' : 'ผู้ยื่นยังไม่ได้ยืนยัน'}</p>
    </div></details>` : ''}

    ${inspect.length || ppeSel.length ? html`<details class="acc" open><summary>ตรวจพื้นที่ตามประเภทงาน + PPE</summary><div class="stack">
      ${groupItems(inspect).map(([g, its]) => html`<div><h3 style="margin:4px 0 6px">${g || html`จป. ตรวจพื้นที่ก่อนเริ่มงาน${tf.formNo ? ` · แบบฟอร์ม ${esc(tf.formNo)}${tf.rev ? ' Rev.' + esc(tf.rev) : ''}` : ''}`}</h3><ul class="checks">${its.map((i) => html`<li class="${p.ownerVerify?.[i.id] ? '' : 'todo'}">${ic(p.ownerVerify?.[i.id] ? 'check' : 'clock')}<span>${i.text} <small class="muted">(${p.ownerVerify?.[i.id] ? 'ตรวจแล้ว' : 'รอ จป. ตรวจ'})</small></span></li>`)}</ul></div>`)}
      ${tf.notes ? html`<p class="small">${tf.notes}</p>` : ''}
      ${ppeSel.length ? html`<div><h3 style="margin:4px 0 6px">อุปกรณ์ป้องกันส่วนบุคคล (PPE)</h3><ul class="checks">${ppeSel.map((t) => html`<li>${ic('check')}<span>${t}</span></li>`)}</ul></div>` : ''}
    </div></details>` : ''}

    ${conf ? html`<details class="acc" open><summary>งานในที่อับอากาศ · บันทึกค่าก๊าซ (${gas.length}/${cfgC.maxReadings})</summary><div class="stack">
      <dl class="kv"><dt>ผู้ควบคุมงาน</dt><dd>${cc.supervisor || '-'}</dd><dt>ผู้ช่วย</dt><dd>${(cc.assistants || []).filter(Boolean).join(', ') || '-'}</dd><dt>ผู้อนุญาต/เจ้าของงาน</dt><dd>${cc.grantor || '-'}</dd></dl>
      <p class="small">บันทึกค่าตามรอบที่บริษัทกำหนด (ตั้งไว้ทุก ${cfgC.intervalMin} นาที) · ค่ามาตรฐานตั้งโดย จป. ในหน้าแอดมิน${cfgC.standards.some((x) => x.standard || Number.isFinite(x.min) || Number.isFinite(x.max)) ? '' : ' — ยังไม่ได้ตั้งค่ามาตรฐาน ระบบจึงเก็บบันทึกอย่างเดียวและไม่ตัดสินค่า'}</p>
      ${cfgC.standards.some((x) => x.standard) ? html`<p class="small">เกณฑ์: ${cfgC.standards.filter((x) => x.standard).map((x) => `${x.label || x.key} ${x.standard}${x.unit ? ' ' + x.unit : ''}`).join(' · ')}</p>` : ''}
      ${gas.length ? html`<div class="table-wrap"><table class="jsa-t"><thead><tr><th>#</th><th>เวลา</th>${GAS_FIELDS.map((f) => html`<th>${f.label}</th>`)}<th>ผู้บันทึก</th></tr></thead><tbody>${gas.map((g, i) => { const bad = outOfStandard(g, S.settings); return html`<tr><td>${i + 1}</td><td>${fmtDateTime(g.time)}</td>${GAS_FIELDS.map((f) => html`<td>${g[f.key] || '-'}${bad.includes(f.key) ? html` <b class="err-t">(นอกเกณฑ์)</b>` : ''}</td>`)}<td>${g.by}</td></tr>`; })}</tbody></table></div>` : html`<p class="small">ยังไม่มีบันทึกค่าก๊าซ — ต้องมีอย่างน้อย 1 ครั้งก่อนปิดงาน</p>`}
      ${A('recordGas') ? html`<button class="btn primary no-print" data-act="recordGas">${ic('gauge')}<span>บันทึกค่าก๊าซ</span></button>` : ''}
    </div></details>` : ''}

    ${Xo.food ? html`<details class="acc" open><summary>เช็กลิสต์ความปลอดภัยอาหาร (ก่อนเริ่มงาน)</summary><div>
      <p class="small">ผู้ยื่นยืนยัน${p.approvals?.safety ? ' · จป. ตรวจหน้างานแล้ว' : ' · ยังไม่ตรวจหน้างาน (จป. จะติ๊กตอนอนุมัติ)'} · ฉบับร่าง จป./ฝ่ายประกันคุณภาพต้องตรวจ</p>
      ${catGroup(pre, p.pre || {}, p.status === 'draft' ? null : (p.ownerVerify || {}))}
    </div></details>` : ''}

    ${p.close ? html`<details class="acc" open><summary>ปิดงาน / ทำความสะอาดก่อนกลับมาผลิต</summary><div class="stack">
      <dl class="kv">${Xo.food ? html`<dt>เครื่องมือ</dt><dd>นำเข้า ${p.toolsIn} · นำออก ${p.close.toolsOut} ${p.toolsIn === p.close.toolsOut ? '(ครบ)' : '(ไม่ตรงกัน)'}</dd>` : ''}<dt>ส่งปิดงาน</dt><dd>${fmtDateTime(p.close.submittedAt)} โดย ${p.close.by}</dd><dt>หมายเหตุ</dt><dd>${p.close.note || '-'}</dd></dl>
      ${catGroup(close, p.close.checks || {}, null)}
      <h3>รูปถ่ายหลังเสร็จงาน</h3><div class="thumbs" id="photos">${photos.length ? photos.map((id) => html`<button data-file="${id}" aria-label="เปิดรูป"><img alt="รูปหลังเสร็จงาน" data-ph="${id}" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="></button>`) : html`<p class="small">ต้นแบบนี้ไม่มีรูป (ข้อมูลตัวอย่าง)</p>`}</div>
      ${p.closeRejectReason ? html`<div class="notice warn">${ic('alert')}<span>ครั้งก่อนไม่รับปิดงาน: ${p.closeRejectReason}</span></div>` : ''}
    </div></details>` : ''}

    <details class="acc"><summary>ประวัติการดำเนินการ</summary><div>
      <ol class="timeline">${[...(p.timeline || [])].reverse().map((t) => html`<li><b>${ACTION_LABEL[t.action] || t.action}</b><div class="s">${fmtDateTime(t.ts)} · ${t.actor}${t.note ? ' — ' + t.note : ''}</div></li>`)}</ol>
    </div></details>
    </div>

    <section class="print-sheet" aria-hidden="true">
      <div class="pf-box"><div class="pf-top"><span>${printOrgOf(S.settings)}</span><span>${tf.formNo ? `${tf.formNo}${tf.rev ? ' Rev.' + tf.rev : ''}` : ''}</span></div>
        <div class="pf-title"><div><h1>${tf.title || `ใบขออนุญาตปฏิบัติงาน${wt ? ' · ' + wt.name : ''} สำหรับผู้รับเหมา`}</h1><p>เลขที่ ${p.no} · อุ่นใจ SafeStart (ต้นแบบ ข้อมูลสมมติ)</p></div>
          <div class="pf-side"><div class="ps-status">${STATUS[st].label}</div><div>${qrSvg(app.makeQr, verifyUrl, 80)}</div></div></div></div>
      <h2 class="pf-h">1. รายละเอียดผู้ปฏิบัติงาน</h2>
      <div class="pf-two"><div class="pf-l">
        <p><b>บริษัท</b> ${p.company?.name || ''}</p>
        <p><b>ผู้ประสานงาน</b> ${p.company?.contact || ''} <b>โทร</b> ${p.company?.phone || ''}</p>
        <p><b>วันที่ปฏิบัติงาน</b> ${p.start ? fmtDate(p.start) : ''} <b>ถึง</b> ${p.end ? fmtDate(p.end) : ''}</p>
        <p><b>เริ่มเวลา</b> ${p.start ? fmtTime(p.start) : ''} <b>ถึงเวลา</b> ${p.end ? fmtTime(p.end) : ''} น.</p>
        <p><b>สถานที่ปฏิบัติงาน</b> ${area ? `${area.name} (${area.zone})` : ''}</p>
        <p><b>รายละเอียดของงาน</b> ${p.description || ''}</p></div>
        <div class="pf-r"><p><b>รายชื่อผู้ปฏิบัติงาน</b></p>${Array.from({ length: Math.max(5, (p.workers || []).length) }, (_, i) => html`<p>${i + 1}) ${(p.workers || [])[i]?.name || ''}</p>`)}</div></div>
      <p class="pf-sub2"><b>ผลอบรม/แบบทดสอบก่อนเข้าพื้นที่</b> (ส่วนเสริมของระบบ)</p>
      <table><thead><tr><th>ชื่อ</th><th>ตำแหน่ง/หน้าที่</th><th>ผลแบบทดสอบ</th><th>ลงชื่อรับทราบ</th></tr></thead><tbody>${(p.workers || []).map((w) => html`<tr><td>${w.name}</td><td>${w.duty || ''}</td><td>${w.ack ? (w.ack.score != null ? `${w.ack.score}/${w.ack.outOf}` : w.ack.videoSeen === false ? 'ลงชื่อรับทราบ' : 'ยืนยันกับระบบฟอร์ม') : '-'}</td><td>${w.ack ? html`${fmtDateTime(w.ack.ts)}${w.ack.signature ? html`<br><img alt="" src="${w.ack.signature}" style="height:26pt">` : ''}` : 'ยังไม่ลงชื่อ'}</td></tr>`)}</tbody></table>
      ${tf.inspect.length ? html`<h2 class="pf-h">2. การตรวจสอบพื้นที่ก่อนปฏิบัติงาน (โดยผู้ควบคุมดูแลงานฝ่ายช่าง / จป.)</h2><table class="pf-yn"><thead><tr><th></th><th class="yn">ใช่</th><th class="yn">ไม่ใช่</th></tr></thead><tbody>${tf.inspect.map((i, n) => html`<tr><td>${n + 1}. ${i.text}</td><td class="yn">${(p.ownerVerify || {})[i.id] ? '☑' : '☐'}</td><td class="yn">☐</td></tr>`)}<tr><td>${tf.inspect.length + 1}. อื่น ๆ ........................................................</td><td class="yn">☐</td><td class="yn">☐</td></tr></tbody></table>` : ''}
      ${conf ? html`<h2>งานในที่อับอากาศ</h2><p>ผู้ควบคุมงาน: ${cc.supervisor || '-'} · ผู้ช่วย: ${(cc.assistants || []).filter(Boolean).join(', ') || '-'} · ผู้อนุญาต/เจ้าของงาน: ${cc.grantor || '-'}</p>
      ${groupItems(confinedInspectItems(p, S.settings)).map(([g, its]) => html`<p><b>${g}</b></p><table><tbody>${its.map((i) => html`<tr><td>${i.text}</td><td>${p.ownerVerify?.[i.id] ? '☑ พร้อม/ผ่าน' : '☐'}</td></tr>`)}</tbody></table>`)}
      <p><b>บันทึกค่าก๊าซ</b> (${cfgC.standards.filter((x) => x.standard).map((x) => `${x.label || x.key}: ${x.standard}${x.unit ? ' ' + x.unit : ''}`).join(' · ') || 'ยังไม่ตั้งค่ามาตรฐาน'})</p>
      <table><thead><tr><th>#</th><th>เวลา</th>${GAS_FIELDS.map((f) => html`<th>${f.label}</th>`)}<th>ผู้บันทึก</th></tr></thead><tbody>${gas.length ? gas.map((g, i) => html`<tr><td>${i + 1}</td><td>${fmtDateTime(g.time)}</td>${GAS_FIELDS.map((f) => html`<td>${g[f.key] || ''}${outOfStandard(g, S.settings).includes(f.key) ? ' (นอกเกณฑ์)' : ''}</td>`)}<td>${g.by}</td></tr>`) : html`<tr><td colspan="${GAS_FIELDS.length + 3}">ยังไม่มีบันทึก</td></tr>`}</tbody></table>` : ''}
      <h2 class="pf-h">3. อุปกรณ์ป้องกันอันตรายส่วนบุคคลที่ต้องใช้</h2><div class="pf-ppe">${ppeAll.map((x) => html`<span>${(p.ppe || []).includes(x.id) ? '☑' : '☐'} ${x.text}</span>`)}<span>☐ อื่น ๆ ..................</span></div>
      ${tf.notes ? html`<div class="pf-note"><b>หมายเหตุ</b> ${tf.notes.replace(/^หมายเหตุ\s*:?\s*/, '')}</div>` : ''}
      ${Xo.jsa ? html`<h2>JSA ของงานนี้ (ผู้รับเหมาจัดทำ — จป. ต้องตรวจ)</h2><p>กิจกรรมที่ประเมิน: ${p.description || '-'} · ผู้วิเคราะห์: ${p.ownJsa?.analyst || p.company?.contact || '-'} · วันที่: ${p.submittedAt ? fmtDateTime(p.submittedAt) : '-'}</p>
      <table><thead><tr><th>#</th><th>ขั้นตอน</th><th>อันตรายที่อาจเกิด</th><th>สาเหตุ</th><th>มาตรการป้องกัน</th></tr></thead><tbody>${rows.map((r, i) => html`<tr><td>${i + 1}</td><td>${r.step}</td><td>${r.hazard}</td><td>${r.cause || ''}</td><td>${r.control}</td></tr>`)}</tbody></table>` : ''}
      ${Xo.food ? html`<h2>เช็กลิสต์ความปลอดภัยอาหาร (ส่วนเสริมของระบบ)</h2><table><tbody>${pre.map((i) => html`<tr><td>${(p.pre || {})[i.id] ? '☑' : '☐'} ${i.text}</td><td>ฝ่ายช่างตรวจ: ${(p.ownerVerify || {})[i.id] ? '☑' : '☐'}</td></tr>`)}</tbody></table>` : ''}
      ${Xo.food ? html`<p>เครื่องมือนำเข้า ${p.toolsIn ?? '-'} ชิ้น${p.close ? ` · นำออก ${p.close.toolsOut} ชิ้น` : ''}</p>` : ''}
      <h2 class="pf-h">4. ลงนาม</h2>
      <div class="sig">${sg('ผู้ขออนุญาต', p.company?.contact, p.submittedAt)}${sg('ผู้ควบคุมดูแลงานฝ่ายช่าง', p.approvals?.owner?.by, p.approvals?.owner?.at)}${sg('จป./หัวหน้างานฝ่ายช่าง (ตรวจรายการแล้วเห็นว่าปฏิบัติงานได้)', p.approvals?.safety?.by, p.approvals?.safety?.at)}</div>
      <div class="pf-close"><b>ก่อนเลิกงาน</b><div class="sig" style="grid-template-columns:repeat(2,1fr)">${sg('ผู้ขออนุญาต (ตรวจความสะอาดเรียบร้อยของพื้นที่แล้ว)', p.close?.by, p.close?.submittedAt)}${sg('จป./หัวหน้างานฝ่ายช่าง (ตรวจพื้นที่หลังปฏิบัติงาน)', p.closedBy, p.closedAt)}</div></div>
      <h2>ลำดับการดำเนินการ</h2><table><tbody>${(p.timeline || []).map((t) => html`<tr><td>${fmtDateTime(t.ts)}</td><td>${t.actor}</td><td>${ACTION_LABEL[t.action] || t.action}${t.note ? ': ' + t.note : ''}</td></tr>`)}</tbody></table>
      <p class="draft-mark">พิมพ์เมื่อ ${fmtDateTime(new Date().toISOString().slice(0, 16))} · เอกสารจากต้นแบบ ข้อมูลสมมติ เนื้อหาความเสี่ยงเป็นฉบับร่าง จป. ต้องตรวจก่อนใช้</p>
    </section>`;

  return { html: page, async mount(el) {
    // โหลดรูป/เอกสารแนบ
    for (const img of el.querySelectorAll('img[data-ph]')) { const f = await getFile(img.dataset.ph); if (f) img.src = URL.createObjectURL(f.blob); }
    el.addEventListener('click', async (e) => {
      const fb = e.target.closest('[data-file]'); if (fb) { const f = await getFile(fb.dataset.file); if (f) window.open(URL.createObjectURL(f.blob), '_blank'); else app.toast('ไม่พบไฟล์ในเครื่องนี้ (ข้อมูลตัวอย่าง)', 'err'); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'print') { window.print(); return; }
      if (a === 'jsapdf' || a === 'jsaxlsx') { try { const X = await import('./exports.js'); const cur = store.state.permits.find((x) => x.id === p.id) || p; const r = a === 'jsapdf' ? await X.downloadJsaPdf(cur) : await X.downloadJsaXlsx(cur); store.audit(user, 'export', p.no, a === 'jsapdf' ? 'JSA ฟอร์มบริษัท (PDF)' : 'JSA ฟอร์มบริษัท (Excel)'); app.toast(r.extra ? `ดาวน์โหลดแล้ว — แต่ JSA มี ${r.extra} ขั้นตอนเกินแถวของฟอร์ม (ดูทั้งหมดใน Excel ข้อมูลทั้งหมด)` : 'ดาวน์โหลด JSA ฟอร์มบริษัทแล้ว'); } catch (x) { app.toast(x.message, 'err'); } return; }
      if (a === 'previewpdf') { try { const X = await import('./exports.js'); const cur = store.state.permits.find((x) => x.id === p.id) || p; const url = await X.previewFilledPdfUrl(cur);
        app.ask({ title: 'ตัวอย่างฟอร์มบริษัท', submit: 'ดาวน์โหลด PDF', tone: 'good', body: `<p class="small">ดูก่อนดาวน์โหลด — ช่องที่ยังว่างจะเติมหลังฝ่ายช่างและ จป. อนุมัติ</p><iframe src="${url}" title="ตัวอย่าง PDF" style="width:100%;height:60vh;border:1px solid #ccd;border-radius:10px"></iframe><a class="link" href="${url}" target="_blank" rel="noopener">เปิดในแท็บใหม่ (ซูมดูได้ง่ายกว่าบนมือถือ)</a>`, onSubmit: () => X.downloadFilledPdf(cur) }); } catch (x) { app.toast(x.message, 'err'); } return; }
      if (a === 'tplpdf') { try { const X = await import('./exports.js'); const cur = store.state.permits.find((x) => x.id === p.id) || p; await X.downloadFilledPdf(cur); store.audit(user, 'export', p.no, 'ฟอร์มบริษัท (PDF)'); app.toast('ดาวน์โหลด PDF ฟอร์มบริษัทแล้ว'); } catch (x) { app.toast(x.message, 'err'); } return; }
      if (a === 'tpl') { try { const X = await import('./exports.js'); const cur = store.state.permits.find((x) => x.id === p.id) || p; const r = await X.downloadFilledTemplate(cur); store.audit(user, 'export', p.no, 'ฟอร์มบริษัท (Excel)'); app.toast(r.missing.length ? `ดาวน์โหลดแล้ว (ไม่พบช่อง ${r.missing.join(', ')} ในไฟล์ต้นฉบับ)` : 'ดาวน์โหลดฟอร์มบริษัทแล้ว'); } catch (x) { app.toast(x.message, 'err'); } return; }
      if (a === 'xlsx' || a === 'docx') { try { const X = await import('./exports.js'); const cur = store.state.permits.find((x) => x.id === p.id) || p; if (a === 'xlsx') await X.downloadPermitXlsx(cur); else X.downloadPermitDocx(cur); store.audit(user, 'export', p.no, a === 'xlsx' ? 'ดาวน์โหลด Excel' : 'ดาวน์โหลด Word'); } catch (x) { app.toast(x.message || 'ดาวน์โหลดไม่สำเร็จ', 'err'); } return; }
      const commit = (action, payload = {}) => {
        const next = transition(store.state.permits.find((x) => x.id === p.id), action, user, payload, { ...ctxx, now: new Date() });
        store.upsertPermit(next, { actor: user.name, role: user.role, action, target: p.no, note: payload.reason || payload.note || '' });
        app.toast(`${ACTION_LABEL[action]}แล้ว`); app.refresh();
      };
      if (a === 'recordGas') return app.ask({ title: `บันทึกค่าก๊าซครั้งที่ ${gas.length + 1}`, submit: 'บันทึก', tone: 'good',
        body: `<p class="small">กรอกเฉพาะช่องที่วัดได้ (ตัวเลข) · เวลาบันทึกโดยระบบ</p><div class="two">${GAS_FIELDS.map((f) => `<div class="field"><label for="g-${f.key}">${esc(f.label)}</label><input class="input" id="g-${f.key}" name="${f.key}" inputmode="decimal" autocomplete="off"></div>`).join('')}</div><div class="field"><label for="g-by">ผู้บันทึก</label><input class="input" id="g-by" name="by" value="${esc(user.name)}"></div>`,
        onSubmit: (f) => commit('recordGas', { reading: Object.fromEntries([...GAS_FIELDS.map((x) => x.key), 'by'].map((k) => [k, f[k].value])) }) });
      if (a === 'delete') return app.ask({ title: 'ลบร่างนี้?', body: '<p>ลบแล้วกู้คืนไม่ได้</p>', submit: 'ลบร่าง', tone: 'danger', onSubmit: () => { store.removePermit(p.id, { actor: user.name, role: user.role, action: 'delete', target: p.no }); location.hash = '#/permits'; } });
      if (a === 'ownerApprove') return app.ask({ title: 'ตรวจหน้างานก่อนอนุมัติ', submit: 'อนุมัติ', tone: 'good',
        body: `<p class="small">ติ๊กเมื่อตรวจหน้างานจริงแล้วทุกข้อ</p>${pre.length ? '<h3>เช็กลิสต์ความปลอดภัยอาหาร</h3>' : '<p class="small">ฝ่ายช่างอนุมัติเพื่อส่งต่อ จป. — จป. จะเป็นผู้ตรวจและติ๊กส่วนที่ 2 ของฟอร์ม</p>'}${pre.map((i) => `<label class="check"><input type="checkbox" name="v" value="${esc(i.id)}"><span><span class="cat">${esc(CHECK_CATS[i.cat])}</span>${esc(i.text)}</span></label>`).join('')}<div class="field"><label for="n">หมายเหตุ (ถ้ามี)</label><input class="input" id="n" name="note"></div>`,
        onSubmit: (f) => { const verify = {}; f.querySelectorAll('input[name=v]:checked').forEach((c) => { verify[c.value] = true; }); commit('ownerApprove', { verify, note: f.note.value }); } });
      if (a === 'safetyApprove') return app.ask({ title: 'จป. อนุมัติ', submit: 'อนุมัติ', tone: 'good',
        body: `${inspect.length ? `<h3 style="margin:0">ส่วนที่ 2 · ตรวจพื้นที่</h3><p class="small">ติ๊กเมื่อตรวจหน้างานจริงแล้วทุกข้อ</p>${groupItems(inspect).map(([g, its]) => `<h3>${esc(g || 'ตรวจพื้นที่ตามประเภทงาน')}</h3>${its.map((i) => `<label class="check"><input type="checkbox" name="v" value="${esc(i.id)}"><span>${esc(i.text)}</span></label>`).join('')}`).join('')}` : ''}${ppeAll.length ? `<h3>ส่วนที่ 3 · อุปกรณ์ป้องกัน (PPE)</h3><p class="small">ผู้รับเหมาเสนอไว้ให้แล้ว — เพิ่ม/ลดได้ตามลักษณะงาน</p>${ppeAll.map((i) => `<label class="check"><input type="checkbox" name="ppe" value="${esc(i.id)}"${(p.ppe || []).includes(i.id) ? ' checked' : ''}><span>${esc(i.text)}</span></label>`).join('')}` : ''}${Xo.jsa ? `<div class="notice warn"><span>JSA ของใบนี้ผู้รับเหมาจัดทำเอง และคะแนนสอบของลูกน้องเป็นการแจ้งเอง (ลงชื่อรับทราบแล้ว ${sm.ok}/${sm.total} คน) — ควรเปิดดู JSA และรูปหลักฐานก่อนอนุมัติ</span></div>` : ''}<div class="field"><label for="n">หมายเหตุ (ถ้ามี)</label><input class="input" id="n" name="note"></div>`,
        onSubmit: (f) => { const verify = {}; f.querySelectorAll('input[name=v]:checked').forEach((c) => { if (c.name === 'v') verify[c.value] = true; }); const ppe = [...f.querySelectorAll('input[name=ppe]:checked')].map((c) => c.value); commit('safetyApprove', { verify, ppe: ppeAll.length ? ppe : undefined, note: f.note.value }); } });
      if (['ownerReturn', 'safetyReturn', 'stop', 'rejectClose'].includes(a)) {
        const T = { ownerReturn: ['ตีกลับให้แก้ไข', 'เหตุผลที่ตีกลับ (ผู้ยื่นจะเห็นข้อความนี้)', 'ตีกลับ', 'blue'], safetyReturn: ['ตีกลับให้แก้ไข', 'เหตุผลที่ตีกลับ (ผู้ยื่นจะเห็นข้อความนี้)', 'ตีกลับ', 'blue'],
          stop: ['สั่งหยุดงานทันที', 'เหตุผลที่สั่งหยุดงาน', 'สั่งหยุดงาน', 'danger'], rejectClose: ['ไม่รับปิดงาน', 'เหตุผล (เช่น พื้นที่ยังไม่สะอาด)', 'ไม่รับปิดงาน', 'blue'] }[a];
        return app.ask({ title: T[0], submit: T[2], tone: T[3], body: `<div class="field"><label for="r">${T[1]} <span class="req">*</span></label><textarea class="input" id="r" name="reason" required></textarea></div>`, onSubmit: (f) => commit(a, { reason: f.reason.value }) });
      }
      if (a === 'confirmClose') return app.ask({ title: 'ยืนยันปิดงาน', submit: 'ยืนยันปิดงาน', tone: 'good', body: '<p>ตรวจแล้วว่าเครื่องมือครบ พื้นที่สะอาด และพร้อมกลับมาผลิต</p><div class="field"><label for="n">หมายเหตุ</label><input class="input" id="n" name="note"></div>', onSubmit: (f) => commit('confirmClose', { note: f.note.value }) });
      if (a === 'requestClose') return openCloseDialog(p, close, user, commit, Xo.food);
    });
  } };
}

function openCloseDialog(p, closeItems, user, commit, food = true) {
  const ids = []; // ไฟล์ที่อัปโหลดในหน้าต่างนี้
  const d = app.ask({ title: 'ปิดงานและส่งตรวจ', submit: 'ส่งปิดงาน', tone: 'primary',
    body: `${food ? `<div class="notice info"><span>เครื่องมือที่นำเข้า: <b>${p.toolsIn}</b> ชิ้น — จำนวนที่นำออกต้องเท่ากัน</span></div>
      <div class="field"><label for="to">จำนวนเครื่องมือที่นำออก (ชิ้น) <span class="req">*</span></label><input class="input" id="to" name="toolsOut" type="number" inputmode="numeric" min="0" required></div>` : ''}
      ${closeItems.map((i) => `<label class="check"><input type="checkbox" name="c" value="${esc(i.id)}"><span><span class="cat">${esc(CHECK_CATS[i.cat])}</span>${esc(i.text)}</span></label>`).join('')}
      <div class="field"><label for="ph">รูปถ่ายหลังเสร็จงาน <span class="req">*</span></label><input class="input" id="ph" type="file" accept="image/*" capture="environment" multiple><span class="hint">ถ่ายให้เห็นพื้นที่หลังทำความสะอาด (ย่อรูปอัตโนมัติ)</span><div class="thumbs" id="prev"></div></div>
      <div class="field"><label for="nt">หมายเหตุ</label><input class="input" id="nt" name="note"></div>`,
    onSubmit: (f) => {
      const checks = {}; f.querySelectorAll('input[name=c]:checked').forEach((c) => { checks[c.value] = true; });
      const t = f.toolsOut ? f.toolsOut.value.trim() : ""; const toolsOut = t === '' ? null : Number(t);
      commit('requestClose', { close: { toolsOut: Number.isInteger(toolsOut) ? toolsOut : null, checks, photoIds: ids, note: f.note.value } });
    } });
  d.querySelector('#ph').addEventListener('change', async (e) => {
    for (const file of e.target.files) {
      try { const blob = await prepareUpload(file); const id = newId('file'); await putFile(id, blob, file.name); ids.push(id);
        const im = document.createElement('img'); im.alt = 'รูปที่แนบ'; im.src = URL.createObjectURL(blob); d.querySelector('#prev').append(im);
      } catch (x) { app.toast(x.message, 'err'); }
    }
    e.target.value = '';
  });
}

/** หน้าตรวจสถานะจาก QR (สาธารณะ: ไม่แสดงชื่อคนงานหรือข้อมูลส่วนบุคคล) */
export function verify({ params }) {
  const p = store.state.permits.find((x) => x.id === params.id || x.no === params.id);
  const m = maps();
  if (!p) return { html: html`<div class="verify stack"><div class="card stack" style="text-align:center"><h1>ตรวจสถานะใบอนุญาต</h1><div class="notice info">${ic('alert')}<span>ไม่พบใบอนุญาตนี้ในเครื่องนี้ — ต้นแบบเก็บข้อมูลในเบราว์เซอร์ จึงตรวจข้ามเครื่องไม่ได้ จนกว่าจะต่อฐานข้อมูลจริง</span></div><a class="btn blue" href="#/">ไปหน้าแรก</a></div></div>` };
  const st = effectiveStatus(p); const tone = { approved: 'st-ok', stopped: 'st-stop', expired: 'st-expired', closed: 'st-closed' }[st] || 'st-wait';
  const ok = st === 'approved';
  return { html: html`<div class="verify stack"><div class="card stack"><p class="kicker">ตรวจสถานะใบอนุญาต</p><h1>${p.no}</h1>
    <div class="status-banner ${tone}">${ic(STATUS[st].icon)}<div>${ok ? 'ใช้ได้ — อนุญาตให้ทำงาน' : 'ไม่อนุญาตให้ทำงาน'}<p>สถานะ: ${STATUS[st].label}</p></div></div>
    <dl class="kv"><dt>พื้นที่</dt><dd>${m.area[p.areaId]?.name}</dd><dt>ประเภทงาน</dt><dd>${m.wt[p.workTypeId]?.name}</dd><dt>ผู้รับเหมา</dt><dd>${p.company?.name}</dd><dt>มีผลถึง</dt><dd>${fmtDateTime(p.end)}</dd></dl>
    <p class="small">หน้านี้ไม่แสดงรายชื่อคนงานเพื่อคุ้มครองข้อมูลส่วนบุคคล · ต้นแบบ ข้อมูลสมมติ</p><a class="btn blue" href="#/">ไปหน้าแรก</a></div></div>` };
}
