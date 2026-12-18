// หน้าของ "ลูกน้อง" (ผู้รับเหมา): ลงชื่อรับทราบก่อนเข้าพื้นที่ — ทำใหม่ทุกครั้งที่เข้า (ต่อใบอนุญาต 1 ใบ)
// ขั้นตอนตามประกาศของบริษัท: ดูวิดีโอตามประเภทงาน → ทำแบบทดสอบ ต้องได้ตามเกณฑ์ → เก็บหลักฐาน → เซ็นชื่อรับทราบ
// ต้นแบบ: ไม่มีล็อกอิน เลือกชื่อจากรายชื่อที่หัวหน้าลงไว้ (ของจริงต้องมีลิงก์เฉพาะใบ/บัญชีผู้ใช้) และคะแนนเป็นการกรอกเอง + แนบรูปหลักฐาน
import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, ic, esc, badge } from '../ui.js';
import { ackState, ackSummary, inductionOf, recordAck, RuleError, effectiveStatus } from '../logic/permit.js';
import { fmtRange, fmtDateTime, toLocalStr } from '../logic/dates.js';
import { putFile, prepareUpload, getFile } from '../data/files.js';
import { newId } from '../data/seed.js';
import { verifyWorker, verifyLabel, verifyHint, checkVerifyUrl } from '../logic/verifyTest.js';
import { maps, permitTitle } from './common.js';

const waitingPermits = () => store.state.permits.filter((p) => ['draft', 'returned'].includes(p.status) && p.workTypeId && (p.workers || []).some((w) => String(w.name || '').trim()));

/** หน้าแรกของลูกน้อง: ใบอนุญาตที่ยังรอลงชื่อ */
export function ackHome({ user }) {
  if (user.role !== 'worker') return noAccess();
  const ind = store.state.settings.induction; const I0 = inductionOf(ind); const m = maps();
  const done = (p) => { const s = ackSummary(p, ind); return s.total > 0 && s.ok >= s.total; };
  const list = waitingPermits().sort((x, y) => Number(done(x)) - Number(done(y))); // ใบที่ยังมีคนรอลงชื่อขึ้นก่อน
  return { html: html`<div class="page-h"><p class="small">ผู้รับเหมา (ลูกน้อง)</p><h1>สวัสดี ${user.name.split(' ')[0]}</h1></div>
    <div class="notice info">${ic('book')}<span>ก่อนเข้าพื้นที่ทุกครั้ง ต้อง ${I0.exam === false ? html`<b>เซ็นชื่อรับทราบ</b>` : html`<b>ดูวิดีโอ → ทำแบบทดสอบให้ผ่าน → เซ็นชื่อรับทราบ</b>`} ใหม่ทุกครั้ง แล้วหัวหน้าจึงยื่นคำขอได้</span></div>
    <div class="section-h"><h2>ใบอนุญาตที่รอลงชื่อ</h2></div>
    <div class="list">${list.length ? list.map((p) => { const s = ackSummary(p, ind); return html`<a class="item" href="#/ack/${p.id}"><span class="ico">${ic(m.wt[p.workTypeId]?.icon || 'file')}</span><span class="tx"><b>${permitTitle(p, m)} · ${m.area[p.areaId]?.name || '-'}</b><small>${p.no} · ${p.company?.name || '-'} · ลงชื่อแล้ว ${s.ok}/${s.total} คน${done(p) ? ' · ครบทุกคนแล้ว (ไม่ต้องลงชื่อเพิ่ม)' : ''}</small></span><span class="go">${ic('chev')}</span></a>`; })
      : html`<div class="card soft empty">ไม่มีใบอนุญาตที่รอลงชื่อตอนนี้ — ให้หัวหน้าสร้างใบและเลือกประเภทงานก่อน</div>`}</div>` };
}

export function ackPage({ user, params }) {
  if (user.role !== 'worker') return noAccess('หน้านี้สำหรับลูกน้องของผู้รับเหมาเท่านั้น (ในต้นแบบ ให้สลับเป็นบทบาท "ผู้รับเหมา (ลูกน้อง)")');
  const p = store.state.permits.find((x) => x.id === params.id);
  if (!p) return { html: html`<div class="card empty stack"><h2>ไม่พบใบอนุญาต</h2><a class="btn blue" href="#/">กลับ</a></div>` };
  const m = maps(); const I = inductionOf(store.state.settings.induction);
  const st = effectiveStatus(p);
  const wt = m.wt[p.workTypeId]; const links = I.byType[p.workTypeId] || {};
  const open = ['draft', 'returned'].includes(st) && !!wt;
  const allDone = open && (p.workers || []).filter((w) => String(w.name || '').trim()).length > 0 && (p.workers || []).filter((w) => String(w.name || '').trim()).every((w) => ackState(w, p, inductionOf(store.state.settings.induction)).state === 'ok');
  const V = I.verify; const useVerify = V.mode !== 'off' && !!V.url && !checkVerifyUrl(V.url);
  const people = (p.workers || []).filter((w) => String(w.name || '').trim());
  const simple = I.exam === false; // ไม่ต้องสอบ: เลือกชื่อ → ติ๊กรับทราบ → เซ็น
  const strict = !simple && V.mode === 'required' && useVerify; // โหมดบังคับ: ระบบฟอร์มของบริษัทยืนยันผล — ไม่ต้องกรอกคะแนน/แนบรูป
  const linkBtn = (url, label) => (url ? html`<a class="btn blue" href="${url}" target="_blank" rel="noopener noreferrer">${ic('file')}<span>${label}</span></a>` : html`<p class="small">${ic('alert')} ยังไม่ได้ตั้งลิงก์ "${label}" — แจ้งแอดมิน (ตั้งค่าระบบ → การอบรมก่อนเข้าพื้นที่)</p>`);
  return {
    html: html`<a class="link" href="#/">← กลับ</a>
    <div class="page-h" style="margin-top:8px"><p class="small">${p.no}</p><h1>ลงชื่อรับทราบก่อนเข้าพื้นที่</h1></div>
    <div class="card"><dl class="kv"><dt>ผู้รับเหมา</dt><dd>${p.company?.name || '-'}</dd><dt>ประเภทงาน</dt><dd>${wt?.name || 'หัวหน้ายังไม่ได้เลือก'}</dd><dt>พื้นที่</dt><dd>${m.area[p.areaId]?.name || '-'}</dd><dt>วันเวลา</dt><dd>${p.start ? fmtRange(p.start, p.end) : '-'}</dd></dl></div>
    ${allDone ? html`<div class="notice ok" role="status">${ic('check')}<span><b>ทุกคนในใบนี้ลงชื่อครบแล้ว</b> ไม่ต้องลงชื่อเพิ่ม — ให้หัวหน้ายื่นคำขอต่อ ถ้าต้องการลงชื่อใบอื่น กด "กลับ" แล้วเลือกใบที่ยังเขียนว่ารอลงชื่อ</span></div>` : ''}
    ${!open ? html`<div class="notice err" role="alert">${ic('alert')}<span>${wt ? 'ใบนี้ยื่นคำขอแล้ว — ลงชื่อได้เฉพาะก่อนยื่นคำขอ' : 'หัวหน้ายังไม่ได้เลือกประเภทงานของใบนี้ — กลับมาลงชื่อหลังหัวหน้าเลือกแล้ว'}</span></div>` : allDone ? '' : html`
    <div class="notice info">${ic('lock')}<span><b>ทำใหม่ทุกครั้งที่เข้า</b> — ใช้ผลของครั้งก่อนไม่ได้ เก็บเท่าที่จำเป็น: ชื่อ ผลสอบ รูปหลักฐาน และลายเซ็น (ไม่เก็บเลขบัตรประชาชน)</span></div>
    <form id="af" class="stack" novalidate>
      <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="lbl-t">เลือกชื่อของคุณ <span class="req">*</span></legend>
        ${people.map((w) => { const a = ackState(w, p, I); return html`<label class="check${a.state === 'ok' ? ' on' : ''}"><input type="radio" name="who" value="${w.id}" ${a.state === 'ok' ? 'disabled' : ''}><span><b>${w.name}</b><br><span class="small">${w.duty || ''}</span> ${a.state === 'ok' ? html`<span class="badge st-ok">${ic('check')}<span>${a.label}${w.ack?.ts ? ' · ' + fmtDateTime(w.ack.ts) : ''}</span></span>` : html`<span class="badge st-wait">${ic('clock')}<span>${a.label}</span></span>`}</span></label>`; })}
      </fieldset>
      ${simple ? '' : html`      <ol class="ack-steps" aria-label="ขั้นตอนของคุณ"><li data-p="1">${ic('file')}<span>① วิดีโอ</span></li><li data-p="2">${ic('book')}<span>② ข้อสอบ</span></li><li data-p="3">${ic('check')}<span>③ เซ็นชื่อ</span></li></ol>
      <section class="stack" id="s1" hidden><h2 class="stepper-t">ดูวิดีโอความปลอดภัย (${wt.name})</h2>
        ${linkBtn(links.videoUrl, 'เปิดวิดีโอ')}
        <label class="check"><input type="checkbox" name="video"><span>ข้าพเจ้าดูวิดีโอครบแล้ว</span></label></section>
      <section class="stack" id="s2" hidden><h2 class="stepper-t">ทำแบบทดสอบ${strict ? '' : ` (ต้องได้ ${I.passMark}/${I.outOf} ขึ้นไป)`}</h2>
        ${linkBtn(links.testUrl, 'เปิดแบบทดสอบ')}
        ${strict ? '' : html`<div class="field"><label for="sc">คะแนนที่ได้ (เต็ม ${I.outOf}) <span class="req">*</span></label><input class="input" id="sc" name="score" type="number" inputmode="numeric" min="0" max="${I.outOf}"></div>`}
        ${useVerify ? html`<div class="field"><label for="vc">รหัสยืนยันตัวตน (ตามที่กรอกตอนทำแบบทดสอบ) ${strict ? html`<span class="req">*</span>` : ''}</label><input class="input" id="vc" name="vc" autocomplete="off" inputmode="text"><span class="hint">ระบบจะถามระบบฟอร์มของบริษัทว่าคุณผ่านประเภทงานนี้หรือไม่ (ได้คำตอบแค่ ผ่าน/ไม่ผ่าน ไม่เห็นคะแนน) และไม่บันทึกรหัสนี้ไว้ ${V.mode === 'advisory' ? 'ถ้าเชื่อมต่อไม่ได้ ยังลงชื่อด้วยคะแนนที่กรอกเองได้' : ''}</span><p class="small" id="vs" role="status" hidden></p></div>` : ''}
        ${strict ? '' : html`<div class="field"><label for="ev">แนบรูปหลักฐานผลสอบ (ภาพหน้าจอผลคะแนน) <span class="req">*</span></label><input class="input" id="ev" name="ev" type="file" accept="image/*"><span class="hint">เก็บไว้ยื่นก่อนเข้าทำงาน ไม่เกิน 3 MB</span></div>`}</section>
`}
      <section class="stack" id="s3" hidden><h2 class="stepper-t">รับทราบคู่มือและเซ็นชื่อ</h2>
        <div class="card soft"><b>${I.manual.name}</b>${I.manual.version ? html`<br><span class="small">เวอร์ชัน ${I.manual.version}</span>` : ''}
          ${I.manual.url ? html`<div style="margin-top:8px"><a class="btn sm blue" href="${I.manual.url}" target="_blank" rel="noopener noreferrer">${ic('file')}<span>เปิดคู่มือ</span></a></div>` : ''}
          ${I.manual.fileId ? html`<div style="margin-top:8px"><button class="btn sm blue" type="button" data-manual>${ic('file')}<span>เปิดไฟล์คู่มือ</span></button></div>` : ''}
          ${!I.manual.url && !I.manual.fileId ? html`<p class="small" style="margin-top:6px">แอดมินยังไม่ได้แนบไฟล์/ลิงก์คู่มือ (ต้นแบบ)</p>` : ''}</div>
        <label class="check"><input type="checkbox" name="manual"><span>ข้าพเจ้าได้อ่านและรับทราบคู่มือข้างต้น</span></label>
        <div class="field"><span class="lbl-t">ลายเซ็น <span class="req">*</span></span><canvas class="sig-pad" id="sig" width="600" height="220" aria-label="ช่องเซ็นชื่อ ใช้นิ้วหรือเมาส์วาด"></canvas>
          <div class="row-flex" style="justify-content:space-between"><span class="hint">วัน-เวลาที่ลงชื่อ: ระบบประทับให้อัตโนมัติ แก้ไม่ได้</span><button class="btn sm" type="button" id="sig-clear">ล้างลายเซ็น</button></div></div></section>
      <div class="sticky-actions"><p class="ack-hint" id="ack-hint" role="status">เลือกชื่อของคุณเพื่อเริ่ม</p><p class="err-t" id="ae" role="alert" hidden></p><button class="btn good" type="submit">${ic('check')}<span>ลงชื่อรับทราบ</span></button></div>
    </form>`}`,
    mount(el) {
      if (!open || allDone) return;
      const form = el.querySelector('#af'), err = el.querySelector('#ae'), cv = el.querySelector('#sig');
      const ctx2 = cv.getContext('2d'); ctx2.lineWidth = 4; ctx2.lineCap = 'round'; ctx2.lineJoin = 'round'; ctx2.strokeStyle = '#14284B';
      let drawing = false, drawn = false, last = null;
      const q = (id) => el.querySelector(id);
      function update() {
        const who = !!form.querySelector('input[name=who]:checked');
        const v1 = simple || form.video.checked;
        const v2 = simple || (strict ? !!form.vc?.value.trim() : (form.score.value.trim() !== '' && form.ev.files.length > 0));
        const v3 = form.manual.checked && drawn;
        err.hidden = true; // ล้างข้อความเตือนเก่าทุกครั้งที่กรอกเพิ่ม
        if (q('#s1')) q('#s1').hidden = !who; if (q('#s2')) q('#s2').hidden = !(who && v1); q('#s3').hidden = !(who && v1 && v2);
        const cur = !who ? 0 : !v1 ? 1 : !v2 ? 2 : 3;
        if (!simple) el.querySelectorAll('.ack-steps li').forEach((li) => { const n = +li.dataset.p; const done = who && (n === 1 ? v1 : n === 2 ? v1 && v2 : v1 && v2 && v3); li.classList.toggle('done', !!done); li.classList.toggle('now', !done && n === cur); });
        q('#ack-hint').textContent = simple ? (!who ? 'เลือกชื่อของคุณเพื่อเริ่ม' : !v3 ? 'ติ๊กรับทราบคู่มือ และเซ็นชื่อ แล้วกดปุ่มด้านล่าง' : 'พร้อมแล้ว กด "ลงชื่อรับทราบ"') : !who ? 'เลือกชื่อของคุณเพื่อเริ่ม' : !v1 ? 'ขั้นที่ ① ดูวิดีโอ แล้วติ๊กยืนยัน' : !v2 ? (strict ? 'ขั้นที่ ② ทำแบบทดสอบ แล้วกรอกรหัสยืนยันตัวตน' : 'ขั้นที่ ② ทำแบบทดสอบ กรอกคะแนน และแนบรูปหลักฐาน') : !v3 ? 'ขั้นที่ ③ ติ๊กรับทราบคู่มือ และเซ็นชื่อ แล้วกดปุ่มด้านล่าง' : 'พร้อมแล้ว กด "ลงชื่อรับทราบ"';
      }
      const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.width / r.width), y: (e.clientY - r.top) * (cv.height / r.height) }; };
      cv.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', (e) => { if (!drawing) return; const pt = pos(e); ctx2.beginPath(); ctx2.moveTo(last.x, last.y); ctx2.lineTo(pt.x, pt.y); ctx2.stroke(); last = pt; if (!drawn) { drawn = true; update(); } });
      const stop = () => { drawing = false; };
      cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
      el.querySelector('#sig-clear').addEventListener('click', () => { ctx2.clearRect(0, 0, cv.width, cv.height); drawn = false; update(); });
      form.addEventListener('input', update); form.addEventListener('change', update); update();
      el.querySelector('[data-manual]')?.addEventListener('click', async () => { const f = await getFile(I.manual.fileId); if (f) window.open(URL.createObjectURL(f.blob), '_blank'); else app.toast('ไม่พบไฟล์คู่มือในเครื่องนี้', 'err'); });
      const fail = (msg) => { err.textContent = msg; err.hidden = false; app.toast(msg, 'err'); };
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.hidden = true;
        const who = form.querySelector('input[name=who]:checked')?.value;
        if (!who) return fail('เลือกชื่อของคุณก่อน');
        const scoreRaw = form.score ? form.score.value.trim() : '';
        const input = { videoSeen: simple || form.video.checked, score: scoreRaw === '' ? NaN : Number(scoreRaw), evidenceFileId: strict || simple ? undefined : 'pending', manualAck: form.manual.checked, signature: drawn ? 'pending' : '' };
        const cur = store.state.permits.find((x) => x.id === p.id); const opts = { induction: store.state.settings.induction, now: new Date() };
        let verify;
        if (useVerify && !simple) {
          const w0 = people.find((w) => w.id === who); const vs = el.querySelector('#vs'); const code = form.vc.value.trim();
          if (V.mode === 'required' && !code) return fail('กรอกรหัสยืนยันตัวตนก่อน');
          if (code) {
            vs.hidden = false; vs.textContent = 'กำลังตรวจกับระบบฟอร์ม…';
            verify = await verifyWorker((...a) => fetch(...a), V, { name: w0.name, code, workTypeId: p.workTypeId });
            vs.textContent = `${verifyLabel(verify)}${verifyHint[verify.status] ? ' — ' + verifyHint[verify.status] : ''}`;
            if (verify.status !== 'pass' && V.mode === 'required') return fail(`${verifyLabel(verify)} — ${verifyHint[verify.status] || ''}`);
          } else verify = undefined; // โหมดช่วยผู้อนุมัติ: ไม่กรอกรหัสก็ลงชื่อด้วยแบบกรอกเองได้ (จะขึ้นว่ายังไม่ได้ยืนยัน)
        }
        if (verify) input.verify = verify;
        try {
          recordAck(cur, who, input, user, opts); // ตรวจเงื่อนไขทุกข้อก่อน (ยังไม่บันทึกอะไร) เพื่อไม่ให้อัปโหลดไฟล์ทิ้งเปล่า
          let fid; if (!strict && !simple) { const file = form.ev.files[0]; if (!file) throw new RuleError('ต้องแนบรูปหลักฐานผลสอบ'); const blob = await prepareUpload(file); fid = newId('file'); await putFile(fid, blob, file.name); }
          const next = recordAck(store.state.permits.find((x) => x.id === p.id), who, { ...input, evidenceFileId: fid, signature: cv.toDataURL('image/png') }, user, { ...opts, now: new Date() });
          const w = next.workers.find((x) => x.id === who);
          store.upsertPermit(next, { actor: w.name, role: user.role, action: 'ack', target: p.no, note: `${simple ? 'ลงชื่อรับทราบ' : (strict ? 'ผ่านการยืนยันกับระบบฟอร์ม' : `ผ่านแบบทดสอบ ${w.ack.score}/${w.ack.outOf}`) + ' และลงชื่อรับทราบ'}${useVerify ? ' · ' + verifyLabel(w.ack.verify) : ''}` });
          app.toast(`${w.name} ลงชื่อรับทราบแล้ว`); app.refresh();
        } catch (x) {
          if (x instanceof RuleError || x.message) {
            if (!strict && !simple && Number.isInteger(input.score) && input.score >= 0 && input.score < I.passMark) store.audit({ name: p.workers.find((w) => w.id === who)?.name || 'ลูกน้อง', role: user.role }, 'ackFail', p.no, `สอบไม่ผ่าน ${input.score}/${I.outOf}`);
            fail(x.message);
          } else throw x;
        }
      });
    },
  };
}
