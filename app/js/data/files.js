// ไฟล์แนบ (รูปปิดงาน/เอกสารอบรม) เก็บในเบราว์เซอร์ด้วย IndexedDB — ต้นแบบเท่านั้น; ระบบจริงจะย้ายไปที่เก็บไฟล์ของฐานข้อมูล
const DB = 'safestart-files', STORE = 'files';
const memory = new Map();
let dbp = null;
export const MAX_FILE_BYTES = 3 * 1024 * 1024;
export const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'id' });
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
const tx = (db, mode, fn) => new Promise((res, rej) => { const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE)); t.oncomplete = () => res(r.result); t.onerror = () => rej(t.error); });

export async function putFile(id, blob, name) {
  const rec = { id, blob, name, type: blob.type, size: blob.size, savedAt: Date.now() };
  const db = await open();
  if (db) { try { await tx(db, 'readwrite', (s) => s.put(rec)); return rec; } catch { /* ตกไปใช้หน่วยความจำ */ } }
  memory.set(id, rec); return rec;
}
export async function getFile(id) {
  if (memory.has(id)) return memory.get(id);
  const db = await open(); if (!db) return null;
  try { return (await tx(db, 'readonly', (s) => s.get(id))) || null; } catch { return null; }
}
export async function allFiles() {
  const out = [...memory.values()]; const db = await open();
  if (db) { try { out.push(...(await tx(db, 'readonly', (s) => s.getAll()))); } catch { /* ข้าม */ } }
  return out;
}
export async function clearFiles() { memory.clear(); const db = await open(); if (db) { try { await tx(db, 'readwrite', (s) => s.clear()); } catch { /* ข้าม */ } } }
export async function deleteFile(id) { memory.delete(id); const db = await open(); if (db) { try { await tx(db, 'readwrite', (s) => s.delete(id)); } catch { /* ข้าม */ } } }

/** ย่อรูปก่อนเก็บ (ด้านยาวสุด 1280px, JPEG) เพื่อประหยัดที่ — ไฟล์ PDF เก็บตามเดิม */
export async function prepareUpload(file) {
  if (!file) throw new Error('ไม่พบไฟล์');
  if (!ALLOWED.includes(file.type)) throw new Error('รองรับเฉพาะรูป (JPG/PNG/WebP) และ PDF');
  if (file.type === 'application/pdf') { if (file.size > MAX_FILE_BYTES) throw new Error('ไฟล์ PDF ใหญ่เกิน 3 MB'); return file; }
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72));
    if (blob && blob.size <= MAX_FILE_BYTES) return blob;
  } catch { /* ใช้ไฟล์เดิมถ้าย่อไม่ได้ */ }
  if (file.size > MAX_FILE_BYTES) throw new Error('รูปใหญ่เกิน 3 MB และย่อไม่ได้');
  return file;
}
