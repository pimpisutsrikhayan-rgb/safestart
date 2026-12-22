// ที่เก็บข้อมูลต้นแบบ: localStorage (สำรองในหน่วยความจำถ้าเบราว์เซอร์ไม่ให้ใช้)
// เมื่อต่อฐานข้อมูลจริง (เฟสถัดไป) จะเปลี่ยนเฉพาะไฟล์นี้ ส่วนหน้าจอเรียกผ่าน store.* เหมือนเดิม
import { buildSeed, newId, permitNo, DEMO_USERS } from './seed.js';
import { applyExpiry } from '../logic/permit.js';
import { toLocalStr } from '../logic/dates.js';
import { allFiles, clearFiles, putFile } from './files.js';

const KEY = 'safestart.v1.state', SKEY = 'safestart.v1.session', SCHEMA = 2;
const mem = {};
export const persistence = { ok: true };
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; persistence.ok = false; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } },
};
let state = null; const subs = new Set();

function load() {
  try { const raw = ls.get(KEY); if (raw) { const s = JSON.parse(raw); if (s && s.schema === SCHEMA && Array.isArray(s.permits)) { if (s.settings && !s.settings.extras) s.settings = { ...s.settings, extras: { jsa: true, food: false }, induction: { ...(s.settings.induction || {}), exam: false } }; if (s.settings && s.settings.extrasV !== 2) s.settings = { ...s.settings, extrasV: 2, extras: { ...s.settings.extras, jsa: true } }; /* JSA ผู้รับเหมาต้องทำ: เปิดให้ครั้งเดียว (แอดมินปิดเองได้ภายหลัง) */ return s; } } } catch { /* เริ่มใหม่ */ }
  return { schema: SCHEMA, ...buildSeed(new Date()) };
}
function persist() { ls.set(KEY, JSON.stringify(state)); }
const emit = () => subs.forEach((f) => f());

export const store = {
  init() { state = load(); this.runExpiry(); persist(); return state; },
  get state() { return state; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  /** บันทึกการเปลี่ยนแปลง พร้อมประวัติการแก้ไข (audit) */
  commit(patch, entries = []) {
    state = { ...state, ...patch };
    if (entries.length) state.audit = [...entries.map((e) => ({ id: newId('au'), ts: toLocalStr(new Date()), role: 'system', target: '-', note: '', ...e })), ...state.audit].slice(0, 3000);
    persist(); emit();
  },
  audit(actor, action, target, note) { this.commit({}, [{ actor: actor?.name || 'ระบบ', role: actor?.role || 'system', action, target, note }]); },
  // ผู้ใช้ปัจจุบัน (ตัวสลับบทบาทสำหรับสาธิต)
  currentUser() { const id = ls.get(SKEY); return DEMO_USERS.find((u) => u.id === id) || DEMO_USERS[0]; },
  setUser(id) { ls.set(SKEY, id); emit(); },
  nextPermitNo() { const k = (state.settings.permitCounter || 0) + 1; this.commit({ settings: { ...state.settings, permitCounter: k } }); return permitNo(k); },
  upsertPermit(p, entry) {
    const exists = state.permits.some((x) => x.id === p.id);
    this.commit({ permits: exists ? state.permits.map((x) => (x.id === p.id ? p : x)) : [p, ...state.permits] }, entry ? [entry] : []);
  },
  removePermit(id, entry) { this.commit({ permits: state.permits.filter((x) => x.id !== id) }, entry ? [entry] : []); },
  /** หมดอายุอัตโนมัติ: เรียกตอนเปิดแอปและทุกนาที */
  runExpiry(now = new Date()) {
    const { permits, changed } = applyExpiry(state.permits, now);
    if (changed.length) this.commit({ permits }, changed.map((id) => ({ actor: 'ระบบ', role: 'system', action: 'expire', target: permits.find((p) => p.id === id).no, note: 'หมดอายุอัตโนมัติ' })));
    return changed.length;
  },
  async resetDemo() { await clearFiles(); ls.del(SKEY); state = { schema: SCHEMA, ...buildSeed(new Date()) }; persist(); emit(); },
  /** สำรองข้อมูลทั้งหมดเป็น JSON (ไฟล์แนบเป็น data URL ถ้าเลือก) */
  async exportAll(withFiles) {
    const out = { app: 'safestart', schema: SCHEMA, exportedAt: toLocalStr(new Date()), state };
    if (withFiles) {
      out.files = [];
      for (const f of await allFiles()) {
        const dataUrl = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f.blob); });
        out.files.push({ id: f.id, name: f.name, type: f.type, dataUrl });
      }
    }
    return out;
  },
  async importAll(obj) {
    if (!obj || obj.app !== 'safestart' || obj.schema !== SCHEMA || !obj.state) throw new Error('ไม่ใช่ไฟล์สำรองของระบบนี้ (หรือเป็นคนละเวอร์ชัน)');
    const s = obj.state;
    for (const k of ['permits', 'jsas', 'areas', 'workTypes', 'audit']) if (!Array.isArray(s[k])) throw new Error(`ไฟล์สำรองไม่สมบูรณ์ (ขาด ${k})`);
    if (!s.settings || !s.settings.matrix || !s.settings.checklists) throw new Error('ไฟล์สำรองไม่สมบูรณ์ (ขาดการตั้งค่า)');
    await clearFiles();
    for (const f of obj.files || []) { const b = await (await fetch(f.dataUrl)).blob(); await putFile(f.id, b, f.name); }
    state = { schema: SCHEMA, sources: [], ...s }; persist(); this.runExpiry(); emit();
  },
};
