// 사용법: npm run build            → 모든 업체
//         npm run build -- gaon eve → 지정한 업체만
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SITES, siteIds, loadSite, imagePaths, validate } from './lib.mjs';
import sharp from 'sharp';
import { JSDOM } from 'jsdom';

const ids = process.argv.slice(2).length ? process.argv.slice(2) : siteIds();
const template = readFileSync(join(ROOT, 'template', 'index.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 구글 태그 ID: site.analytics.googleTag. GA4 설치 화면이 주는 GTM-XXXX(구글 태그) 또는 G-XXXX(측정 ID).
const cfgGa = site => { const id = site.analytics && site.analytics.googleTag; return /^(G|GTM)-[A-Z0-9]{6,12}$/.test(id || '') ? id : ''; };
// gtag.js는 페이지가 다 뜬 뒤에 받는다: 첫 화면(LCP)과 대역폭을 다투지 않게.
// gtag()와 dataLayer는 바로 만들어 두므로, 그 전에 생긴 이벤트(예약 창 열림 등)도 큐에 쌓였다가 전송된다.
const gaSnippet = id => `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${id.startsWith('GTM-') ? '' : `gtag('config','${id}');`}
addEventListener('load',function(){setTimeout(function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/${id.startsWith('GTM-') ? 'gtm.js' : 'gtag/js'}?id=${id}';document.head.appendChild(s)},1200)});</script>`;

// 검색 노출(index: true) 업체: site.seo.url 기준으로 canonical · 설명 · OG · 소유 확인 메타와 robots.txt · sitemap.xml을 만든다.
const seoOf = site => {
  const seo = site.seo || {};
  const url = seo.url ? seo.url.replace(/\/?$/, '/') : '';
  const desc = seo.description || [site.hero && site.hero.title, site.hero && site.hero.sub].filter(Boolean).join(' · ');
  return { url, desc, title: seo.title || site.name, google: seo.googleVerification || '', naver: seo.naverVerification || '', ld: seo.ld };
};
const seoHead = (site, s) => [
  `<meta name="description" content="${esc(s.desc)}">`,
  s.url && `<link rel="canonical" href="${esc(s.url)}">`,
  `<meta property="og:type" content="website">`,
  `<meta property="og:site_name" content="${esc(site.name)}">`,
  `<meta property="og:title" content="${esc(s.title)}">`,
  `<meta property="og:description" content="${esc(s.desc)}">`,
  s.url && `<meta property="og:url" content="${esc(s.url)}">`,
  s.url && site.hero && site.hero.img && `<meta property="og:image" content="${esc(s.url + site.hero.img)}">`,
  s.heroMeta && `<meta property="og:image:width" content="${s.heroMeta.width}">`,
  s.heroMeta && `<meta property="og:image:height" content="${s.heroMeta.height}">`,
  site.hero && site.hero.title && `<meta property="og:image:alt" content="${esc(site.name + ' · ' + site.hero.title)}">`,
  `<meta property="og:locale" content="ko_KR">`,
  ...(site.languages || []).filter(l => l !== 'ko').map(l => ({ en: 'en_US', zh: 'zh_CN' }[l])).filter(Boolean).map(l => `<meta property="og:locale:alternate" content="${l}">`),
  `<meta name="twitter:card" content="summary_large_image">`,
  `<meta name="twitter:title" content="${esc(s.title)}">`,
  `<meta name="twitter:description" content="${esc(s.desc)}">`,
  s.url && site.hero && site.hero.img && `<meta name="twitter:image" content="${esc(s.url + site.hero.img)}">`,
  s.google && `<meta name="google-site-verification" content="${esc(s.google)}">`,
  s.naver && `<meta name="naver-site-verification" content="${esc(s.naver)}">`,
].filter(Boolean).join('\n');
const today = new Date().toISOString().slice(0, 10);

// ── 이미지: 원본(JPG)은 그대로 두고 WebP를 너비별로 만든다 → 템플릿이 srcset으로 고른다 ──
const WIDTHS = [800, 1600];
async function makeVariants(id, img, out) {
  const src = join(SITES, id, img);
  const meta = await sharp(src).metadata();
  const base = img.replace(/\.(jpe?g|png)$/i, '');
  if (base === img) return { meta };
  const set = [];
  for (const w of WIDTHS.filter((w, i) => w <= meta.width || i === 0)) {
    const width = Math.min(w, meta.width), file = `${base}-${width}.webp`;
    await sharp(src).resize({ width, withoutEnlargement: true }).webp({ quality: 58, effort: 6, smartSubsample: true }).toFile(join(out, file));
    set.push(`${file} ${width}w`);
  }
  return { meta, srcset: [...new Set(set)].join(', ') };
}

// ── 구조화 데이터 (schema.org JSON-LD): 설정에 있는 사실만 옮긴다 ──
const won = s => { const m = String(s || '').replace(/,/g, '').match(/(\d{4,})/); return m ? Number(m[1]) : null; };
function jsonLd(site, seo, url) {
  const ld = seo.ld || {};
  const abs = p => (p && url ? url + p.replace(/^\//, '') : undefined);
  const prices = (site.rooms || []).map(r => won(r.price)).filter(Boolean);
  const tel = ld.telephone || (site.booking && site.booking.telText && !/0000-0000/.test(site.booking.telText) ? site.booking.telText : undefined);
  const lodging = {
    '@context': 'https://schema.org',
    '@type': ld.type || 'LodgingBusiness',
    name: site.name,
    description: seo.desc,
    url,
    image: [site.hero && site.hero.img, site.story && site.story.img, ...((site.rooms || []).map(r => r.img))].filter(Boolean).slice(0, 6).map(abs),
    telephone: tel,
    address: ld.address ? { '@type': 'PostalAddress', addressCountry: 'KR', ...ld.address } : undefined,
    geo: ld.geo ? { '@type': 'GeoCoordinates', ...ld.geo } : undefined,
    checkinTime: ld.checkinTime,
    checkoutTime: ld.checkoutTime,
    priceRange: prices.length ? `₩${Math.min(...prices).toLocaleString('en-US')}~₩${Math.max(...prices).toLocaleString('en-US')}` : undefined,
    currenciesAccepted: 'KRW',
    availableLanguage: (site.languages || ['ko']).map(l => ({ ko: 'Korean', en: 'English', zh: 'Chinese' }[l] || l)),
    amenityFeature: (site.facilities || []).map(name => ({ '@type': 'LocationFeatureSpecification', name, value: true })),
    numberOfRooms: (site.rooms || []).length || undefined,
    containsPlace: (site.rooms || []).map(r => {
      const max = (String(r.meta || '').match(/최대\s*(\d+)/) || [])[1];
      return { '@type': 'HotelRoom', name: r.name, description: r.text, image: abs(r.img),
        occupancy: max ? { '@type': 'QuantitativeValue', maxValue: Number(max) } : undefined };
    }),
    makesOffer: (site.rooms || []).filter(r => won(r.price)).map(r => ({
      '@type': 'Offer', name: r.name, priceCurrency: 'KRW', price: won(r.price),
      priceSpecification: { '@type': 'UnitPriceSpecification', price: won(r.price), priceCurrency: 'KRW', unitText: 'NIGHT' },
      itemOffered: { '@type': 'HotelRoom', name: r.name },
    })),
  };
  const out = [lodging];
  if ((site.faq || []).length) out.push({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: site.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  // undefined 값은 JSON.stringify가 빼 준다
  return out.map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
}

// ── 프리렌더: jsdom에서 템플릿 스크립트를 실행해 #app 본문을 HTML에 미리 넣는다 ──
// (네이버처럼 자바스크립트를 잘 실행하지 않는 검색 로봇도 본문을 읽고, 첫 화면이 빨리 뜬다)
function prerender(html, url) {
  const dom = new JSDOM(html, {
    url: url || 'https://example.com/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.__PRERENDER = true;
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
      w.scrollTo = () => {};
    },
  });
  const app = dom.window.document.getElementById('app').innerHTML;
  dom.window.close();
  if (!app.trim()) throw new Error('프리렌더 결과가 비어 있습니다');
  return html.replace('<div id="app"></div>', `<div id="app">${app}</div>`);
}

let failed = 0;
for (const id of ids) {
  const t0 = Date.now();
  const { site, index } = loadSite(id);
  const errors = validate(id, site);
  const seo = seoOf(site);
  if (index && !seo.url) errors.push('검색 노출(index: true)인데 seo.url이 없습니다');
  if (errors.length) {
    failed++;
    console.error(`✗ ${id}\n  - ${errors.join('\n  - ')}`);
    continue;
  }
  if (site.booking && site.booking.api) site.booking.siteId = id; // 문의 API가 업체를 구분하는 값

  const out = join(ROOT, 'dist', id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'img'), { recursive: true });
  const imgs = imagePaths(site);
  site.imgSet = {};
  let heroMeta = null;
  for (const img of imgs) {
    copyFileSync(join(SITES, id, img), join(out, img));
    const v = await makeVariants(id, img, out);
    if (v.srcset) site.imgSet[img] = v.srcset;
    if (site.hero && img === site.hero.img) heroMeta = v.meta;
  }
  seo.heroMeta = heroMeta;

  const ga = cfgGa(site);
  const heroSet = site.hero && site.imgSet[site.hero.img];
  const head = [
    index ? seoHead(site, seo) : '<meta name="robots" content="noindex,nofollow">',
    // 가장 큰 첫 화면 이미지(LCP)를 HTML을 읽자마자 받기 시작
    site.hero && `<link rel="preload" as="image" href="${esc(site.hero.img)}"${heroSet ? ` imagesrcset="${esc(heroSet)}" imagesizes="100vw"` : ''} fetchpriority="high">`,
    index ? jsonLd(site, seo, seo.url) : '',
    ga ? gaSnippet(ga) : '',
  ].filter(Boolean).join('\n');
  let html = template
    .replace('{{HEAD}}', head)
    .replace('{{TITLE}}', esc(index ? seo.title : site.name))
    .replace('{{SITE_JSON}}', JSON.stringify(site, null, 1).replace(/</g, '\\u003c'));
  html = prerender(html, seo.url);
  writeFileSync(join(out, 'index.html'), html);
  const api = !!(site.booking && site.booking.api);
  if (api) {
    // 관리자 대시보드: 같은 도메인의 /admin (API와 같은 출처라 쿠키·CORS 문제가 없다)
    mkdirSync(join(out, 'admin'), { recursive: true });
    copyFileSync(join(ROOT, 'admin', 'index.html'), join(out, 'admin', 'index.html'));
    writeFileSync(join(out, '_headers'), [
      '/admin/*',
      '  X-Frame-Options: DENY',
      '  X-Content-Type-Options: nosniff',
      '  Referrer-Policy: same-origin',
      '  X-Robots-Tag: noindex, nofollow',
      "  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      '',
    ].join('\n'));
  }
  if (index) {
    writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n${api ? 'Disallow: /admin/\nDisallow: /api/\n' : ''}\nSitemap: ${seo.url}sitemap.xml\n`);
    writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(seo.url)}</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`);
  }
  console.log(`✓ ${id.padEnd(10)} 이미지 ${String(imgs.length).padStart(2)}장 · ${index ? '검색 노출' : 'noindex'}${cfgGa(site) ? ' · GA4' : ''}${api ? ' · 문의 API·대시보드' : ''} · ${Date.now() - t0}ms`);
}
if (failed) { console.error(`\n${failed}개 업체 빌드 실패`); process.exit(1); }
