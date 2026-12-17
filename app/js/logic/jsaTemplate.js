// สร้างแม่แบบ Excel สำหรับนำเข้า JSA (3 แผ่น: แม่แบบ / คำอธิบาย / ตัวอย่างการกรอก)
import { COLUMNS } from './jsaImport.js';

export function buildTemplateWorkbook(XLSX, { workTypes, matrix }) {
  const wb = XLSX.utils.book_new();
  const head = COLUMNS.map((c) => c.header);
  const ws1 = XLSX.utils.aoa_to_sheet([head]);
  ws1['!cols'] = head.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws1, 'แม่แบบ JSA');

  const info = [
    ['วิธีใช้แม่แบบนำเข้า JSA'],
    ['1. กรอกข้อมูลในแผ่น "แม่แบบ JSA" 1 แถว = 1 ขั้นตอนงาน (อย่าแก้หัวคอลัมน์ อย่าเพิ่ม/ลบคอลัมน์)'],
    ['2. แถวที่ชื่อแบบประเมิน ประเภทงาน และแผนกเหมือนกัน จะรวมเป็น JSA ฉบับเดียว'],
    ['3. อัปโหลดไฟล์ในหน้า "นำเข้า JSA" ระบบจะแสดงตัวอย่างและแจ้งแถวที่ผิดก่อนบันทึก'],
    ['4. JSA ที่นำเข้าจะเป็น "ฉบับร่าง" จนกว่า จป. จะตรวจและอนุมัติ'],
    [],
    ['คอลัมน์', 'ต้องกรอก', 'คำอธิบาย'],
    ...COLUMNS.map((c) => [c.header, c.optional ? 'ไม่บังคับ' : 'บังคับ', c.note]),
    [],
    ['ประเภทงานที่ใช้ได้ (พิมพ์ให้ตรง)'],
    ...workTypes.map((w) => [w.name]),
    [],
    [`เกณฑ์คะแนนที่ระบบใช้ตอนนี้${matrix.isDefault ? ' (ค่าตั้งต้นสำหรับสาธิต ยังไม่ใช่เกณฑ์ของบริษัท)' : ''}`],
    ['โอกาส', ...matrix.likelihood.map((x) => `${x.v} = ${x.label}`)],
    ['ความรุนแรง', ...matrix.severity.map((x) => `${x.v} = ${x.label}`)],
    ['ระดับความเสี่ยง (คะแนน = โอกาส × ความรุนแรง)', ...matrix.bands.map((b, i) => `${b.label}: ${(i ? matrix.bands[i - 1].max + 1 : 1)}–${b.max}`)],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(info);
  ws2['!cols'] = [{ wch: 44 }, { wch: 22 }, { wch: 60 }, { wch: 22 }, { wch: 22 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'คำอธิบาย');

  const ex = [head,
    [workTypes[0].name, 'ตัวอย่าง: เปลี่ยนสวิตช์ตู้ควบคุม', 'ซ่อมบำรุง', 1, 'แจ้งผู้เกี่ยวข้องและเตรียมพื้นที่', 'ผู้ไม่เกี่ยวข้องเข้าใกล้', 3, 2, 'กั้นพื้นที่และติดป้ายเตือน', 1, 2, 'หัวหน้าซ่อมบำรุง', '31/03/2570', 'ยังไม่เสร็จ'],
    [workTypes[0].name, 'ตัวอย่าง: เปลี่ยนสวิตช์ตู้ควบคุม', 'ซ่อมบำรุง', 2, 'ตัดและแยกแหล่งพลังงานก่อนทำงาน', 'ไฟฟ้าช็อต', 3, 4, 'ตัดไฟ ล็อก/ป้ายเตือน ตรวจว่าไม่มีไฟก่อนแตะ', 1, 4, 'หัวหน้าซ่อมบำรุง', '31/03/2570', ''],
  ];
  const ws3 = XLSX.utils.aoa_to_sheet(ex);
  ws3['!cols'] = head.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws3, 'ตัวอย่างการกรอก');
  return wb;
}
