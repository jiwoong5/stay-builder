// /api/admin/* 공통 관문: 출처 확인 → 로그인 확인 (login 제외)
import { fail, sameOrigin, currentAdmin } from '../../../server/http.js';

const PUBLIC = new Set(['/api/admin/login']);

export async function onRequest(ctx) {
  const { request, env, data } = ctx;
  if (!env.DB) return fail(503, 'not_configured');
  // 상태를 바꾸는 요청은 같은 사이트에서 온 것만 (쿠키의 SameSite=Strict와 이중 방어)
  if (request.method !== 'GET' && !sameOrigin(request, env)) return fail(403, 'origin');
  const path = new URL(request.url).pathname.replace(/\/$/, '');
  if (!PUBLIC.has(path)) {
    const admin = await currentAdmin(request, env);
    if (!admin) return fail(401, 'login_required');
    data.admin = admin;
  }
  const res = await ctx.next();
  res.headers.set('cache-control', 'no-store');
  return res;
}
