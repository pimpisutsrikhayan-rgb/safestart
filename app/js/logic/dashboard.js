import { effectiveStatus, canView } from './permit.js';
import { openHighRisks, reviewDue } from './jsa.js';

/** ตัวเลข Dashboard ตามสิทธิ์ผู้ใช้ */
export function computeDashboard({ permits, jsas, matrix, settings }, user, now = new Date()) {
  const visible = permits.filter((p) => canView(user, p));
  const st = (p) => effectiveStatus(p, now);
  const running = visible.filter((p) => st(p) === 'approved');
  const waiting = visible.filter((p) => ['pending_owner', 'pending_so', 'closing'].includes(st(p)));
  const mineToAct = visible.filter((p) => (user.role === 'area_owner' && st(p) === 'pending_owner') || (user.role === 'safety' && st(p) === 'pending_so')
    || (['area_owner', 'safety'].includes(user.role) && st(p) === 'closing') || (user.role === 'contractor' && ['returned', 'draft'].includes(st(p))));
  const risks = openHighRisks(jsas, matrix);
  const reviews = reviewDue(jsas, settings.reviewWarnDays, now);
  return { running, waiting, mineToAct, risks, reviews };
}
