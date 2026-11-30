// POST /api/admin/logout → 세션 삭제, 쿠키 만료
import { json, fail, readCookie, sha256, sessionCookie } from '../../../server/http.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await sha256(token)).run();
  return json(200, { ok: true }, { 'set-cookie': sessionCookie('', 0) });
}

export const onRequest = () => fail(405, 'method');
