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

let failed = 0;
for (const id of ids) {
  const t0 = Date.now();
  const { site, index } = loadSite(id);
  const errors = validate(id, site);
  if (errors.length) {
    failed++;
    console.error(`✗ ${id}\n  - ${errors.join('\n  - ')}`);
    continue;
  }
  const ga = cfgGa(site);
  const head = [
    index ? '' : '<meta name="robots" content="noindex,nofollow">',
    ga ? gaSnippet(ga) : '',
  ].filter(Boolean).join('\n');
  const html = template
    .replace('{{HEAD}}', head)
    .replace('{{TITLE}}', esc(site.name))
    .replace('{{SITE_JSON}}', JSON.stringify(site, null, 1).replace(/</g, '\\u003c'));

  const out = join(ROOT, 'dist', id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'img'), { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
  const imgs = imagePaths(site);
  for (const img of imgs) copyFileSync(join(SITES, id, img), join(out, img));
  console.log(`✓ ${id.padEnd(10)} 이미지 ${String(imgs.length).padStart(2)}장 · ${index ? '검색 노출' : 'noindex'}${cfgGa(site) ? ' · GA4' : ''} · ${Date.now() - t0}ms`);
}
if (failed) { console.error(`\n${failed}개 업체 빌드 실패`); process.exit(1); }
