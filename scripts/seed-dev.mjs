// Data DEMO untuk pengembangan lokal. JANGAN dijalankan di produksi (kata sandi bersama & mudah ditebak).
import bcrypt from 'bcryptjs';
import pg from 'pg';

const url = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL (atau DATABASE_URL_ADMIN)'); process.exit(1); }
if (process.env.NODE_ENV === 'production') { console.error('Ditolak: NODE_ENV=production'); process.exit(1); }

const PASSWORD = 'Password123!';
const hash = await bcrypt.hash(PASSWORD, 12);
const c = new pg.Client({ connectionString: url });
await c.connect();
const one = async (sql, p) => (await c.query(sql, p)).rows[0];

// Sekolah, tahun ajaran, kelas, mapel
const school = (await one(`SELECT id FROM schools WHERE nsm = 'DEMO-001'`)) ??
  (await one(`INSERT INTO schools (name, nsm, level) VALUES ('MTs Negeri 1 Harapan', 'DEMO-001', 'MTS') RETURNING id`));
const sid = school.id;
const year = (await one(`SELECT id FROM academic_years WHERE school_id=$1 AND label='2026/2027' AND semester=1`, [sid])) ??
  (await one(`INSERT INTO academic_years (school_id,label,semester,is_active) VALUES ($1,'2026/2027',1,true) RETURNING id`, [sid]));
const cls = {};
for (const n of ['VIII B', 'VIII C']) {
  cls[n] = (await one(`SELECT id FROM classes WHERE academic_year_id=$1 AND name=$2`, [year.id, n])) ??
    (await one(`INSERT INTO classes (school_id,academic_year_id,name,grade_level) VALUES ($1,$2,$3,8) RETURNING id`, [sid, year.id, n]));
}
const sub = {};
for (const n of ['Matematika', 'IPA', 'Fikih']) {
  sub[n] = (await one(`SELECT id FROM subjects WHERE school_id=$1 AND name=$2`, [sid, n])) ??
    (await one(`INSERT INTO subjects (school_id,name) VALUES ($1,$2) RETURNING id`, [sid, n]));
}

// Pengguna + peran
async function user(email, name, roles) {
  const u = (await one(`SELECT id FROM users WHERE email=$1`, [email])) ??
    (await one(`INSERT INTO users (email, full_name, password_hash) VALUES ($1,$2,$3) RETURNING id`, [email, name, hash]));
  for (const r of roles) {
    await c.query(
      `INSERT INTO user_roles (user_id, school_id, role_id)
       SELECT $1,$2,id FROM roles WHERE key=$3 AND school_id IS NULL ON CONFLICT DO NOTHING`, [u.id, sid, r]);
  }
  return u.id;
}
await c.query(`SELECT set_config('app.school_id', $1, false)`, [sid]);
const operator = await user('operator@demo.id', 'Operator Demo', ['operator']);
await user('waka@demo.id', 'Rina Susanti (Waka Kurikulum)', ['waka_kurikulum']);
await user('kepsek@demo.id', 'Kepala Madrasah Demo', ['kepala_sekolah']);
const guru = await user('guru@demo.id', 'Sari Wulandari (Guru Matematika)', ['guru_mapel']);
const wali = await user('wali@demo.id', 'Nur Hidayah (Wali VIII B + Guru IPA)', ['wali_kelas', 'guru_mapel']);
const ortu = await user('ortu@demo.id', 'Orang Tua Citra', ['orang_tua']);
void operator;

// Penugasan
const ta = (u, cn, sn) => c.query(
  `INSERT INTO teaching_assignments (school_id,user_id,class_id,subject_id) VALUES ($1,$2,$3,$4)
   ON CONFLICT (class_id, subject_id) DO UPDATE SET user_id = EXCLUDED.user_id`,
  [sid, u, cls[cn].id, sub[sn].id]);
await ta(guru, 'VIII B', 'Matematika');
await ta(guru, 'VIII C', 'Matematika');
await ta(wali, 'VIII B', 'IPA');
await ta(wali, 'VIII C', 'Fikih');
await c.query(
  `INSERT INTO homeroom_assignments (school_id,class_id,user_id) VALUES ($1,$2,$3)
   ON CONFLICT (class_id) DO UPDATE SET user_id = EXCLUDED.user_id`, [sid, cls['VIII B'].id, wali]);

// Siswa
const names = [['Aisyah Putri Ramadhani', 'VIII B'], ['Bagas Pratama', 'VIII B'], ['Citra Ayu Lestari', 'VIII B'], ['Dimas Arya Nugraha', 'VIII C'], ['Fadhil Akbar', 'VIII C']];
let citra;
for (const [i, [n, k]] of names.entries()) {
  const nisn = `01128473${String(i + 1).padStart(2, '0')}`;
  const s = (await one(`SELECT id FROM students WHERE school_id=$1 AND nisn=$2`, [sid, nisn])) ??
    (await one(`INSERT INTO students (school_id,nisn,full_name) VALUES ($1,$2,$3) RETURNING id`, [sid, nisn, n]));
  await c.query(`INSERT INTO class_members (class_id,student_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [cls[k].id, s.id]);
  if (n.startsWith('Citra')) citra = s.id;
}
await c.query(
  `INSERT INTO guardianships (user_id, student_id, consented_at) VALUES ($1,$2,now())
   ON CONFLICT (user_id, student_id) DO UPDATE SET consented_at = COALESCE(guardianships.consented_at, now())`, [ortu, citra]);

// ---------------------------------------------------------------
// Data uji coba tambahan: kelas VII–IX, 14 mapel, ±12 guru, ±260 siswa.
// Semua idempoten (ON CONFLICT / cek dulu), aman dijalankan berulang.
// ---------------------------------------------------------------
await c.query(`INSERT INTO academic_years (school_id,label,semester,is_active) VALUES ($1,'2025/2026',2,false)
               ON CONFLICT (school_id,label,semester) DO NOTHING`, [sid]);

const LEVELS = { 7: ['VII A', 'VII B', 'VII C'], 8: ['VIII A', 'VIII B', 'VIII C'], 9: ['IX A', 'IX B', 'IX C'] };
for (const [lvl, list] of Object.entries(LEVELS)) {
  await c.query(`INSERT INTO classes (school_id,academic_year_id,name,grade_level)
                 SELECT $1,$2,n,$4 FROM unnest($3::text[]) n ON CONFLICT (academic_year_id,name) DO NOTHING`,
                [sid, year.id, list, Number(lvl)]);
}
const allClasses = (await c.query(`SELECT id, name FROM classes WHERE academic_year_id=$1 ORDER BY grade_level, name`, [year.id])).rows;

const SUBJECTS = ["Al-Qur'an Hadis", 'Akidah Akhlak', 'Fikih', 'Sejarah Kebudayaan Islam', 'Bahasa Arab',
  'Pendidikan Pancasila', 'Bahasa Indonesia', 'Matematika', 'IPA', 'IPS', 'Bahasa Inggris', 'PJOK', 'Seni Budaya', 'Informatika'];
await c.query(`INSERT INTO subjects (school_id,name) SELECT $1,n FROM unnest($2::text[]) n ON CONFLICT (school_id,name) DO NOTHING`, [sid, SUBJECTS]);
const subjects = (await c.query(`SELECT id, name FROM subjects WHERE school_id=$1 ORDER BY name`, [sid])).rows;

// Guru: satu guru pegang 1–2 mapel di semua kelas; 7 di antaranya juga wali kelas.
const TEACHERS = ['Ahmad Syarifuddin', 'Dewi Kartika', 'Muhammad Ridwan', 'Lestari Handayani', 'Hendra Gunawan', 'Fitri Rahmawati',
  'Agus Salim', 'Yuliana Sari', 'Rizki Maulana', 'Endang Purwanti', 'Bambang Setiawan', 'Nurul Aini'];
const teachers = [];
for (const [i, name] of TEACHERS.entries()) {
  const roles = i < 7 ? ['guru_mapel', 'wali_kelas'] : ['guru_mapel'];
  teachers.push(await user(`guru${String(i + 1).padStart(2, '0')}@demo.id`, name, roles));
}
for (const [si, s] of subjects.entries()) {
  for (const k of allClasses) {
    // ON CONFLICT DO NOTHING: penugasan akun demo (guru@, wali@) di atas tetap utuh.
    await c.query(`INSERT INTO teaching_assignments (school_id,user_id,class_id,subject_id) VALUES ($1,$2,$3,$4)
                   ON CONFLICT (class_id, subject_id) DO NOTHING`, [sid, teachers[si % teachers.length], k.id, s.id]);
  }
}
let w = 0;
for (const k of allClasses) {
  await c.query(`INSERT INTO homeroom_assignments (school_id,class_id,user_id) VALUES ($1,$2,$3) ON CONFLICT (class_id) DO NOTHING`,
                [sid, k.id, teachers[w++ % 7]]);
}

// Siswa: 28 per kelas + 15 siswa baru yang belum punya kelas (untuk uji fitur "Tambah siswa ke kelas").
const FIRST = ['Ahmad', 'Aisyah', 'Alya', 'Andi', 'Annisa', 'Arif', 'Bayu', 'Bella', 'Cahya', 'Daffa', 'Dina', 'Dzaky', 'Eka', 'Fadli',
  'Fajar', 'Farah', 'Gilang', 'Hafiz', 'Hana', 'Ilham', 'Indah', 'Intan', 'Irfan', 'Kevin', 'Laila', 'Luthfi', 'Maya', 'Nabila',
  'Naufal', 'Nayla', 'Putri', 'Raka', 'Rania', 'Rizky', 'Salsabila', 'Satria', 'Syifa', 'Tiara', 'Wahyu', 'Yusuf', 'Zahra', 'Zaki'];
const LAST = ['Pratama', 'Ramadhan', 'Saputra', 'Lestari', 'Hidayat', 'Nugroho', 'Wulandari', 'Kurniawan', 'Permata', 'Maulana',
  'Anggraini', 'Firmansyah', 'Safitri', 'Setiawan', 'Rahmadani', 'Hakim', 'Utami', 'Fauzan', 'Azzahra', 'Siregar', 'Nasution', 'Harahap'];
const names2 = [], nisns2 = [], cls2 = [];
let n = 0;
for (const k of [...allClasses, null]) {
  const count = k ? 28 : 15;
  for (let j = 0; j < count; j++, n++) {
    names2.push(`${FIRST[(n * 7) % FIRST.length]} ${LAST[(n * 5 + Math.floor(n / FIRST.length)) % LAST.length]}`);
    nisns2.push(String(90000000 + n).padStart(10, '0'));
    cls2.push(k?.id ?? '');
  }
}
await c.query(`INSERT INTO students (school_id,full_name,nisn) SELECT $1,t.n,t.x FROM unnest($2::text[],$3::text[]) t(n,x)
               ON CONFLICT (school_id,nisn) DO NOTHING`, [sid, names2, nisns2]);
await c.query(`INSERT INTO class_members (class_id,student_id)
               SELECT t.c::uuid, s.id FROM unnest($2::text[],$3::text[]) t(x,c) JOIN students s ON s.school_id=$1 AND s.nisn=t.x
                WHERE t.c <> '' AND NOT EXISTS (SELECT 1 FROM class_members m JOIN classes k ON k.id=m.class_id
                                                 WHERE m.student_id=s.id AND k.academic_year_id=$4)
               ON CONFLICT DO NOTHING`, [sid, nisns2, cls2, year.id]);

const total = (await one(`SELECT count(*)::int AS n FROM students WHERE school_id=$1`, [sid])).n;
console.log(`Data uji: ${allClasses.length} kelas, ${subjects.length} mapel, ${TEACHERS.length + 2} guru, ${total} siswa.`);
console.log(`Selesai. Kata sandi semua akun demo: ${PASSWORD}`);
console.log('operator@demo.id · waka@demo.id · kepsek@demo.id (ketiganya wajib MFA) · guru@demo.id · wali@demo.id · ortu@demo.id · guru01–guru12@demo.id');
await c.end();
