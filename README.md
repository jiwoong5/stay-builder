# stay-builder

펜션·캠핑장 같은 작은 숙소의 홈페이지를 **업체별 설정 파일 하나**로 찍어내는 정적 사이트 빌더입니다.

- 데모: 가상의 숙소 「스테이 물결채」 (사진은 AI 생성)
- 한국어 · 영어 · 중국어, 모바일 반응형
- 날짜·인원·객실을 고르는 2단계 예약 문의 창

## 구조

```
template/index.html        모든 업체가 함께 쓰는 템플릿 (HTML·CSS·JS 한 파일)
sites/_defaults.json       모든 업체 공통 값 (예약 문의 접수 주소 등)
sites/_starter/            새 업체용 뼈대 (TODO 표시)
sites/<업체>/site.json     업체별 설정: 이름, 강조색, 사진, 문구, 객실, 요금, FAQ, 위치, 번역
sites/<업체>/img/          업체 사진
scripts/build.mjs          설정 파일을 템플릿에 넣어 dist/<업체>/ 로 출력
scripts/new-site.mjs       새 업체 폴더 생성
```

## 사용법

```bash
npm run new-site -- sunrise "선라이즈 펜션" "#7a5a3c"   # 뼈대 생성
# sites/sunrise/site.json 의 TODO 를 채우고 img/ 에 사진을 넣은 뒤
npm run build -- sunrise                                # dist/sunrise/ 생성
npm run build                                           # 전체 업체 빌드
```

빌드할 때 필수 항목 누락, 없는 사진, 채우지 않은 TODO, 색상 형식을 검사해서 하나라도 있으면 그 업체는 출력하지 않습니다.

```
✗ sunrise
  - 이미지 없음: img/hero.jpg
  - 아직 채우지 않은 칸 24개 (TODO)
```

## 설정 파일

`site.json`의 `site`가 페이지 내용 전체입니다. 영어·중국어는 `site.i18n.en`, `site.i18n.zh`에 **바뀌는 값만** 적으면 한국어 값 위에 덮어씁니다.
`index: true`인 업체만 검색엔진에 노출되고, 나머지는 `noindex`로 빌드됩니다.

## 로드맵

- [x] 업체별 설정 파일 + 빌드 검증 + new-site 명령
- [x] 데모 사이트
- [ ] 문의 API → DB 저장 → 이메일 알림, 입력 검증·스팸 방지
- [ ] 관리자 대시보드 (문의 상태 관리, 일별·채널별 차트)
- [x] GA4 설치 (구글 태그), 예약 문의 접수 시 `generate_lead` 전환 이벤트
- [ ] UTM 유입 경로 저장
- [ ] 메타·OG 태그, sitemap, JSON-LD(LodgingBusiness)

## 분석 (GA4)

`site.json`에 `"analytics": { "googleTag": "G-XXXX" }` (웹 스트림의 측정 ID)를 넣으면 빌드할 때 gtag.js가 들어갑니다. GTM- 컨테이너 ID도 받지만, 그 경우 맞춤 이벤트는 GTM 안에서 GA4 이벤트 태그를 따로 만들어야 전송됩니다. ID가 없는 업체에는 들어가지 않습니다.

| 이벤트 | 시점 | 함께 보내는 값 |
|---|---|---|
| `booking_open` | 예약 창을 열 때 | 업체, 언어 |
| `generate_lead` | 예약 문의 접수 성공 | 업체, 박 수, 성인·어린이 수, 객실, 언어 |

## 검색 노출 (SEO)

`"index": true`인 업체는 `site.seo`를 읽어 빌드합니다.

```json
"seo": { "url": "https://example.com/", "title": "...", "description": "...",
         "googleVerification": "", "naverVerification": "" }
```

- `<head>`: 설명, canonical, Open Graph(제목·설명·대표 이미지), 구글·네이버 소유 확인 메타
- `robots.txt`, `sitemap.xml` 자동 생성
- `index: false`(시안 단계)면 `noindex`만 넣고 위 항목은 만들지 않습니다.
- 데모는 구글 서치 콘솔(GA 연동으로 소유 확인)과 네이버 서치어드바이저(메타 태그)에 등록하고 사이트맵을 제출했습니다.

## 예약 문의 API (Pages Functions + D1)

`booking.api`(예: `"/api/inquiry"`)가 있는 업체는 예약 창이 구글 시트 대신 자체 API로 보냅니다. 없으면 기존 Apps Script(`booking.endpoint`)를 씁니다.

```
브라우저 ── POST /api/inquiry (JSON) ──▶ functions/api/inquiry.js ──▶ D1 (inquiries)
                                              └─ (선택) 텔레그램 알림 · 구글 시트 사본
```

- **스키마**: `migrations/` (0001 문의, 0002 업체·관리자·이벤트). 상태(`new` → `contacted` → `confirmed` / `cancelled`), 예약 내용, 연락처, 첫 유입 경로(UTM·리퍼러·랜딩 주소)
- **검증**: 날짜(오늘~400일, 1~30박), 인원, 전화번호 형식, 길이 제한, JSON만 받음, 같은 출처만 허용
- **도배·봇 방지**: 숨은 입력칸(허니팟), 창을 연 뒤 2.5초 안에 제출하면 무시, 같은 IP 10분에 5건. IP는 저장하지 않고 `날짜 + 비밀 값`과 섞은 해시만 남김
- **첫 유입**: 처음 들어올 때의 `utm_*`, 리퍼러, 랜딩 주소를 브라우저에 30일 보관했다가 문의와 함께 전송
- **응답**: `201 {ok, id}` / `422 {error: dates|phone|…}` / `429 rate_limited` / `403 origin`

Cloudflare 설정 (Pages 프로젝트 → 설정)

| 이름 | 종류 | 용도 |
| --- | --- | --- |
| `DB` | D1 바인딩 | 필수. `stay-inquiries` |
| `IP_SALT` | 비밀 | IP 해시용 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | 비밀 | 접수 알림 (선택) |
| `SHEET_ENDPOINT` | 텍스트 | 구글 시트 사본 (선택) |

로컬 테스트: `wrangler d1 migrations apply <db> --local` 후 `wrangler pages dev dist/demo`.

## 관리자 대시보드 (`/admin`)와 전환 추적

`booking.api`가 있는 업체는 빌드할 때 `admin/index.html`이 `/admin`에 함께 배포됩니다. API와 출처가 같아 쿠키·CORS 설정이 필요 없습니다.

- **개요**: 방문 · 예약 창 열림 · 문의 · 확정 숫자 카드, 전환 퍼널, 채널별 성과(방문·문의·전환율·확정), 일별 방문/문의 그래프 (7·30·90일)
- **문의**: 상태별 필터, 이름·전화번호 검색, 상세(전화·문자 바로 걸기), 상태 변경, 메모, 처리 기록 타임라인
- **권한**: `admins.site_id`가 비어 있으면 전체 운영자, 값이 있으면 그 업체 사장님 (다른 업체 문의는 목록·상세·통계 모두에서 보이지 않음)
- **보안**: PBKDF2(10만 회) 비밀번호 해시, 무작위 세션 토큰은 `HttpOnly; Secure; SameSite=Strict` 쿠키로만 두고 DB에는 해시만 저장, 상태 변경 요청은 같은 출처만, 로그인 실패 15분 10회 제한, `/admin`에 CSP·프레임 금지 헤더, 검색 제외

전환 퍼널은 GA4와 별도로 자체 DB에도 쌓습니다. 사이트가 세션마다 한 번씩 `page_view`, `booking_open`을 `/api/event`로 보내고(sendBeacon), 문의 제출은 `inquiries`에 기록되므로 채널별 "방문 → 문의" 전환율을 SQL 한 번으로 계산합니다. 이벤트에는 개인정보가 없습니다.

```mermaid
erDiagram
  sites ||--o{ inquiries : "문의"
  sites ||--o{ events : "방문·예약 창"
  sites ||--o{ admins : "사장님 계정"
  inquiries ||--o{ inquiry_logs : "상태 변경·메모"
  admins ||--o{ inquiry_logs : "작성"
  admins ||--o{ sessions : "로그인"
```

관리자 계정 추가: `npm run admin-sql -- <email> "<이름>" [siteId]`가 출력한 SQL을 D1 콘솔에서 실행 (비밀번호는 로컬에서 해시로 바꿔 SQL에는 해시만 들어감).
데모 예시 데이터: `scripts/demo-seed.sql` (최근 60일 방문·예약 창·문의·처리 기록을 DB 안에서 무작위로 생성, 가상 이름·쓰이지 않는 010-0xxx 번호).
스키마 변경 이력: `migrations/0001_inquiries.sql` → `0002_admin.sql` (업체 테이블 추가, 문의에 외래키를 걸기 위해 테이블 재구성).

## 검색·속도 최적화 (빌드 단계)

| 항목 | 하는 일 |
| --- | --- |
| 프리렌더 | jsdom에서 템플릿 스크립트를 실행해 `#app` 본문을 HTML에 미리 넣음. 자바스크립트를 실행하지 않는 검색 로봇(네이버 등)도 본문을 읽고, 첫 화면이 JS를 기다리지 않음 |
| DOM 패치 | 브라우저에서 다시 그릴 때 `#app`을 통째로 바꾸지 않고 달라진 글자·속성만 고침(작은 morph 함수). 프리렌더한 첫 화면 사진이 그대로 남아 LCP가 다시 시작되지 않고, 언어 전환 때 깜빡임도 없음 |
| 구조화 데이터 | `LodgingBusiness`(객실 `HotelRoom`, 1박 요금 `Offer`, 시설, 입실·퇴실 시각, 가격대, 지원 언어)와 `FAQPage`를 JSON-LD로. 설정에 있는 사실만 옮기고, 주소·좌표·전화번호는 `seo.ld`에 실제 값이 있을 때만 넣음 |
| 이미지 | 원본 JPG는 그대로 두고 sharp로 WebP 800·1600px를 만들어 `srcset`·`sizes`로 화면 크기에 맞게 받음. 첫 화면 사진은 `preload` + `fetchpriority="high"` |
| 폰트 | 구글 폰트 CSS를 렌더링을 막지 않게 비동기로 받고, 중국어 폰트는 중국어를 고를 때만 받음 |
| 공유 미리보기 | Open Graph 이미지 크기·대체 텍스트, 트위터 카드, 다국어 `og:locale:alternate` |

측정 결과 (PageSpeed Insights, 모바일, 실제 배포 주소 기준)

| | 성능 | 접근성 | 권장사항 | SEO | FCP | LCP | Speed Index |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 개선 전 | 71 | 92 | 100 | 100 | 2.8초 | 6.7초 | 3.3초 |
| 개선 후 | **92** | **100** | 100 | 100 | **1.0초** | **3.3초** | **1.0초** |

- 원인과 조치: 구글 폰트 CSS의 렌더링 차단(1.8초) → 비동기 / 대표 사진이 JS 실행 뒤에야 발견됨 → 프리렌더 + preload / 사진 1.5MB → WebP srcset(모바일 첫 화면 기준 JPG 4.5MB → WebP 0.7MB) / GA 스크립트가 첫 화면과 대역폭 경쟁 → load 이후 지연 로드 / 이름 없는 메뉴 버튼·제목 순서 → 접근성 수정
- 구글 리치 결과 테스트: 지역 업체(LodgingBusiness) 유효. 데모는 가상 숙소라 주소·전화번호를 일부러 넣지 않음(선택 항목 경고 2개)
