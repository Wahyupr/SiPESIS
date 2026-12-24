// Membuat sekolah pertama + akun Operator (admin sekolah). Interaktif; kata sandi diketik tersembunyi.
// Jalankan:  npm run db:create-admin
// Memakai DATABASE_URL_ADMIN (user pemilik, mis. postgres) karena akun pertama belum bisa dibuat lewat aplikasi.
import readline from 'node:readline';
import { Writable } from 'node:stream';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const url = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL_ADMIN di .env.local'); process.exit(1); }

// --- input: satu readline untuk seluruh sesi; keluaran dibisukan saat meminta kata sandi ---
let muted = false;
const out = new Writable({ write(chunk, enc, cb) { if (!muted) process.stdout.write(chunk, enc); cb(); } });
const rl = readline.createInterface({ input: process.stdin, output: out, terminal: !!process.stdin.isTTY });

// Antrean baris: tetap benar bila beberapa baris tiba sekaligus (ditempel / dipipa), tidak ada yang hilang.
const queue = [];
let waiter = null;
let closed = false;
rl.on('line', (l) => { if (waiter) { const w = waiter; waiter = null; w(l); } else queue.push(l); });
rl.on('close', () => { closed = true; if (waiter) { const w = waiter; waiter = null; w(null); } });
const nextLine = () => queue.length ? Promise.resolve(queue.shift())
  : closed ? Promise.resolve(null) : new Promise((r) => { waiter = r; });

const fail = (msg) => { console.error(`\nGagal: ${msg}`); rl.close(); process.exit(1); };
const ask = async (q, { hidden = false } = {}) => {
  process.stdout.write(q);
  muted = hidden;
  const a = await nextLine();
  muted = false;
  process.stdout.write('\n');
  if (a === null) fail('Input berakhir sebelum semua pertanyaan terjawab.');
  return a;
};

console.log('Pembuatan akun Operator pertama\n');
const schoolName = (await ask('Nama sekolah/madrasah : ')).trim();
if (schoolName.length < 3) fail('Nama sekolah terlalu pendek.');
const level = (await ask('Jenjang (SMP/MTS/SMA/MA/SMK) : ')).trim().toUpperCase();
if (!['SMP', 'MTS', 'SMA', 'MA', 'SMK'].includes(level)) fail('Jenjang harus SMP, MTS, SMA, MA, atau SMK.');
const ident = (await ask(`${level === 'MTS' || level === 'MA' ? 'NSM' : 'NPSN'} (boleh kosong)       : `)).trim();
const fullName = (await ask('Nama lengkap operator   : ')).trim();
if (fullName.length < 2) fail('Nama wajib diisi.');
const email = (await ask('Email operator          : ')).trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(email)) fail('Email tidak valid.');
const pw1 = await ask('Kata sandi (min. 12)    : ', { hidden: true });
if (pw1.length < 12) fail('Kata sandi minimal 12 karakter.');
const pw2 = await ask('Ulangi kata sandi       : ', { hidden: true });
if (pw1 !== pw2) fail('Kata sandi tidak sama.');
rl.close();

const hash = await bcrypt.hash(pw1, 12);
const client = new pg.Client({
  connectionString: url,
  ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
});
await client.connect();
try {
  await client.query('BEGIN');

  const exists = await client.query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (exists.rowCount) throw new Error(`Email ${email} sudah terdaftar.`);

  const role = await client.query(`SELECT id FROM roles WHERE key = 'operator' AND school_id IS NULL`);
  if (!role.rowCount) throw new Error('Role operator belum ada. Jalankan migrasi dan seed RBAC lebih dulu.');

  // Pakai sekolah yang sudah ada bila namanya sama; selain itu buat baru.
  let school = (await client.query('SELECT id FROM schools WHERE lower(name) = lower($1)', [schoolName])).rows[0];
  const created = !school;
  if (!school) {
    const col = level === 'MTS' || level === 'MA' ? 'nsm' : 'npsn';
    school = (await client.query(
      `INSERT INTO schools (name, level, ${col}) VALUES ($1, $2, $3) RETURNING id`,
      [schoolName, level, ident || null])).rows[0];
  }

  await client.query('SELECT set_config($1, $2, true)', ['app.school_id', school.id]);
  const user = (await client.query(
    'INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3) RETURNING id',
    [email, fullName, hash])).rows[0];
  await client.query(
    'INSERT INTO user_roles (user_id, school_id, role_id, granted_by) VALUES ($1, $2, $3, $1)',
    [user.id, school.id, role.rows[0].id]);
  await client.query(
    `INSERT INTO audit_logs (school_id, actor_id, action, entity, entity_id, detail)
     VALUES ($1, $2, 'rbac.admin_bootstrapped', 'user', $3, '{}')`, [school.id, user.id, String(user.id)]);

  await client.query('COMMIT');
  console.log(created ? `\nSekolah dibuat: ${schoolName}` : `\nMemakai sekolah yang sudah ada: ${schoolName}`);
  console.log(`Akun operator dibuat: ${email}`);
  console.log('\nLangkah berikut: login di aplikasi. Peran Operator wajib MFA, jadi Anda akan diminta');
  console.log('mendaftarkan kunci ke aplikasi autentikator (Google Authenticator/Authy) pada login pertama.');
} catch (e) {
  await client.query('ROLLBACK');
  console.error(`\nGagal: ${e.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
