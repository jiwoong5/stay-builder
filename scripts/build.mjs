// 사용법: npm run build            → 모든 업체
//         npm run build -- gaon eve → 지정한 업체만
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, SITES, siteIds, loadSite, imagePaths, validate } from './lib.mjs';

const ids = process.argv.slice(2).length ? process.argv.slice(2) : siteIds();
const template = readFileSync(join(ROOT, 'template', 'index.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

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
  const head = index ? '' : '<meta name="robots" content="noindex,nofollow">';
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
  console.log(`✓ ${id.padEnd(10)} 이미지 ${String(imgs.length).padStart(2)}장 · ${index ? '검색 노출' : 'noindex'} · ${Date.now() - t0}ms`);
}
if (failed) { console.error(`\n${failed}개 업체 빌드 실패`); process.exit(1); }
