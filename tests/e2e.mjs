// ทดสอบทั้งแอปบนเบราว์เซอร์จริง (Chromium มือถือจำลอง): node tests/e2e.mjs  (ต้องรัน node tools/serve.mjs ก่อน)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire('/usr/lib/node_modules/')('playwright');
const BASE = process.env.BASE || 'http://localhost:8123/';
const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const SAMPLE = (n) => fileURLToPath(new URL('../sample-data/' + n, import.meta.url));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, locale: 'th-TH', acceptDownloads: true });
const page = await ctx.newPage();
const errs = []; page.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text())); page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓', msg); } else { failed++; console.log('  ✗ FAIL:', msg); } };
const shot = (n, full = true) => page.screenshot({ path: SHOTS + n + '.png', fullPage: full });
const go = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(250); };
const role = async (name) => { await page.click('#role'); await page.click(`dialog [data-u]:has-text("${name}")`); await page.waitForTimeout(250); };
const text = () => page.locator('#view').innerText();
const toastText = async () => (await page.locator('.toast').first().innerText().catch(() => ''));
const click = (sel) => page.locator(sel).first().click();

await page.goto(BASE); await page.waitForSelector('.kpis'); await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.waitForSelector('.kpis');
// ชุดทดสอบหลักครอบคลุมส่วนเสริมทั้งหมด → เปิดส่วนเสริมก่อน (ค่าเริ่มต้นของแอปคือปิด; ส่วนปิดทดสอบท้ายไฟล์)
await page.evaluate(() => { const k = 'safestart.v1.state'; const s = JSON.parse(localStorage.getItem(k)); s.settings.extras = { jsa: true, food: true }; s.settings.induction.exam = true; localStorage.setItem(k, JSON.stringify(s)); }); await page.reload(); await page.waitForSelector('.kpis');

console.log('1. ผู้รับเหมา: สแกน QR → ยื่นคำขอ');
await page.evaluate(() => { location.hash = '#/apply?area=a-prep'; }); await page.waitForSelector('.flight');
ok((await text()).includes('ขั้นที่ 1 จาก 4'), 'QR เปิดฟอร์มขั้นที่ 1 (ฟอร์ม 4 ขั้น)');
await click('#next').catch(() => {});
await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('กรอกให้ครบ'), 'ข้ามขั้นโดยไม่กรอก → แจ้งข้อผิดพลาด (เบอร์โทรว่าง)');
await page.fill('[data-f="company.phone"]', '0812345678');
// ขั้น 1 มีทั้งบริษัท + งาน/พื้นที่/เวลา ในหน้าเดียว (ลำดับ: เลือกประเภทงานก่อนเพิ่มคนงาน)
ok((await text()).includes('ห้องเตรียมอาหารเย็น') && (await text()).includes('ล็อกแล้ว'), 'พื้นที่ถูกล็อกจาก QR');
ok((await text()).includes('พร้อมยื่นหรือยัง') && (await text()).includes('ขาดอีก'), 'การ์ด "พร้อมยื่นหรือยัง" แสดงทุกขั้น');
await page.fill('[data-f=description]', 'เปลี่ยนสวิตช์ (ทดสอบ)');
const d = new Date(); const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
await page.fill('[data-dt=sd]', ymd(d)); await page.fill('[data-dt=ed]', ymd(d)); await page.fill('[data-dt=st]', '00:01'); await page.fill('[data-dt=et]', '23:59');
await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('กรอกให้ครบ'), 'ยังไม่เลือกประเภทงาน → ไปต่อไม่ได้');
await shot('02a-form-step1');
await click('[data-wt=electrical]'); await click('[data-nav=next]'); await page.waitForTimeout(200);
// ขั้น 2: คนงาน + การลงชื่อรับทราบ
ok((await text()).includes('ขั้นที่ 2 จาก 4') && (await text()).includes('ให้ลูกน้องลงชื่อรับทราบ'), 'ขั้น 2 แสดงคนงานและส่วนให้ลูกน้องลงชื่อ');
await page.fill('[data-w="0:name"]', 'ช่างทดสอบ 1'); await click('[data-add]'); await page.fill('[data-w="1:name"]', 'ช่างทดสอบ 2');
await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('กรอกให้ครบ') && (await text()).includes('ต้องลงชื่อรับทราบและผ่านแบบทดสอบก่อนยื่นคำขอ'), 'ลูกน้องยังไม่ลงชื่อ → หัวหน้าไปต่อ/ยื่นไม่ได้');
await click('[data-nav=save]'); await page.waitForTimeout(300);
const formHash = await page.evaluate(() => location.hash); const pid = formHash.match(/edit\/([^?]+)/)[1];
await go('#/permit/edit/' + pid + '?step=2'); await page.waitForSelector('#ackqr svg'); ok(true, 'มี QR ให้ลูกน้องสแกนลงชื่อ');
await shot('02-form-workers');

console.log('1b. ลูกน้อง: ดูวิดีโอ → แบบทดสอบ → เซ็นชื่อ (ทำใหม่ทุกครั้ง)');
await go('#/ack/' + pid); await page.waitForSelector('#af'); await page.waitForTimeout(200);
ok((await text()).includes('ผู้รับเหมา (ลูกน้อง)') || (await page.locator('#role').innerText()).includes('ลูกน้อง'), 'เปิดลิงก์ลงชื่อ → สลับเป็นบทบาทลูกน้องอัตโนมัติ');
await shot('02b-ack-form');
const png1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const sign = async () => { await page.evaluate(() => window.scrollTo({ top: 1e6, behavior: 'instant' })); await page.waitForTimeout(250); const bb = await page.locator('#sig').boundingBox(); await page.mouse.move(bb.x + 20, bb.y + 40); await page.mouse.down(); await page.mouse.move(bb.x + 120, bb.y + 90, { steps: 6 }); await page.mouse.move(bb.x + 200, bb.y + 50, { steps: 6 }); await page.mouse.up(); };
ok(!(await page.locator('#s1').isVisible()) && !(await page.locator('#s2').isVisible()) && !(await page.locator('#s3').isVisible()), 'ยังไม่เลือกชื่อ → ซ่อนทุกขั้น (เห็นเฉพาะแถบ ①②③)');
await click('#af button[type=submit]'); ok((await page.locator('#ae').innerText()).includes('เลือกชื่อ'), 'ไม่เลือกชื่อ → ไม่ผ่าน');
await page.check('input[name=who] >> nth=0'); ok(await page.locator('#s1').isVisible() && !(await page.locator('#s2').isVisible()), 'เลือกชื่อแล้ว → เห็นขั้น ① วิดีโอเท่านั้น'); await page.check('input[name=video]'); ok(await page.locator('#s2').isVisible() && !(await page.locator('#s3').isVisible()), 'ติ๊กดูวิดีโอแล้ว → เห็นขั้น ② ข้อสอบ'); await page.uncheck('input[name=video]');
await page.check('input[name=who] >> nth=0'); await page.check('input[name=video]'); await page.fill('[name=score]', '7'); await page.setInputFiles('#ev', { name: 'score.png', mimeType: 'image/png', buffer: png1 }); await page.check('input[name=manual]'); await sign();
await click('#af button[type=submit]'); await page.waitForTimeout(300);
ok((await page.locator('#ae').innerText()).includes('8'), 'คะแนน 7/10 → ไม่ผ่านเกณฑ์ 8');
await page.fill('[name=score]', '9'); await click('#sig-clear'); await click('#af button[type=submit]');
ok((await page.locator('#ae').innerText()).includes('เซ็นชื่อ'), 'ไม่เซ็นชื่อ → ไม่ผ่าน');
await sign(); await click('#af button[type=submit]'); await page.waitForFunction(() => document.querySelector('#view')?.innerText.includes('ผ่าน 9/10'), null, { timeout: 5000 }).catch(() => {});
ok((await text()).includes('ผ่าน 9/10'), 'คนที่ 1 ผ่าน 9/10 · ลงชื่อแล้ว'); await shot('02c-ack-done');
await page.check('input[name=who]:not([disabled])'); await page.check('input[name=video]'); await page.fill('[name=score]', '10'); await page.setInputFiles('#ev', { name: 'score2.png', mimeType: 'image/png', buffer: png1 }); await page.check('input[name=manual]'); await sign();
await click('#af button[type=submit]'); await page.waitForFunction(() => document.querySelector('#view')?.innerText.includes('ทุกคนในใบนี้ลงชื่อครบแล้ว'), null, { timeout: 8000 }).catch(() => {});
ok((await text()).includes('ทุกคนในใบนี้ลงชื่อครบแล้ว') && !(await page.locator('#af').count()), 'คนที่ 2 ผ่านเช่นกัน → ขึ้นว่าลงชื่อครบแล้ว และไม่เหลือฟอร์ม');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/edit/' + pid + '?step=2'); await page.waitForTimeout(300);
ok((await text()).includes('ลงชื่อแล้ว 2/2'), 'หัวหน้าเห็นว่าลูกน้องลงชื่อครบ 2/2');
await click('[data-nav=next]'); await page.waitForTimeout(200);
// ขั้น 3: JSA (ไม่มี matrix) + เช็กลิสต์
ok((await text()).includes('JSA ของงานนี้') && !(await text()).includes('โอกาส') , 'ขั้น 3 เป็น JSA แบบไม่มีการให้คะแนน matrix');
await click('[data-copy]'); await page.waitForTimeout(200); ok(await page.locator('[data-r$=":step"]').count() >= 3, 'คัดลอกแบบตัวอย่างของบริษัทเป็นแถว JSA ได้');
await page.fill('[data-r="0:hazard"]', ''); await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('กรอกให้ครบ'), 'แถว JSA ที่ไม่ครบ → ไปต่อไม่ได้');
await page.fill('[data-r="0:hazard"]', 'ไฟดูด (ทดสอบ)'); await shot('02-form-step3');
await page.check('[data-f=jsaAck]'); await page.fill('[data-num=toolsIn]', '5');
await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('เลือกอุปกรณ์ป้องกันส่วนบุคคล'), 'ไม่เลือก PPE → เตือน');
await page.locator('label.check:has([data-ppe])').first().click(); await click('[data-nav=save]'); await page.waitForTimeout(300);
for (const c of await page.locator('[data-pre]').all()) await c.check();
await click('[data-nav=next]'); await page.waitForTimeout(200);
ok((await text()).includes('ข้อมูลครบ พร้อมยื่น'), 'ขั้น 4 พร้อมยื่น'); await shot('03-form-review');
await click('[data-nav=submit]'); await page.waitForSelector('.pass');
ok((await text()).includes('รอฝ่ายช่าง'), 'ยื่นแล้ว → สถานะรอฝ่ายช่าง');
const permitHash = await page.evaluate(() => location.hash); const permitNo = (await page.locator('.pass-no').innerText()).trim();
ok(/PTW-DEMO-\d{4}/.test(permitNo), 'ออกเลขที่ใบอนุญาต ' + permitNo);
await shot('04-pass-pending');

console.log('2. สิทธิ์ตามบทบาท');
await role('ฝ่ายช่าง โซนผลิต 2'); await go(permitHash);
ok((await text()).includes('ไม่มีสิทธิ์'), 'ฝ่ายช่างคนละโซนเปิดใบนี้ไม่ได้');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/admin'); ok((await text()).includes('ไม่มีสิทธิ์'), 'ผู้รับเหมาเข้าหน้าตั้งค่าไม่ได้');
await go('#/jsa/import'); ok((await text()).includes('ไม่มีสิทธิ์'), 'ผู้รับเหมานำเข้า JSA ไม่ได้');

console.log('3. ฝ่ายช่างตรวจหน้างาน → ตีกลับ → ยื่นใหม่ → อนุมัติ');
await role('ฝ่ายช่าง โซนผลิต 1'); await go(permitHash);
await click('[data-act=ownerReturn]'); await page.fill('dialog textarea', 'ทดสอบ'); await page.fill('dialog textarea', ''); await click('dialog button[type=submit]');
ok(await page.locator('dialog .err-t').isVisible(), 'ตีกลับโดยไม่ใส่เหตุผล → ไม่ผ่าน');
await page.fill('dialog textarea', 'ขอแนบรูปตู้ควบคุมเพิ่ม'); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('ขอแนบรูปตู้ควบคุมเพิ่ม') && (await text()).includes('ตีกลับ'), 'ตีกลับพร้อมเหตุผล');
await role('ผู้รับเหมา (หัวหน้า)'); await go(permitHash); await click('a:has-text("แก้ไขแล้วยื่นใหม่")'); await page.waitForSelector('.flight');
ok((await text()).includes('ขอแนบรูปตู้ควบคุมเพิ่ม'), 'ผู้ยื่นเห็นเหตุผลที่ถูกตีกลับในฟอร์ม');
await page.evaluate(() => { location.hash = location.hash.replace(/\?.*/, '') + '?step=4'; }); await page.waitForTimeout(300);
await page.reload(); await page.waitForSelector('[data-nav=submit]'); await click('[data-nav=submit]'); await page.waitForSelector('.pass'); await page.waitForTimeout(200);
ok((await text()).includes('รอฝ่ายช่าง'), 'ยื่นใหม่หลังแก้ไข');
await role('ฝ่ายช่าง โซนผลิต 1'); await go(permitHash);
await click('[data-act=ownerApprove]'); await click('dialog button[type=submit]');
ok(await page.locator('dialog .err-t').isVisible(), 'ฝ่ายช่างอนุมัติโดยไม่ตรวจเช็กลิสต์อาหารครบ → ไม่ผ่าน');
for (const c of await page.locator('dialog input[name=v]').all()) await c.check(); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('รอ จป.'), 'ฝ่ายช่างอนุมัติ → รอ จป.');
await role('จป.'); await go(permitHash); await click('[data-act=safetyApprove]'); for (const c of await page.locator('dialog input[name=v]').all()) await c.check(); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('อนุญาตให้ทำงานได้'), 'จป. อนุมัติ → กำลังทำงาน'); await shot('05-pass-approved');

console.log('4. สั่งหยุดงาน และปิดงานพร้อมรูป');
await click('[data-act=stop]'); await page.fill('dialog textarea', 'พบสิ่งแปลกปลอมในพื้นที่ (ทดสอบ)'); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('สั่งหยุดงาน') && (await text()).includes('พบสิ่งแปลกปลอม'), 'จป. สั่งหยุดงานพร้อมเหตุผล');
await role('ผู้รับเหมา (หัวหน้า)'); await go(permitHash); await click('[data-act=requestClose]');
await page.fill('dialog [name=toolsOut]', '4'); for (const c of await page.locator('dialog input[name=c]').all()) await c.check();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await page.setInputFiles('dialog #ph', { name: 'p.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(500);
await click('dialog button[type=submit]');
ok(((await page.locator('dialog .err-t').innerText()) || '').includes('ไม่ตรงกัน'), 'เครื่องมือออก 4 ≠ เข้า 5 → ปิดงานไม่ได้');
await page.fill('dialog [name=toolsOut]', '5'); await click('dialog button[type=submit]'); await page.waitForTimeout(400);
ok((await text()).includes('รอตรวจปิดงาน'), 'ปิดงานครบ → รอตรวจปิดงาน');
ok(await page.locator('#photos img').count() === 1, 'แสดงรูปปิดงาน');
await role('ฝ่ายช่าง โซนผลิต 1'); await go(permitHash); await click('[data-act=confirmClose]'); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('ปิดงานเรียบร้อย'), 'ฝ่ายช่างยืนยันปิดงาน'); await shot('06-pass-closed');
ok((await text()).includes('ประวัติการดำเนินการ'), 'มีประวัติ');

console.log('5. พิมพ์ใบอนุญาตเป็น PDF');
await page.emulateMedia({ media: 'print' }); const pdf = await page.pdf({ format: 'A4' }); writeFileSync(SHOTS + 'permit.pdf', pdf);
ok(pdf.length > 8000, 'สร้าง PDF ได้ (' + pdf.length + ' ไบต์)'); ok(await page.locator('.print-sheet').isVisible(), 'ฉบับพิมพ์แสดงเฉพาะใบอนุญาต'); await page.emulateMedia({ media: 'screen' });

console.log('6. นำเข้า JSA จาก Excel (จป.)');
await role('จป.'); await go('#/jsa/import');
const [dl] = await Promise.all([page.waitForEvent('download'), click('#dl-xlsx')]); ok(/template\.xlsx/.test(dl.suggestedFilename()), 'ดาวน์โหลดแม่แบบ Excel ได้: ' + dl.suggestedFilename());
await page.setInputFiles('#file', SAMPLE('jsa-sample-with-errors.xlsx')); await page.waitForSelector('#result .summary');
const rtxt = await page.locator('#result').innerText();
ok(rtxt.includes('ไม่รู้จักประเภทงาน "เครน"') && rtxt.includes('ต้องเป็นจำนวนเต็ม 1–5') && rtxt.includes('ซ้ำกับแถว'), 'แจ้งแถวที่ผิดพร้อมเหตุผล'); await shot('07-import-errors');
const before = await page.evaluate(() => JSON.parse(localStorage.getItem('safestart.v1.state')).jsas.length);
await click('#commit'); await page.waitForTimeout(400);
const after = await page.evaluate(() => JSON.parse(localStorage.getItem('safestart.v1.state')).jsas.length);
ok(after - before === 2, `บันทึกเฉพาะ JSA ที่ถูกต้อง 2 ฉบับ (จาก ${before} → ${after})`);
await go('#/jsa/import'); await page.setInputFiles('#file', SAMPLE('jsa-sample-valid.csv')); await page.waitForSelector('#result .summary');
ok((await page.locator('#result').innerText()).includes('ทุกแถวผ่านการตรวจ'), 'นำเข้า CSV ที่ถูกต้อง'); ok((await page.locator('#result').innerText()).includes('จะสร้าง v2'), 'ชื่อซ้ำเดิม → เวอร์ชันใหม่');
await page.setInputFiles('#file', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); await page.waitForTimeout(200);
ok((await page.locator('#result').innerText()).includes('รองรับเฉพาะ'), 'ไฟล์ผิดชนิดถูกปฏิเสธ');
await page.setInputFiles('#file', { name: 'junk.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') }); await page.waitForTimeout(300);
ok((await page.locator('#result').innerText()).includes('ไม่พบแถวหัวตาราง'), 'ไฟล์ที่ไม่ใช่แม่แบบ → แจ้งชัดเจน');
await go('#/jsa?f=draft'); ok((await text()).includes('ตัวอย่างถูกต้อง'), 'JSA ที่นำเข้าอยู่ในคลังเป็นฉบับร่าง');
await page.locator('.item:has-text("ตัวอย่างถูกต้อง")').first().click(); await page.waitForSelector('.step-card');
await click('[data-act=approve]'); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('อนุมัติแล้ว'), 'จป. อนุมัติ JSA'); await shot('08-jsa-detail');

console.log('7. Dashboard และแอดมิน');
await role('ผู้บริหาร'); await go('#/'); ok(!(await text()).includes('ยื่นขอใบอนุญาตใหม่'), 'ผู้บริหารไม่มีปุ่มยื่น'); await go(permitHash); ok(!(await page.locator('[data-act]:not([data-act=print]):not([data-act=xlsx]):not([data-act=docx])').count()), 'ผู้บริหารไม่มีปุ่มดำเนินการ (ดูอย่างเดียว)');
await role('แอดมิน'); await go('#/admin');
await page.fill('[name=bm0]', '6'); await page.fill('[name=bm1]', '5'); await click('#mxf button[type=submit]');
ok(await page.locator('#mxe').isVisible(), 'เกณฑ์ผิด (ระดับไม่เรียง) → แจ้งเตือน ไม่บันทึก');
await page.fill('[name=bm0]', '3'); await page.fill('[name=bm1]', '8'); await page.fill('[name=bm2]', '15'); await click('#mxf button[type=submit]'); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelectorAll('details.acc').forEach((x) => (x.open = true)));
ok((await text()).includes('ใช้เกณฑ์ที่แอดมินกำหนดแล้ว'), 'แอดมินแก้เกณฑ์คะแนนได้');
const [bk] = await Promise.all([page.waitForEvent('download'), click('#bk')]); const bkp = await bk.path(); const bj = JSON.parse(readFileSync(bkp, 'utf8'));
ok(bj.app === 'safestart' && bj.state.permits.length >= 7, 'สำรองข้อมูลเป็น JSON ได้');
const [ex] = await Promise.all([page.waitForEvent('download'), click('#ex-p')]); const csv = readFileSync(await ex.path(), 'utf8'); ok(csv.charCodeAt(0) === 0xfeff && csv.includes('PTW-DEMO'), 'ส่งออกใบอนุญาต CSV (UTF-8 BOM)');
await go('#/audit'); ok((await text()).includes('jsaImport') && (await text()).includes('settingsMatrix'), 'ประวัติการแก้ไขบันทึกการนำเข้าและแก้เกณฑ์');
await go('#/admin/qr'); await page.waitForSelector('.qr-card svg'); ok(await page.locator('.qr-card').count() === 4, 'หน้า QR ประจำพื้นที่ 4 ใบ'); await shot('09-qr-sheet', false);
await go('#/verify/' + permitHash.split('/').pop()); ok((await text()).includes('ไม่อนุญาตให้ทำงาน') && !(await text()).includes('ช่างทดสอบ'), 'หน้าตรวจสถานะ QR ไม่แสดงชื่อคนงาน');

console.log('7b. เช็กผลสอบกับระบบฟอร์ม (โมดูลเสริม — ใช้เซิร์ฟเวอร์จำลอง tools/mock-verify.mjs)');
const stateNow = () => page.evaluate(() => JSON.parse(localStorage.getItem('safestart.v1.state')));
await role('แอดมิน'); await go('#/admin');
await page.fill('[name=vu]', 'http://evil.example/x'); await page.selectOption('[name=vm]', 'advisory'); await click('#indf button[type=submit]');
ok((await page.locator('#inde').innerText()).includes('https'), 'ลิงก์สคริปต์ที่ไม่ใช่ https → ไม่ให้บันทึก');
await page.fill('[name=vu]', 'http://localhost:8124/check'); await page.fill('[name=vt]', 'test-token'); await click('#indf button[type=submit]'); await page.waitForTimeout(400);
{ const v = (await stateNow()).settings.induction.verify; ok(v.mode === 'advisory' && v.url.endsWith('/check'), 'แอดมินตั้งโหมด "ช่วยผู้อนุมัติ" และลิงก์สคริปต์ได้'); }
const draftId = (await stateNow()).permits.find((x) => x.status === 'draft' && x.workers.some((w) => w.name.includes('ช่างตัวอย่าง 3'))).id;
await role('ลูกน้อง'); await go('#/ack/' + draftId); await page.waitForSelector('#af');
await page.locator('input[name=who]:not([disabled])').first().check(); await page.check('input[name=video]');
ok(await page.locator('#vc').isVisible(), 'หน้าลูกน้องมีช่องรหัสยืนยันเมื่อเปิดโมดูล'); await shot('11-ack-verify');
const finish = async () => { if (await page.locator('input[name=manual]').isVisible()) { await page.check('input[name=manual]'); await sign(); } };
const ackOne = async (code) => { // ฟอร์มลูกน้องเปิดทีละขั้น: ชื่อ → วิดีโอ → ข้อสอบ(คะแนน/รูป หรือรหัส) → เซ็น
  await page.locator('input[name=who]:not([disabled])').first().check(); await page.check('input[name=video]');
  if (await page.locator('[name=score]').count()) { await page.fill('[name=score]', '9'); await page.setInputFiles('#ev', { name: 's.png', mimeType: 'image/png', buffer: png1 }); }
  if (code !== null) await page.fill('#vc', code);
  await finish(); await click('#af button[type=submit]');
};
await ackOne('9999'); await page.waitForTimeout(700); await shot('dbg-fail');
{ const w = (await stateNow()).permits.find((x) => x.id === draftId).workers[0]; ok(w.ack?.verify?.status === 'notfound', 'โหมดช่วยผู้อนุมัติ: ไม่พบผลสอบในฟอร์ม → ยังลงชื่อได้ แต่บันทึกว่า "ไม่พบ"'); ok(!JSON.stringify(w).includes('9999'), 'ไม่บันทึกรหัสยืนยันลงใบอนุญาต'); }
await ackOne('1234'); await page.waitForTimeout(700);
{ const w = (await stateNow()).permits.find((x) => x.id === draftId).workers[1]; ok(w.ack?.verify?.status === 'pass', 'ฟอร์มตอบ "ผ่าน" → บันทึกว่ายืนยันแล้ว'); }
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/' + draftId); await page.waitForTimeout(300);
ok((await text()).includes('ยืนยันกับระบบฟอร์มแล้ว') && (await text()).includes('ไม่พบผลสอบในระบบฟอร์ม'), 'ผู้อนุมัติ/หัวหน้าเห็นป้ายผลยืนยันรายคน'); await shot('12-permit-verify-badges');
// โหมดบังคับ: ล้างผลลงชื่อเดิมแล้วลองใหม่
await page.evaluate(() => { const k = 'safestart.v1.state'; const s = JSON.parse(localStorage.getItem(k)); s.settings.induction.verify.mode = 'required'; for (const p of s.permits) if (p.status === 'draft') for (const w of p.workers) delete w.ack; localStorage.setItem(k, JSON.stringify(s)); });
await page.reload(); await page.waitForSelector('.kpis, #view');
await role('ลูกน้อง'); await go('#/ack/' + draftId); await page.waitForSelector('#af');
ok(!(await page.locator('[name=score]').count()) && !(await page.locator('#ev').count()), 'โหมดบังคับ: ไม่มีช่องคะแนน/แนบรูปอีก'); await shot('13-ack-required');
await ackOne(null); ok((await page.locator('#ae').innerText()).includes('รหัสยืนยัน'), 'โหมดบังคับ: ไม่กรอกรหัสยืนยัน → ลงชื่อไม่ได้');
await page.fill('#vc', '0000'); await finish(); await click('#af button[type=submit]'); await page.waitForTimeout(700);
ok((await page.locator('#ae').innerText()).includes('ไม่ผ่านเกณฑ์'), 'โหมดบังคับ: ฟอร์มรายงานว่าไม่ผ่าน → ลงชื่อไม่ได้');
await page.fill('#vc', 'boom'); await click('#af button[type=submit]'); await page.waitForTimeout(700);
ok((await page.locator('#ae').innerText()).includes('เชื่อมต่อระบบฟอร์มไม่ได้'), 'โหมดบังคับ: ระบบฟอร์มพัง (HTTP 500) → ลงชื่อไม่ได้ และแจ้งชัดเจน');
for (let i = errs.length - 1; i >= 0; i--) if (/status of 500/.test(errs[i])) errs.splice(i, 1); // 500 ตั้งใจให้เกิดจากเซิร์ฟเวอร์จำลอง ไม่ใช่ข้อผิดพลาดของแอป
await page.fill('#vc', 'slow'); await click('#af button[type=submit]'); await page.waitForFunction(() => document.querySelector('#ae') && !document.querySelector('#ae').hidden && document.querySelector('#ae').innerText.includes('เชื่อมต่อ'), null, { timeout: 15000 });
ok(true, 'โหมดบังคับ: ระบบฟอร์มตอบช้าเกินกำหนดเวลา → หมดเวลา ไม่ค้าง');
{ const ws = (await stateNow()).permits.find((x) => x.id === draftId).workers; ok(ws.every((w) => !w.ack), 'ลงชื่อไม่สำเร็จ → ไม่มีผลลงชื่อค้างในใบ'); }
await page.fill('#vc', '1234'); await finish(); await click('#af button[type=submit]'); await page.waitForTimeout(800);
{ const ws = (await stateNow()).permits.find((x) => x.id === draftId).workers; ok(ws[0].ack?.verify?.status === 'pass' && ws[0].ack.score === undefined && !ws[0].ack.evidenceFileId, 'โหมดบังคับ: ฟอร์มตอบผ่าน → ลงชื่อสำเร็จ โดยไม่ต้องกรอกคะแนน/แนบรูป'); }
// ปิดโมดูล → กลับเป็นพฤติกรรมเดิม
await page.evaluate(() => { const k = 'safestart.v1.state'; const s = JSON.parse(localStorage.getItem(k)); s.settings.induction.verify.mode = 'off'; localStorage.setItem(k, JSON.stringify(s)); });
await page.reload(); await page.waitForSelector('#view'); await go('#/ack/' + draftId); await page.waitForSelector('#af');
ok(!(await page.locator('#vc').count()), 'ปิดโมดูล → ไม่มีช่องรหัสยืนยัน (พฤติกรรมเดิม)');

console.log('7c. คัดลอกจากใบก่อนหน้า (ลดการกรอกซ้ำ แต่ต้องลงชื่อ/ยืนยันใหม่ทุกครั้ง)');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/new'); await page.waitForSelector('.flight');
ok((await text()).includes('เริ่มจากใบก่อนหน้าของคุณ'), 'ฟอร์มใหม่มีตัวเลือกคัดลอกจากใบก่อนหน้า'); await shot('14-copy-option');
await click('a:has-text("คัดลอกจาก")'); await page.waitForFunction(() => location.hash.includes('from='), null, { timeout: 3000 }); await page.waitForSelector('[data-f="company.name"]');
ok((await page.inputValue('[data-f="company.name"]')).length > 0, 'คัดลอกแล้ว: ชื่อบริษัทถูกเติมให้');
await click('[data-nav=save]'); await page.waitForTimeout(300);
{ const st = await stateNow(); const c = st.permits.find((x) => x.copiedFrom); ok(c && c.status === 'draft' && c.workers.length >= 1 && c.workers.every((w) => w.name && !w.ack) && !c.jsaAck && !c.pre?.x && Object.keys(c.pre || {}).length === 0 && (c.timeline || []).length === 0, 'ใบที่คัดลอก: เป็นร่าง มีรายชื่อคนงาน แต่ไม่มีลายเซ็น/เช็กลิสต์/ไทม์ไลน์ของใบเดิม'); }
await click('[data-nav=next]').catch(() => {});

console.log('7d. งานอับอากาศ: ฟอร์มเฉพาะประเภท → อนุมัติ → บันทึกค่าก๊าซ → ปิดงาน');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/apply?area=a-prep'); await page.waitForSelector('.flight');
await page.fill('[data-f="company.name"]', 'ผู้รับเหมาตัวอย่าง A'); await page.fill('[data-f="company.contact"]', 'สมชาย'); await page.fill('[data-f="company.phone"]', '0812345678');
await page.fill('[data-f=description]', 'ตรวจถังเก็บ (ทดสอบ)');
await page.fill('[data-dt=sd]', ymd(d)); await page.fill('[data-dt=ed]', ymd(d)); await page.fill('[data-dt=st]', '00:01'); await page.fill('[data-dt=et]', '23:59');
await click('[data-wt=confined]'); await click('[data-nav=save]'); await page.waitForTimeout(300);
const cpid = (await page.evaluate(() => location.hash)).match(/edit\/([^?]+)/)[1];
await go('#/permit/edit/' + cpid + '?step=3'); await page.waitForTimeout(250);
ok((await text()).includes('ข้อมูลงานในที่อับอากาศ') && await page.locator('[data-f="confined.supervisor"]').count() === 1 && await page.locator('[data-f="confined.assistants.2"]').count() === 1, 'เลือกประเภทงานอับอากาศ → ขั้น 3 มีช่องผู้ควบคุมงาน/ผู้ช่วย/ผู้อนุญาต');
await shot('15-confined-form');
await click('[data-nav=next]'); await page.waitForTimeout(150);
ok((await text()).includes('ระบุชื่อผู้ควบคุมงานในที่อับอากาศ') && (await text()).includes('ระบุผู้ช่วยอย่างน้อย 1 คน'), 'ไม่กรอกผู้ควบคุมงาน/ผู้ช่วย → เตือน');
await page.fill('[data-f="confined.supervisor"]', 'หัวหน้า ทดสอบ'); await page.fill('[data-f="confined.assistants.0"]', 'ผู้ช่วย ทดสอบ'); await page.fill('[data-f="confined.grantor"]', 'ผู้อนุญาต ทดสอบ');
await click('[data-nav=save]'); await page.waitForTimeout(300);
const saved = await page.evaluate((id) => JSON.parse(localStorage.getItem('safestart.v1.state')).permits.find((x) => x.id === id).confined, cpid);
ok(saved.supervisor === 'หัวหน้า ทดสอบ' && saved.assistants[0] === 'ผู้ช่วย ทดสอบ' && saved.readings.length === 0, 'บันทึกข้อมูลอับอากาศลงใบร่าง');
// ข้ามขั้นตอนลงชื่อ/ยื่น: สร้างใบที่ยื่นแล้ว (ลูกน้องลงชื่อแล้ว) ในข้อมูลทดสอบ เพื่อทดสอบส่วนอนุมัติ/ก๊าซ/ปิดงาน
await page.evaluate(({ id, ymdv }) => {
  const k = 'safestart.v1.state'; const st = JSON.parse(localStorage.getItem(k)); const p = st.permits.find((x) => x.id === id);
  const ack = { workTypeId: 'confined', videoSeen: true, score: 9, outOf: 10, passMark: 8, evidenceFileId: 'f-ev', signature: 'data:image/png;base64,AAAA', ts: ymdv + 'T01:00', manual: { name: 'x', version: '' } };
  p.workers = [{ id: 'cw1', name: 'ช่าง อับอากาศ 1', duty: 'ช่าง', ack: { ...ack, name: 'ช่าง อับอากาศ 1' } }, { id: 'cw2', name: 'ช่าง อับอากาศ 2', duty: 'ช่าง', ack: { ...ack, name: 'ช่าง อับอากาศ 2' } }];
  p.ownJsa = { rows: [{ id: 'r1', step: 'เข้าตรวจ', hazard: 'ขาดอากาศ', cause: 'ไม่ได้วัดก๊าซ', control: 'วัดก๊าซก่อนเข้า' }] }; p.jsaAck = true; p.toolsIn = 3;
  p.pre = Object.fromEntries(st.settings.checklists.pre.map((i) => [i.id, true])); p.ppe = [st.settings.ppeList[0].id];
  localStorage.setItem(k, JSON.stringify(st));
}, { id: cpid, ymdv: ymd(d) });
await page.reload(); await page.waitForSelector('#view'); await page.waitForTimeout(400);
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/edit/' + cpid + '?step=4'); await page.waitForTimeout(300);
ok((await text()).includes('ข้อมูลครบ พร้อมยื่น'), 'ใบอับอากาศครบ → ยื่นได้'); await click('[data-nav=submit]'); await page.waitForTimeout(400);
ok((await text()).includes('รอฝ่ายช่าง'), 'ยื่นใบอับอากาศแล้ว');
await role('ฝ่ายช่าง โซนผลิต 1'); await go('#/permit/' + cpid); await click('[data-act=ownerApprove]'); for (const c of await page.locator('dialog input[name=v]').all()) await c.check(); await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('รอ จป.'), 'ฝ่ายช่างอนุมัติ (ส่วนเสริมอาหารเปิดอยู่ ติ๊กเช็กลิสต์อาหาร) → รอ จป.');
await role('จป.'); await go('#/permit/' + cpid); await click('[data-act=safetyApprove]'); await page.waitForTimeout(200);
const dlg = await page.locator('dialog').innerText();
ok(dlg.includes('ตรวจใบรับรองแล้ว: ช่าง อับอากาศ 1') && dlg.includes('ตรวจใบรับรองแล้ว: ช่าง อับอากาศ 2') && dlg.includes('อุปกรณ์ช่วยเหลือ') && dlg.includes('มาตรการความปลอดภัย'), 'ฝ่ายช่างต้องตรวจใบรับรองรายคน + รายการความพร้อม 3 กลุ่ม');
await click('dialog button[type=submit]'); await page.waitForTimeout(250);
ok(await page.locator('dialog .err-t').isVisible(), 'จป. ไม่ติ๊กรายการ → อนุมัติไม่ได้');
for (const c of await page.locator('dialog input[name=v]').all()) await c.check();
await click('dialog button[type=submit]'); await page.waitForTimeout(300);
ok((await text()).includes('อนุมัติ') && await page.locator('[data-act=recordGas]').count() === 1, 'จป. อนุมัติ → มีปุ่มบันทึกค่าก๊าซ');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/' + cpid); await click('[data-act=requestClose]'); await page.waitForTimeout(250);
const cdlg = page.locator('dialog'); const toolsEl = cdlg.locator('input[type=number]').first(); if (await toolsEl.count()) await toolsEl.fill('3');
for (const c of await cdlg.locator('input[type=checkbox]').all()) await c.check();
await page.setInputFiles('dialog input[type=file]', { name: 'after.png', mimeType: 'image/png', buffer: png1 }); await click('dialog button[type=submit]'); await page.waitForTimeout(400);
ok((await text()).includes('ค่าก๊าซอย่างน้อย 1 ครั้ง') || (await page.locator('dialog').innerText().catch(() => '')).includes('ค่าก๊าซอย่างน้อย 1 ครั้ง') || (await toastText()).includes('ค่าก๊าซ'), 'ยังไม่มีบันทึกค่าก๊าซ → ปิดงานไม่ได้');
if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape');
await go('#/permit/' + cpid); await click('[data-act=recordGas]'); await page.waitForTimeout(200);
await click('dialog button[type=submit]'); await page.waitForTimeout(250);
ok((await toastText()).includes('อย่างน้อย 1 ช่อง') || (await page.locator('dialog').innerText().catch(() => '')).includes('อย่างน้อย 1 ช่อง'), 'ไม่กรอกค่าเลย → ไม่บันทึก');
if (await page.locator('dialog[open]').count() === 0) { await click('[data-act=recordGas]'); await page.waitForTimeout(200); }
await page.fill('dialog #g-o2', 'abc'); await click('dialog button[type=submit]'); await page.waitForTimeout(250);
ok((await toastText()).includes('ตัวเลข') || (await page.locator('dialog').innerText().catch(() => '')).includes('ตัวเลข'), 'กรอกไม่ใช่ตัวเลข → ไม่บันทึก');
if (await page.locator('dialog[open]').count() === 0) { await click('[data-act=recordGas]'); await page.waitForTimeout(200); }
await page.fill('dialog #g-o2', '20.5'); await page.fill('dialog #g-co', '0'); await page.fill('dialog #g-lel', '1'); await click('dialog button[type=submit]'); await page.waitForTimeout(400);
ok((await text()).includes('(1/15)') && (await text()).includes('20.5'), 'บันทึกค่าก๊าซแล้ว แสดง 1/15 ในตาราง'); await shot('16-confined-gas');
ok((await text()).includes('ยังไม่ได้ตั้งค่ามาตรฐาน'), 'ยังไม่ตั้งค่ามาตรฐาน → ระบบบอกว่าเก็บบันทึกอย่างเดียว ไม่ตัดสินค่า');
await page.evaluate(() => { window.print = () => { window.__printed = 1; }; }); await go('#/permit/' + cpid);
ok((await page.locator('.print-sheet').innerHTML()).includes('บันทึกค่าก๊าซ') && (await page.locator('.print-sheet').innerHTML()).includes('20.5'), 'ใบพิมพ์มีตารางค่าก๊าซ');
await go('#/permit/' + cpid); await click('[data-act=requestClose]'); await page.waitForTimeout(250);
{ const t2 = page.locator('dialog input[type=number]').first(); if (await t2.count()) await t2.fill('3'); for (const c of await page.locator('dialog input[type=checkbox]').all()) await c.check(); await page.setInputFiles('dialog input[type=file]', { name: 'after.png', mimeType: 'image/png', buffer: png1 }); await click('dialog button[type=submit]'); await page.waitForTimeout(500); }
ok((await text()).includes('รอตรวจปิดงาน') || (await text()).includes('ปิดงาน'), 'มีค่าก๊าซแล้ว → ส่งปิดงานได้');

console.log('7e. ส่งออก Excel / Word');
await role('จป.'); await go('#/permit/' + cpid);
{
  const dl = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), click(sel)]); const path = await d.path(); return { name: d.suggestedFilename(), buf: readFileSync(path) }; };
  const x = await dl('[data-act=xlsx]'); ok(x.name.endsWith('.xlsx') && x.buf.slice(0, 2).toString() === 'PK' && x.buf.length > 2000, 'ดาวน์โหลด Excel ของใบอนุญาตได้ (' + x.name + ')');
  const XL = createRequire(import.meta.url)('../app/vendor/xlsx.full.min.js'); const wb = XL.read(x.buf, { type: 'buffer' });
  ok(wb.SheetNames.includes('ข้อมูลทั่วไป') && wb.SheetNames.includes('บันทึกค่าก๊าซ') && wb.SheetNames.some((n) => n.startsWith('JSA')), 'Excel มีแผ่นข้อมูลทั่วไป / JSA / บันทึกค่าก๊าซ');
  ok(XL.utils.sheet_to_json(wb.Sheets['บันทึกค่าก๊าซ'], { header: 1 }).flat().includes('20.5'), 'Excel มีค่าก๊าซที่บันทึกไว้');
  const w = await dl('[data-act=docx]'); ok(w.name.endsWith('.docx') && w.buf.slice(0, 2).toString() === 'PK', 'ดาวน์โหลด Word ของใบอนุญาตได้ (' + w.name + ')');
  await go('#/permits'); const l = await dl('#xl'); const lw = XL.read(l.buf, { type: 'buffer' }); const rows = XL.utils.sheet_to_json(lw.Sheets['ใบอนุญาต'], { header: 1 });
  ok(rows[0][0] === 'เลขที่' && rows.length >= 3, 'ส่งออกรายการใบอนุญาตเป็น Excel (หัวตาราง + หลายแถว)');
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('safestart.v1.state')).audit.some((a) => a.action === 'export'))), 'การส่งออกถูกบันทึกในประวัติ');
}

console.log('7f. แอดมิน: ไฟล์ตั้งค่า (ดาวน์โหลดตัวอย่าง → นำเข้า) และแก้รายการตรวจตามประเภทงาน');
await role('แอดมิน'); await go('#/admin'); await page.waitForTimeout(300);
await page.locator('summary:has-text("แบบฟอร์มตามประเภทงาน")').click();
{
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), click('#cfg-ex')]); const exBuf = readFileSync(await d.path());
  const ex = JSON.parse(exBuf.toString('utf8')); ok(ex.app === 'safestart-config' && Object.keys(ex.typeForms).length === 6 && !/\bFM-[A-Z]{2}-\d{3}/.test(exBuf.toString()), 'ไฟล์ตัวอย่างมีโครงครบ 6 ประเภท และไม่มีข้อความ/รหัสจริง');
  ex.ppeList = ['ชุดทดสอบ ก', 'ชุดทดสอบ ข']; ex.typeForms.general = { formNo: 'TEST-1', rev: '9', inspect: ['ข้อตรวจทดสอบ 1', 'ข้อตรวจทดสอบ 2', 'ข้อตรวจทดสอบ 3'], ppe: ['ชุดทดสอบ ข'] };
  await page.setInputFiles('#cfgf', { name: 'cfg-test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ex)) }); await page.waitForTimeout(300);
  ok((await page.locator('dialog').innerText()).includes('นำเข้าไฟล์ตั้งค่า') && (await page.locator('dialog').innerText()).includes('2 รายการ'), 'นำเข้าไฟล์ → แสดงสรุปให้ยืนยันก่อนบันทึก');
  await click('dialog button[type=submit]'); await page.waitForTimeout(500);
  const st = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('safestart.v1.state')); return { ppe: s.settings.ppeList.map((x) => x.text), g: s.settings.typeForms.general, audit: s.audit[0].action }; });
  ok(st.ppe.join() === 'ชุดทดสอบ ก,ชุดทดสอบ ข' && st.g.formNo === 'TEST-1' && st.g.inspect.length === 3 && st.g.ppe.length === 1 && st.audit === 'settingsConfig', 'ค่าถูกบันทึก (PPE, ข้อตรวจ, รหัสฟอร์ม) พร้อมบันทึกประวัติการแก้ไข');
  await page.setInputFiles('#cfgf', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"x"}') }); await page.waitForTimeout(300);
  ok((await page.locator('dialog').innerText()).includes('ไม่ถูกต้อง'), 'ไฟล์ผิดรูปแบบ → แจ้งข้อผิดพลาด ไม่บันทึก'); await click('dialog button[type=submit]'); await page.waitForTimeout(200);
  await page.setInputFiles('#cfgf', { name: 'notjson.json', mimeType: 'application/json', buffer: Buffer.from('ไม่ใช่ json') }); await page.waitForTimeout(300);
  ok((await toastText()).includes('ไม่ใช่ JSON'), 'ไฟล์ที่ไม่ใช่ JSON → แจ้งเตือน');
  await go('#/admin'); await page.locator('summary:has-text("แบบฟอร์มตามประเภทงาน")').click();
  await page.locator('[data-wt=general] [data-k=inspect]').fill('แก้ในหน้าตั้งค่า 1\nแก้ในหน้าตั้งค่า 2'); await click('#tff button[type=submit]'); await page.waitForTimeout(400);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('safestart.v1.state')).settings.typeForms.general.inspect.map((x) => x.text).join('|'))) === 'แก้ในหน้าตั้งค่า 1|แก้ในหน้าตั้งค่า 2', 'แก้รายการตรวจในหน้าตั้งค่าแล้วบันทึกได้');
  await shot('17-admin-typeforms');
}

console.log('7g. โหมดเรียบง่าย (ค่าเริ่มต้น): ไม่มี JSA/เช็กลิสต์อาหาร/ข้อสอบ — เรียงตามกระดาษ');
await page.evaluate(() => { const k = 'safestart.v1.state'; const s = JSON.parse(localStorage.getItem(k)); s.settings.extras = { jsa: false, food: false }; s.settings.induction.exam = false; localStorage.setItem(k, JSON.stringify(s)); });
await page.evaluate(() => { location.hash = '#/'; }); await page.reload(); await page.waitForSelector('.kpis'); await role('ผู้รับเหมา (หัวหน้า)');
await page.evaluate(() => { location.hash = '#/apply?area=a-prep'; }); await page.waitForSelector('.flight');
await page.fill('[data-f="company.name"]', 'บริษัทตัวอย่าง จำกัด'); await page.fill('[data-f="company.contact"]', 'หัวหน้าตัวอย่าง'); await page.fill('[data-f="company.phone"]', '0812345678');
await page.fill('[data-f=description]', 'งานทั่วไป (ทดสอบโหมดเรียบง่าย)');
{ const d2 = new Date(); const y2 = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`; await page.fill('[data-dt=sd]', y2); await page.fill('[data-dt=ed]', y2); await page.fill('[data-dt=st]', '00:01'); await page.fill('[data-dt=et]', '23:59'); }
await click('[data-wt=general]'); await click('[data-nav=next]'); await page.waitForTimeout(200);
await page.fill('[data-w="0:name"]', 'ช่างเรียบง่าย 1'); await click('[data-nav=save]'); await page.waitForTimeout(300);
const sp = (await page.evaluate(() => location.hash)).match(/edit\/([^?]+)/)[1];
await go('#/permit/edit/' + sp + '?step=3'); await page.waitForTimeout(250);
{ const tx = await text(); ok(!tx.includes('JSA ของงานนี้') && !tx.includes('เช็กลิสต์ความปลอดภัยอาหาร') && !tx.includes('จำนวนเครื่องมือที่นำเข้า'), 'ขั้น 3 ไม่มี JSA / เช็กลิสต์อาหาร / เครื่องมือ'); ok(tx.includes('อุปกรณ์ป้องกันส่วนบุคคล'), 'ขั้น 3 มี PPE ตามกระดาษ'); }
await go('#/ack/' + sp); await page.waitForSelector('#af'); await page.waitForTimeout(200);
ok(!(await page.locator('[name=score]').count()) && !(await page.locator('[name=video]').count()), 'หน้าลูกน้อง: ไม่มีวิดีโอ/คะแนน');
await page.check('input[name=who] >> nth=0'); await page.check('input[name=manual]').catch(() => {});
await page.evaluate(() => window.scrollTo({ top: 1e6, behavior: 'instant' })); await page.waitForTimeout(250);
{ const bb = await page.locator('#sig').boundingBox(); await page.mouse.move(bb.x + 20, bb.y + 20); await page.mouse.down(); await page.mouse.move(bb.x + 90, bb.y + 50, { steps: 5 }); await page.mouse.up(); }
await click('#af button[type=submit]'); await page.waitForFunction(() => document.querySelector('#view')?.innerText.includes('ทุกคนในใบนี้ลงชื่อครบแล้ว'), null, { timeout: 8000 }).catch(() => {});
ok((await text()).includes('ทุกคนในใบนี้ลงชื่อครบแล้ว'), 'ลูกน้อง: เลือกชื่อ + ติ๊กรับทราบ + เซ็น → ครบ (ไม่ต้องสอบ)');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/edit/' + sp + '?step=4'); await page.waitForTimeout(250);
{ const tx = await text(); ok(tx.includes('PPE') && !tx.includes('JSA') && !tx.includes('เช็กลิสต์'), 'ทบทวน: ไม่ติดเรื่อง JSA/เช็กลิสต์ (ขาดแค่ PPE) และป้ายขั้น 3 = PPE'); }
await go('#/permit/edit/' + sp + '?step=3'); await page.waitForTimeout(250); await page.locator('label.check:has([data-ppe])').first().click(); await click('[data-nav=save]'); await page.waitForTimeout(300);
await go('#/permit/edit/' + sp + '?step=4'); await page.waitForTimeout(250); await page.locator('[data-nav=submit], #submit').first().click().catch(() => {}); await page.waitForTimeout(400);
await go('#/permit/' + sp); await page.waitForTimeout(300);
{ const tx = await text(); ok((await stateNow()).permits.find((x) => x.id === sp).status === 'pending_owner' && !tx.includes('JSA ของงานนี้') && !tx.includes('เช็กลิสต์ความปลอดภัยอาหาร'), 'ยื่นผ่านโดยไม่มี JSA/เช็กลิสต์ และหน้ารายละเอียดไม่แสดงส่วนเสริม'); }

console.log('7h. ปุ่ม PDF ฟอร์มบริษัท: นำเข้าไฟล์ตั้งค่าที่มี PDF (ไฟล์สมมติที่สร้างเอง) → ประทับข้อมูล');
{
  const P = await import(fileURLToPath(new URL('../app/vendor/pdf-lib.esm.min.mjs', import.meta.url)));
  const pd = await P.PDFDocument.create(); pd.addPage([612, 792]); const pdfB64 = Buffer.from(await pd.save()).toString('base64');
  await role('แอดมิน'); await go('#/admin'); await page.waitForTimeout(300); await page.locator('summary:has-text("แบบฟอร์มตามประเภทงาน")').click();
  const cfg = { app: 'safestart-config', version: 1, templates: { general: { xlsx: 'QUJD'.repeat(40), map: { company: 'B7' }, pdf: pdfB64, pdfMap: { size: 11, company: { x: 60, y: 100, w: 200 }, workers: [{ x: 60, y: 130 }], inspect: [{ x: 300, y: 150 }], ppe: {}, sign: { requesterName: { x: 60, y: 200 } } } } } };
  await page.setInputFiles('#cfgf', { name: 'cfg-pdf.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(cfg)) }); await page.waitForTimeout(300);
  await click('dialog button[type=submit]'); await page.waitForTimeout(600);
  await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/' + sp); await page.waitForSelector('[data-act=tplpdf]');
  ok(true, 'หลังนำเข้า มีปุ่ม "ดาวน์โหลดฟอร์มบริษัท (PDF)"');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click('[data-act=tplpdf]')]);
  const buf = readFileSync(await dl.path()); ok(buf.slice(0, 5).toString() === '%PDF-' && buf.length > 1000 , 'ได้ไฟล์ PDF ที่ประทับข้อมูลแล้ว (' + buf.length + ' ไบต์)');
}

console.log('8. หน้าอื่น และความปลอดภัย XSS');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/permit/new');
await page.fill('[data-f="company.name"]', '<img src=x onerror="window.__xss=1">'); await page.fill('[data-f="company.contact"]', 'ก'); await page.fill('[data-f="company.phone"]', '0800000000'); await click('[data-nav=save]'); await page.waitForTimeout(300);
await go('#/permits'); await page.waitForTimeout(200); ok(!(await page.evaluate(() => window.__xss)), 'ข้อความที่มีแท็กถูก escape ไม่ถูกรัน');
for (const h of ['#/pdpa', '#/sources', '#/next', '#/menu', '#/permits', '#/jsa']) { await go(h); ok((await text()).length > 40, `เปิด ${h} ได้`); }
await go('#/'); await shot('10-dashboard-final');
ok(errs.length === 0, 'ไม่มี error ในคอนโซล' + (errs.length ? ': ' + errs.join(' | ') : ''));
console.log('7i. แฟ้มเอกสารของ จป. (ใบที่ปิดงานแล้ว จัดตามเดือน)');
await role('จป.'); await go('#/archive'); await page.waitForTimeout(300);
ok((await text()).includes('แฟ้มเอกสาร') && (await page.locator('[data-zip]').count()) >= 1 && (await page.locator('[data-zipm]').count()) >= 1, 'จป. เห็นแฟ้มเอกสาร มีปุ่ม ZIP ต่อใบและต่อเดือน');
await role('ผู้รับเหมา (หัวหน้า)'); await go('#/archive'); await page.waitForTimeout(200);
ok(!(await text()).includes('ZIP ทั้งเดือน'), 'ผู้รับเหมาเข้าแฟ้มเอกสารไม่ได้');
console.log('7j. ฟอร์ม JSA ของบริษัท (ไม่มีไฟล์ → ไม่มีปุ่ม)');
await role('จป.'); await go(permitHash); await page.waitForTimeout(300);
ok((await page.locator('[data-act=jsapdf]').count()) === 0 && (await page.locator('[data-act=jsaxlsx]').count()) === 0, 'ยังไม่นำเข้าไฟล์ JSA → ไม่แสดงปุ่มดาวน์โหลด JSA ฟอร์มบริษัท');
console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
await browser.close(); process.exit(failed ? 1 : 0);
