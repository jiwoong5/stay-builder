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
