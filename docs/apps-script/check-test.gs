/**
 * อุ่นใจ SafeStart — สคริปต์ตัวอย่างสำหรับ จป. (วางในชีตคำตอบของ Google Form ผ่านเมนู ส่วนขยาย > Apps Script)
 *
 * หน้าที่เดียว: ตอบว่า "คนนี้ (ชื่อ + รหัสยืนยัน) ประเภทงานนี้ ผ่านแบบทดสอบหรือไม่" เป็น JSON {"found":true/false,"pass":true/false}
 * ไม่ส่งคะแนน ไม่ส่งรายชื่อ ไม่ส่งข้อมูลอื่นใดกลับไป
 *
 * ไฟล์นี้เป็นแบบฟอร์มตัวอย่าง: ค่าในเครื่องหมาย < > ต้องแก้เป็นค่าจริงของฟอร์มบริษัทโดย จป. เจ้าของฟอร์มเท่านั้น
 * ห้ามนำค่าจริง (ชื่อแท็บ/ลิงก์/โทเค็น) ไปใส่ในโค้ดบน GitHub
 */

var CONFIG = {
  // ชื่อแท็บที่เก็บคำตอบของฟอร์ม (ถ้าแยกฟอร์มตามประเภทงาน ให้ดูข้อ WORKTYPE_SHEETS)
  SHEET_NAME: '<ชื่อแท็บคำตอบฟอร์ม>',

  // หัวคอลัมน์ในชีต (ต้องสะกดตรงกับแถวแรกของชีตทุกตัวอักษร)
  COL: {
    timestamp: 'Timestamp',        // เวลาที่ส่งฟอร์ม (ฟอร์มสร้างให้เอง — ตรวจชื่อจริงในชีตของคุณ)
    name: '<หัวคอลัมน์ ชื่อ-สกุล>',
    code: '<หัวคอลัมน์ รหัสยืนยัน เช่น รหัสพนักงาน หรือเบอร์โทร 4 ตัวท้าย>',
    workType: '<หัวคอลัมน์ ประเภทงาน>',   // ใส่ null ถ้าแต่ละประเภทงานแยกแท็บ/ฟอร์ม
    score: 'Score',                // คอลัมน์คะแนนของฟอร์มแบบทดสอบ (รูปแบบอาจเป็น "9 / 10" — ตรวจในชีตจริง)
  },

  // ถ้าแต่ละประเภทงานแยกชีต/แท็บ: ใส่ชื่อแท็บของแต่ละประเภท แล้วตั้ง COL.workType เป็น null
  // (รหัสด้านซ้ายคือรหัสประเภทงานของแอป ห้ามเปลี่ยน)
  WORKTYPE_SHEETS: {
    // general: '<แท็บงานทั่วไป>', confined: '<แท็บงานอับอากาศ>', hot_work: '<แท็บงานความร้อน>',
    // electrical: '<แท็บงานไฟฟ้า>', chemical: '<แท็บงานสารเคมี>', height: '<แท็บงานบนที่สูง>',
  },

  // รหัสประเภทงานของแอป → ข้อความที่ปรากฏในคอลัมน์ประเภทงานของฟอร์ม (ใช้เมื่อ COL.workType ไม่ใช่ null)
  WORKTYPE_LABELS: {
    // general: '<ข้อความในฟอร์ม>', confined: '<...>', hot_work: '<...>', electrical: '<...>', chemical: '<...>', height: '<...>',
  },

  PASS_MARK: 8,        // เกณฑ์ผ่านขั้นต่ำ (ตามประกาศบริษัท — จป. ยืนยัน)
  MAX_AGE_DAYS: 1,     // ผลสอบเก่าสุดที่นับ (วัน) — จป. เป็นผู้กำหนด; แอปขอให้แคบลงได้ แต่ขยายเกินค่านี้ไม่ได้
  RATE_LIMIT_PER_MIN: 60, // จำนวนคำขอสูงสุดต่อนาที (ทั้งสคริปต์) กันการไล่เดา
  LOG_SHEET: 'ตรวจผลสอบ-log', // แท็บบันทึกการเรียก (ไม่เก็บชื่อ/รหัส เก็บแค่เวลา ประเภทงาน และผล)
  TOKEN_PROPERTY: 'CHECK_TOKEN', // ชื่อค่าใน Script Properties ที่เก็บโทเค็น (ตั้งค่าในหน้าตั้งค่าโปรเจกต์ ไม่เขียนในโค้ด)
};

/* ---------- ฟังก์ชันตรวจ (ล้วน ไม่แตะบริการของ Google — ทดสอบได้) ---------- */

function norm_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); }

/** คะแนนตัวเลขจากข้อความ เช่น "9 / 10" → 9 ; อ่านไม่ได้ → NaN */
function scoreOf_(v) {
  if (typeof v === 'number') return v;
  var m = String(v == null ? '' : v).match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

/** เทียบข้อความแบบเวลาคงที่ (กันการเดาโทเค็นจากเวลาตอบ) */
function safeEqual_(a, b) {
  a = String(a == null ? '' : a); b = String(b == null ? '' : b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** วันที่ขอบเขตล่าง: เอาค่าที่ "ใหม่กว่า" ระหว่างอายุสูงสุดของสคริปต์ กับวันที่ที่แอปขอ (แอปทำให้แคบลงได้เท่านั้น) */
function earliest_(now, maxAgeDays, sinceStr) {
  var floor = new Date(now.getTime() - maxAgeDays * 86400000);
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sinceStr || '');
  if (m) { var req = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); if (req > floor) return req; }
  return floor;
}

/**
 * rows: [{ timestamp: Date, name, code, workType, score }]  → { found, pass }
 * found = พบผลสอบที่ตรง ชื่อ + รหัส + ประเภทงาน + อยู่ในช่วงเวลา ; pass = มีอย่างน้อย 1 รายการที่คะแนน >= เกณฑ์
 */
function decide_(rows, q, cfg, now) {
  var since = earliest_(now, cfg.MAX_AGE_DAYS, q.since);
  var n = norm_(q.name), c = norm_(q.code);
  if (!n || !c) return { found: false, pass: false };
  var found = false, pass = false;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!(r.timestamp instanceof Date) || r.timestamp < since || r.timestamp > now) continue;
    if (norm_(r.name) !== n || norm_(r.code) !== c) continue;
    if (r.workType !== undefined && norm_(r.workType) !== norm_(q.workTypeLabel)) continue;
    found = true;
    if (scoreOf_(r.score) >= cfg.PASS_MARK) pass = true;
  }
  return { found: found, pass: found && pass };
}

/* ---------- ส่วนที่คุยกับ Google (จุดเข้าของเว็บแอป) ---------- */

function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function readRows_(sheet, workType) {
  var vals = sheet.getDataRange().getValues(); if (vals.length < 2) return [];
  var head = vals[0].map(String), C = CONFIG.COL, ix = {};
  ['timestamp', 'name', 'code', 'score'].forEach(function (k) { ix[k] = head.indexOf(C[k]); });
  if (C.workType) ix.workType = head.indexOf(C.workType);
  if (ix.timestamp < 0 || ix.name < 0 || ix.code < 0 || ix.score < 0 || (C.workType && ix.workType < 0)) throw new Error('header');
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var v = vals[i], row = { timestamp: v[ix.timestamp], name: v[ix.name], code: v[ix.code], score: v[ix.score] };
    if (C.workType) row.workType = v[ix.workType];
    out.push(row);
  }
  return out;
}

function log_(workType, result) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(); var sh = ss.getSheetByName(CONFIG.LOG_SHEET) || ss.insertSheet(CONFIG.LOG_SHEET);
    sh.appendRow([new Date(), workType, result]); // ไม่บันทึกชื่อหรือรหัสของผู้ถูกตรวจ
  } catch (e) { /* บันทึกไม่ได้ไม่ควรทำให้การตอบล้ม */ }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    var token = PropertiesService.getScriptProperties().getProperty(CONFIG.TOKEN_PROPERTY);
    if (!token || !safeEqual_(p.key, token)) { return json_({ error: 'unauthorized' }); }

    var cache = CacheService.getScriptCache(), bucket = 'rl_' + Math.floor(Date.now() / 60000);
    var used = Number(cache.get(bucket) || 0) + 1; cache.put(bucket, String(used), 120);
    if (used > CONFIG.RATE_LIMIT_PER_MIN) { return json_({ error: 'busy' }); }

    var wt = String(p.wt || '');
    var sheetName = CONFIG.COL.workType ? CONFIG.SHEET_NAME : CONFIG.WORKTYPE_SHEETS[wt];
    if (!sheetName) { log_(wt, 'unknown-type'); return json_({ found: false, pass: false }); }
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
    if (!sheet) { return json_({ error: 'config' }); }

    var rows = readRows_(sheet, wt);
    var res = decide_(rows, { name: p.name, code: p.code, since: p.since, workTypeLabel: CONFIG.WORKTYPE_LABELS[wt] }, CONFIG, new Date());
    log_(wt, res.found ? (res.pass ? 'pass' : 'fail') : 'notfound');
    return json_(res);
  } catch (err) {
    return json_({ error: 'server' }); // ไม่ส่งรายละเอียดข้อผิดพลาดออกไป
  }
}
