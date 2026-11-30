-- 데모(스테이 물결채) 예시 데이터: DB 안에서 직접 만들어 낸다 (최근 60일)
-- 방문은 채널별 기본량 × 점점 증가 × 주말 가산 × 무작위, 예약 창·문의는 채널별 비율로 걸러낸다.
-- 이름은 가상, 전화번호는 쓰이지 않는 010-0xxx 대역. 한 번만 실행할 것.

INSERT INTO events (day, site_id, type, utm_source, utm_medium, referrer)
WITH RECURSIVE d(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM d WHERE i < 59),
n(k) AS (SELECT 1 UNION ALL SELECT k + 1 FROM n WHERE k < 80),
c(src, med, ref, base) AS (VALUES ('instagram','social',NULL,9), ('naver','place',NULL,6), (NULL,NULL,'m.search.naver.com',5),
  (NULL,NULL,NULL,4), ('sms','message',NULL,1.2), (NULL,NULL,'www.google.com',1.4)),
days AS (SELECT i, date('now','+9 hours','-59 days','+'||i||' days') AS day FROM d),
v AS MATERIALIZED (SELECT day, src, med, ref,
  CAST(base * (0.75 + 0.5 * i / 59.0)
     * (CASE WHEN strftime('%w', day) IN ('0','5','6') THEN 1.45 ELSE 1 END)
     * (CASE WHEN src = 'instagram' AND i BETWEEN 38 AND 41 THEN 1.8 ELSE 1 END)
     * (CASE WHEN i = 59 THEN 0.8 ELSE 1 END)
     * (0.6 + abs(random() % 800) / 1000.0) + 0.5 AS INTEGER) AS cnt FROM days, c)
SELECT day, 'demo', 'page_view', src, med, ref FROM v JOIN n ON n.k <= v.cnt;

INSERT INTO events (day, site_id, type, utm_source, utm_medium, referrer)
WITH c(src, ref, p) AS (VALUES ('instagram',NULL,160), ('naver',NULL,220), (NULL,'m.search.naver.com',190), (NULL,NULL,140), ('sms',NULL,350), (NULL,'www.google.com',150))
SELECT e.day, 'demo', 'booking_open', e.utm_source, e.utm_medium, e.referrer
FROM events e JOIN c ON c.src IS e.utm_source AND c.ref IS e.referrer
WHERE e.site_id = 'demo' AND e.type = 'page_view' AND abs(random() % 1000) < c.p;

INSERT INTO inquiries (created_at, site_id, site_name, status, checkin, checkout, nights, room, adults, children, name, phone, note, lang, utm_source, utm_medium, referrer, landing)
WITH c(src, ref, p) AS (VALUES ('instagram',NULL,200), ('naver',NULL,260), (NULL,'m.search.naver.com',220), (NULL,NULL,180), ('sms',NULL,300), (NULL,'www.google.com',150)),
L(j) AS (SELECT '{"last":["김","이","박","최","정","강","조","윤","장","임","한","오","서","신","권"],
  "first":["민지","서준","하은","도윤","유나","지호","서아","건우","수빈","예준","지안","시우","채원","현우","다은","준서","소율","태윤","나연","은호"],
  "en":["Emily Carter","Daniel Lee","Sophie Martin"],"zh":["王丽","陈晨","李娜"],"room":["바다 방","솔숲 패밀리","다락 방",""],
  "ko_note":["","","","결혼기념일 여행이에요. 조용한 방이면 좋겠습니다.","아이 둘과 함께 가요. 유아 침구 가능할까요?","늦게 도착할 것 같아요. 밤 9시쯤 입실 가능할까요?","바비큐 이용하고 싶습니다.","부모님 모시고 가는 가족 여행입니다.","조식은 몇 시까지인가요?","온수풀 미리 데워 주실 수 있나요?","주차 두 대 가능한지 궁금합니다.","생일 케이크 냉장 보관 부탁드려도 될까요?"],
  "en_note":["Is late check-in around 10pm possible?","We are celebrating an anniversary.","Do you have airport pickup?"],
  "zh_note":["请问可以提前入住吗？","我们带一个小孩。","请问附近有便利店吗？"]}'),
x AS MATERIALIZED (SELECT e.day, e.utm_source s, e.utm_medium m, e.referrer r,
  julianday(date('now','+9 hours')) - julianday(e.day) AS age,
  abs(random()%1000) r1, abs(random()%1000) r2, abs(random()%1000) r3, abs(random()%1000) r4, abs(random()%1000) r5,
  abs(random()%1000) r6, abs(random()%1000) r7, abs(random()%1000) r8, abs(random()%1000) r9, abs(random()%1000) r10
  FROM events e JOIN c ON c.src IS e.utm_source AND c.ref IS e.referrer
  WHERE e.site_id = 'demo' AND e.type = 'booking_open' AND abs(random() % 1000) < c.p),
y AS MATERIALIZED (SELECT x.*, CASE WHEN r3 < 900 THEN 'ko' WHEN r3 < 950 THEN 'en' ELSE 'zh' END AS lang,
  json_extract(j, '$.room[' || (r6 % 4) || ']') AS room,
  1 + (CASE WHEN r9 < 500 THEN 0 WHEN r9 < 900 THEN 1 ELSE 2 END) AS nights,
  date(day, '+' || (6 + r7 % 40) || ' days') AS ci,
  min(strftime('%Y-%m-%dT%H:%M:%SZ', day || ' ' || printf('%02d:%02d', 9 + r1 % 13, r2 % 60), '-9 hours'),
      strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-' || (5 + r2 % 120) || ' minutes')) AS at
  FROM x, L)
SELECT at, 'demo', '스테이 물결채',
  CASE WHEN age <= 1 THEN (CASE WHEN r10 < 800 THEN 'new' ELSE 'contacted' END)
       WHEN age <= 6 THEN (CASE WHEN r10 < 270 THEN 'new' WHEN r10 < 630 THEN 'contacted' WHEN r10 < 900 THEN 'confirmed' ELSE 'cancelled' END)
       ELSE (CASE WHEN r10 < 110 THEN 'contacted' WHEN r10 < 780 THEN 'confirmed' ELSE 'cancelled' END) END,
  ci, date(ci, '+' || nights || ' days'), nights, room,
  CASE room WHEN '솔숲 패밀리' THEN 4 WHEN '' THEN 2 + r7 % 3 ELSE 2 END,
  CASE WHEN room = '' AND 2 + r7 % 3 < 4 THEN r8 % 3 ELSE 0 END,
  CASE lang WHEN 'ko' THEN json_extract(j, '$.last[' || (r4 % 15) || ']') || json_extract(j, '$.first[' || (r5 % 20) || ']')
            ELSE json_extract(j, '$.' || lang || '[' || (r4 % 3) || ']') END,
  '010-0' || printf('%03d', 100 + r5 % 900) || '-' || printf('%04d', 1000 + (r1 * 7 + r8) % 9000),
  CASE lang WHEN 'ko' THEN json_extract(j, '$.ko_note[' || (r8 % 12) || ']') ELSE json_extract(j, '$.' || lang || '_note[' || (r8 % 3) || ']') END,
  lang, s, m, r, CASE WHEN s IS NOT NULL THEN '/?utm_source=' || s || '&utm_medium=' || m ELSE '/' END
FROM y, L ORDER BY at;

-- 처리 기록: 연락함 이상은 "새 문의 → 연락함", 확정·취소는 한 번 더
INSERT INTO inquiry_logs (inquiry_id, admin_id, from_status, to_status, memo, created_at)
WITH M(j) AS (SELECT '["전화 드렸고 내일 다시 연락 주시기로 함","문자로 객실 사진 보내 드림","가능 날짜 안내, 입금 기다리는 중","부재중, 문자 남겨 둠"]')
SELECT q.id, (SELECT id FROM admins WHERE site_id IS NULL ORDER BY id LIMIT 1), 'new', 'contacted',
  json_extract(j, '$[' || abs(random() % 4) || ']'),
  min(strftime('%Y-%m-%dT%H:%M:%SZ', q.created_at, '+' || (1 + abs(random() % 16)) || ' hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 minutes'))
FROM inquiries q, M WHERE q.site_id = 'demo' AND q.phone LIKE '010-0___-____' AND q.status <> 'new' AND q.name <> '라이브 테스트';

INSERT INTO inquiry_logs (inquiry_id, admin_id, from_status, to_status, memo, created_at)
WITH M(ok, no) AS (SELECT '["입금 확인, 예약 확정","계좌 안내 후 입금 완료","확정 문자 발송, 입실 전날 안내 예정","바비큐 추가 요청 반영해서 확정"]',
  '["날짜가 안 맞아 취소하심","다른 일정으로 취소, 다음에 연락 주신다고 함","해당 날짜 만실이라 다른 날 안내했으나 취소"]')
SELECT q.id, (SELECT id FROM admins WHERE site_id IS NULL ORDER BY id LIMIT 1), 'contacted', q.status,
  CASE q.status WHEN 'confirmed' THEN json_extract(ok, '$[' || abs(random() % 4) || ']') ELSE json_extract(no, '$[' || abs(random() % 3) || ']') END,
  min(strftime('%Y-%m-%dT%H:%M:%SZ', q.created_at, '+' || (18 + abs(random() % 30)) || ' hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 minutes'))
FROM inquiries q, M WHERE q.site_id = 'demo' AND q.status IN ('confirmed', 'cancelled') AND q.name <> '라이브 테스트';
