// GET /api/admin/me → 로그인한 관리자와 볼 수 있는 업체 목록
import { json, fail } from '../../../server/http.js';

export async function onRequestGet({ env, data }) {
  const a = data.admin;
  const sites = a.site_id
    ? await env.DB.prepare('SELECT id, name FROM sites WHERE id = ?1').bind(a.site_id).all()
    : await env.DB.prepare('SELECT id, name FROM sites ORDER BY name').all();
  return json(200, { ok: true, admin: { name: a.name, email: a.email, siteId: a.site_id }, sites: sites.results });
}

export const onRequest = () => fail(405, 'method');
