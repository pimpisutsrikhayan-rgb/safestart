// เช็กผลสอบกับระบบฟอร์มของบริษัท (ตัวเลือกเสริม — ปิดเป็นค่าตั้งต้น)
// หลักการ: แอปถามสคริปต์ที่ จป. ตั้งไว้ในบัญชีบริษัทว่า "คนนี้ ประเภทงานนี้ ผ่านหรือไม่" ได้คำตอบแค่ { found, pass }
// ไม่รับคะแนนหรือรายชื่อใด ๆ กลับมา — ฟังก์ชันล้วน ทดสอบด้วย Node ได้ (fetch ถูกส่งเข้ามา)

export const VERIFY_DEFAULTS = { url: '', token: '', mode: 'off', windowDays: '' };
export const VERIFY_MODES = { off: 'ปิด (ใช้แบบกรอกคะแนนเอง + รูปหลักฐาน)', advisory: 'ช่วยผู้อนุมัติ (แสดงผล แต่ยังลงชื่อด้วยแบบกรอกเองได้)', required: 'บังคับ (ต้องผ่านการยืนยันกับฟอร์มจึงลงชื่อได้)' };

/** ที่อยู่สคริปต์ต้องเป็น https (ยกเว้น localhost ไว้ทดสอบ) — คืนข้อความผิดพลาด หรือ '' ถ้าใช้ได้ */
export function checkVerifyUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  let x; try { x = new URL(s); } catch { return 'ลิงก์สคริปต์ไม่ถูกต้อง'; }
  const local = ['localhost', '127.0.0.1'].includes(x.hostname);
  if (x.protocol !== 'https:' && !(local && x.protocol === 'http:')) return 'ลิงก์สคริปต์ต้องขึ้นต้นด้วย https://';
  if (x.username || x.password) return 'ลิงก์สคริปต์ห้ามมีชื่อผู้ใช้/รหัสผ่านฝังอยู่';
  return '';
}

/** ประกอบลิงก์เรียกสคริปต์ — ใช้ชื่อพารามิเตอร์ที่ไม่ชนกับคำสงวนของ Apps Script (c, sid) */
export function buildVerifyUrl(base, { name, code, workTypeId, windowDays, token, now = new Date() }) {
  const err = checkVerifyUrl(base); if (err || !String(base ?? '').trim()) throw new Error(err || 'ยังไม่ได้ตั้งลิงก์สคริปต์');
  const u = new URL(String(base).trim());
  u.searchParams.set('name', String(name ?? '').trim());
  u.searchParams.set('code', String(code ?? '').trim());
  u.searchParams.set('wt', String(workTypeId ?? ''));
  const d = Number(windowDays);
  if (Number.isFinite(d) && d >= 0 && String(windowDays).trim() !== '') { // ส่งได้เฉพาะ "จำกัดให้แคบลง" — สคริปต์มีอายุสูงสุดของตัวเองกำกับอยู่เสมอ
    const t = new Date(now.getTime() - d * 86400000); u.searchParams.set('since', `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`);
  }
  if (String(token ?? '').trim()) u.searchParams.set('key', String(token).trim());
  return u.toString();
}

/** แปลงคำตอบของสคริปต์ → 'pass' | 'fail' | 'notfound' | 'error' (เข้มงวด: ต้องเป็น boolean จริงเท่านั้น) */
export function parseVerifyResponse(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j) || typeof j.found !== 'boolean') return 'error';
  if (!j.found) return 'notfound';
  if (typeof j.pass !== 'boolean') return 'error';
  return j.pass ? 'pass' : 'fail';
}

export const VERIFY_LABEL = { pass: 'ยืนยันกับระบบฟอร์มแล้ว', fail: 'ฟอร์มรายงานว่าไม่ผ่านเกณฑ์', notfound: 'ไม่พบผลสอบในระบบฟอร์ม', error: 'เชื่อมต่อระบบฟอร์มไม่ได้' };
export const verifyLabel = (v) => (v && VERIFY_LABEL[v.status]) || 'ยังไม่ได้ยืนยันกับระบบฟอร์ม';
export const verifyHint = {
  fail: 'ระบบฟอร์มพบผลสอบของคุณแต่ยังไม่ถึงเกณฑ์ — ทำแบบทดสอบใหม่แล้วลองอีกครั้ง',
  notfound: 'ไม่พบผลสอบที่ตรงกับชื่อ รหัสยืนยัน และประเภทงานนี้ (หรือผลสอบเก่าเกินกำหนด) — ตรวจการสะกดแล้วลองอีกครั้ง',
  error: 'เชื่อมต่อระบบฟอร์มไม่ได้ในตอนนี้ — ลองใหม่อีกครั้ง',
};

/** เรียกสคริปต์ 1 ครั้ง คืน { status, at } เสมอ (ไม่โยนข้อผิดพลาด) — fetchFn: เหมือน fetch มาตรฐาน */
export async function verifyWorker(fetchFn, cfg, input, { timeoutMs = 8000, now = new Date() } = {}) {
  const at = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let url; try { url = buildVerifyUrl(cfg.url, { ...input, windowDays: cfg.windowDays, token: cfg.token, now }); } catch { return { status: 'error', at }; }
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { method: 'GET', redirect: 'follow', credentials: 'omit', signal: ctl.signal });
    if (!res.ok) return { status: 'error', at };
    return { status: parseVerifyResponse(await res.json()), at };
  } catch { return { status: 'error', at }; } finally { clearTimeout(timer); }
}
