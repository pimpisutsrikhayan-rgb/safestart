// ตัวกลางที่หน้าจอทุกหน้าใช้ร่วมกัน (ไม่ import หน้าจอ เพื่อกัน import วนกัน)
import { store } from './data/store.js';
import { html, raw, ic } from './ui.js';

export const app = {
  refresh: () => {}, // main.js ตั้งค่าให้
  nav(path) { if (location.hash === '#' + path) app.refresh(); else location.hash = path; },
  user: () => store.currentUser(),
  baseUrl: () => location.href.split('#')[0].replace(/index\.html$/, ''),
  toast(msg, type = '') {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div'); t.className = 'toast ' + type; t.setAttribute('role', 'status');
    t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 4200);
  },
  /** เปิดหน้าต่างซ้อน (dialog) — คืน element; ปิดด้วยปุ่มที่มี data-close */
  dialog(content, onMount) {
    const d = document.createElement('dialog'); d.innerHTML = `<div class="dlg">${content}</div>`;
    document.body.append(d); d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
    d.showModal(); onMount?.(d); return d;
  },
  /** ฟอร์มยืนยัน: onSubmit(form,d) โยน Error เพื่อแสดงข้อความใต้ปุ่ม */
  ask({ title, body = '', submit = 'ยืนยัน', tone = 'blue', onSubmit }) {
    const d = app.dialog(`<h2>${title}</h2><form class="stack" novalidate>${body}<p class="err-t" role="alert" hidden></p>
      <div class="btn-row"><button type="button" class="btn" data-close>ยกเลิก</button><button class="btn ${tone}" type="submit">${submit}</button></div></form>`);
    const f = d.querySelector('form'), er = d.querySelector('.err-t');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); er.hidden = true;
      try { await onSubmit(f, d); d.close(); } catch (x) { er.innerHTML = ''; er.append(document.createTextNode(x.message || String(x))); er.hidden = false; }
    });
    return d;
  },
  download(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  },
  _qr: null, _xlsx: null,
  async qr() { return (this._qr ||= (await import('../vendor/qrcode.mjs')).default); },
  async xlsx() {
    if (window.XLSX) return window.XLSX;
    this._xlsx ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('โหลดตัวอ่าน Excel ไม่สำเร็จ')); document.head.append(s); });
    return this._xlsx;
  },
};
export const needsLogin = (u, roles) => roles.includes(u.role);
export const noAccess = (why = 'บทบาทของคุณไม่มีสิทธิ์เปิดหน้านี้') => ({ html: html`<div class="card empty stack"><div>${ic('lock', 'big')}</div><h2>ไม่มีสิทธิ์เข้าถึง</h2><p>${why}</p><a class="btn blue" href="#/">กลับหน้าแรก</a></div>` });
