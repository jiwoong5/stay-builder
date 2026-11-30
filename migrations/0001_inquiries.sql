-- 예약 문의. 업체 사이트의 예약 창에서 POST /api/inquiry 로 들어온다.
CREATE TABLE IF NOT EXISTS inquiries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at    TEXT,
  site_id       TEXT    NOT NULL,              -- sites/<id> 폴더 이름
  site_name     TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'contacted', 'confirmed', 'cancelled')),
  -- 예약 내용
  checkin       TEXT    NOT NULL,              -- YYYY-MM-DD
  checkout      TEXT    NOT NULL,
  nights        INTEGER NOT NULL CHECK (nights BETWEEN 1 AND 30),
  room          TEXT    NOT NULL DEFAULT '',
  adults        INTEGER NOT NULL CHECK (adults BETWEEN 1 AND 20),
  children      INTEGER NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 10),
  -- 연락처 (개인정보: 문의 응대에만 사용)
  name          TEXT    NOT NULL,
  phone         TEXT    NOT NULL,
  note          TEXT    NOT NULL DEFAULT '',
  lang          TEXT    NOT NULL DEFAULT 'ko',
  -- 유입 경로 (첫 방문 기준)
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  utm_content   TEXT,
  utm_term      TEXT,
  landing       TEXT,                          -- 처음 들어온 주소 (경로 + 쿼리)
  referrer      TEXT,                          -- 처음 들어올 때의 리퍼러 호스트
  -- 도배 방지: IP를 그대로 두지 않고 날마다 바뀌는 해시로만 저장
  ip_hash       TEXT
);

CREATE INDEX IF NOT EXISTS idx_inq_site_created ON inquiries (site_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inq_status       ON inquiries (status);
CREATE INDEX IF NOT EXISTS idx_inq_ip_created   ON inquiries (ip_hash, created_at);
