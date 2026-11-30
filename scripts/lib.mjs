import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITES = join(ROOT, 'sites');

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// Deep merge: objects merge key by key, arrays and values are replaced.
export function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out;
}

export function siteIds() {
  return readdirSync(SITES, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.startsWith('_'))
    .map(d => d.name)
    .sort();
}

export function loadSite(id) {
  const file = join(SITES, id, 'site.json');
  if (!existsSync(file)) throw new Error(`sites/${id}/site.json 이 없습니다`);
  const cfg = JSON.parse(readFileSync(file, 'utf8'));
  const defaults = JSON.parse(readFileSync(join(SITES, '_defaults.json'), 'utf8'));
  return { ...cfg, site: merge(defaults.site || {}, cfg.site) };
}

// Every image path the page will request.
export function imagePaths(site) {
  return [...new Set(JSON.stringify(site).match(/img\/[A-Za-z0-9_.-]+\.(?:jpe?g|png|webp)/g) || [])];
}

const REQUIRED = [
  'name', 'booking.label', 'booking.tel', 'hero.img', 'hero.title',
  'story.title', 'story.text', 'rates.rows', 'location.address', 'location.phone',
];

export function validate(id, site) {
  const errors = [];
  const get = path => path.split('.').reduce((o, k) => (o == null ? o : o[k]), site);
  for (const p of REQUIRED) {
    const v = get(p);
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) errors.push(`필수 항목 누락: ${p}`);
  }
  for (const img of imagePaths(site)) {
    if (!existsSync(join(SITES, id, img))) errors.push(`이미지 없음: ${img}`);
  }
  const placeholders = JSON.stringify(site).match(/TODO[^"]*/g);
  if (placeholders) errors.push(`아직 채우지 않은 칸 ${placeholders.length}개 (TODO)`);
  if (site.accent && !/^#[0-9a-fA-F]{6}$/.test(site.accent)) errors.push(`accent 색상 형식 오류: ${site.accent}`);
  return errors;
}
