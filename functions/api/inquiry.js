// POST /api/inquiry: 예약 문의 접수 (Cloudflare Pages Functions + D1)
//
// 바인딩·환경 변수 (Cloudflare 대시보드 → Pages 프로젝트 → 설정)
//   DB                  D1 데이터베이스 (필수)
//   IP_SALT             IP 해시용 비밀 값 (권장)
//   ALLOWED_ORIGINS     다른 도메인에서 받을 때만: "https://a.com,https://b.com"
//   TELEGRAM_BOT_TOKEN  + TELEGRAM_CHAT_ID → 접수 즉시 텔레그램 알림 (선택)
//   SHEET_ENDPOINT      구글 Apps Script 주소 → 시트에도 사본 기록 (선택)

const LIMIT = { perIp: 5, windowMin: 10, minFillMs: 2500, maxBody: 8 * 1024 };
const LANGS = ['ko', 'en', 'zh'];

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (status, error) => json(status, { ok: false, error });

// 문자열 정리: 제어 문자·줄바꿈 정리, 길이 제한
const str = (v, max, { multiline = false } = {}) => {
  let s = typeof v === 'string' ? v : v == null ? '' : String(v);
  s = s.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]+/g, ' ');
  return s.trim().slice(0, max);
};
const int = v => (Number.isInteger(Number(v)) && String(v).trim() !== '' ? Number(v) : NaN);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// 입력 검증 → { data } 또는 { error }
export function validate(p, today = kstToday()) {
  if (!p || typeof p !== 'object') return { error: 'bad_json' };
  const d = {
    site_id: str(p.siteId, 40),
    site_name: str(p.site, 60),
    checkin: str(p.checkin, 10),
    checkout: str(p.checkout, 10),
    room: str(p.room, 60),
    adults: int(p.adults),
    children: p.children === undefined || p.children === '' ? 0 : int(p.children),
    name: str(p.name, 40),
    phone: str(p.phone, 30),
    note: str(p.note, 500, { multiline: true }),
    lang: LANGS.includes(p.lang) ? p.lang : 'ko',
  };
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.site_id) || !d.site_name) return { error: 'site' };
  if (!isDate(d.checkin) || !isDate(d.checkout)) return { error: 'dates' };
  d.nights = dayDiff(d.checkin, d.checkout);
  if (d.nights < 1 || d.nights > 30) return { error: 'dates' };
  const ahead = dayDiff(today, d.checkin);
  if (ahead < 0 || ahead > 400) return { error: 'dates' };
  if (!(d.adults >= 1 && d.adults <= 20) || !(d.children >= 0 && d.children <= 10)) return { error: 'guests' };
  if (!d.name) return { error: 'name' };
  const digits = d.phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15 || /[^\d\s+()-]/.test(d.phone)) return { error: 'phone' };

  // 유입 경로 (없으면 null)
  const src = p.source && typeof p.source === 'object' ? p.source : {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'])
    d[k] = str(src[k], 100) || null;
  d.landing = str(src.landing, 300) || null;
  d.referrer = str(src.referrer, 120) || null;
  return { data: d };
}

async function notifyTelegram(env, d, id) {
  const text = [
    `🛎 새 예약 문의 #${id} · ${d.site_name}`,
    `${d.checkin} → ${d.checkout} (${d.nights}박)`,
    `${d.room || '객실 무관'} · 성인 ${d.adults}${d.children ? ` · 어린이 ${d.children}` : ''}`,
    `${d.name} · ${d.phone}`,
    d.note && `요청: ${d.note}`,
    d.utm_source && `유입: ${d.utm_source}${d.utm_medium ? ' / ' + d.utm_medium : ''}`,
  ].filter(Boolean).join('\n');
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
}

async function mirrorSheet(env, d) {
  const body = new URLSearchParams({
    mode: 'json', site: d.site_name, checkin: d.checkin, checkout: d.checkout, nights: String(d.nights),
    room: d.room, adults: String(d.adults), children: String(d.children), name: d.name, phone: d.phone,
    note: d.note, lang: d.lang,
  });
  await fetch(env.SHEET_ENDPOINT, { method: 'POST', body });
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DB) return fail(503, 'not_configured');

  // 같은 사이트에서 온 요청만 받는다 (다른 도메인은 ALLOWED_ORIGINS에 적은 곳만)
  const origin = request.headers.get('origin');
  const self = new URL(request.url).origin;
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (origin && origin !== self && !allowed.includes(origin)) return fail(403, 'origin');

  if (!(request.headers.get('content-type') || '').includes('application/json')) return fail(415, 'content_type');
  const raw = await request.text();
  if (raw.length > LIMIT.maxBody) return fail(413, 'too_large');
  let p;
  try { p = JSON.parse(raw); } catch { return fail(400, 'bad_json'); }

  // 봇 걸러내기: 숨은 입력칸이 채워졌거나, 창을 연 지 너무 빨리 제출하면 접수한 척만 한다
  if (p && (p.website || (Number(p.elapsed) >= 0 && Number(p.elapsed) < LIMIT.minFillMs)))
    return json(200, { ok: true, id: 0 });

  const { data: d, error } = validate(p);
  if (error) return fail(422, error);

  // 같은 IP에서 10분에 5건까지 (IP는 날짜와 섞어 해시로만 보관)
  const ip = request.headers.get('cf-connecting-ip') || '';
  d.ip_hash = ip ? await sha256(`${env.IP_SALT || 'stay'}|${kstToday()}|${ip}`) : null;
  if (d.ip_hash) {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM inquiries WHERE ip_hash = ?1 AND created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?2)`
    ).bind(d.ip_hash, `-${LIMIT.windowMin} minutes`).first();
    if (row && row.n >= LIMIT.perIp) return fail(429, 'rate_limited');
  }

  const cols = ['site_id', 'site_name', 'checkin', 'checkout', 'nights', 'room', 'adults', 'children', 'name', 'phone',
    'note', 'lang', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'landing', 'referrer', 'ip_hash'];
  const res = await env.DB.prepare(
    `INSERT INTO inquiries (${cols.join(', ')}) VALUES (${cols.map((_, i) => '?' + (i + 1)).join(', ')})`
  ).bind(...cols.map(c => d[c] ?? null)).run();
  const id = res.meta && res.meta.last_row_id;

  // 알림·시트 사본은 응답을 늦추지 않도록 뒤에서 처리 (실패해도 접수는 유지)
  const after = [];
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) after.push(notifyTelegram(env, d, id));
  if (env.SHEET_ENDPOINT) after.push(mirrorSheet(env, d));
  if (after.length) waitUntil(Promise.allSettled(after));

  return json(201, { ok: true, id });
}

export const onRequest = () => fail(405, 'method');
