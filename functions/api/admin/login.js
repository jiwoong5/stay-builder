// POST /api/admin/login  {email, password} → 세션 쿠키
import { json, fail, readJson, ipHash, isoNow, sha256, newToken, sessionCookie, verifyPassword, SESSION_DAYS } from '../../../server/http.js';

const MAX_FAILS = 10, WINDOW_MIN = 15;

export async function onRequestPost({ request, env }) {
  const { body, error } = await readJson(request, 2048);
  if (error) return fail(...error);
  const email = String(body.email || '').trim().slice(0, 120);
  const password = String(body.password || '').slice(0, 200);
  if (!email || !password) return fail(422, 'missing');

  // 무차별 대입 방지: 같은 IP에서 15분에 10번 실패하면 잠시 막는다
  const ip = await ipHash(request, env);
  if (ip) {
    const r = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM login_failures WHERE ip_hash = ?1 AND created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)`
    ).bind(ip, `-${WINDOW_MIN} minutes`).first();
    if (r && r.n >= MAX_FAILS) return fail(429, 'too_many_attempts');
  }

  const admin = await env.DB.prepare('SELECT id, name, password_hash FROM admins WHERE email = ?1').bind(email).first();
  // 계정이 없어도 같은 시간이 걸리도록 가짜 해시로 한 번 검증한다
  const ok = await verifyPassword(password, admin ? admin.password_hash : 'pbkdf2$100000$00000000000000000000000000000000$00');
  if (!admin || !ok) {
    if (ip) await env.DB.prepare('INSERT INTO login_failures (ip_hash) VALUES (?1)').bind(ip).run();
    return fail(401, 'invalid_credentials');
  }

  const token = newToken();
  const maxAge = SESSION_DAYS * 86400;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (token_hash, admin_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha256(token), admin.id, isoNow(maxAge * 1000)),
    env.DB.prepare('UPDATE admins SET last_login_at = ?1 WHERE id = ?2').bind(isoNow(), admin.id),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(isoNow()),
    env.DB.prepare(`DELETE FROM login_failures WHERE created_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')`),
  ]);
  return json(200, { ok: true, name: admin.name }, { 'set-cookie': sessionCookie(token, maxAge) });
}

export const onRequest = () => fail(405, 'method');
