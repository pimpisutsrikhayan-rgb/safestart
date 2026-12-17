// เซิร์ฟเวอร์จำลองสคริปต์เช็กผลสอบ (ใช้ทดสอบเท่านั้น ไม่มีข้อมูลจริง): node tools/mock-verify.mjs  → http://localhost:8124/check
// กติกา: ต้องส่ง key=test-token ; code 1234 = ผ่าน, 0000 = ไม่ผ่าน, 9999 = ไม่พบ, slow = ช้า 10 วินาที, boom = เซิร์ฟเวอร์พัง, อื่น ๆ = ไม่พบ
import http from 'node:http';
const PORT = Number(process.env.PORT || 8124);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const send = (code, obj, wait = 0) => setTimeout(() => { res.statusCode = code; res.end(JSON.stringify(obj)); }, wait);
  if (u.pathname !== '/check') return send(404, { error: 'nf' });
  if (u.searchParams.get('key') !== 'test-token') return send(200, { error: 'unauthorized' });
  const code = u.searchParams.get('code');
  console.log('คำขอ wt=%s since=%s code=%s', u.searchParams.get('wt'), u.searchParams.get('since') || '-', code === '1234' || code === '0000' ? code : '(อื่น)');
  if (code === 'boom') return send(500, { error: 'server' });
  if (code === 'slow') return send(200, { found: true, pass: true }, 10000);
  if (code === '1234') return send(200, { found: true, pass: true });
  if (code === '0000') return send(200, { found: true, pass: false });
  return send(200, { found: false, pass: false });
}).listen(PORT, () => console.log('mock-verify พร้อมที่ http://localhost:' + PORT + '/check'));
