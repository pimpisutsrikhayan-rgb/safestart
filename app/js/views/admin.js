import { store } from '../data/store.js';
import { app, noAccess } from '../app.js';
import { html, raw, ic, esc } from '../ui.js';
import { validateMatrix, DEFAULT_MATRIX } from '../logic/risk.js';
import { toCsv } from '../logic/csv.js';
import { STATUS, inductionOf, extrasOf } from '../logic/permit.js';
import { VERIFY_MODES, checkVerifyUrl } from '../logic/verifyTest.js';
import { fmtDateTime, toLocalStr } from '../logic/dates.js';
import { newId, CHECK_CATS, DEMO_USERS } from '../data/seed.js';
import { clearFiles, putFile, prepareUpload } from '../data/files.js';
import { applyConfig, validateConfig, exampleConfig, typeFormOf, ppeListOf } from '../logic/config.js';
import { maps, matrixView } from './common.js';

const num = (v) => Number(String(v).trim());
const okUrl = (u) => u === '' || /^https?:\/\/[^\s]+$/i.test(u); // รับเฉพาะลิงก์ http/https เพื่อกันลิงก์อันตราย

export function admin({ user }) {
  if (user.role !== 'admin') return noAccess('เฉพาะแอดมินเข้าหน้าตั้งค่าได้');
  const S = store.state; const I = inductionOf(S.settings.induction); const mx = S.settings.matrix; const owners = DEMO_USERS.filter((u) => u.role === 'area_owner');
  const chkRows = (kind) => S.settings.checklists[kind].map((i) => html`<div class="two" style="grid-template-columns:150px 1fr auto;align-items:end;margin-bottom:8px" data-row="${kind}" data-id="${i.id}">
    <select class="input" data-k="cat" aria-label="หมวด">${Object.entries(CHECK_CATS).map(([k, t]) => html`<option value="${k}" ${k === i.cat ? 'selected' : ''}>${t}</option>`)}</select>
    <input class="input" data-k="text" value="${i.text}" aria-label="ข้อความรายการ"><button class="btn sm" type="button" data-rmrow aria-label="ลบรายการ">${ic('trash')}</button></div>`);
  return {
    html: html`<div class="page-h"><h1>ตั้งค่าระบบ</h1><p class="small">เฉพาะแอดมิน — ทุกการแก้ไขถูกบันทึกในประวัติ</p></div>
    <details class="acc" open><summary>การอบรมก่อนเข้าพื้นที่ (ลูกน้อง)</summary><div class="stack">
      <div class="notice info">${ic('lock')}<span>ลูกน้องทุกคนต้องดูวิดีโอ ทำแบบทดสอบให้ผ่านเกณฑ์ และเซ็นชื่อรับทราบ <b>ใหม่ทุกครั้งที่เข้า</b> ใส่ลิงก์จริงของบริษัทที่นี่เท่านั้น (อย่าใส่ในโค้ดหรือไฟล์ที่เผยแพร่) — ต้นแบบนี้เก็บในเบราว์เซอร์เครื่องนี้</span></div>
      <form id="indf" class="stack" novalidate>
        <div class="two"><div class="field" style="margin:0"><label for="pm">คะแนนที่ผ่าน (ขั้นต่ำ)</label><input class="input" id="pm" name="pm" type="number" inputmode="numeric" min="1" value="${I.passMark}"></div><div class="field" style="margin:0"><label for="oo">คะแนนเต็ม</label><input class="input" id="oo" name="oo" type="number" inputmode="numeric" min="1" value="${I.outOf}"></div></div>
        <h3>คู่มือสำหรับผู้รับเหมา</h3>
        <div class="field" style="margin:0"><label for="mn">ชื่อคู่มือ</label><input class="input" id="mn" name="mn" value="${I.manual.name}"></div>
        <div class="two"><div class="field" style="margin:0"><label for="mv">เวอร์ชัน / ฉบับ</label><input class="input" id="mv" name="mv" value="${I.manual.version}" placeholder="เช่น Rev.1"></div><div class="field" style="margin:0"><label for="mu">ลิงก์คู่มือ (ถ้ามี)</label><input class="input" id="mu" name="mu" type="url" value="${I.manual.url}" placeholder="https://"></div></div>
        <div class="field" style="margin:0"><label for="mf">หรือแนบไฟล์คู่มือ (PDF/รูป ไม่เกิน 3 MB)</label>${I.manual.fileId ? html`<div class="file-line">${ic('check')}<span>${I.manual.fileName}</span><button class="btn sm" type="button" id="mfrm">เอาออก</button></div>` : html`<input class="input" id="mf" name="mf" type="file" accept="application/pdf,image/*">`}</div>
        <h3>ลิงก์ตามประเภทงาน</h3>
        ${S.workTypes.map((w) => html`<div class="card soft stack" data-wt="${w.id}"><b>${w.name}</b>
          <div class="field" style="margin:0"><label>ลิงก์วิดีโอ</label><input class="input" type="url" name="v-${w.id}" value="${I.byType[w.id]?.videoUrl || ''}" placeholder="https://"></div>
          <div class="field" style="margin:0"><label>ลิงก์แบบทดสอบ</label><input class="input" type="url" name="t-${w.id}" value="${I.byType[w.id]?.testUrl || ''}" placeholder="https://"></div></div>`)}
        <h3>เช็กผลสอบกับระบบฟอร์มของบริษัท (ตัวเลือกเสริม)</h3>
        <div class="notice warn">${ic('alert')}<span>ใช้ได้เมื่อ จป. เจ้าของฟอร์มติดตั้งสคริปต์ในบัญชีบริษัทและบริษัท/IT/DPO อนุญาตแล้วเท่านั้น (ดู docs/02) · โทเค็นที่ใส่ที่นี่เก็บในเบราว์เซอร์และอยู่ในไฟล์สำรอง จึงไม่ใช่ความลับจริง — สคริปต์ตอบแค่ ผ่าน/ไม่ผ่าน · อย่าใส่ลิงก์จริงในโค้ดหรือไฟล์ที่เผยแพร่</span></div>
        <div class="field" style="margin:0"><label for="vm">โหมด</label><select class="input" id="vm" name="vm">${Object.entries(VERIFY_MODES).map(([k, t]) => html`<option value="${k}" ${k === I.verify.mode ? 'selected' : ''}>${t}</option>`)}</select></div>
        <div class="field" style="margin:0"><label for="vu">ลิงก์สคริปต์ (https://)</label><input class="input" id="vu" name="vu" type="url" value="${I.verify.url}" placeholder="https://"></div>
        <div class="two"><div class="field" style="margin:0"><label for="vt">โทเค็นร่วมกับสคริปต์</label><input class="input" id="vt" name="vt" value="${I.verify.token}" autocomplete="off"></div><div class="field" style="margin:0"><label for="vw">อายุผลสอบ (วัน) · เว้นว่าง = ใช้ค่าของสคริปต์</label><input class="input" id="vw" name="vw" type="number" inputmode="numeric" min="0" value="${I.verify.windowDays}"></div></div>
        <p class="err-t" id="inde" role="alert" hidden></p><button class="btn good" type="submit">บันทึกการอบรม</button></form></div></details>

    <details class="acc" open><summary>เกณฑ์คะแนนความเสี่ยง</summary><div class="stack">
      <div class="notice ${mx.isDefault ? 'warn' : 'ok'}">${ic(mx.isDefault ? 'alert' : 'check')}<span>${mx.isDefault ? 'ตอนนี้ใช้ค่าตั้งต้นสำหรับสาธิต — ยังไม่ใช่เกณฑ์ของบริษัท ให้แก้ให้ตรงกับเอกสารเกณฑ์ของบริษัท' : 'ใช้เกณฑ์ที่แอดมินกำหนดแล้ว'}</span></div>
      <form id="mxf" class="stack" novalidate>
        <h3>ระดับโอกาส (1–5)</h3>${mx.likelihood.map((x, i) => html`<div class="field" style="margin:0"><label>ระดับ ${x.v}</label><input class="input" name="l${i}" value="${x.label}"></div>`)}
        <h3>ระดับความรุนแรง (1–5)</h3>${mx.severity.map((x, i) => html`<div class="field" style="margin:0"><label>ระดับ ${x.v}</label><input class="input" name="s${i}" value="${x.label}"></div>`)}
        <h3>ระดับความเสี่ยง (คะแนน = โอกาส × ความรุนแรง, สูงสุด 25)</h3>${mx.bands.map((b, i) => html`<div class="two"><div class="field" style="margin:0"><label>ชื่อระดับที่ ${i + 1}</label><input class="input" name="bl${i}" value="${b.label}"></div><div class="field" style="margin:0"><label>คะแนนสูงสุดของระดับนี้</label><input class="input" name="bm${i}" type="number" inputmode="numeric" value="${b.max}" ${i === 3 ? 'readonly' : ''}></div></div>`)}
        <h3>รอบทบทวนเอกสาร</h3><div class="two"><div class="field" style="margin:0"><label>รอบทบทวน (เดือน)</label><input class="input" name="rm" type="number" inputmode="numeric" min="1" value="${S.settings.reviewMonths}"><span class="hint">ค่าตั้งต้นสำหรับสาธิต — บริษัทกำหนดเอง</span></div><div class="field" style="margin:0"><label>เตือนล่วงหน้า (วัน)</label><input class="input" name="rw" type="number" inputmode="numeric" min="1" value="${S.settings.reviewWarnDays}"></div></div>
        <p class="err-t" id="mxe" role="alert" hidden></p><div class="btn-row"><button class="btn" type="button" id="mx-reset">คืนค่าตั้งต้น</button><button class="btn good" type="submit">บันทึกเกณฑ์</button></div></form>
      <h3>ตัวอย่างตามเกณฑ์ปัจจุบัน</h3><div class="card">${matrixView(mx)}</div></div></details>

    <details class="acc"><summary>พื้นที่และ QR สำหรับยื่นคำขอ</summary><div class="stack">
      <p class="small">แต่ละพื้นที่มี QR 1 ใบ ติดที่ทางเข้า ผู้รับเหมาสแกนด้วยกล้องมือถือแล้วเปิดฟอร์มพร้อมพื้นที่นั้น</p>
      ${S.areas.map((a) => html`<div class="item" style="box-shadow:none"><span class="ico">${ic('pin')}</span><span class="tx"><b>${a.name}</b><small>${a.zone} · ฝ่ายช่าง: ${owners.find((o) => o.id === a.ownerId)?.name || '-'}</small></span><button class="btn sm" data-editarea="${a.id}" type="button">แก้ไข</button></div>`)}
      <div class="btn-row"><button class="btn" id="add-area" type="button">${ic('plus')}<span>เพิ่มพื้นที่</span></button><a class="btn blue" href="#/admin/qr">${ic('qr')}<span>หน้าพิมพ์ QR</span></a></div></div></details>

    <details class="acc"><summary>รายการเช็กลิสต์ความปลอดภัยอาหาร</summary><div class="stack">
      <div class="notice warn">${ic('alert')}<span>ฉบับร่าง จป./ฝ่ายประกันคุณภาพต้องตรวจและปรับให้ตรงกับข้อกำหนดของบริษัทก่อนใช้จริง</span></div>
      <form id="chf" class="stack"><h3>ก่อนเริ่มงาน (ผู้ยื่นยืนยัน + ฝ่ายช่างตรวจ)</h3><div id="pre-rows">${chkRows('pre')}</div><button class="btn sm" type="button" data-addrow="pre">${ic('plus')}<span>เพิ่มรายการ</span></button>
        <h3>ปิดงาน / ก่อนกลับมาผลิต</h3><div id="close-rows">${chkRows('close')}</div><button class="btn sm" type="button" data-addrow="close">${ic('plus')}<span>เพิ่มรายการ</span></button>
        <p class="err-t" id="che" role="alert" hidden></p><button class="btn good" type="submit">บันทึกเช็กลิสต์</button></form></div></details>

    <details class="acc"><summary>ส่วนเสริมของระบบ (นอกเหนือจากฟอร์มบริษัท)</summary><div class="stack">
      <p class="small">ฟอร์มกระดาษของบริษัทไม่มีส่วนเหล่านี้ จึงปิดไว้เป็นค่าเริ่มต้นเพื่อให้กรอกง่าย เปิดได้เมื่อ จป./ที่ปรึกษาต้องการ</p>
      ${(() => { const X = extrasOf(S.settings.extras); return html`<label class="check${X.jsa ? ' on' : ''}"><input type="checkbox" data-extra="jsa" ${X.jsa ? 'checked' : ''}><span>JSA ที่ผู้รับเหมากรอกเองในใบขออนุญาต</span></label>
      <label class="check${X.food ? ' on' : ''}"><input type="checkbox" data-extra="food" ${X.food ? 'checked' : ''}><span>เช็กลิสต์ความปลอดภัยอาหาร + นับเครื่องมือเข้า/ออก</span></label>`; })()}
      <label class="check${I.exam === false ? '' : ' on'}"><input type="checkbox" data-extra="exam" ${I.exam === false ? '' : 'checked'}><span>ลูกน้องต้องดูวิดีโอ + ทำแบบทดสอบก่อนเซ็นชื่อ (ปิด = เลือกชื่อ ติ๊กรับทราบ แล้วเซ็น)</span></label></div></details>

    <details class="acc"><summary>แบบฟอร์มตามประเภทงาน + PPE + ไฟล์ตั้งค่า</summary><div class="stack">
      <div class="notice info">${ic('lock')}<span>ข้อความจริงของบริษัท (รายการตรวจหน้างาน, PPE, ค่ามาตรฐานก๊าซ) ไม่อยู่ในโค้ดสาธารณะ — นำเข้าจาก "ไฟล์ตั้งค่า" ที่เตรียมไว้ หรือพิมพ์เองด้านล่าง · ฉบับร่าง จป. ต้องตรวจก่อนใช้จริง</span></div>
      <div class="field"><label for="cfgf">นำเข้าไฟล์ตั้งค่า (JSON)</label><input class="input" id="cfgf" type="file" accept="application/json,.json"><span class="hint">ระบบจะตรวจไฟล์และสรุปให้ดูก่อน ยังไม่บันทึกจนกว่าจะกดยืนยัน · ส่วนที่ไม่มีในไฟล์คงค่าเดิม</span></div>
      <button class="btn sm" type="button" id="cfg-ex">${ic('file')}<span>ดาวน์โหลดไฟล์ตัวอย่าง (ไม่มีข้อความจริง)</span></button>
      <form id="tff" class="stack"><h3>รายการ PPE กลาง</h3>
        <div class="field"><label for="tf-ppe">ชื่ออุปกรณ์ (1 บรรทัดต่อ 1 รายการ)</label><textarea class="input" id="tf-ppe" rows="6">${ppeListOf(S.settings).map((i) => i.text).join('\n')}</textarea></div>
        ${S.workTypes.map((w) => { const t = typeFormOf(S.settings, w.id); return html`<div class="card stack" data-wt="${w.id}"><h3>${w.name}</h3>
          <div class="two"><div class="field"><label>รหัสแบบฟอร์ม</label><input class="input" data-k="formNo" value="${t.formNo}"></div><div class="field"><label>Rev.</label><input class="input" data-k="rev" value="${t.rev}"></div></div>
          <div class="field"><label>รายการตรวจพื้นที่ก่อนเริ่มงาน (ฝ่ายช่างตรวจ — 1 บรรทัดต่อ 1 ข้อ)</label><textarea class="input" data-k="inspect" rows="5">${t.inspect.map((i) => i.text).join('\n')}</textarea></div>
          <div class="field"><label>PPE ที่แนะนำสำหรับงานนี้ (ติ๊กจากรายการกลางที่บันทึกแล้ว)</label>${ppeListOf(S.settings).map((i) => html`<label class="check"><input type="checkbox" data-ppe="${i.id}" ${t.ppe.includes(i.id) ? 'checked' : ''}><span>${i.text}</span></label>`)}</div>
          <div class="field"><label>หมายเหตุท้ายรายการตรวจ</label><input class="input" data-k="notes" value="${t.notes}"></div></div>`; })}
        <button class="btn good" type="submit">บันทึกแบบฟอร์มตามประเภทงาน</button></form></div></details>

    <details class="acc"><summary>สำรอง ส่งออก และจัดการข้อมูล</summary><div class="stack">
      <div class="notice info">${ic('lock')}<span>ต้นแบบเก็บข้อมูลในเบราว์เซอร์เครื่องนี้เท่านั้น — ควรสำรองก่อนล้างข้อมูลหรือเปลี่ยนเครื่อง</span></div>
      <label class="check"><input type="checkbox" id="withfiles"><span>รวมไฟล์แนบ (รูป/เอกสารอบรม) ในไฟล์สำรอง — ไฟล์จะใหญ่ขึ้น</span></label>
      <button class="btn blue" id="bk">${ic('download')}<span>สำรองข้อมูลทั้งหมด (JSON)</span></button>
      <div class="field"><label for="rs">กู้คืนจากไฟล์สำรอง</label><input class="input" id="rs" type="file" accept="application/json,.json"><span class="hint">การกู้คืนจะแทนที่ข้อมูลปัจจุบันทั้งหมด</span></div>
      <div class="btn-row"><button class="btn" id="ex-px">${ic('download')}<span>ส่งออกใบอนุญาต (Excel)</span></button><button class="btn" id="ex-p">${ic('download')}<span>ส่งออกใบอนุญาต (CSV)</span></button><button class="btn" id="ex-j">${ic('download')}<span>ส่งออก JSA (CSV)</span></button></div>
      <button class="btn" id="ex-a">${ic('download')}<span>ส่งออกประวัติการแก้ไข (CSV)</span></button>
      <hr><h3>ล้างข้อมูล</h3>
      <button class="btn danger" id="reset">${ic('trash')}<span>ล้างทั้งหมดและเริ่มข้อมูลตัวอย่างใหม่</span></button></div></details>`,
    mount(el) {
      const toast = app.toast;
      el.querySelectorAll('[data-extra]').forEach((c) => c.addEventListener('change', () => {
        const k = c.dataset.extra; const s = store.state.settings;
        const next = k === 'exam' ? { ...s, induction: { ...inductionOf(s.induction), exam: c.checked } } : { ...s, extras: { ...extrasOf(s.extras), [k]: c.checked } };
        store.commit({ settings: next }, [{ actor: user.name, role: user.role, action: 'settingsExtras', target: `${k}=${c.checked ? 'เปิด' : 'ปิด'}` }]);
        c.closest('.check').classList.toggle('on', c.checked); toast('บันทึกแล้ว');
      }));
      el.querySelector('#mfrm')?.addEventListener('click', () => { const i = inductionOf(store.state.settings.induction); store.commit({ settings: { ...store.state.settings, induction: { ...i, manual: { ...i.manual, fileId: '', fileName: '' } } } }, [{ actor: user.name, role: user.role, action: 'settingsInduction', target: 'คู่มือ', note: 'เอาไฟล์ออก' }]); app.refresh(); });
      el.querySelector('#indf').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.target; const err = el.querySelector('#inde'); const cur = inductionOf(store.state.settings.induction);
        const pm = num(f.pm.value), oo = num(f.oo.value); const errs = [];
        if (!(Number.isInteger(oo) && oo >= 1)) errs.push('คะแนนเต็มต้องเป็นจำนวนเต็มตั้งแต่ 1');
        if (!(Number.isInteger(pm) && pm >= 1 && pm <= oo)) errs.push('คะแนนที่ผ่านต้องเป็นจำนวนเต็ม ตั้งแต่ 1 ไม่เกินคะแนนเต็ม');
        const byType = {};
        for (const w of store.state.workTypes) { const v = f[`v-${w.id}`].value.trim(), t = f[`t-${w.id}`].value.trim(); if (!okUrl(v) || !okUrl(t)) errs.push(`${w.name}: ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://`); if (v || t) byType[w.id] = { videoUrl: v, testUrl: t }; }
        const mu = f.mu.value.trim(); if (!okUrl(mu)) errs.push('ลิงก์คู่มือต้องขึ้นต้นด้วย http:// หรือ https://');
        const vu = f.vu.value.trim(), vm = f.vm.value, vw = f.vw.value.trim(); const ve = checkVerifyUrl(vu); if (ve) errs.push(ve);
        if (vm !== 'off' && !vu) errs.push('เลือกโหมดเช็กกับระบบฟอร์มแล้ว ต้องใส่ลิงก์สคริปต์ด้วย (หรือเลือกโหมด "ปิด")');
        if (vw !== '' && !(Number.isInteger(num(vw)) && num(vw) >= 0)) errs.push('อายุผลสอบต้องเป็นจำนวนเต็มตั้งแต่ 0 หรือเว้นว่าง');
        if (errs.length) { err.textContent = errs.join(' · '); err.hidden = false; return; } err.hidden = true;
        let { fileId, fileName } = cur.manual;
        try { const file = f.mf?.files?.[0]; if (file) { const blob = await prepareUpload(file); fileId = newId('file'); fileName = file.name; await putFile(fileId, blob, file.name); } } catch (x) { err.textContent = x.message; err.hidden = false; return; }
        const induction = { passMark: pm, outOf: oo, manual: { name: f.mn.value.trim() || cur.manual.name, version: f.mv.value.trim(), url: mu, fileId, fileName }, byType, verify: { url: vu, token: f.vt.value.trim(), mode: vm, windowDays: vw } };
        store.commit({ settings: { ...store.state.settings, induction } }, [{ actor: user.name, role: user.role, action: 'settingsInduction', target: 'การอบรมก่อนเข้าพื้นที่', note: `เกณฑ์ ${pm}/${oo}` }]);
        toast('บันทึกการอบรมแล้ว (มีผลกับการลงชื่อครั้งต่อไป)'); app.refresh();
      });
      el.querySelector('#mxf').addEventListener('submit', (e) => {
        e.preventDefault(); const f = e.target; const err = el.querySelector('#mxe');
        const next = { isDefault: false, likelihood: mx.likelihood.map((x, i) => ({ v: x.v, label: f[`l${i}`].value.trim() })), severity: mx.severity.map((x, i) => ({ v: x.v, label: f[`s${i}`].value.trim() })),
          bands: mx.bands.map((b, i) => ({ id: b.id, label: f[`bl${i}`].value.trim(), max: num(f[`bm${i}`].value) })) };
        const errs = validateMatrix(next); const rm = num(f.rm.value), rw = num(f.rw.value);
        if (!(Number.isInteger(rm) && rm >= 1) || !(Number.isInteger(rw) && rw >= 1)) errs.push('รอบทบทวนและวันเตือนล่วงหน้าต้องเป็นจำนวนเต็มตั้งแต่ 1');
        if (errs.length) { err.textContent = errs.join(' · '); err.hidden = false; return; } err.hidden = true;
        store.commit({ settings: { ...store.state.settings, matrix: next, reviewMonths: rm, reviewWarnDays: rw } }, [{ actor: user.name, role: user.role, action: 'settingsMatrix', target: 'เกณฑ์คะแนน', note: next.bands.map((b) => `${b.label}≤${b.max}`).join(', ') }]);
        toast('บันทึกเกณฑ์แล้ว'); app.refresh();
      });
      el.querySelector('#mx-reset').addEventListener('click', () => app.ask({ title: 'คืนค่าตั้งต้น?', body: '<p>เกณฑ์คะแนนจะกลับเป็นค่าตั้งต้นสำหรับสาธิต</p>', submit: 'คืนค่า', onSubmit: () => { store.commit({ settings: { ...store.state.settings, matrix: DEFAULT_MATRIX } }, [{ actor: user.name, role: user.role, action: 'settingsMatrix', target: 'เกณฑ์คะแนน', note: 'คืนค่าตั้งต้น' }]); app.refresh(); } }));
      // พื้นที่
      const areaDlg = (a) => app.ask({ title: a ? 'แก้ไขพื้นที่' : 'เพิ่มพื้นที่', submit: 'บันทึก', tone: 'good',
        body: `<div class="field"><label>ชื่อพื้นที่ *</label><input class="input" name="name" value="${esc(a?.name || '')}"></div><div class="field"><label>โซน</label><input class="input" name="zone" value="${esc(a?.zone || '')}"></div>
        <div class="field"><label>ฝ่ายช่าง</label><select class="input" name="owner">${owners.map((o) => `<option value="${esc(o.id)}" ${o.id === a?.ownerId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>${a ? '<label class="check"><input type="checkbox" name="del"><span>ลบพื้นที่นี้ (ใบอนุญาตเดิมยังอ้างอิงชื่อเดิมไม่ได้)</span></label>' : ''}`,
        onSubmit: (f) => {
          let areas = store.state.areas;
          if (a && f.del.checked) { if (store.state.permits.some((p) => p.areaId === a.id)) throw new Error('ลบไม่ได้ — มีใบอนุญาตที่ใช้พื้นที่นี้'); areas = areas.filter((x) => x.id !== a.id); }
          else { if (!f.name.value.trim()) throw new Error('กรอกชื่อพื้นที่'); const rec = { id: a?.id || newId('a'), name: f.name.value.trim(), zone: f.zone.value.trim(), ownerId: f.owner.value }; areas = a ? areas.map((x) => (x.id === a.id ? rec : x)) : [...areas, rec]; }
          store.commit({ areas }, [{ actor: user.name, role: user.role, action: 'settingsArea', target: f.name.value || a?.name, note: a ? (f.del.checked ? 'ลบ' : 'แก้ไข') : 'เพิ่ม' }]); app.refresh();
        } });
      el.querySelector('#add-area').addEventListener('click', () => areaDlg(null));
      el.querySelectorAll('[data-editarea]').forEach((b) => b.addEventListener('click', () => areaDlg(S.areas.find((x) => x.id === b.dataset.editarea))));
      // เช็กลิสต์
      const rowHtml = (kind, i) => `<div class="two" style="grid-template-columns:150px 1fr auto;align-items:end;margin-bottom:8px" data-row="${kind}" data-id="${esc(i.id)}"><select class="input" data-k="cat">${Object.entries(CHECK_CATS).map(([k, t]) => `<option value="${k}" ${k === i.cat ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><input class="input" data-k="text" value="${esc(i.text)}"><button class="btn sm" type="button" data-rmrow>${raw('')}ลบ</button></div>`;
      el.querySelector('#chf').addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rmrow]'); if (rm) rm.closest('[data-row]').remove();
        const add = e.target.closest('[data-addrow]'); if (add) el.querySelector(`#${add.dataset.addrow}-rows`).insertAdjacentHTML('beforeend', rowHtml(add.dataset.addrow, { id: newId(add.dataset.addrow === 'pre' ? 'p' : 'c'), cat: 'hygiene', text: '' }));
      });
      el.querySelector('#chf').addEventListener('submit', (e) => {
        e.preventDefault(); const er = el.querySelector('#che'); const out = { pre: [], close: [] };
        for (const r of el.querySelectorAll('#chf [data-row]')) { const text = r.querySelector('[data-k=text]').value.trim(); if (text) out[r.dataset.row].push({ id: r.dataset.id, cat: r.querySelector('[data-k=cat]').value, text }); }
        if (!out.pre.length || !out.close.length) { er.textContent = 'ต้องมีรายการอย่างน้อย 1 ข้อทั้งก่อนเริ่มงานและปิดงาน'; er.hidden = false; return; } er.hidden = true;
        store.commit({ settings: { ...store.state.settings, checklists: out } }, [{ actor: user.name, role: user.role, action: 'settingsChecklist', target: 'เช็กลิสต์', note: `ก่อนเริ่มงาน ${out.pre.length} ข้อ, ปิดงาน ${out.close.length} ข้อ` }]);
        toast('บันทึกเช็กลิสต์แล้ว (มีผลกับใบที่ยื่นใหม่)'); app.refresh();
      });
      // แบบฟอร์มตามประเภทงาน + ไฟล์ตั้งค่า
      const commitCfg = async (cfg, note) => {
        const { settings, summary, files } = applyConfig(store.state.settings, cfg, store.state.workTypes, newId);
        for (const f of files) { const bin = atob(f.b64); const u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0)); await putFile(f.id, new Blob([u8], { type: f.kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${f.id}.${f.kind === 'pdf' ? 'pdf' : 'xlsx'}`); }
        store.commit({ settings }, [{ actor: user.name, role: user.role, action: 'settingsConfig', target: 'ไฟล์ตั้งค่า', note: `${note}: PPE ${summary.ppe}, ประเภทงาน ${summary.types}, ข้อตรวจ ${summary.inspect}${summary.confined ? ', ค่าอับอากาศ' : ''}${summary.templates ? `, ไฟล์ต้นฉบับ ${summary.templates}` : ''}` }]);
        toast('บันทึกแล้ว (มีผลกับใบที่ยื่นใหม่/ตรวจใหม่)'); app.refresh();
      };
      el.querySelector('#cfg-ex').addEventListener('click', () => app.download('safestart-config-example.json', JSON.stringify(exampleConfig(store.state.workTypes), null, 2), 'application/json'));
      el.querySelector('#cfgf').addEventListener('change', async (e) => {
        const file = e.target.files[0]; if (!file) return; let cfg;
        try { cfg = JSON.parse(await file.text()); } catch { toast('อ่านไฟล์ไม่ได้ — ไม่ใช่ JSON ที่ถูกต้อง', 'err'); e.target.value = ''; return; }
        const errs = validateConfig(cfg, store.state.workTypes);
        if (errs.length) { app.ask({ title: 'ไฟล์ตั้งค่าไม่ถูกต้อง', body: `<ul style="padding-left:18px;list-style:disc">${errs.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`, submit: 'ปิด', onSubmit: () => {} }); e.target.value = ''; return; }
        const { summary } = applyConfig(store.state.settings, cfg, store.state.workTypes, newId);
        app.ask({ title: 'นำเข้าไฟล์ตั้งค่า?', submit: 'นำเข้า', tone: 'good', body: `<p>ไฟล์ "${esc(file.name)}" จะอัปเดต: PPE ${summary.ppe} รายการ · ${summary.types} ประเภทงาน (ข้อตรวจรวม ${summary.inspect} ข้อ)${summary.confined ? ' · ค่าตั้งค่างานอับอากาศ' : ''}${summary.templates ? ` · ไฟล์ฟอร์มต้นฉบับ ${summary.templates} ประเภท` : ''}${summary.jsa ? ' · ฟอร์ม JSA' : ''}</p><p class="small">ส่วนที่ไม่มีในไฟล์คงค่าเดิม · มีบันทึกในประวัติการแก้ไข</p>`, onSubmit: () => commitCfg(cfg, `นำเข้า ${file.name}`).catch((x) => toast(x.message, 'err')) });
      });
      el.querySelector('#tff').addEventListener('submit', (e) => {
        e.preventDefault(); const f = el.querySelector('#tff');
        const ppeLines = f.querySelector('#tf-ppe').value.split('\n').map((x) => x.trim()).filter(Boolean);
        const byId = new Map(ppeListOf(store.state.settings).map((i) => [i.id, i.text]));
        const typeForms = {};
        for (const c of f.querySelectorAll('[data-wt]')) {
          const g = (k) => c.querySelector(`[data-k=${k}]`).value;
          typeForms[c.dataset.wt] = { formNo: g('formNo'), rev: g('rev'), notes: g('notes'), inspect: g('inspect').split('\n'), ppe: [...c.querySelectorAll('[data-ppe]:checked')].map((x) => byId.get(x.dataset.ppe)).filter((t) => ppeLines.includes(t)) };
        }
        commitCfg({ app: 'safestart-config', version: 1, ppeList: ppeLines, typeForms }, 'แก้ในหน้าตั้งค่า').catch((x) => toast(x.message, 'err'));
      });
      // สำรอง/ส่งออก
      el.querySelector('#bk').addEventListener('click', async () => { const data = await store.exportAll(el.querySelector('#withfiles').checked); app.download(`safestart-backup-${toLocalStr(new Date()).slice(0, 10)}.json`, JSON.stringify(data), 'application/json'); store.audit(user, 'backup', 'ข้อมูลทั้งหมด', el.querySelector('#withfiles').checked ? 'รวมไฟล์แนบ' : 'ไม่รวมไฟล์แนบ'); });
      el.querySelector('#rs').addEventListener('change', (e) => { const file = e.target.files[0]; if (!file) return;
        app.ask({ title: 'กู้คืนข้อมูล?', body: `<p>ข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่ด้วยไฟล์ "${esc(file.name)}"</p>`, submit: 'กู้คืน', tone: 'danger', onSubmit: async () => { let obj; try { obj = JSON.parse(await file.text()); } catch { throw new Error('อ่านไฟล์ไม่ได้ (ไม่ใช่ JSON)'); } await store.importAll(obj); store.audit(user, 'restore', file.name, ''); app.toast('กู้คืนข้อมูลแล้ว'); app.refresh(); } }); e.target.value = ''; });
      const m = maps();
      el.querySelector('#ex-px').addEventListener('click', async () => { try { const X = await import('./exports.js'); await X.downloadListXlsx(store.state.permits); store.audit(user, 'export', 'ใบอนุญาตทั้งหมด', 'Excel'); } catch (x) { toast(x.message || 'ส่งออกไม่สำเร็จ', 'err'); } });
      el.querySelector('#ex-p').addEventListener('click', () => { app.download('safestart-permits.csv', toCsv([['เลขที่', 'สถานะ', 'บริษัท', 'พื้นที่', 'ประเภทงาน', 'เริ่ม', 'สิ้นสุด', 'จำนวนคนงาน', 'JSA', 'ยื่นเมื่อ'], ...store.state.permits.map((p) => [p.no, STATUS[p.status]?.label, p.company?.name, m.area[p.areaId]?.name, m.wt[p.workTypeId]?.name, p.start, p.end, p.workers?.length, p.jsaSnapshot?.title || '', p.submittedAt])]), 'text/csv;charset=utf-8'); store.audit(user, 'export', 'ใบอนุญาต CSV', ''); });
      el.querySelector('#ex-j').addEventListener('click', () => { app.download('safestart-jsa.csv', toCsv([['เอกสาร', 'เวอร์ชัน', 'สถานะ', 'ประเภทงาน', 'แผนก', 'ขั้น', 'ขั้นตอน', 'อันตราย', 'โอกาส', 'รุนแรง', 'มาตรการ', 'โอกาสคงเหลือ', 'รุนแรงคงเหลือ', 'ผู้รับผิดชอบ', 'กำหนดเสร็จ', 'เสร็จ'], ...store.state.jsas.flatMap((j) => j.steps.map((s) => [j.title, j.version, j.status === 'approved' ? 'อนุมัติ' : 'ร่าง', m.wt[j.workTypeId]?.name, j.dept, s.no, s.step, s.hazard, s.L, s.S, s.controls, s.rL, s.rS, s.owner, s.due, s.done ? 'เสร็จแล้ว' : 'ยังไม่เสร็จ']))]), 'text/csv;charset=utf-8'); store.audit(user, 'export', 'JSA CSV', ''); });
      el.querySelector('#ex-a').addEventListener('click', () => { app.download('safestart-audit-log.csv', toCsv([['เวลา', 'ผู้ทำ', 'บทบาท', 'การกระทำ', 'เป้าหมาย', 'หมายเหตุ'], ...store.state.audit.map((a) => [a.ts, a.actor, a.role, a.action, a.target, a.note])]), 'text/csv;charset=utf-8'); });
      el.querySelector('#reset').addEventListener('click', () => app.ask({ title: 'ล้างข้อมูลทั้งหมด?', body: '<p><b>ข้อมูลทั้งหมดในเครื่องนี้จะหายถาวร</b> (รวมไฟล์แนบ) แล้วเริ่มข้อมูลตัวอย่างใหม่ — แนะนำให้สำรองก่อน</p>', submit: 'ล้างข้อมูล', tone: 'danger', onSubmit: async () => { await store.resetDemo(); app.toast('เริ่มข้อมูลตัวอย่างใหม่แล้ว'); location.hash = '#/'; app.refresh(); } }));
    },
  };
}

export function qrSheet({ user }) {
  if (user.role !== 'admin') return noAccess('เฉพาะแอดมิน');
  return { html: html`<a class="link no-print" href="#/admin">← ตั้งค่าระบบ</a><div class="page-h no-print" style="margin-top:8px"><h1>QR ประจำพื้นที่</h1><p class="small">พิมพ์แล้วติดที่ทางเข้าแต่ละพื้นที่ — สแกนด้วยกล้องมือถือเปิดฟอร์มยื่นคำขอ ลิงก์จะชี้ไปที่เว็บที่คุณเปิดอยู่ตอนนี้ (ควรเปิดจากที่อยู่เว็บจริงก่อนพิมพ์)</p><div class="notice warn">${ic('alert')}<span>ที่อยู่ปัจจุบัน: <b>${app.baseUrl()}</b> — ถ้าเป็นที่อยู่ทดสอบ (เช่น localhost) ให้เปิดจากเว็บจริงก่อนพิมพ์</span></div><button class="btn blue" id="pr" style="margin-top:10px">${ic('print')}<span>พิมพ์</span></button></div>
    <div class="qr-grid print-also qr-print" id="qrs">กำลังสร้าง QR…</div>`,
    async mount(el) { el.querySelector('#pr').addEventListener('click', () => window.print()); const { qrSvg } = await import('../ui.js'); const mk = await app.qr();
      el.querySelector('#qrs').innerHTML = store.state.areas.map((a) => html`<div class="qr-card"><p class="kicker">สแกนเพื่อยื่นขออนุญาตทำงาน</p><h3>${a.name}</h3><p class="small">${a.zone}</p>${qrSvg(mk, `${app.baseUrl()}#/apply?area=${a.id}`, 200)}<p class="small">อุ่นใจ SafeStart · ต้นแบบ</p></div>`).toString(); } };
}
