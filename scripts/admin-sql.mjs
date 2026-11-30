// 관리자 계정 만들기용 SQL을 출력한다. 비밀번호는 여기서 해시로 바꿔 SQL에는 해시만 들어간다.
// 사용법: node scripts/admin-sql.mjs <email> "<이름>" [siteId]
//   siteId를 주면 그 업체 사장님 계정(자기 업체만), 생략하면 전체 관리자 계정
//   비밀번호는 ADMIN_PASSWORD 환경 변수로 줄 수 있고, 없으면 무작위로 만들어 한 번만 보여준다.
import { webcrypto as crypto } from 'node:crypto';

const [email, name, siteId] = process.argv.slice(2);
if (!email || !name) { console.error('사용법: node scripts/admin-sql.mjs <email> "<이름>" [siteId]'); process.exit(1); }

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const password = process.env.ADMIN_PASSWORD || hex(crypto.getRandomValues(new Uint8Array(9)));
if (password.length < 10) { console.error('비밀번호는 10자 이상'); process.exit(1); }

// server/http.js의 hashPassword와 같은 형식: pbkdf2$반복$salt$hash
const ITER = 100000, salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const hash = hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256));
const q = s => `'${String(s).replace(/'/g, "''")}'`;

console.log(`INSERT INTO admins (email, name, password_hash, site_id) VALUES (${q(email)}, ${q(name)}, ${q(`pbkdf2$${ITER}$${hex(salt)}$${hash}`)}, ${siteId ? q(siteId) : 'NULL'});`);
if (!process.env.ADMIN_PASSWORD) console.error(`\n초기 비밀번호: ${password}\n(로그인 후 '비밀번호 변경'으로 바꾸세요)`);
