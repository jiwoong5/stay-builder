// POST /api/event: 전환 퍼널 이벤트 (방문 · 예약 창 열림)
// 브라우저가 세션마다 한 번씩 navigator.sendBeacon으로 보낸다. 개인정보는 받지 않는다.
import { fail, kstToday, sameOrigin } from '../../server/http.js';

const TYPES = ['page_view', 'booking_open'];
const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

export async function onRequestPost({ request, env }) {
  if (!env.DB) return fail(503, 'not_configured');
  if (!sameOrigin(request, env)) return fail(403, 'origin');
  const raw = await request.text(); // sendBeacon은 text/plain으로 오므로 형식을 따지지 않는다
  if (raw.length > 2048) return fail(413, 'too_large');
  let p;
  try { p = JSON.parse(raw); } catch { return fail(400, 'bad_json'); }
  if (!p || !TYPES.includes(p.type) || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(p.siteId || '')) return fail(422, 'bad_event');

  const s = p.source && typeof p.source === 'object' ? p.source : {};
  try {
    await env.DB.prepare(
      `INSERT INTO events (day, site_id, type, utm_source, utm_medium, utm_campaign, referrer)
       SELECT ?1, id, ?3, ?4, ?5, ?6, ?7 FROM sites WHERE id = ?2`
    ).bind(kstToday(), p.siteId, p.type, clip(s.utm_source, 100), clip(s.utm_medium, 100), clip(s.utm_campaign, 100), clip(s.referrer, 120)).run();
  } catch {
    return fail(500, 'db');
  }
  return new Response(null, { status: 204 });
}

export const onRequest = () => fail(405, 'method');
