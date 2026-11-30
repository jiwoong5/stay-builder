-- 2단계: 관리자 대시보드 · 3단계: 전환 추적
-- 업체(sites)를 중심으로 문의·관리자·이벤트를 외래키로 묶는다.

PRAGMA defer_foreign_keys = true;

-- 업체
CREATE TABLE IF NOT EXISTS sites (
  id                TEXT PRIMARY KEY,                -- sites/<id> 폴더 이름
  name              TEXT NOT NULL,
  owner_name        TEXT,
  owner_phone       TEXT,
  telegram_chat_id  TEXT,                            -- 업체별 문의 알림 받을 곳 (없으면 기본값)
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT OR IGNORE INTO sites (id, name) VALUES ('demo', '스테이 물결채');

-- 문의: site_id에 외래키를 걸기 위해 테이블을 다시 만든다 (SQLite는 ALTER로 외래키를 추가할 수 없음)
CREATE TABLE inquiries_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at    TEXT,
  site_id       TEXT    NOT NULL REFERENCES sites(id),
  site_name     TEXT    NOT NULL,
  status        TEXT    NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'contacted', 'confirmed', 'cancelled')),
  checkin       TEXT    NOT NULL,
  checkout      TEXT    NOT NULL,
  nights        INTEGER NOT NULL CHECK (nights BETWEEN 1 AND 30),
  room          TEXT    NOT NULL DEFAULT '',
  adults        INTEGER NOT NULL CHECK (adults BETWEEN 1 AND 20),
  children      INTEGER NOT NULL DEFAULT 0 CHECK (children BETWEEN 0 AND 10),
  name          TEXT    NOT NULL,
  phone         TEXT    NOT NULL,
  note          TEXT    NOT NULL DEFAULT '',
  lang          TEXT    NOT NULL DEFAULT 'ko',
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  utm_content   TEXT,
  utm_term      TEXT,
  landing       TEXT,
  referrer      TEXT,
  ip_hash       TEXT
);
INSERT INTO inquiries_new SELECT * FROM inquiries;
DROP TABLE inquiries;
ALTER TABLE inquiries_new RENAME TO inquiries;
CREATE INDEX IF NOT EXISTS idx_inq_site_created ON inquiries (site_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inq_status       ON inquiries (site_id, status);
CREATE INDEX IF NOT EXISTS idx_inq_ip_created   ON inquiries (ip_hash, created_at);

-- 관리자 (site_id가 NULL이면 모든 업체를 보는 운영자, 값이 있으면 그 업체 사장님)
CREATE TABLE IF NOT EXISTS admins (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name           TEXT NOT NULL,
  password_hash  TEXT NOT NULL,                      -- pbkdf2$<반복>$<salt>$<hash>
  site_id        TEXT REFERENCES sites(id),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_login_at  TEXT
);

-- 로그인 세션 (토큰 원문은 쿠키에만, DB에는 해시만)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  admin_id    INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_admin ON sessions (admin_id);

-- 로그인 실패 기록 (무차별 대입 방지)
CREATE TABLE IF NOT EXISTS login_failures (
  ip_hash     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_login_fail ON login_failures (ip_hash, created_at);

-- 문의 처리 기록: 상태 변경과 메모
CREATE TABLE IF NOT EXISTS inquiry_logs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id   INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  admin_id     INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  from_status  TEXT,
  to_status    TEXT,
  memo         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_logs_inquiry ON inquiry_logs (inquiry_id, created_at);

-- 전환 이벤트: 방문 → 예약 창 열림 (문의 제출은 inquiries). 개인정보 없이 집계용으로만.
CREATE TABLE IF NOT EXISTS events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  day           TEXT NOT NULL,                       -- 한국 시간 기준 YYYY-MM-DD
  site_id       TEXT NOT NULL REFERENCES sites(id),
  type          TEXT NOT NULL CHECK (type IN ('page_view', 'booking_open')),
  utm_source    TEXT,
  utm_medium    TEXT,
  utm_campaign  TEXT,
  referrer      TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_site_day ON events (site_id, day, type);
