// GET /api/admin/stats?days=30&site=
// → 전환 퍼널(방문 → 예약 창 → 문의 → 확정), 채널별 성과, 일별 추이, 이전 기간 대비
import { json, fail, kstToday } from '../../../server/http.js';
import { scopeSite, channelSql } from '../../../server/admin.js';

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const KST_DAY = `date(created_at, '+9 hours')`;

export async function onRequestGet({ request, env, data }) {
  const u = new URL(request.url).searchParams;
  const days = [7, 30, 90].includes(parseInt(u.get('days'))) ? parseInt(u.get('days')) : 30;
  const site = scopeSite(data.admin, u.get('site'));
  const today = kstToday(), from = addDays(today, -(days - 1)), prevFrom = addDays(from, -days);

  const siteEv = site ? 'AND site_id = ?3' : '', siteIq = site ? 'AND site_id = ?3' : '';
  const bind = s => (site ? s.bind(from, today, site) : s.bind(from, today));

  const [evDaily, iqDaily, evCh, iqCh, prev] = await env.DB.batch([
    bind(env.DB.prepare(
      `SELECT day, SUM(type = 'page_view') AS visits, SUM(type = 'booking_open') AS opens
       FROM events WHERE day BETWEEN ?1 AND ?2 ${siteEv} GROUP BY day`)),
    bind(env.DB.prepare(
      `SELECT ${KST_DAY} AS day, COUNT(*) AS inquiries, SUM(status = 'confirmed') AS confirmed
       FROM inquiries WHERE ${KST_DAY} BETWEEN ?1 AND ?2 ${siteIq} GROUP BY day`)),
    bind(env.DB.prepare(
      `SELECT ${channelSql('')} AS channel, SUM(type = 'page_view') AS visits, SUM(type = 'booking_open') AS opens
       FROM events WHERE day BETWEEN ?1 AND ?2 ${siteEv} GROUP BY channel`)),
    bind(env.DB.prepare(
      `SELECT ${channelSql('')} AS channel, COUNT(*) AS inquiries, SUM(status = 'confirmed') AS confirmed
       FROM inquiries WHERE ${KST_DAY} BETWEEN ?1 AND ?2 ${siteIq} GROUP BY channel`)),
    (site
      ? env.DB.prepare(`SELECT COUNT(*) AS n FROM inquiries WHERE ${KST_DAY} BETWEEN ?1 AND ?2 AND site_id = ?3`).bind(prevFrom, addDays(from, -1), site)
      : env.DB.prepare(`SELECT COUNT(*) AS n FROM inquiries WHERE ${KST_DAY} BETWEEN ?1 AND ?2`).bind(prevFrom, addDays(from, -1))),
  ]);

  // 일별: 빈 날도 0으로 채운다
  const daily = [];
  const ev = Object.fromEntries(evDaily.results.map(r => [r.day, r]));
  const iq = Object.fromEntries(iqDaily.results.map(r => [r.day, r]));
  for (let d = from; d <= today; d = addDays(d, 1))
    daily.push({ day: d, visits: ev[d]?.visits || 0, opens: ev[d]?.opens || 0, inquiries: iq[d]?.inquiries || 0, confirmed: iq[d]?.confirmed || 0 });

  // 채널: 이벤트와 문의를 채널 이름으로 합친다
  const ch = new Map();
  const get = name => ch.get(name) || ch.set(name, { channel: name, visits: 0, opens: 0, inquiries: 0, confirmed: 0 }).get(name);
  for (const r of evCh.results) Object.assign(get(r.channel), { visits: r.visits, opens: r.opens });
  for (const r of iqCh.results) Object.assign(get(r.channel), { inquiries: r.inquiries, confirmed: r.confirmed });
  const channels = [...ch.values()].sort((a, b) => b.inquiries - a.inquiries || b.visits - a.visits);

  const sum = k => daily.reduce((s, r) => s + r[k], 0);
  return json(200, {
    ok: true, days, from, to: today,
    funnel: { visits: sum('visits'), opens: sum('opens'), inquiries: sum('inquiries'), confirmed: sum('confirmed') },
    prevInquiries: prev.results[0].n,
    daily, channels,
  });
}

export const onRequest = () => fail(405, 'method');
