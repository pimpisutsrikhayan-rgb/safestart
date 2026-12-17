import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, raw, ic, riskBadge, esc } from '../ui.js';
import { currentVersions, approveJsa, openHighRisks, reviewDue } from '../logic/jsa.js';
import { score, levelOf } from '../logic/risk.js';
import { buildImportPlan, plansToDocs, issuesToRows, readTable, COLUMNS } from '../logic/jsaImport.js';
import { buildTemplateWorkbook } from '../logic/jsaTemplate.js';
import { toCsv } from '../logic/csv.js';
import { fmtDate, fmtDateTime, daysUntil, toLocalStr } from '../logic/dates.js';
import { newId } from '../data/seed.js';
import { maps, jsaItem, empty, DRAFT_NOTE, matrixView } from './common.js';

const FILT = [['all', 'ทั้งหมด'], ['approved', 'อนุมัติแล้ว'], ['draft', 'ฉบับร่าง'], ['highrisk', 'มีความเสี่ยงสูงที่ยังเปิด'], ['review', 'ใกล้รอบทบทวน']];
const canManage = (u) => ['safety', 'admin'].includes(u.role);

export function jsaList({ user, query }) {
  const S = store.state; const now = new Date(); const m = maps();
  const f = FILT.some((x) => x[0] === query.f) ? query.f : 'all'; const q = (query.q || '').trim().toLowerCase();
  let list = currentVersions(S.jsas);
  if (f === 'approved' || f === 'draft') list = list.filter((j) => j.status === f);
  if (f === 'highrisk') { const ids = new Set(openHighRisks(S.jsas, S.settings.matrix).map((r) => r.jsaId)); list = list.filter((j) => ids.has(j.id)); }
  if (f === 'review') { const ids = new Set(reviewDue(S.jsas, S.settings.reviewWarnDays, now).map((r) => r.jsa.id)); list = list.filter((j) => ids.has(j.id)); }
  if (q) list = list.filter((j) => [j.title, j.dept, m.wt[j.workTypeId]?.name].join(' ').toLowerCase().includes(q));
  list.sort((a, b) => a.title.localeCompare(b.title, 'th'));
  return {
    html: html`<div class="page-h row-flex"><h1 class="grow">คลังประเมินความเสี่ยง</h1>${canManage(user) ? html`<a class="btn primary sm" href="#/jsa/import">${ic('upload')}<span>นำเข้า Excel</span></a>` : ''}</div>
      ${DRAFT_NOTE}
      <p class="small" style="margin:10px 0 6px">ประเภทแบบประเมิน: <b>JSA</b> (รอบแรก) · ความร้อน ไฟฟ้า ที่สูง แก๊ส สารเคมี การยศาสตร์ (REBA/RULA) อยู่ในเฟสถัดไป</p>
      <div class="chips" role="group" aria-label="กรอง">${FILT.map(([k, t]) => html`<button class="chip" data-f="${k}" aria-pressed="${k === f}">${t}</button>`)}</div>
      <div class="field"><label class="sr" for="q">ค้นหา</label><input id="q" class="input" type="search" placeholder="ค้นหา ชื่อ / แผนก / ประเภทงาน" value="${query.q || ''}"></div>
      <p class="small" style="margin-bottom:10px">พบ ${list.length} เอกสาร (แสดงเวอร์ชันปัจจุบันของแต่ละเอกสาร)</p>
      <div class="list">${list.length ? list.map((j) => jsaItem(j)) : empty('ไม่พบเอกสารตามเงื่อนไข', canManage(user) ? html`<p style="margin-top:8px"><a class="link" href="#/jsa/import">นำเข้าจากไฟล์ Excel</a></p>` : '')}</div>`,
    mount(el) {
      el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => app.nav(`/jsa?f=${b.dataset.f}${q ? '&q=' + encodeURIComponent(q) : ''}`)));
      el.querySelector('#q').addEventListener('change', (e) => app.nav(`/jsa?f=${f}&q=${encodeURIComponent(e.target.value)}`));
    },
  };
}

export function jsaDetail({ user, params }) {
  const S = store.state; const j = S.jsas.find((x) => x.id === params.id); const m = maps(); const mx = S.settings.matrix;
  if (!j) return { html: html`<div class="card empty stack"><h2>ไม่พบเอกสาร</h2><a class="btn blue" href="#/jsa">กลับคลัง</a></div>` };
  const versions = S.jsas.filter((x) => x.docKey === j.docKey).sort((a, b) => b.version - a.version);
  const isCurrent = currentVersions(S.jsas).some((x) => x.id === j.id);
  const rd = j.reviewDue ? daysUntil(j.reviewDue) : null;
  const stepRows = [...j.steps].sort((a, b) => a.no - b.no).map((s) => ({ s, i: levelOf(score(s.L, s.S), mx), r: levelOf(score(s.rL, s.rS), mx) }));
  return {
    html: html`<a class="link" href="#/jsa">← คลังประเมินความเสี่ยง</a>
    <div class="stack" style="margin-top:10px">
      <div><p class="small">${m.wt[j.workTypeId]?.name} · ${j.dept}</p><h1>${j.title}</h1>
        <div class="row-flex" style="margin-top:8px">${j.status === 'approved' ? html`<span class="badge st-ok">${ic('check')}<span>อนุมัติแล้ว</span></span>` : html`<span class="badge st-draft">${ic('file')}<span>ฉบับร่าง</span></span>`}<span class="badge st-closed">${ic('file')}<span>เวอร์ชัน ${j.version}</span></span>${!isCurrent ? html`<span class="badge st-expired">${ic('clock')}<span>ไม่ใช่เวอร์ชันปัจจุบัน</span></span>` : ''}
        ${rd !== null ? html`<span class="badge ${rd < 0 ? 'st-stop' : rd <= S.settings.reviewWarnDays ? 'st-wait' : 'st-ok'}">${ic('cal')}<span>${rd < 0 ? `เลยกำหนดทบทวน ${-rd} วัน` : `ทบทวนภายใน ${fmtDate(j.reviewDue)}`}</span></span>` : ''}</div></div>
      ${j.status !== 'approved' ? DRAFT_NOTE : ''}
      <dl class="kv card"><dt>ที่มา</dt><dd>${j.source === 'import' ? `นำเข้าจากไฟล์ ${j.fileName || ''} · ${j.importedAt ? fmtDateTime(j.importedAt) : ''} · ${j.importedBy}` : 'กรอกในระบบ'}</dd>${j.approvedAt ? html`<dt>อนุมัติ</dt><dd>${fmtDate(j.approvedAt)} โดย ${j.approvedBy}</dd>` : ''}</dl>
      ${user.role === 'safety' && j.status === 'draft' ? html`<button class="btn good" data-act="approve">${ic('shield')}<span>จป. ตรวจแล้ว อนุมัติเอกสารนี้</span></button>` : (j.status === 'draft' && user.role !== 'executive' ? html`<div class="notice info">${ic('lock')}<span>เฉพาะ จป. อนุมัติเอกสารได้</span></div>` : '')}
      <h2>ขั้นตอนงาน อันตราย และมาตรการ</h2>
      <div class="tbl-wrap" style="display:none" id="tbl-wide"><table class="tbl"><thead><tr><th>#</th><th>ขั้นตอน</th><th>อันตราย</th><th>เสี่ยงเดิม</th><th>มาตรการ</th><th>คงเหลือ</th><th>ผู้รับผิดชอบ / กำหนด</th></tr></thead><tbody>${stepRows.map(({ s, i, r }) => html`<tr><td>${s.no}</td><td>${s.step}</td><td>${s.hazard}</td><td>${riskBadge(i.id, `${i.label} (${score(s.L, s.S)})`)}</td><td>${s.controls}</td><td>${riskBadge(r.id, `${r.label} (${score(s.rL, s.rS)})`)}</td><td>${s.owner}<br><small>${fmtDate(s.due)} · ${s.done ? 'เสร็จแล้ว' : 'ยังไม่เสร็จ'}</small></td></tr>`)}</tbody></table></div>
      <div id="cards">${stepRows.map(({ s, i, r }) => html`<div class="step-card"><h3><span class="badge st-closed">${s.no}</span>${s.step}</h3><dl><dt>อันตราย</dt><dd>${s.hazard}</dd><dt>เสี่ยงเดิม</dt><dd>${riskBadge(i.id, `${i.label} · โอกาส ${s.L} × รุนแรง ${s.S} = ${score(s.L, s.S)}`)}</dd><dt>มาตรการ</dt><dd>${s.controls}</dd><dt>คงเหลือ</dt><dd>${riskBadge(r.id, `${r.label} · ${s.rL} × ${s.rS} = ${score(s.rL, s.rS)}`)}</dd><dt>ผู้รับผิดชอบ</dt><dd>${s.owner}</dd><dt>กำหนดเสร็จ</dt><dd>${fmtDate(s.due)} · ${s.done ? 'เสร็จแล้ว' : 'ยังไม่เสร็จ'}</dd></dl></div>`)}</div>
      <h2>ประวัติเวอร์ชัน</h2>
      <div class="list">${versions.map((v) => html`<a class="item" href="#/jsa/${v.id}" style="box-shadow:none"><span class="ico">${ic('file')}</span><span class="tx"><b>เวอร์ชัน ${v.version} · ${v.status === 'approved' ? 'อนุมัติ' : 'ฉบับร่าง'}</b><small>${v.importedAt ? 'นำเข้า ' + fmtDateTime(v.importedAt) : ''}${v.approvedAt ? ' · อนุมัติ ' + fmtDate(v.approvedAt) : ''}</small></span><span class="go">${ic('chev')}</span></a>`)}</div>
      <h2>เกณฑ์คะแนนที่ใช้</h2><div class="card">${matrixView(mx)}</div>
    </div>`,
    mount(el) {
      const mql = window.matchMedia('(min-width: 900px)'); const sync = () => { el.querySelector('#tbl-wide').style.display = mql.matches ? 'block' : 'none'; el.querySelector('#cards').style.display = mql.matches ? 'none' : 'block'; };
      sync(); mql.addEventListener?.('change', sync);
      el.querySelector('[data-act=approve]')?.addEventListener('click', () => app.ask({ title: 'อนุมัติเอกสาร JSA', submit: 'อนุมัติ', tone: 'good',
        body: `<p>ยืนยันว่า จป. ตรวจเนื้อหา "${esc(j.title)}" เวอร์ชัน ${j.version} แล้ว เวอร์ชันก่อนหน้าจะถูกแทนที่ในการเลือกของใบอนุญาตใหม่</p>`,
        onSubmit: () => { const now = toLocalStr(new Date()); const a = approveJsa(j, user.name, now, store.state.settings.reviewMonths);
          store.commit({ jsas: store.state.jsas.map((x) => (x.id === j.id ? a : x)) }, [{ actor: user.name, role: user.role, action: 'jsaApprove', target: `${j.title} v${j.version}`, note: `ทบทวนครั้งต่อไป ${a.reviewDue}` }]);
          app.toast('อนุมัติเอกสารแล้ว'); app.refresh(); } }));
    },
  };
}

export function jsaImport({ user }) {
  if (!canManage(user)) return noAccess('เฉพาะ จป. และแอดมินนำเข้า JSA ได้');
  let plan = null, fileName = '';
  return {
    html: html`<a class="link" href="#/jsa">← คลังประเมินความเสี่ยง</a>
    <div class="stack narrow" style="margin-top:10px"><h1>นำเข้า JSA จาก Excel/CSV</h1>
      ${DRAFT_NOTE}
      <div class="card stack"><h2>1. ดาวน์โหลดแม่แบบ</h2><p>กรอก 1 แถว = 1 ขั้นตอนงาน ตามแม่แบบ (มีแผ่นคำอธิบายและตัวอย่าง)</p>
        <div class="btn-row"><button class="btn blue" id="dl-xlsx">${ic('download')}<span>แม่แบบ Excel</span></button><button class="btn" id="dl-csv">${ic('download')}<span>แม่แบบ CSV</span></button></div></div>
      <div class="card stack"><h2>2. เลือกไฟล์ที่กรอกแล้ว</h2><div class="dropzone" id="dz">${ic('upload', 'big')}<p><b>เลือกไฟล์ .xlsx หรือ .csv</b></p><p class="small">ระบบจะแสดงตัวอย่างและแจ้งแถวที่ผิดก่อนบันทึก — ยังไม่บันทึกอะไรจนกว่าคุณจะกดยืนยัน</p>
        <label class="btn primary sm" style="cursor:pointer">เลือกไฟล์<input id="file" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="sr"></label></div></div>
      <div id="result" aria-live="polite"></div></div>`,
    mount(el) {
      const S = () => store.state; const res = el.querySelector('#result');
      const tplCtx = () => ({ workTypes: S().workTypes, matrix: S().settings.matrix });
      el.querySelector('#dl-xlsx').addEventListener('click', async () => { const X = await app.xlsx(); app.download('safestart-jsa-template.xlsx', new Blob([X.write(buildTemplateWorkbook(X, tplCtx()), { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); });
      el.querySelector('#dl-csv').addEventListener('click', () => app.download('safestart-jsa-template.csv', toCsv([COLUMNS.map((c) => c.header)]), 'text/csv;charset=utf-8'));
      const handle = async (file) => {
        if (!file) return; fileName = file.name;
        if (file.size > 5 * 1024 * 1024) { res.innerHTML = '<div class="notice err"><span>ไฟล์ใหญ่เกิน 5 MB</span></div>'; return; }
        const isCsv = /\.csv$/i.test(file.name);
        if (!isCsv && !/\.xlsx$/i.test(file.name)) { res.innerHTML = '<div class="notice err"><span>รองรับเฉพาะ .xlsx และ .csv (ถ้าเป็นไฟล์ .xls เก่า ให้ "บันทึกเป็น" .xlsx ก่อน)</span></div>'; return; }
        try {
          const X = await app.xlsx();
          const data = isCsv ? await file.text() : new Uint8Array(await file.arrayBuffer());
          const { aoa, sheetName } = readTable(X, data, { isCsv });
          plan = buildImportPlan(aoa, { workTypes: S().workTypes, matrix: S().settings.matrix, existing: S().jsas, now: new Date() });
          plan.sheetName = sheetName; renderPlan();
        } catch (x) { res.innerHTML = ''; res.append(Object.assign(document.createElement('div'), { className: 'notice err', textContent: 'อ่านไฟล์ไม่สำเร็จ: ' + x.message })); }
      };
      el.querySelector('#file').addEventListener('change', (e) => handle(e.target.files[0]));
      const dz = el.querySelector('#dz');
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); }); dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
      dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('drag'); handle(e.dataTransfer.files[0]); });

      function renderPlan() {
        const s = plan.summary;
        if (plan.fileErrors.length) { res.innerHTML = html`<div class="notice err" role="alert">${ic('alert')}<div><b>นำเข้าไม่ได้</b><br>${plan.fileErrors[0]}</div></div>`; return; }
        if (!plan.rows.length) { res.innerHTML = html`<div class="notice warn">${ic('alert')}<span>ไม่พบแถวข้อมูลในไฟล์ (มีแต่หัวตาราง)</span></div>`; return; }
        const bad = plan.rows.filter((r) => r.issues.length);
        const okGroups = plan.groups.filter((g) => g.status === 'ok');
        res.innerHTML = html`<div class="card stack"><h2>3. ตรวจไฟล์: ${fileName}</h2>
          <div class="summary"><div class="card"><div class="big-num">${s.total}</div><div class="small">แถวทั้งหมด</div></div><div class="card"><div class="big-num" style="color:#0A6338">${s.ok + s.warn}</div><div class="small">แถวผ่าน</div></div><div class="card"><div class="big-num" style="color:#9C170D">${s.error}</div><div class="small">แถวผิด</div></div><div class="card"><div class="big-num">${okGroups.length}/${plan.groups.length}</div><div class="small">JSA ที่นำเข้าได้</div></div></div>
          ${s.error ? html`<div class="notice err" role="alert">${ic('alert')}<span>JSA ที่มีแถวผิดแม้เพียงแถวเดียวจะ <b>ไม่ถูกนำเข้า</b> (ข้ามทั้งฉบับ) — แก้ไฟล์แล้วอัปโหลดใหม่ หรือนำเข้าเฉพาะฉบับที่ถูกต้องก่อนก็ได้</span></div>` : html`<div class="notice ok">${ic('check')}<span>ทุกแถวผ่านการตรวจ</span></div>`}
          <h3>JSA ในไฟล์</h3><div class="list">${plan.groups.map((g) => html`<div class="item" style="box-shadow:none;border-color:${g.status === 'ok' ? 'var(--green)' : '#B42318'}"><span class="ico">${ic(g.status === 'ok' ? 'check' : 'alert')}</span><span class="tx"><b>${g.title}</b><small>${g.workTypeName} · ${g.dept} · ${g.rows.length} ขั้นตอน (แถว ${g.rowNos.join(', ')})</small>${g.status === 'ok' ? html`<small>${g.existingVersion ? `มีเอกสารนี้อยู่แล้ว (v${g.existingVersion}) → จะสร้าง v${g.newVersion} เป็นฉบับร่าง` : 'เอกสารใหม่ → v1 ฉบับร่าง'}${g.note ? ' · ' + g.note : ''}</small>` : ''}</span>${g.status === 'ok' ? html`<span class="badge st-ok">${ic('check')}<span>นำเข้าได้</span></span>` : html`<span class="badge st-stop">${ic('stop')}<span>ข้ามทั้งฉบับ</span></span>`}</div>`)}</div>
          ${bad.length ? html`<h3>แถวที่มีปัญหา (${bad.length})</h3><div class="tbl-wrap"><table class="tbl" style="min-width:600px"><thead><tr><th>แถว</th><th>คอลัมน์</th><th>ปัญหา</th><th>ระดับ</th></tr></thead><tbody>${bad.flatMap((r) => r.issues.map((i) => html`<tr class="row-${i.level}"><td>${r.rowNo}</td><td>${i.col}</td><td>${i.msg}</td><td>${i.level === 'error' ? html`<span class="badge st-stop">${ic('stop')}<span>ผิด</span></span>` : html`<span class="badge st-wait">${ic('alert')}<span>เตือน</span></span>`}</td></tr>`))}</tbody></table></div>
            <button class="btn" id="dl-err">${ic('download')}<span>ดาวน์โหลดรายงานแถวที่มีปัญหา (CSV)</span></button>` : ''}
          ${okGroups.length ? html`<div class="tbl-wrap"><table class="tbl" style="min-width:560px"><caption class="small" style="text-align:left;padding:8px">ตัวอย่างข้อมูลที่จะบันทึก (ตัวอย่างสูงสุด 8 แถว)</caption><thead><tr><th>JSA</th><th>#</th><th>ขั้นตอน</th><th>อันตราย</th><th>เสี่ยงเดิม</th><th>คงเหลือ</th></tr></thead><tbody>${okGroups.flatMap((g) => g.steps.map((st) => ({ g, st }))).slice(0, 8).map(({ g, st }) => html`<tr><td>${g.title}</td><td>${st.no}</td><td>${st.step}</td><td>${st.hazard}</td><td>${riskBadge(st.initial, levelOf(score(st.L, st.S), S().settings.matrix).label)}</td><td>${riskBadge(st.residual, levelOf(score(st.rL, st.rS), S().settings.matrix).label)}</td></tr>`)}</tbody></table></div>` : ''}
          ${okGroups.length ? html`<button class="btn good" id="commit">${ic('check')}<span>ยืนยัน: บันทึก ${okGroups.length} JSA (${s.rowsToImport} แถว) เป็นฉบับร่าง</span></button><p class="small">ฉบับที่นำเข้าเป็น "ฉบับร่าง" จนกว่า จป. จะตรวจและอนุมัติ</p>` : html`<div class="notice warn">${ic('alert')}<span>ไม่มี JSA ที่นำเข้าได้ — แก้ไฟล์แล้วอัปโหลดใหม่</span></div>`}</div>`.toString();
        res.querySelector('#dl-err')?.addEventListener('click', () => app.download('safestart-import-errors.csv', toCsv(issuesToRows(plan)), 'text/csv;charset=utf-8'));
        res.querySelector('#commit')?.addEventListener('click', () => {
          const docs = plansToDocs(plan, { idFn: () => newId('jsa'), nowStr: toLocalStr(new Date()), actorName: user.name, fileName });
          store.commit({ jsas: [...S().jsas, ...docs] }, [{ actor: user.name, role: user.role, action: 'jsaImport', target: fileName, note: `นำเข้า ${docs.length} JSA (${s.rowsToImport} แถว) เป็นฉบับร่าง; ข้าม ${plan.summary.groupsSkipped} JSA ที่มีแถวผิด` }]);
          app.toast(`นำเข้าแล้ว ${docs.length} JSA (ฉบับร่าง)`); location.hash = '#/jsa?f=draft';
        });
      }
    },
  };
}
