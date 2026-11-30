// 사용법: npm run build            → 모든 업체
//         npm run build -- gaon eve → 지정한 업체만
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SITES, siteIds, loadSite, imagePaths, validate } from './lib.mjs';

const ids = process.argv.slice(2).length ? process.argv.slice(2) : siteIds();
const template = readFileSync(join(ROOT, 'template', 'index.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 구글 태그 ID: site.analytics.googleTag. GA4 설치 화면이 주는 GTM-XXXX(구글 태그) 또는 G-XXXX(측정 ID).
const cfgGa = site => { const id = site.analytics && site.analytics.googleTag; return /^(G|GTM)-[A-Z0-9]{6,12}$/.test(id || '') ? id : ''; };
const gaSnippet = id => id.startsWith('GTM-')
  ? `<script async src="https://www.googletagmanager.com/gtm.js?id=${id}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());</script>`
  : `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}');</script>`;

// 검색 노출(index: true) 업체: site.seo.url 기준으로 canonical · 설명 · OG · 소유 확인 메타와 robots.txt · sitemap.xml을 만든다.
const seoOf = site => {
  const seo = site.seo || {};
  const url = seo.url ? seo.url.replace(/\/?$/, '/') : '';
  const desc = seo.description || [site.hero && site.hero.title, site.hero && site.hero.sub].filter(Boolean).join(' · ');
  return { url, desc, title: seo.title || site.name, google: seo.googleVerification || '', naver: seo.naverVerification || '' };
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
  `<meta property="og:locale" content="ko_KR">`,
  s.google && `<meta name="google-site-verification" content="${esc(s.google)}">`,
  s.naver && `<meta name="naver-site-verification" content="${esc(s.naver)}">`,
].filter(Boolean).join('\n');
const today = new Date().toISOString().slice(0, 10);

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
  const ga = cfgGa(site);
  const head = [
    index ? seoHead(site, seo) : '<meta name="robots" content="noindex,nofollow">',
    ga ? gaSnippet(ga) : '',
  ].filter(Boolean).join('\n');
  const html = template
    .replace('{{HEAD}}', head)
    .replace('{{TITLE}}', esc(index ? seo.title : site.name))
    .replace('{{SITE_JSON}}', JSON.stringify(site, null, 1).replace(/</g, '\\u003c'));

  const out = join(ROOT, 'dist', id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'img'), { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
  const imgs = imagePaths(site);
  for (const img of imgs) copyFileSync(join(SITES, id, img), join(out, img));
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
