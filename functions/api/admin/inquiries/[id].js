// GET   /api/admin/inquiries/:id → 문의 상세 + 처리 기록
// PATCH /api/admin/inquiries/:id {status?, memo?} → 상태 변경·메모 (기록 테이블에 남김)
import { json, fail, readJson, isoNow } from '../../../../server/http.js';
import { channelSql, STATUSES } from '../../../../server/admin.js';

async function load(env, admin, id) {
  const row = await env.DB.prepare(
    `SELECT *, ${channelSql('')} AS channel FROM inquiries WHERE id = ?1`
  ).bind(id).first();
  // 다른 업체 문의는 존재 여부도 알려주지 않는다
  if (!row || (admin.site_id && row.site_id !== admin.site_id)) return null;
  delete row.ip_hash;
  return row;
}
const logsOf = (env, id) => env.DB.prepare(
  `SELECT l.id, l.created_at, l.from_status, l.to_status, l.memo, a.name AS admin_name
   FROM inquiry_logs l LEFT JOIN admins a ON a.id = l.admin_id WHERE l.inquiry_id = ?1 ORDER BY l.id`
).bind(id).all();

export async function onRequestGet({ env, data, params }) {
  const id = parseInt(params.id);
  if (!id) return fail(404, 'not_found');
  const item = await load(env, data.admin, id);
  if (!item) return fail(404, 'not_found');
  return json(200, { ok: true, item, logs: (await logsOf(env, id)).results });
}

export async function onRequestPatch({ request, env, data, params }) {
  const id = parseInt(params.id);
  const item = id && (await load(env, data.admin, id));
  if (!item) return fail(404, 'not_found');
  const { body, error } = await readJson(request, 4096);
  if (error) return fail(...error);

  const status = body.status === undefined ? null : body.status;
  const memo = String(body.memo || '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').trim().slice(0, 1000);
  if (status !== null && !STATUSES.includes(status)) return fail(422, 'status');
  const changed = status !== null && status !== item.status;
  if (!changed && !memo) return fail(422, 'nothing_to_update');

  const stmts = [];
  if (changed) stmts.push(env.DB.prepare('UPDATE inquiries SET status = ?1, updated_at = ?2 WHERE id = ?3').bind(status, isoNow(), id));
  stmts.push(env.DB.prepare(
    'INSERT INTO inquiry_logs (inquiry_id, admin_id, from_status, to_status, memo) VALUES (?1, ?2, ?3, ?4, ?5)'
  ).bind(id, data.admin.id, changed ? item.status : null, changed ? status : null, memo));
  await env.DB.batch(stmts); // 상태 변경과 기록을 한 번에 (둘 중 하나만 반영되지 않게)

  return json(200, { ok: true, item: await load(env, data.admin, id), logs: (await logsOf(env, id)).results });
}

export const onRequest = () => fail(405, 'method');
