// Mode lihat-tampilan TANPA Docker: Postgres tertanam (PGlite, data disimpan di .pglite/),
// migrasi + seed demo, lalu `next dev` dengan bypass login. Hanya untuk pengembangan lokal.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const root = path.resolve(import.meta.dirname, '..');
const PORT = 5433;
const db = await PGlite.create({ dataDir: path.join(root, '.pglite'), extensions: { citext, pgcrypto } });
const server = new PGLiteSocketServer({ db, port: PORT, host: '127.0.0.1' });
await server.start();

const env = {
  ...process.env,
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`,
  PG_POOL_MAX: '1',                       // PGlite hanya melayani satu koneksi
  SESSION_SECRET: process.env.SESSION_SECRET ?? 'dev-only-secret-tidak-untuk-produksi-0123456789',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://127.0.0.1:6399', // tanpa Redis: otorisasi jalan tanpa cache
  DEV_AUTH_BYPASS: process.env.DEV_AUTH_BYPASS ?? '1', // 0 = lewat halaman masuk sungguhan
  DEV_AUTH_USER: process.env.DEV_AUTH_USER ?? 'operator@demo.id',
};

// Asinkron (bukan spawnSync): server PGlite hidup di proses ini dan harus tetap bisa melayani anaknya.
const run = (script) => new Promise((resolve) =>
  spawn(process.execPath, [path.join(root, 'scripts', script)], { env, stdio: 'inherit' }).on('exit', resolve));
for (const script of ['migrate.mjs', 'seed-dev.mjs']) {
  const code = await run(script);
  if (code !== 0) { await server.stop(); process.exit(code ?? 1); }
}

// PGlite = satu sesi bersama: mulai di sini aplikasi berjalan sebagai app_user seperti produksi, jadi RLS antar sekolah berlaku.
await db.exec('SET ROLE app_user');
console.log(`\n→ Membuka http://localhost:3000 (${env.DEV_AUTH_BYPASS === '1'
  ? 'login dilewati; ganti peran lewat "Lihat sebagai" di topbar'
  : 'masuk dengan guru@demo.id, kata sandi Password123!'})\n`);
const next = spawn(process.execPath, [path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next'), 'dev'], { env, stdio: 'inherit' });

const stop = async () => { next.kill(); await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
next.on('exit', stop);
