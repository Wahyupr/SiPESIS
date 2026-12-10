// Menjalankan migrasi berurutan (dilacak di tabel _migrations) lalu seed RBAC (idempotent).
// Pakai user dengan hak membuat tabel/ekstensi: DATABASE_URL_ADMIN, atau DATABASE_URL bila tidak ada.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const url = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL (atau DATABASE_URL_ADMIN)'); process.exit(1); }

const root = path.resolve(import.meta.dirname, '..', 'db');
const client = new pg.Client({
  connectionString: url,
  ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
});
await client.connect();
await client.query('CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');

for (const file of fs.readdirSync(path.join(root, 'migrations')).sort()) {
  const done = await client.query('SELECT 1 FROM _migrations WHERE name = $1', [file]);
  if (done.rowCount) { console.log('lewati', file); continue; }
  await client.query(fs.readFileSync(path.join(root, 'migrations', file), 'utf8'));
  await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
  console.log('terapkan', file);
}
await client.query(fs.readFileSync(path.join(root, 'seed', '002_rbac_seed.sql'), 'utf8'));
console.log('seed RBAC selesai');
await client.end();
