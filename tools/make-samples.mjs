// สร้างไฟล์ตัวอย่างสำหรับทดสอบนำเข้า (xlsx + csv) ลงโฟลเดอร์ sample-data/
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toCsv } from '../app/js/logic/csv.js';
import { sampleRows, sampleRowsWithErrors } from '../app/js/data/sampleJsa.js';
import { buildTemplateWorkbook } from '../app/js/logic/jsaTemplate.js';
import { DEFAULT_WORK_TYPES } from '../app/js/data/seed.js';
import { DEFAULT_MATRIX } from '../app/js/logic/risk.js';
const XLSX = createRequire(import.meta.url)('../app/vendor/xlsx.full.min.js');
const out = (f) => fileURLToPath(new URL('../sample-data/' + f, import.meta.url));
const fixed = new Date(2027, 0, 18);
const write = (name, aoa) => {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'แม่แบบ JSA');
  writeFileSync(out(name + '.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  writeFileSync(out(name + '.csv'), toCsv(aoa));
};
write('jsa-sample-valid', sampleRows(fixed));
write('jsa-sample-with-errors', sampleRowsWithErrors());
writeFileSync(out('jsa-template.xlsx'), XLSX.write(buildTemplateWorkbook(XLSX, { workTypes: DEFAULT_WORK_TYPES, matrix: DEFAULT_MATRIX }), { type: 'buffer', bookType: 'xlsx' }));
console.log('สร้างไฟล์ตัวอย่างแล้ว');
