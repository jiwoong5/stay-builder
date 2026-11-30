// GET /api/admin/inquiries?site=&status=&q=&page=1&size=20
// → 목록(최신순), 전체 건수, 상태별 건수
import { json, fail } from '../../../../server/http.js';
import { scopeSite, channelSql, STATUSES } from '../../../../server/admin.js';

export async function onRequestGet({ request, env, data }) {
  const u = new URL(request.url).searchParams;
  const site = scopeSite(data.admin, u.get('site'));
  const status = STATUSES.includes(u.get('status')) ? u.get('status') : null;
  const q = (u.get('q') || '').trim().slice(0, 40);
  const size = Math.min(Math.max(parseInt(u.get('size')) || 20, 1), 100);
  const page = Math.max(parseInt(u.get('page')) || 1, 1);

  // 조건은 자리표시자로만 붙인다 (SQL 주입 방지)
  const where = [], args = [];
  if (site) { args.push(site); where.push(`site_id = ?${args.length}`); }
  if (q) {
    args.push(`%${q.replace(/[%_]/g, '')}%`);
    const n = args.length;
    args.push(`%${q.replace(/\D/g, '') || '\u0000'}%`);
    where.push(`(name LIKE ?${n} OR replace(replace(phone, '-', ''), ' ', '') LIKE ?${n + 1})`);
  }
  const base = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const withStatus = status ? `${base ? base + ' AND' : 'WHERE'} status = ?${args.length + 1}` : base;
  const listArgs = status ? [...args, status] : args;

  const [rows, total, counts] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id, created_at, site_id, site_name, status, checkin, checkout, nights, room, adults, children, name, phone,
              substr(note, 1, 80) AS note, lang, ${channelSql('')} AS channel, utm_campaign,
              (SELECT COUNT(*) FROM inquiry_logs l WHERE l.inquiry_id = inquiries.id AND l.memo <> '') AS memos
       FROM inquiries ${withStatus} ORDER BY id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`
    ).bind(...listArgs),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM inquiries ${withStatus}`).bind(...listArgs),
    env.DB.prepare(`SELECT status, COUNT(*) AS n FROM inquiries ${base} GROUP BY status`).bind(...args),
  ]);

  const byStatus = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const r of counts.results) byStatus[r.status] = r.n;
  return json(200, { ok: true, items: rows.results, total: total.results[0].n, page, size, byStatus });
}

export const onRequest = () => fail(405, 'method');
