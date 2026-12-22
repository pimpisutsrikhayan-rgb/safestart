import { store } from './data/store.js';
import { DEMO_USERS } from './data/seed.js';
import { app, noAccess } from './app.js';
import { html, raw, ic, SPRITE, esc } from './ui.js';
import { ROLES } from './logic/permit.js';
import { dashboard } from './views/dashboard.js';
import { permitList, permitDetail, verify } from './views/permits.js';
import { permitForm } from './views/permitForm.js';
import { jsaList, jsaDetail, jsaImport } from './views/jsa.js';
import { admin, qrSheet } from './views/admin.js';
import { menu, pdpa, sources, audit, archive, next } from './views/misc.js';
import { ackHome, ackPage } from './views/ack.js';

store.init();
try { app.makeQr = await app.qr(); } catch { app.makeQr = () => { throw new Error('โหลดตัวสร้าง QR ไม่สำเร็จ'); }; }

const TABS = {
  contractor: [['/', 'home', 'หน้าแรก'], ['/permits', 'clip', 'ใบอนุญาต'], ['/permit/new', 'plus', 'ขอใหม่', 'fab'], ['/menu', 'menu', 'เมนู']],
  worker: [['/', 'home', 'หน้าแรก'], ['/menu', 'menu', 'เมนู']],
  default: [['/', 'home', 'หน้าแรก'], ['/permits', 'clip', 'ใบอนุญาต'], ['/jsa', 'shield', 'ใบประเมินความเสี่ยง'], ['/menu', 'menu', 'เมนู']],
};

function parse() {
  const h = location.hash.replace(/^#/, '') || '/'; const [path, qs] = h.split('?');
  return { path, segs: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
const ROUTES = [
  ['', () => (c) => (c.user.role === 'worker' ? ackHome(c) : dashboard(c))], ['ack/:id', () => ackPage], ['permits', () => permitList], ['permit/new', () => (c) => permitForm({ ...c, mode: 'new' })], ['permit/edit/:id', () => (c) => permitForm({ ...c, mode: 'edit' })],
  ['permit/:id', () => permitDetail], ['verify/:id', () => verify], ['jsa', () => jsaList], ['jsa/import', () => jsaImport], ['jsa/:id', () => jsaDetail],
  ['menu', () => menu], ['admin', () => admin], ['admin/qr', () => qrSheet], ['pdpa', () => pdpa], ['sources', () => sources], ['audit', () => audit], ['archive', () => archive], ['next', () => next],
];
function match(segs) {
  for (const [pat, get] of ROUTES) {
    const ps = pat.split('/').filter(Boolean); if (ps.length !== segs.length) continue;
    const params = {}; let ok = true;
    ps.forEach((p, i) => { if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segs[i]); else if (p !== segs[i]) ok = false; });
    if (ok) return { view: get(), params };
  }
  return null;
}

const root = document.getElementById('app');
root.innerHTML = `${SPRITE}<header class="topbar"><div class="topbar-in"></div></header><div class="draftbar"><div></div></div><main class="container" id="view" tabindex="-1"></main><nav class="tabbar" aria-label="เมนูหลัก"><div class="tabbar-in"></div></nav>`;
const $top = root.querySelector('.topbar-in'), $tabs = root.querySelector('.tabbar-in'); let $view = document.getElementById('view');
root.querySelector('.draftbar div').innerHTML = `${ic('alert')}<span><b>ต้นแบบ · ข้อมูลสมมติ</b> · เนื้อหาความเสี่ยงเป็นฉบับร่าง จป. ต้องตรวจก่อนใช้ · ห้ามกรอกข้อมูลจริง</span>`;

function shell() {
  const u = app.user(); const cur = parse().path;
  $top.innerHTML = html`<a class="brand" href="#/"><span class="mark">${ic('plane')}</span><span class="brand-t">อุ่นใจ<small>SafeStart<span class="tag"> · ระบบความปลอดภัยก่อนเริ่มงาน</span></small></span></a>
    <button class="role-btn" id="role" aria-label="สลับบทบาท (สำหรับสาธิต) ตอนนี้: ${u.name}">${ic('user')}<span>${ROLES[u.role]}</span></button>`.toString();
  $top.querySelector('#role').onclick = () => app.openRoles();
  const tabs = TABS[u.role] || TABS.default;
  $tabs.innerHTML = tabs.map(([p, i, t, f]) => `<a href="#${p}" class="${f || ''} ${p === '/' ? (cur === '/' ? 'on' : '') : (cur.startsWith(p) && !f) ? 'on' : ''}">${raw('').s}<svg class="ic" aria-hidden="true"><use href="#i-${i}"/></svg><span>${esc(t)}</span></a>`).join('');
}

app.openRoles = () => {
  const cur = app.user();
  app.dialog(`<h2>สลับบทบาท (สำหรับสาธิต)</h2><p class="small">ต้นแบบไม่มีการล็อกอิน — ใช้สลับเพื่อลองมุมมองของแต่ละบทบาท ระบบจริงจะล็อกอินและจำกัดสิทธิ์ที่ฐานข้อมูล</p>
    <div class="list">${DEMO_USERS.map((u) => `<button class="item" data-u="${esc(u.id)}" style="text-align:left;${u.id === cur.id ? 'border-color:var(--primary);background:var(--sel)' : ''}"><span class="ico"><svg class="ic" aria-hidden="true"><use href="#i-user"/></svg></span><span class="tx"><b>${esc(ROLES[u.role])}</b><small>${esc(u.name)}</small></span>${u.id === cur.id ? '<span class="badge st-ok"><svg class="ic"><use href="#i-check"/></svg><span>ใช้อยู่</span></span>' : ''}</button>`).join('')}</div>
    <button class="btn" data-close>ปิด</button>`, (d) => d.addEventListener('click', (e) => { const b = e.target.closest('[data-u]'); if (b) { store.setUser(b.dataset.u); d.close(); location.hash = '#/'; app.refresh(); } }));
};

let seq = 0;
async function render() {
  const mySeq = ++seq; const { segs, query } = parse(); const user = app.user();
  shell();
  if (segs[0] === 'apply') { // QR ของพื้นที่ → ฟอร์มยื่นคำขอ (ต้นแบบ: สลับเป็นผู้รับเหมาให้อัตโนมัติ)
    if (user.role !== 'contractor') { store.setUser(DEMO_USERS.find((u) => u.role === 'contractor').id); app.toast('สลับเป็นบทบาท "ผู้รับเหมา" เพื่อยื่นคำขอ (เฉพาะต้นแบบ)'); }
    location.replace(`#/permit/new?area=${encodeURIComponent(query.area || '')}`); return;
  }
  if (segs[0] === 'ack' && user.role !== 'worker') { store.setUser(DEMO_USERS.find((u) => u.role === 'worker').id); app.toast('สลับเป็นบทบาท "ลูกน้อง" เพื่อลงชื่อรับทราบ (เฉพาะต้นแบบ)'); }
  const m = match(segs);
  let out;
  try { out = m ? await m.view({ user: app.user(), params: m.params, query, segs }) : { html: html`<div class="card empty stack"><h2>ไม่พบหน้านี้</h2><a class="btn blue" href="#/">กลับหน้าแรก</a></div>` }; }
  catch (e) { console.error(e); out = { html: html`<div class="notice err">${ic('alert')}<span>เกิดข้อผิดพลาด: ${e.message}</span></div><a class="btn blue" href="#/">กลับหน้าแรก</a>` }; }
  if (mySeq !== seq) return;
  // ใช้ element ใหม่ทุกครั้ง เพื่อไม่ให้ตัวดักเหตุการณ์ (listener) ของหน้าก่อนหน้าค้างสะสม
  const fresh = $view.cloneNode(false); $view.replaceWith(fresh); $view = fresh;
  $view.innerHTML = out.html.toString();
  if (out.mount) await out.mount($view);
  if (!app._keepScroll) window.scrollTo({ top: 0 }); app._keepScroll = false;
}
app.refresh = () => { app._keepScroll = true; render(); };
window.addEventListener('hashchange', render);
store.subscribe(() => shell());
setInterval(() => { const n = store.runExpiry(); const p = parse().segs; if (n && (p[0] === '' || p[0] === 'permits' || (p[0] === 'permit' && p[1] !== 'new' && p[1] !== 'edit'))) app.refresh(); }, 60000);
render();
