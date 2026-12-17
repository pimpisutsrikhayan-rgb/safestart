// เกณฑ์คะแนนความเสี่ยง: ค่าตั้งต้นสำหรับสาธิต "ยังไม่ใช่เกณฑ์ของบริษัท" — แอดมินแก้ได้ในหน้าตั้งค่า
export const DEFAULT_MATRIX = {
  isDefault: true,
  likelihood: [
    { v: 1, label: 'แทบไม่เกิดขึ้น' }, { v: 2, label: 'เกิดได้น้อย' }, { v: 3, label: 'เกิดได้บางครั้ง' },
    { v: 4, label: 'เกิดได้บ่อย' }, { v: 5, label: 'เกิดเกือบแน่นอน' },
  ],
  severity: [
    { v: 1, label: 'เล็กน้อย' }, { v: 2, label: 'ไม่รุนแรง' }, { v: 3, label: 'ปานกลาง' },
    { v: 4, label: 'รุนแรงมาก' }, { v: 5, label: 'วิกฤต' },
  ],
  // แต่ละระดับ: คะแนนสูงสุดที่ยังอยู่ในระดับนั้น (เรียงจากน้อยไปมาก ตัวสุดท้ายต้องเท่ากับ 25)
  bands: [
    { id: 'low', label: 'ต่ำ', max: 4 }, { id: 'mid', label: 'ปานกลาง', max: 9 },
    { id: 'high', label: 'สูง', max: 14 }, { id: 'xhigh', label: 'สูงมาก', max: 25 },
  ],
};
export const MAX_SCORE = 25;
export const score = (l, s) => l * s;
export const isScale = (n) => Number.isInteger(n) && n >= 1 && n <= 5;

export function levelOf(sc, matrix = DEFAULT_MATRIX) {
  const b = matrix.bands.find((x) => sc <= x.max) || matrix.bands[matrix.bands.length - 1];
  return { id: b.id, label: b.label };
}
export const isHigh = (levelId) => levelId === 'high' || levelId === 'xhigh';

/** ตรวจค่าตั้งค่าเกณฑ์ที่แอดมินแก้ → รายการข้อผิดพลาด (ว่าง = ใช้ได้) */
export function validateMatrix(m) {
  const errs = [];
  if (!m || !Array.isArray(m.bands) || m.bands.length !== 4) return ['ต้องมีระดับความเสี่ยง 4 ระดับ'];
  let prev = 0;
  m.bands.forEach((b, i) => {
    if (!String(b.label || '').trim()) errs.push(`ระดับที่ ${i + 1} ต้องมีชื่อ`);
    if (!Number.isInteger(b.max)) errs.push(`คะแนนสูงสุดของ "${b.label}" ต้องเป็นจำนวนเต็ม`);
    else if (b.max <= prev) errs.push(`คะแนนสูงสุดของ "${b.label}" ต้องมากกว่าระดับก่อนหน้า (${prev})`);
    else prev = b.max;
  });
  if (m.bands[3] && m.bands[3].max !== MAX_SCORE) errs.push(`ระดับสุดท้ายต้องครอบคลุมถึงคะแนนสูงสุด ${MAX_SCORE}`);
  for (const k of ['likelihood', 'severity']) {
    if (!Array.isArray(m[k]) || m[k].length !== 5 || m[k].some((x) => !String(x.label || '').trim())) errs.push(`ต้องมีคำอธิบายระดับ${k === 'likelihood' ? 'โอกาส' : 'ความรุนแรง'} ครบ 5 ระดับ`);
  }
  return errs;
}
