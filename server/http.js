// Pages Functions 공용 도구: 응답, 해시, 비밀번호, 세션
// (functions/ 밖에 두어 주소로 노출되지 않게 한다)

export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
export const fail = (status, error, headers) => json(status, { ok: false, error }, headers);

export const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export const isoNow = (plusMs = 0) => new Date(Date.now() + plusMs).toISOString().replace(/\.\d{3}Z$/, 'Z');

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));

export async function sha256(text, len = 64) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, len);
}

// 같은 사이트에서 온 요청인지 (다른 도메인은 ALLOWED_ORIGINS에 적은 곳만)
export function sameOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return true; // 브라우저가 아닌 요청: 쿠키·검증 단계에서 걸러진다
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return origin === new URL(request.url).origin || allowed.includes(origin);
}

export async function readJson(request, max = 8 * 1024) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) return { error: [415, 'content_type'] };
  const raw = await request.text();
  if (raw.length > max) return { error: [413, 'too_large'] };
  try { return { body: JSON.parse(raw) }; } catch { return { error: [400, 'bad_json'] }; }
}

// IP는 저장하지 않고 날마다 바뀌는 해시로만 쓴다
export async function ipHash(request, env) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  return ip ? sha256(`${env.IP_SALT || 'stay'}|${kstToday()}|${ip}`, 32) : null;
}

// ── 비밀번호: PBKDF2-SHA256 (Workers의 Web Crypto, 반복 10만 회) ──
const ITER = 100000;
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${hex(salt)}$${await pbkdf2(password, salt, ITER)}`;
}
export async function verifyPassword(password, stored) {
  const [kind, iter, salt, want] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !want) return false;
  const got = await pbkdf2(password, unhex(salt), Number(iter));
  // 길이가 같은 문자열을 끝까지 비교 (시간 차로 정보가 새지 않게)
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

// ── 세션: 무작위 토큰을 HttpOnly 쿠키로, DB에는 해시만 ──
export const COOKIE = 'stay_admin';
export const SESSION_DAYS = 7;
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sessionCookie = (token, maxAge) =>
  `${COOKIE}=${token}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
export function readCookie(request, name = COOKIE) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}
export async function currentAdmin(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT a.id, a.email, a.name, a.site_id FROM sessions s JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = ?1 AND s.expires_at > ?2`
  ).bind(await sha256(token), isoNow()).first();
}
