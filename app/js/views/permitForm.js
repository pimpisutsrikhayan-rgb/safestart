import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, raw, ic, flight, esc, qrSvg } from '../ui.js';
import { validateSubmit, readiness, clonePermitDraft, can, transition, RuleError, ackState, ackSummary, inductionOf, extrasOf } from '../logic/permit.js';
import { matchForWorkType, jsaToRows } from '../logic/jsa.js';
import { ppeListOf, typeFormOf } from '../logic/config.js';
import { isConfined, blankConfined } from '../logic/confined.js';
import { fmtDate, fmtRange, toDateStr, toLocalStr, parseLocal } from '../logic/dates.js';
import { newId, CHECK_CATS } from '../data/seed.js';
import { maps, DRAFT_NOTE } from './common.js';

const STEPS = ['ข้อมูลทั่วไป', 'คนงาน', 'JSA', 'ยื่น'];
const LAST = STEPS.length;
const setPath = (o, path, v) => { const k = path.split('.'); let c = o; while (k.length > 1) c = (c[k.shift()] ??= {}); c[k[0]] = v; };
const split = (iso) => { const d = parseLocal(iso); return d ? { d: toDateStr(d), t: toLocalStr(d).slice(11) } : null; };

export function permitForm({ user, params, query, mode }) {
  if (user.role !== 'contractor') return noAccess('เฉพาะหัวหน้าผู้รับเหมาที่ยื่นคำขอได้ (ในต้นแบบ ให้สลับเป็นบทบาท "ผู้รับเหมา (หัวหน้า)") — ลูกน้องมีหน้าลงชื่อรับทราบแยกต่างหาก');
  const S = store.state; const now = new Date();
  let p, step = Math.min(LAST, Math.max(1, parseInt(query.step, 10) || 1));
  if (mode === 'edit') {
    const found = S.permits.find((x) => x.id === params.id);
    if (!found) return { html: html`<div class="card empty"><h2>ไม่พบใบอนุญาต</h2><a class="btn blue" href="#/permits">กลับ</a></div>` };
    if (!can('edit', found, user, now).ok) return noAccess('แก้ไขได้เฉพาะร่างหรือใบที่ถูกตีกลับของคุณ');
    p = structuredClone(found); p.ownJsa ||= { rows: [] };
  } else if (query.from && S.permits.some((x) => x.id === query.from && x.createdBy === user.id)) {
    // คัดลอกจากใบก่อนหน้าของหัวหน้าคนนี้ — ไม่เอาผลลงชื่อ/อนุมัติ/เช็กลิสต์ (ต้องทำใหม่ทุกครั้ง)
    p = clonePermitDraft(S.permits.find((x) => x.id === query.from), user, newId, now);
    const qa = S.areas.find((a) => a.id === query.area); if (qa) p.areaId = qa.id;
    if (!p.workers.length) p.workers = [{ id: newId('w'), name: '', duty: '' }];
  } else {
    const area = S.areas.find((a) => a.id === query.area);
    p = { id: newId('ptw'), no: '', status: 'draft', createdBy: user.id, createdAt: toLocalStr(now), updatedAt: toLocalStr(now), submittedAt: '',
      company: { name: user.company || '', contact: user.name.replace(/\s*\(.*\)\s*$/, ''), phone: '' }, workers: [{ id: newId('w'), name: '', duty: '' }],
      areaId: area?.id || '', workTypeId: '', description: '', start: '', end: '', ownJsa: { rows: [] }, jsaAck: false, toolsIn: null, pre: {}, ppe: [], ownerVerify: null, approvals: {}, timeline: [], close: null };
  }
  const lockedArea = mode !== 'edit' && !query.from && !!query.area && S.areas.some((a) => a.id === query.area);
  const today = toDateStr(now);
  const sp = split(p.start) || { d: today, t: '08:00' }, ep = split(p.end) || { d: today, t: '17:00' };
  const dt = { sd: sp.d, st: sp.t, ed: ep.d, et: ep.t };
  let errors = [];
  const mine = S.permits.filter((x) => x.createdBy === user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const showCopy = mode !== 'edit' && !query.from && !p.no && mine.length > 0 && step === 1;
  const combine = () => { p.start = dt.sd && dt.st ? `${dt.sd}T${dt.st}` : ''; p.end = dt.ed && dt.et ? `${dt.ed}T${dt.et}` : ''; };
  const ctxx = () => ({ areas: S.areas, workTypes: S.workTypes, jsas: store.state.jsas, induction: store.state.settings.induction, extras: store.state.settings.extras, preItems: store.state.settings.checklists.pre, ppeList: ppeListOf(store.state.settings), closeItems: [], now: new Date() });

  function save(entryNote) {
    combine(); p.updatedAt = toLocalStr(new Date());
    // ลูกน้องอาจลงชื่อไปแล้วระหว่างที่หัวหน้ากรอกฟอร์ม — ใช้ผลลงชื่อล่าสุดจากที่เก็บ ไม่ทับด้วยสำเนาเก่า
    const live = S.permits.find((x) => x.id === p.id); if (live) for (const w of p.workers) { const lw = live.workers.find((x) => x.id === w.id); if (lw?.ack) w.ack = lw.ack; }
    const first = !p.no;
    if (first) p.no = store.nextPermitNo();
    store.upsertPermit(structuredClone(p), { actor: user.name, role: user.role, action: first ? 'create' : 'saveDraft', target: p.no, note: entryNote || '' });
  }

  return {
    html: html`<div id="form-root"></div>`,
    mount(el) {
      const root = el.querySelector('#form-root');
      const fieldErr = (f) => errors.filter((e) => e.field === f || e.field.startsWith(f + '.')).map((e) => html`<div class="err-t">${ic('alert')}<span>${e.msg}</span></div>`);
      const cls = (f) => (errors.some((e) => e.field === f) ? ' err' : '');

      function copyBox() {
        if (!showCopy) return '';
        const sel = mine.slice(0, 3);
        return html`<div class="card soft"><h3>เริ่มจากใบก่อนหน้าของคุณ (กรอกน้อยลง)</h3><p class="small" style="margin:4px 0 8px">คัดลอกบริษัท รายชื่อคนงาน ประเภทงาน และ JSA มาเป็นร่างใหม่ — <b>วันเวลา เช็กลิสต์ และการลงชื่อรับทราบของลูกน้องต้องทำใหม่ทุกครั้ง</b></p>${sel.map((x) => html`<a class="btn sm blue" style="margin:2px 0" href="#/permit/new?from=${x.id}${query.area ? '&area=' + encodeURIComponent(query.area) : ''}">${ic('file')}<span>คัดลอกจาก ${x.no} · ${(maps().wt[x.workTypeId]?.name) || 'ยังไม่เลือกประเภทงาน'}</span></a>`)}</div>`;
      }
      function readyCard() {
        combine(); const R = readiness(p, ctxx()); const left = R.filter((r) => !r.done).length;
        return html`<div class="card ready" aria-label="พร้อมยื่นหรือยัง"><div class="row-flex" style="justify-content:space-between"><b>พร้อมยื่นหรือยัง</b><span class="badge ${left ? 'st-wait' : 'st-ok'}">${ic(left ? 'clock' : 'check')}<span>${left ? 'ขาดอีก ' + left + ' หัวข้อ' : 'ครบ พร้อมยื่น'}</span></span></div>
          <ul class="ready-l">${R.map((r) => html`<li><a data-go="${r.step}" href="#/permit/${p.no ? 'edit/' + p.id : 'new'}?step=${r.step}" class="${r.done ? 'done' : 'todo'}">${ic(r.done ? 'check' : 'clock')}<span>${r.label}${r.detail ? ` · ${r.detail}` : ''}</span><small>${r.done ? 'ครบ' : 'ไปกรอก'}</small></a></li>`)}</ul></div>`;
      }

      function body() {
        const c = p.company || {}; const m = maps();
        if (step === 1) return html`
          ${copyBox()}
          <h2 class="stepper-t">ผู้รับเหมา</h2>
          <div class="field${cls('company.name')}"><label for="f1">ชื่อบริษัทผู้รับเหมา <span class="req">*</span></label><input class="input" id="f1" data-f="company.name" value="${c.name}" autocomplete="organization">${fieldErr('company.name')}</div>
          <div class="field${cls('company.contact')}"><label for="f2">ผู้ประสานงาน <span class="req">*</span></label><input class="input" id="f2" data-f="company.contact" value="${c.contact}" autocomplete="name">${fieldErr('company.contact')}</div>
          <div class="field${cls('company.phone')}"><label for="f3">เบอร์โทร <span class="req">*</span></label><input class="input" id="f3" data-f="company.phone" type="tel" inputmode="tel" value="${c.phone}" autocomplete="tel" placeholder="เช่น 0800000000">${fieldErr('company.phone')}</div>
          <h2 class="stepper-t" style="margin-top:14px">งาน พื้นที่ และเวลา</h2>
          <div class="field${cls('areaId')}"><label for="a">พื้นที่ทำงาน <span class="req">*</span></label>${lockedArea ? html`<div class="input" style="display:flex;gap:10px;align-items:center;background:var(--chip)">${ic('qr')}<span>${m.area[p.areaId].name} (${m.area[p.areaId].zone})</span></div><span class="hint">มาจาก QR ที่สแกน — ล็อกแล้ว</span>` : html`<select class="input" id="a" data-f="areaId"><option value="">— เลือกพื้นที่ —</option>${store.state.areas.map((a) => html`<option value="${a.id}" ${a.id === p.areaId ? 'selected' : ''}>${a.name} (${a.zone})</option>`)}</select>`}${fieldErr('areaId')}</div>
          <div class="field${cls('workTypeId')}"><span class="lbl-t">ประเภทงาน <span class="req">*</span></span><div class="tiles">${store.state.workTypes.map((w) => html`<button class="tile" type="button" data-wt="${w.id}" aria-pressed="${w.id === p.workTypeId}">${ic(w.icon)}<span>${w.name}</span></button>`)}</div><span class="hint">ผลอบรม/แบบทดสอบของลูกน้องผูกกับประเภทงาน — ถ้าเปลี่ยนประเภทงานทีหลัง ลูกน้องต้องลงชื่อใหม่</span>${fieldErr('workTypeId')}</div>
          <div class="field${cls('description')}"><label for="d">ลักษณะงาน <span class="req">*</span></label><textarea class="input" id="d" data-f="description" placeholder="อธิบายสั้น ๆ ว่าทำอะไร">${p.description}</textarea>${fieldErr('description')}</div>
          <div class="two"><div class="field${cls('start')}"><label for="sd">วันที่เริ่ม</label><input class="input" id="sd" type="date" data-dt="sd" value="${dt.sd}"><span class="hint" data-fmt="sd">${fmtDate(dt.sd)}</span></div><div class="field"><label for="st">เวลาเริ่ม</label><input class="input" id="st" type="time" data-dt="st" value="${dt.st}"></div></div>
          <div class="two"><div class="field${cls('end')}"><label for="ed">วันที่สิ้นสุด</label><input class="input" id="ed" type="date" data-dt="ed" value="${dt.ed}"><span class="hint" data-fmt="ed">${fmtDate(dt.ed)}</span></div><div class="field"><label for="et">เวลาสิ้นสุด</label><input class="input" id="et" type="time" data-dt="et" value="${dt.et}"></div></div>
          ${fieldErr('start')}${fieldErr('end')}
          <p class="small">ใบอนุญาตจะหมดอายุอัตโนมัติเมื่อถึงเวลาสิ้นสุด</p>`;
        if (step === 2) {
          const I = store.state.settings.induction; const sm = ackSummary(p, I); const wtn = m.wt[p.workTypeId]?.name;
          return html`
          <div class="notice info">${ic('lock')}<span>เก็บเท่าที่จำเป็น: ชื่อ หน้าที่ ผลสอบ รูปหลักฐาน และลายเซ็น — ไม่เก็บเลขบัตรประชาชน (ดูหน้า "ข้อมูลส่วนบุคคล PDPA")</span></div>
          ${!p.workTypeId ? html`<div class="notice warn">${ic('alert')}<span>ยังไม่ได้เลือกประเภทงาน (ขั้นที่ 1) — ลูกน้องจะลงชื่อไม่ได้จนกว่าจะเลือก</span></div>` : ''}
          ${(p.workers || []).map((w, i) => { const a = ackState(w, p, I); const okc = a.state === 'ok';
            return html`<div class="worker"><div class="worker-h"><span>คนที่ ${i + 1}</span>${p.workers.length > 1 ? html`<button class="btn sm" data-rm="${i}" type="button" aria-label="ลบคนที่ ${i + 1}">${ic('trash')}<span>ลบ</span></button>` : ''}</div>
            <div class="field${cls(`workers.${i}.name`)}"><label>ชื่อ-สกุล <span class="req">*</span></label><input class="input" data-w="${i}:name" value="${w.name}">${fieldErr(`workers.${i}.name`)}</div>
            <div class="field"><label>ตำแหน่ง/หน้าที่</label><input class="input" data-w="${i}:duty" value="${w.duty}" placeholder="เช่น ช่างไฟฟ้า"></div>
            ${String(w.name || '').trim() ? html`<span class="badge ${okc ? 'st-ok' : 'st-wait'}">${ic(okc ? 'check' : 'clock')}<span>${a.label}</span></span>` : ''}
            ${errors.some((e) => e.field === `workers.${i}.ack`) ? fieldErr(`workers.${i}.ack`) : ''}</div>`; })}
          ${errors.some((e) => e.field === 'workers') ? fieldErr('workers') : ''}
          <button class="btn" data-add type="button">${ic('plus')}<span>เพิ่มคนงาน</span></button>
          <div class="card" style="margin-top:14px"><h3>ให้ลูกน้องลงชื่อรับทราบ</h3>
            <p class="small" style="margin:6px 0">ทุกคนต้อง <b>ดูวิดีโอ → ทำแบบทดสอบให้ได้ ${I.passMark}/${I.outOf} ขึ้นไป → เซ็นชื่อ</b> ใหม่ทุกครั้งที่เข้า${wtn ? ` (ประเภทงาน: ${wtn})` : ''} แล้วจึงยื่นคำขอได้ · ตอนนี้ลงชื่อแล้ว <b>${sm.ok}/${sm.total}</b> คน</p>
            ${p.no ? html`<div id="ackqr" class="center"></div><p class="small center"><a class="link" href="#/ack/${p.id}" target="_blank" rel="noopener">เปิดหน้าลงชื่อ (ต้นแบบ: สลับเป็นบทบาท "ลูกน้อง")</a></p><button class="btn" type="button" data-refresh>${ic('return')}<span>รีเฟรชสถานะ</span></button>` : html`<div class="notice warn">${ic('alert')}<span>กด "บันทึกร่าง" ก่อน เพื่อให้ได้ลิงก์/QR ให้ลูกน้องลงชื่อ</span></div>`}
            <p class="small" style="margin-top:8px">ต้นแบบนี้ไม่มีล็อกอิน: ลูกน้องเลือกชื่อตัวเองจากรายชื่อ และกรอกคะแนนเอง พร้อมแนบรูปหลักฐาน (ของจริงต้องมีบัญชี/ลิงก์เฉพาะคน)</p></div>`;
        }
        if (step === 3) {
          const matches = matchForWorkType(store.state.jsas, p.workTypeId);
          const pre = store.state.settings.checklists.pre; const rows = p.ownJsa?.rows || []; const X = extrasOf(store.state.settings.extras);
          return html`
          ${X.jsa ? html`<h2 class="stepper-t">JSA ของงานนี้ (ทำใหม่ทุกครั้ง)</h2>
          <p class="small" style="margin-bottom:8px">เขียนทีละขั้นตอน: ทำอะไร → อันตรายคืออะไร → ควบคุมอย่างไร (ไม่ต้องให้คะแนนความเสี่ยง)</p>
          ${matches.length ? html`<div class="card soft"><p class="small" style="margin-bottom:6px">เริ่มจากแบบตัวอย่างของบริษัทได้ แล้วแก้ให้ตรงงานจริง:</p>${matches.map((j) => html`<button class="btn sm blue" type="button" data-copy="${j.id}" style="margin:2px 0">${ic('file')}<span>คัดลอกจาก "${j.title}" ${j.status === 'approved' ? '' : '(ฉบับร่าง)'}</span></button>`)}</div>${matches.some((j) => j.status !== 'approved') ? DRAFT_NOTE : ''}` : (p.workTypeId ? html`<div class="notice info">${ic('alert')}<span>ยังไม่มีแบบตัวอย่างของบริษัทสำหรับงานประเภทนี้ — เขียนเองได้เลย</span></div>` : html`<div class="notice warn">${ic('alert')}<span>ยังไม่ได้เลือกประเภทงาน (ขั้นที่ 1)</span></div>`)}
          <div class="field"><label for="an">ผู้วิเคราะห์ JSA</label><input class="input" id="an" data-f="ownJsa.analyst" value="${p.ownJsa?.analyst || p.company?.contact || ''}"><span class="hint">ถ้าเว้นไว้ ระบบใช้ชื่อผู้ประสานงาน · วันที่ใช้วันที่ยื่นคำขอ</span></div>
          ${rows.map((r, i) => html`<div class="worker"><div class="worker-h"><span>ขั้นตอนที่ ${i + 1}</span><button class="btn sm" data-rmrow="${i}" type="button" aria-label="ลบขั้นตอนที่ ${i + 1}">${ic('trash')}<span>ลบ</span></button></div>
            <div class="field${cls(`ownJsa.${i}.step`)}"><label>ขั้นตอนงาน <span class="req">*</span></label><input class="input" data-r="${i}:step" value="${r.step}">${fieldErr(`ownJsa.${i}.step`)}</div>
            <div class="field${cls(`ownJsa.${i}.hazard`)}"><label>อันตรายที่อาจเกิด <span class="req">*</span></label><textarea class="input" data-r="${i}:hazard">${r.hazard}</textarea>${fieldErr(`ownJsa.${i}.hazard`)}</div>
            <div class="field${cls(`ownJsa.${i}.control`)}"><label>มาตรการควบคุม <span class="req">*</span></label><textarea class="input" data-r="${i}:control">${r.control}</textarea>${fieldErr(`ownJsa.${i}.control`)}</div>
            <div class="field"><label>สาเหตุที่ก่อให้เกิดความผิดพลาด</label><textarea class="input" data-r="${i}:cause" placeholder="เช่น ไม่ได้ตรวจก่อนเริ่ม / เร่งทำงาน">${r.cause || ''}</textarea></div></div>`)}
          ${fieldErr('ownJsa')}
          <button class="btn" data-addrow type="button">${ic('plus')}<span>เพิ่มขั้นตอน</span></button>
          <label class="check${p.jsaAck ? ' on' : ''}${errors.some((e) => e.field === 'jsaAck') ? ' err' : ''}" style="margin-top:10px"><input type="checkbox" data-f="jsaAck" ${p.jsaAck ? 'checked' : ''}><span>ข้าพเจ้าจัดทำ JSA ของงานนี้และแจ้งคนงานทุกคนแล้ว</span></label>${fieldErr('jsaAck')}` : ''}
          ${isConfined(p) ? (() => { p.confined ??= blankConfined(); const c = p.confined; c.assistants = [0, 1, 2].map((i) => c.assistants?.[i] || ''); return html`<h2 class="stepper-t" style="margin-top:18px">ข้อมูลงานในที่อับอากาศ</h2>
          <p class="small" style="margin-bottom:8px">ผู้ปฏิบัติงานไม่เกิน 6 คนต่อใบ · ใบรับรองรายคนและรายการความพร้อม ฝ่ายช่างจะตรวจตอนอนุมัติ · ค่าก๊าซบันทึกหลังใบอนุมัติแล้ว</p>
          <div class="field${cls('confined.supervisor')}"><label for="cs">ผู้ควบคุมงานในที่อับอากาศ (อยู่หน้างานตลอด) <span class="req">*</span></label><input class="input" id="cs" data-f="confined.supervisor" value="${c.supervisor || ''}">${fieldErr('confined.supervisor')}</div>
          <div class="field${cls('confined.assistants')}"><label>ผู้ช่วย (1–3 คน) <span class="req">*</span></label>${[0, 1, 2].map((i) => html`<input class="input" style="margin-bottom:6px" data-f="confined.assistants.${i}" value="${c.assistants[i]}" aria-label="ผู้ช่วยคนที่ ${i + 1}" placeholder="ผู้ช่วยคนที่ ${i + 1}${i ? ' (ถ้ามี)' : ''}">`)}${fieldErr('confined.assistants')}</div>
          <div class="field${cls('confined.grantor')}"><label for="cg">ผู้อนุญาต/เจ้าของงาน (ฝั่งผู้รับเหมา) <span class="req">*</span></label><input class="input" id="cg" data-f="confined.grantor" value="${c.grantor || ''}">${fieldErr('confined.grantor')}</div>`; })() : ''}
          ${(() => { const list = ppeListOf(store.state.settings); if (!list.length) return ''; const rec = new Set(typeFormOf(store.state.settings, p.workTypeId).ppe); return html`<h2 class="stepper-t" style="margin-top:18px">อุปกรณ์ป้องกันส่วนบุคคล (PPE) ที่คิดว่าต้องใช้ <small class="muted">· จป. จะตรวจยืนยันอีกครั้ง</small></h2>
          <p class="small" style="margin-bottom:8px">เลือกอุปกรณ์ที่คนงานจะใช้ในงานนี้ ${rec.size ? '(ป้าย "แนะนำ" = ตามประเภทงานที่เลือก)' : ''} · ฉบับร่าง จป. ต้องตรวจรายการก่อนใช้</p>
          ${list.map((i) => html`<label class="check${(p.ppe || []).includes(i.id) ? ' on' : ''}"><input type="checkbox" data-ppe="${i.id}" ${(p.ppe || []).includes(i.id) ? 'checked' : ''}><span>${i.text}${rec.has(i.id) ? html` <small class="muted">· แนะนำ</small>` : ''}</span></label>`)}${fieldErr('ppe')}`; })()}
          ${X.food ? html`<h2 class="stepper-t" style="margin-top:18px">เช็กลิสต์ความปลอดภัยอาหาร (ก่อนเริ่มงาน)</h2>
          <p class="small" style="margin-bottom:8px">ฉบับร่าง จป./ฝ่ายประกันคุณภาพต้องตรวจรายการก่อนใช้ — ฝ่ายช่างจะตรวจหน้างานซ้ำอีกครั้งตอนอนุมัติ</p>
          <div class="field${cls('toolsIn')}"><label for="ti">จำนวนเครื่องมือที่นำเข้าพื้นที่ (ชิ้น) <span class="req">*</span></label><input class="input" id="ti" data-num="toolsIn" type="number" inputmode="numeric" min="0" value="${p.toolsIn ?? ''}"><span class="hint">ตอนปิดงานต้องนำออกครบเท่านี้</span>${fieldErr('toolsIn')}</div>
          ${Object.entries(CHECK_CATS).map(([cat, label]) => { const its = pre.filter((i) => i.cat === cat); return its.length ? html`<h3 style="margin:10px 0 6px">${label}</h3>${its.map((i) => html`<label class="check${p.pre?.[i.id] ? ' on' : ''}"><input type="checkbox" data-pre="${i.id}" ${p.pre?.[i.id] ? 'checked' : ''}><span>${i.text}</span></label>${fieldErr(`pre.${i.id}`)}`)}` : ''; })}` : ''}`;
        }
        // step 4 (ทบทวนและยื่น)
        combine();
        const all = validateSubmit(p, ctxx()); const sm = ackSummary(p, store.state.settings.induction);
        return html`<h2 class="stepper-t">ทบทวนก่อนยื่น</h2>
          ${all.length ? html`<div class="notice err" role="alert">${ic('alert')}<div><b>ยังยื่นไม่ได้ — ต้องแก้ ${all.length} จุด</b><ul style="margin-top:6px;padding-left:18px;list-style:disc">${all.slice(0, 8).map((e) => html`<li><a class="link" href="#/permit/${mode === 'edit' || p.no ? 'edit/' + p.id : 'new'}?step=${e.step}" data-go="${e.step}">${e.msg}</a></li>`)}</ul>${all.length > 8 ? `…และอีก ${all.length - 8} จุด` : ''}</div></div>` : html`<div class="notice ok">${ic('check')}<span>ข้อมูลครบ พร้อมยื่น</span></div>`}
          <dl class="kv card"><dt>บริษัท</dt><dd>${p.company?.name || '-'}</dd><dt>ผู้ประสานงาน</dt><dd>${p.company?.contact || '-'} · ${p.company?.phone || '-'}</dd>
          <dt>พื้นที่</dt><dd>${m.area[p.areaId]?.name || '-'}</dd><dt>ประเภทงาน</dt><dd>${m.wt[p.workTypeId]?.name || '-'}</dd><dt>ลักษณะงาน</dt><dd>${p.description || '-'}</dd><dt>วันเวลา</dt><dd>${p.start && p.end ? fmtRange(p.start, p.end) : '-'}</dd>
          <dt>คนงาน</dt><dd>${(p.workers || []).map((w) => w.name).filter(Boolean).join(', ') || '-'} (ลงชื่อรับทราบครบ ${sm.ok}/${sm.total} คน)</dd>
          ${extrasOf(store.state.settings.extras).jsa ? html`<dt>JSA</dt><dd>${(p.ownJsa?.rows || []).length} ขั้นตอน</dd>` : ''}<dt>PPE</dt><dd>${(p.ppe || []).map((id) => ppeListOf(store.state.settings).find((x) => x.id === id)?.text).filter(Boolean).join(', ') || '-'}</dd>${extrasOf(store.state.settings.extras).food ? html`<dt>เครื่องมือเข้า</dt><dd>${p.toolsIn ?? '-'} ชิ้น</dd>` : ''}</dl>
          <p class="small">เมื่อยื่นแล้ว ฝ่ายช่างจะตรวจหน้างานและอนุมัติ จากนั้น จป. อนุมัติ ข้อมูลของคุณจะถูกบันทึกประวัติการแก้ไข</p>`;
      }

      function draw(scrollTop = true) {
        root.innerHTML = html`
          <div class="narrow stack">
          <a class="link" href="#/permits">← ออกจากฟอร์ม (ร่างที่บันทึกไว้จะอยู่ในรายการ)</a>
          <div><p class="small">${mode === 'edit' ? p.no : 'ขอใบอนุญาตใหม่'}</p><h1>ขั้นที่ ${step} จาก ${LAST} · ${['ข้อมูลทั่วไป', 'คนงานและการลงชื่อรับทราบ', 'JSA และเช็กลิสต์', 'ทบทวนและยื่น'][step - 1]}</h1></div>
          ${p.status === 'returned' ? html`<div class="notice warn">${ic('return')}<span><b>ถูกตีกลับ:</b> ${p.returnedReason}</span></div>` : ''}
          ${flight(STEPS.map((s, i) => (i === 2 && !extrasOf(store.state.settings.extras).jsa ? 'PPE' : s)), step - 1)}
          ${errors.length && step < LAST ? html`<div class="notice err" role="alert">${ic('alert')}<span>กรอกให้ครบ ${errors.length} จุดที่มีกรอบแดง ก่อนไปขั้นต่อไป</span></div>` : ''}
          <form id="ff" novalidate>${body()}</form>
          ${step < LAST ? readyCard() : ''}
          <div class="sticky-actions"><div class="btn-row">${step > 1 ? html`<button class="btn" data-nav="back" type="button">${ic('back')}<span>ย้อนกลับ</span></button>` : html`<button class="btn" data-nav="save" type="button">${ic('file')}<span>บันทึกร่าง</span></button>`}
            ${step < LAST ? html`<button class="btn primary" data-nav="next" type="button"><span>ถัดไป</span>${ic('chev')}</button>` : html`<button class="btn good" data-nav="submit" type="button">${ic('check')}<span>ยื่นคำขอ</span></button>`}</div>
            ${step > 1 ? html`<button class="btn" data-nav="save" type="button" style="margin-top:10px;min-height:52px">${ic('file')}<span>บันทึกร่าง</span></button>` : ''}</div></div>`.toString();
        if (scrollTop) window.scrollTo({ top: 0 });
        bind();
      }

      function bind() {
        const f = root.querySelector('#ff');
        f.addEventListener('submit', (e) => e.preventDefault());
        f.addEventListener('input', (e) => {
          const t = e.target;
          if (t.dataset.f && t.type !== 'checkbox') { setPath(p, t.dataset.f, t.value); if (t.dataset.f === 'areaId') p.areaId = t.value; }
          if (t.dataset.w) { const [i, k] = t.dataset.w.split(':'); p.workers[+i][k] = t.value; }
          if (t.dataset.dt) { dt[t.dataset.dt] = t.value; const h = root.querySelector(`[data-fmt=${t.dataset.dt}]`); if (h) h.textContent = fmtDate(t.value); }
          if (t.dataset.r) { const [i, k] = t.dataset.r.split(':'); p.ownJsa.rows[+i][k] = t.value; }
          if (t.dataset.num) { p[t.dataset.num] = t.value === '' ? null : Number(t.value); }
        });
        f.addEventListener('change', (e) => {
          const t = e.target;
          if (t.dataset.f === 'jsaAck') { p.jsaAck = t.checked; t.closest('.check').classList.toggle('on', t.checked); }
          if (t.dataset.ppe) { const s = new Set(p.ppe || []); if (t.checked) s.add(t.dataset.ppe); else s.delete(t.dataset.ppe); p.ppe = [...s]; t.closest('.check').classList.toggle('on', t.checked); }
          if (t.dataset.pre) { p.pre = { ...(p.pre || {}), [t.dataset.pre]: t.checked }; t.closest('.check').classList.toggle('on', t.checked); }
        });
        f.addEventListener('click', (e) => {
          const b = e.target.closest('button'); if (!b) return;
          if (b.dataset.wt) { p.workTypeId = b.dataset.wt; f.querySelectorAll('.tile').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
          if (b.dataset.add !== undefined) { p.workers.push({ id: newId('w'), name: '', duty: '' }); draw(false); }
          if (b.dataset.rm !== undefined) { p.workers.splice(+b.dataset.rm, 1); draw(false); }
          if (b.dataset.addrow !== undefined) { p.ownJsa.rows.push({ id: newId('r'), step: '', hazard: '', cause: '', control: '' }); draw(false); }
          if (b.dataset.rmrow !== undefined) { p.ownJsa.rows.splice(+b.dataset.rmrow, 1); draw(false); }
          if (b.dataset.copy) { const j = store.state.jsas.find((x) => x.id === b.dataset.copy); if (j) { p.ownJsa.rows = [...p.ownJsa.rows.filter((r) => r.step || r.hazard || r.control), ...jsaToRows(j, () => newId('r'))]; p.ownJsa.basedOn = { title: j.title, version: j.version, status: j.status }; app.toast('คัดลอกแล้ว — แก้ให้ตรงงานจริงก่อนยื่น'); draw(false); } }
          if (b.dataset.refresh !== undefined) { const cur = store.state.permits.find((x) => x.id === p.id); if (cur) { for (const w of p.workers) { const cw = cur.workers.find((x) => x.id === w.id); if (cw) w.ack = cw.ack; } } draw(false); }
        });
        const qrEl = root.querySelector('#ackqr'); if (qrEl && app.makeQr) { try { qrEl.innerHTML = qrSvg(app.makeQr, `${app.baseUrl()}#/ack/${p.id}`, 140).toString(); } catch { /* ไม่มี QR ก็ใช้ลิงก์ได้ */ } }
        root.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); step = +a.dataset.go; errors = []; draw(); }));
        root.querySelector('.sticky-actions').addEventListener('click', (e) => {
          const b = e.target.closest('[data-nav]'); if (!b) return;
          const nav = b.dataset.nav; combine();
          if (nav === 'back') { step--; errors = []; return draw(); }
          if (nav === 'save') { save('บันทึกร่าง'); app.toast('บันทึกร่างแล้ว'); if (mode !== 'edit') { mode = 'edit'; params = { id: p.id }; history.replaceState(null, '', `#/permit/edit/${p.id}?step=${step}`); } return; }
          if (nav === 'next') {
            errors = validateSubmit(p, ctxx()).filter((x) => x.step === step);
            if (errors.length) { draw(false); root.querySelector('.err,.notice.err')?.scrollIntoView({ block: 'center' }); return; }
            save('บันทึกอัตโนมัติ'); step++; return draw();
          }
          if (nav === 'submit') {
            try {
              save('ก่อนยื่น');
              const cur = store.state.permits.find((x) => x.id === p.id);
              const next = transition(cur, 'submit', user, {}, ctxx());
              store.upsertPermit(next, { actor: user.name, role: user.role, action: 'submit', target: p.no, note: 'ยื่นคำขอ' });
              app.toast('ยื่นคำขอแล้ว — รอฝ่ายช่างอนุมัติ'); location.hash = `#/permit/${p.id}`;
            } catch (x) { if (x instanceof RuleError) { errors = validateSubmit(p, ctxx()); draw(false); app.toast(x.message, 'err'); } else throw x; }
          }
        });
      }
      draw(false);
    },
  };
}
