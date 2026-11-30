// 관리자 API 공용: 업체 범위, 유입 채널 분류

// 사장님 계정은 자기 업체만, 운영자 계정(site_id 없음)은 고른 업체 또는 전체
export const scopeSite = (admin, requested) => admin.site_id || (requested && /^[a-z0-9-]{1,40}$/.test(requested) ? requested : null);

// 유입 채널: UTM이 있으면 그것을, 없으면 리퍼러 호스트로 추정
export const channelSql = col => `CASE
  WHEN ${col}utm_source IS NOT NULL AND ${col}utm_source <> '' THEN lower(${col}utm_source)
  WHEN ${col}referrer LIKE '%naver%' THEN 'naver'
  WHEN ${col}referrer LIKE '%instagram%' THEN 'instagram'
  WHEN ${col}referrer LIKE '%google%' THEN 'google'
  WHEN ${col}referrer LIKE '%kakao%' THEN 'kakao'
  WHEN ${col}referrer LIKE '%facebook%' THEN 'facebook'
  WHEN ${col}referrer IS NOT NULL AND ${col}referrer <> '' THEN ${col}referrer
  ELSE 'direct' END`;

export const STATUSES = ['new', 'contacted', 'confirmed', 'cancelled'];
