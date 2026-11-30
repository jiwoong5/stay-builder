// POST /api/admin/password  {current, next} → 비밀번호 변경, 다른 기기 세션은 모두 로그아웃
import { json, fail, readJson, readCookie, sha256, hashPassword, verifyPassword } from '../../../server/http.js';

export async function onRequestPost({ request, env, data }) {
  const { body, error } = await readJson(request, 2048);
  if (error) return fail(...error);
  const current = String(body.current || ''), next = String(body.next || '');
  if (next.length < 10 || next.length > 200) return fail(422, 'weak_password');

  const row = await env.DB.prepare('SELECT password_hash FROM admins WHERE id = ?1').bind(data.admin.id).first();
  if (!row || !(await verifyPassword(current, row.password_hash))) return fail(401, 'invalid_credentials');

  const keep = await sha256(readCookie(request) || '');
  await env.DB.batch([
    env.DB.prepare('UPDATE admins SET password_hash = ?1 WHERE id = ?2').bind(await hashPassword(next), data.admin.id),
    env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?1 AND token_hash <> ?2').bind(data.admin.id, keep),
  ]);
  return json(200, { ok: true });
}

export const onRequest = () => fail(405, 'method');
