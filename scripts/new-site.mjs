// 사용법: npm run new-site -- <업체코드> "<업체 이름>" [강조색]
// 예:     npm run new-site -- sunrise "선라이즈 펜션" "#2f5d62"
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITES } from './lib.mjs';

const [id, name, accent] = process.argv.slice(2);
if (!id || !name || !/^[a-z0-9-]+$/.test(id)) {
  console.error('사용법: npm run new-site -- <업체코드(영문 소문자·숫자·-)> "<업체 이름>" [#강조색]');
  process.exit(1);
}
const dir = join(SITES, id);
if (existsSync(dir)) { console.error(`sites/${id} 가 이미 있습니다`); process.exit(1); }

cpSync(join(SITES, '_starter'), dir, { recursive: true });
const file = join(dir, 'site.json');
const cfg = JSON.parse(readFileSync(file, 'utf8'));
cfg.id = id;
cfg.site.name = name;
if (accent) cfg.site.accent = accent;
writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');

const todos = (readFileSync(file, 'utf8').match(/TODO/g) || []).length;
console.log(`✓ sites/${id}/ 생성
  1. sites/${id}/img/ 에 사진을 넣으세요 (파일 이름은 site.json 의 img/... 와 같게)
  2. sites/${id}/site.json 의 TODO ${todos}곳을 채우세요
  3. npm run build -- ${id}  → 빠진 항목이 있으면 알려 줍니다
  4. dist/${id}/index.html 을 열어 확인`);
