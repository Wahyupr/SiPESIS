// Data DEMO untuk pengembangan lokal. JANGAN dijalankan di produksi (kata sandi bersama & mudah ditebak).
import bcrypt from 'bcryptjs';
import pg from 'pg';

const url = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL (atau DATABASE_URL_ADMIN)'); process.exit(1); }
if (process.env.NODE_ENV === 'production') { console.error('Ditolak: NODE_ENV=production'); process.exit(1); }

const PASSWORD = 'Password123!';
const hash = await bcrypt.hash(PASSWORD, 12);
const c = new pg.Client({ connectionString: url, ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined });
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
async function user(email, name, roles, school = sid) {
  const u = (await one(`SELECT id FROM users WHERE email=$1`, [email])) ??
    (await one(`INSERT INTO users (email, full_name, password_hash) VALUES ($1,$2,$3) RETURNING id`, [email, name, hash]));
  for (const r of roles) {
    await c.query(
      `INSERT INTO user_roles (user_id, school_id, role_id)
       SELECT $1,$2,id FROM roles WHERE key=$3 AND school_id IS NULL ON CONFLICT DO NOTHING`, [u.id, school, r]);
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

// ---------------------------------------------------------------
// Skenario uji semua fitur: semua peran, nilai, rapor tiap status, ekskul, kuis, bank soal, audit.
// Hanya dijalankan SEKALI per database (penanda di audit_logs), agar hasil uji coba tidak tertimpa saat seed diulang.
// ---------------------------------------------------------------
const MARK = 'demo.scenario_seeded';
if (await one(`SELECT 1 FROM audit_logs WHERE school_id=$1 AND action=$2`, [sid, MARK])) {
  console.log('Skenario uji sudah ada, dilewati.');
} else {
  await c.query('BEGIN'); // gagal di tengah = koneksi putus = semua dibatalkan
  await seedScenario();
  await c.query(`INSERT INTO audit_logs (school_id, action) VALUES ($1,$2)`, [sid, MARK]);
  await c.query('COMMIT');
  console.log('Skenario uji dibuat: nilai, rapor, ekskul, kuis, bank soal, audit (lihat docs/rbac.md).');
}

async function seedScenario() {
  const idOf = async (email) => (await one(`SELECT id FROM users WHERE email=$1`, [email])).id;
  const year2 = (label, smt) => one(
    `INSERT INTO academic_years (school_id,label,semester) VALUES ($1,$2,$3)
     ON CONFLICT (school_id,label,semester) DO UPDATE SET label=EXCLUDED.label RETURNING id`, [sid, label, smt]);
  // Angka semu-acak yang tetap per siswa (bukan random(): hasil seed selalu sama). `s` = alias students.
  const h = (mod, salt = `''`) => `((hashtext(s.full_name || coalesce(s.nisn,'') || ${salt}) & 2147483647) % ${mod})`;

  // ---------- Akun peran yang belum punya contoh + kasus khusus login ----------
  const bk = await user('bk@demo.id', 'Maya Anggraini (Guru BK)', ['guru_bk']);
  const pembina = await user('pembina@demo.id', 'Doni Saputra (Pembina Ekskul)', ['pembina_ekskul']);
  const siswa = await user('siswa@demo.id', 'Citra Ayu Lestari', ['siswa']);
  await c.query(`UPDATE students SET user_id=$1 WHERE id=$2 AND user_id IS NULL`, [siswa, citra]);
  const futsal = await user('guru12@demo.id', 'Nurul Aini', ['pembina_ekskul']); // peran rangkap: guru mapel + pembina

  const anak = (await c.query(`SELECT s.id FROM students s JOIN class_members m ON m.student_id=s.id JOIN classes k ON k.id=m.class_id
                                WHERE k.academic_year_id=$1 AND k.name='VII A' ORDER BY s.nisn LIMIT 2`, [year.id])).rows;
  const ortu2 = await user('ortu2@demo.id', 'Orang Tua Belum Setuju', ['orang_tua']);
  await c.query(`INSERT INTO guardianships (user_id,student_id,consented_at) VALUES ($1,$2,now()), ($3,$4,NULL) ON CONFLICT DO NOTHING`,
                [ortu, anak[0].id, ortu2, anak[1].id]);

  const off = await user('nonaktif@demo.id', 'Guru Nonaktif', ['guru_mapel']);
  await c.query(`UPDATE users SET is_active=false WHERE id=$1`, [off]);
  const exp = await user('pengganti@demo.id', 'Guru Pengganti (masa tugas habis)', ['guru_mapel']);
  await c.query(`UPDATE user_roles SET expires_at=now() - interval '1 day' WHERE user_id=$1`, [exp]);

  // Siswa tanpa NISN dan tanpa kelas, nama bertanda petik.
  await c.query(`INSERT INTO students (school_id,full_name) VALUES ($1,$2)`, [sid, "Siti Nur'aini Az-Zahra"]);

  // ---------- Sekolah kedua: pindah sekolah, isolasi data, soal 5 pilihan (SMA) ----------
  const sma = (await one(`INSERT INTO schools (name,npsn,level) VALUES ('SMA Harapan Bangsa','DEMO-002','SMA') RETURNING id`)).id;
  const smaYear = (await one(`INSERT INTO academic_years (school_id,label,semester,is_active) VALUES ($1,'2026/2027',1,true) RETURNING id`, [sma])).id;
  const smaClass = (await one(`INSERT INTO classes (school_id,academic_year_id,name,grade_level) VALUES ($1,$2,'X A',10) RETURNING id`, [sma, smaYear])).id;
  const smaMath = (await one(`INSERT INTO subjects (school_id,name) VALUES ($1,'Matematika') RETURNING id`, [sma])).id;
  await c.query(`WITH s AS (INSERT INTO students (school_id,full_name,nisn)
                              SELECT $1, 'Siswa SMA ' || i, '008000000' || i FROM generate_series(1,9) i RETURNING id)
                 INSERT INTO class_members (class_id,student_id) SELECT $2, id FROM s`, [sma, smaClass]);
  const dua = await user('duasekolah@demo.id', 'Taufik Hidayat (Guru di 2 sekolah)', ['guru_mapel']);
  await user('duasekolah@demo.id', '', ['guru_mapel'], sma);
  await c.query(`INSERT INTO teaching_assignments (school_id,user_id,class_id,subject_id) VALUES ($1,$2,$3,$4)`, [sma, dua, smaClass, smaMath]);
  await c.query(`UPDATE teaching_assignments SET user_id=$1 WHERE class_id=$2 AND subject_id=$3`,
                [dua, allClasses.find((k) => k.name === 'IX C').id, subjects.find((s) => s.name === 'Informatika').id]);

  // ---------- Tahun ajaran: semester lalu (berisi rapor terbit) dan tujuan kenaikan kelas (kosong) ----------
  const past = (await year2('2025/2026', 2)).id;
  await year2('2026/2027', 2);
  await year2('2027/2028', 1);
  // Kelas semester lalu = siswa VIII & IX sekarang, satu tingkat di bawahnya. Tanpa penugasan mengajar.
  const PREV = { 'VIII A': 'VII A', 'VIII B': 'VII B', 'VIII C': 'VII C', 'IX A': 'VIII A', 'IX B': 'VIII B', 'IX C': 'VIII C' };
  const pastIds = [];
  for (const [i, [now, before]] of Object.entries(PREV).entries()) {
    const k = await one(`INSERT INTO classes (school_id,academic_year_id,name,grade_level) VALUES ($1,$2,$3,$4)
                         ON CONFLICT (academic_year_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [sid, past, before, i < 3 ? 7 : 8]);
    await c.query(`INSERT INTO class_members (class_id,student_id)
                   SELECT $1, m.student_id FROM class_members m JOIN classes k ON k.id=m.class_id
                    WHERE k.academic_year_id=$2 AND k.name=$3
                      AND NOT EXISTS (SELECT 1 FROM class_members x JOIN classes y ON y.id=x.class_id
                                       WHERE x.student_id=m.student_id AND y.academic_year_id=$4)`, [k.id, year.id, now, past]);
    await c.query(`INSERT INTO homeroom_assignments (school_id,class_id,user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [sid, k.id, teachers[i]]);
    pastIds.push(k.id);
  }

  // ---------- Nilai + rapor: tiap kelas berhenti di tahap yang berbeda ----------
  const STAGE = {
    'VII A': 'published', 'VII B': 'approved', 'VII C': 'submitted',
    'VIII A': 'final',    // semua mapel final, wali tinggal mengajukan
    'VIII B': 'ready',    // Matematika lengkap tetapi belum final (guru@), mapel lain final (wali@ kelas ini)
    'VIII C': 'partial',  // ada nilai kosong: finalisasi harus ditolak
    'IX A': 'final', 'IX B': 'partial',
    // IX C sengaja kosong: uji dari nol
  };
  const MATERI = {
    "Al-Qur'an Hadis": ['Hukum bacaan mad', 'Isi kandungan surah pendek', 'Hadis menuntut ilmu'],
    'Akidah Akhlak': ['Iman kepada kitab Allah', 'Akhlak terpuji', 'Adab kepada orang tua dan guru'],
    Fikih: ['Sujud syukur dan tilawah', 'Puasa wajib dan sunah', 'Ketentuan zakat'],
    'Sejarah Kebudayaan Islam': ['Berdirinya Dinasti Abbasiyah', 'Ilmuwan muslim', 'Dinasti Ayyubiyah'],
    'Bahasa Arab': ['Kosakata kegiatan harian', 'Percakapan di sekolah', 'Susunan kalimat sederhana'],
    'Pendidikan Pancasila': ['Kedudukan Pancasila', 'Norma dan keadilan', 'Keberagaman Indonesia'],
    'Bahasa Indonesia': ['Teks berita', 'Teks eksposisi', 'Puisi'],
    Matematika: ['Operasi bilangan bulat', 'Persamaan linear satu variabel', 'Teorema Pythagoras'],
    IPA: ['Sistem pencernaan manusia', 'Usaha dan energi', 'Zat dan perubahannya'],
    IPS: ['Interaksi antarruang', 'Perdagangan antarpulau', 'Kolonialisme di Indonesia'],
    'Bahasa Inggris': ['Expressing ability', 'Simple past tense', 'Recount text'],
    PJOK: ['Permainan bola besar', 'Atletik', 'Kebugaran jasmani'],
    'Seni Budaya': ['Menggambar model', 'Lagu daerah', 'Tari tradisional'],
    Informatika: ['Berpikir komputasional', 'Pengolahan data', 'Keamanan internet'],
  };
  const plan = subjects.flatMap((s) => {
    const [a, b, d] = MATERI[s.name] ?? ['Materi 1', 'Materi 2', 'Materi 3'];
    return [[a, 'formatif', 1], [b, 'sumatif', 2], [d, 'sumatif', 2], ['PTS', 'pts', 2], ['PAS', 'pas', 3]].map((x, i) => [s.id, ...x, i]);
  });
  const col = (i) => plan.map((p) => p[i]);

  // Kelas yang sudah punya penilaian (diisi sendiri sebelum skenario ini ada) tidak disentuh.
  const used = new Set((await c.query(`SELECT DISTINCT class_id FROM assessments WHERE school_id=$1`, [sid])).rows.map((r) => r.class_id));
  const stages = [...allClasses.map((k) => [k.id, STAGE[k.name]]), ...pastIds.map((id) => [id, 'published'])].filter(([id, st]) => st && !used.has(id));
  const at = (...st) => stages.filter(([, s]) => st.includes(s)).map(([id]) => id);

  await c.query(
    `INSERT INTO assessments (school_id,class_id,subject_id,name,kind,weight,kktp,created_by,created_at)
     SELECT $1, k, t.s, t.n, t.kind::assessment_kind, t.w, 75, ta.user_id, now() - interval '90 days' + t.i * interval '15 days'
       FROM unnest($2::uuid[]) k CROSS JOIN unnest($3::uuid[],$4::text[],$5::text[],$6::int[],$7::int[]) t(s,n,kind,w,i)
       LEFT JOIN teaching_assignments ta ON ta.class_id=k AND ta.subject_id=t.s
      WHERE NOT (k = ANY($8::uuid[]) AND t.kind='pas')`,
    [sid, stages.map(([id]) => id), col(0), col(1), col(2), col(3), col(4), at('partial')]);
  await c.query(
    `INSERT INTO grades (school_id,assessment_id,student_id,value,updated_by)
     SELECT $1, a.id, s.id, 62 + ${h(24)} + ${h(15, 'a.name || su.name')} - ${h(2, 'a.name')} * 0.5, a.created_by
       FROM assessments a JOIN class_members m ON m.class_id=a.class_id JOIN students s ON s.id=m.student_id JOIN subjects su ON su.id=a.subject_id
      WHERE a.class_id = ANY($2::uuid[]) AND NOT (a.class_id = ANY($3::uuid[]) AND a.kind='pts' AND ${h(6)} = 0)`,
    [sid, stages.map(([id]) => id), at('partial')]);
  await c.query(
    `INSERT INTO grade_finalizations (school_id,class_id,subject_id,finalized_by,finalized_at)
     SELECT DISTINCT $1::uuid, a.class_id, a.subject_id, a.created_by, now() - interval '7 days' FROM assessments a
      WHERE a.class_id = ANY($2::uuid[]) AND NOT (a.class_id = ANY($3::uuid[]) AND a.subject_id=$4)`,
    [sid, at('published', 'approved', 'submitted', 'final', 'ready'), at('ready'), sub.Matematika.id]);

  const kepsek = await idOf('kepsek@demo.id');
  await c.query(
    `INSERT INTO reports (school_id,class_id,student_id,status,submitted_by,submitted_at,approved_by,approved_at,published_at,sick,permit,absent,note)
     SELECT $1, t.k, s.id, t.st::report_status,
            CASE WHEN t.st <> 'draft' THEN w.user_id END, CASE WHEN t.st <> 'draft' THEN d.at END,
            CASE WHEN t.st IN ('approved','published') THEN $4::uuid END, CASE WHEN t.st IN ('approved','published') THEN d.at + interval '1 day' END,
            CASE WHEN t.st = 'published' THEN d.at + interval '2 days' END,
            ${h(4, "'sakit'")}, ${h(3, "'izin'")}, ${h(9, "'alpa'")} / 7,
            (ARRAY['Pertahankan prestasi dan semangat belajarmu.', 'Sudah baik, tingkatkan keaktifan bertanya di kelas.',
                   'Perlu lebih teliti dan rajin mengulang pelajaran di rumah.', NULL])[1 + ${h(4, "'catatan'")}]
       FROM unnest($2::uuid[],$3::text[]) t(k,st)
       JOIN class_members m ON m.class_id=t.k JOIN students s ON s.id=m.student_id
       LEFT JOIN homeroom_assignments w ON w.class_id=t.k
       CROSS JOIN LATERAL (SELECT CASE WHEN t.k = ANY($5::uuid[]) THEN timestamptz '2026-06-18 09:00+07' ELSE now() - interval '4 days' END AS at) d
     ON CONFLICT (class_id,student_id) DO NOTHING`,
    [sid, stages.map(([id]) => id), stages.map(([, s]) => (['final', 'ready', 'partial'].includes(s) ? 'draft' : s)), kepsek, pastIds]);

  // ---------- Ekstrakurikuler ----------
  const ekskul = {};
  for (const n of ['Pramuka', 'PMR', 'Futsal', 'Kaligrafi']) { // Kaligrafi tanpa pembina & anggota: uji hapus
    ekskul[n] = (await one(`INSERT INTO extracurriculars (school_id,name) VALUES ($1,$2)
                            ON CONFLICT (school_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [sid, n])).id;
  }
  await c.query(`INSERT INTO extracurricular_coaches (extracurricular_id,user_id) VALUES ($1,$4),($2,$4),($3,$5) ON CONFLICT DO NOTHING`,
                [ekskul.Pramuka, ekskul.PMR, ekskul.Futsal, pembina, futsal]);
  const join = (n, yearId, classNames, by, every, graded) => c.query(
    `INSERT INTO extracurricular_members (school_id,extracurricular_id,academic_year_id,student_id,predicate,note,updated_by)
     SELECT $1, $2, $3, s.id, p.v, CASE p.v WHEN 'sangat_baik' THEN 'Aktif dan menjadi teladan bagi teman.' WHEN 'kurang' THEN 'Perlu lebih rajin hadir latihan.' END, $5
       FROM class_members m JOIN classes k ON k.id=m.class_id AND k.academic_year_id=$3 AND k.name = ANY($4::text[]) JOIN students s ON s.id=m.student_id
       CROSS JOIN LATERAL (SELECT CASE WHEN ${h(graded, "'dinilai'")} = 0
                                       THEN (ARRAY['sangat_baik','baik','baik','cukup','kurang'])[1 + ${h(5, "'predikat'")}] END AS v) p
      WHERE ${h(every, "'ikut'")} = 0 ON CONFLICT DO NOTHING`, [sid, ekskul[n], yearId, classNames, by]);
  await join('Pramuka', year.id, ['VII A', 'VIII B'], pembina, 1, 1); // VII A terkunci karena rapornya sudah terbit
  await join('Pramuka', past, ['VII B'], pembina, 1, 1);
  await join('PMR', year.id, ['VIII B', 'VIII C'], pembina, 3, 2);    // sebagian belum dinilai
  await join('Futsal', year.id, ['IX A'], futsal, 2, 1);

  // ---------- Kuis: [pertanyaan, pilihan, indeks benar, detik] ----------
  const MTK = [
    ['Hasil dari −8 + 15 adalah …', ['7', '−7', '23', '−23'], 0, 15],
    ['Jika 3x + 5 = 20, maka x = …', ['3', '5', '8', '15'], 1, 30],
    ['Segitiga siku-siku memiliki sisi tegak 6 cm dan 8 cm. Panjang sisi miringnya …', ['9 cm', '10 cm', '12 cm', '14 cm'], 1, 45],
    ['Bilangan 51 adalah bilangan prima.', ['Benar', 'Salah'], 1, 10],
    ['Bentuk paling sederhana dari 12/18 adalah …', ['1/2', '2/3', '3/4'], 1, 20],
    ['Keliling persegi dengan sisi 9 cm adalah …', ['18 cm', '27 cm', '36 cm', '81 cm'], 2, 20],
    ['25% dari 240 adalah …', ['40', '50', '60', '80'], 2, 20],
    ['Gradien garis y = 2x − 7 adalah …', ['−7', '2', '7', '−2'], 1, 20],
    ['Hasil dari 2³ × 2² adalah …', ['16', '32', '64'], 1, 20],
    ['Rata-rata dari 70, 80, dan 90 adalah …', ['75', '80', '85', '90'], 1, 30],
  ];
  const PYTHAGORAS = [
    ['Manakah yang termasuk tripel Pythagoras?', ['3, 4, 6', '5, 12, 13', '6, 7, 8', '8, 10, 12'], 1, 45],
    ['Sisi miring 17 cm dan salah satu sisi tegak 8 cm. Sisi tegak lainnya …', ['9 cm', '12 cm', '15 cm', '25 cm'], 2, 60],
    ['Panjang diagonal persegi bersisi 5 cm adalah …', ['5√2 cm', '10 cm', '25 cm', '5√3 cm'], 0, 45],
  ];
  const SAINS = [
    ['Organ yang memompa darah ke seluruh tubuh adalah …', ['Paru-paru', 'Jantung', 'Hati', 'Ginjal'], 1, 10],
    ['Planet terbesar di tata surya adalah …', ['Saturnus', 'Bumi', 'Jupiter', 'Neptunus'], 2, 15],
    ['Satuan SI untuk gaya adalah …', ['Joule', 'Newton', 'Watt', 'Pascal'], 1, 15],
    ['Fotosintesis menghasilkan oksigen.', ['Benar', 'Salah'], 0, 10],
    ['Perubahan wujud dari padat langsung menjadi gas disebut …', ['Mencair', 'Menguap', 'Menyublim', 'Mengkristal'], 2, 20],
    ['Enzim di air liur yang memecah amilum adalah …', ['Pepsin', 'Amilase', 'Lipase', 'Tripsin'], 1, 20],
  ];
  const QUIZZES = [
    [guru, 'Kuis Kilat Matematika Kelas VIII', MTK],
    [guru, 'Latihan Teorema Pythagoras', PYTHAGORAS],
    [guru, 'Draf kuis (belum ada soal)', []], // tombol "Main bareng" harus mati
    [wali, 'Tebak Sains IPA', SAINS],
    [bk, 'Stop Perundungan!', [
      ['Temanmu diejek berulang kali di grup kelas. Langkah terbaik adalah …', ['Ikut tertawa', 'Diam saja', 'Mendukung temanmu dan melapor ke guru', 'Membalas mengejek'], 2, 30],
      ['Menyebarkan foto teman tanpa izin untuk mempermalukannya termasuk perundungan siber.', ['Benar', 'Salah'], 0, 15],
      ['Cara sehat mengelola marah adalah …', ['Membanting barang', 'Menarik napas dan menenangkan diri dulu', 'Memendamnya terus', 'Menyalahkan orang lain'], 1, 20],
    ]],
    [pembina, 'Jago Pramuka', [
      ['Hari Pramuka diperingati setiap tanggal …', ['14 Agustus', '17 Agustus', '28 Oktober', '10 November'], 0, 15],
      ['Bapak Pandu Dunia adalah …', ['Soekarno', 'Robert Baden-Powell', 'Ki Hajar Dewantara', 'Sri Sultan Hamengkubuwono IX'], 1, 20],
      ['Lambang Gerakan Pramuka adalah …', ['Tunas kelapa', 'Padi dan kapas', 'Bunga melati'], 0, 15],
      ['Jumlah butir Dasa Darma Pramuka adalah …', ['5', '8', '10', '12'], 2, 10],
    ]],
  ];
  for (const [owner, title, qs] of QUIZZES) {
    const quiz = await one(`INSERT INTO quizzes (school_id,owner_id,title) VALUES ($1,$2,$3) RETURNING id`, [sid, owner, title]);
    for (const [i, [body, options, correct, sec]] of qs.entries()) {
      await c.query(`INSERT INTO quiz_questions (school_id,quiz_id,position,body,options,correct_index,time_limit) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
                    [sid, quiz.id, i + 1, body, options, correct, sec]);
    }
  }

  // ---------- Bank soal (> 20 soal agar ada halaman kedua): [pembuat, mapel, tingkat, topik, soal, pilihan, benar, kunci/pembahasan, sumber] ----------
  const bank = (owner, mapel, topic, qs) => qs.map(([body, options, correct]) => [owner, mapel, 8, topic, body, options, correct, null, 'manual']);
  const BANK = [
    ...bank(guru, 'Matematika', 'Campuran', MTK), ...bank(guru, 'Matematika', 'Teorema Pythagoras', PYTHAGORAS), ...bank(wali, 'IPA', 'Campuran', SAINS),
    [wali, 'Fikih', 8, 'Sujud tilawah', 'Sujud tilawah disunahkan ketika …', ['Membaca atau mendengar ayat sajdah', 'Lupa jumlah rakaat salat', 'Mendapat nikmat besar', 'Selesai salat wajib'], 0, 'Lupa rakaat = sujud sahwi; mendapat nikmat = sujud syukur.', 'ai'],
    [teachers[2], 'Bahasa Inggris', 8, 'Simple past tense', 'She … to school yesterday.', ['go', 'goes', 'went', 'gone'], 2, '“Yesterday” menandakan simple past, jadi dipakai verb 2: went.', 'ai'],
    [teachers[3], 'Bahasa Indonesia', 7, 'Teks berita', 'Unsur berita yang menjelaskan waktu kejadian adalah …', ['Apa', 'Siapa', 'Kapan', 'Di mana'], 2, null, 'manual'],
    [teachers[4], 'Informatika', 9, 'Keamanan internet', 'Kata sandi yang paling kuat adalah …', ['12345678', 'namaku2010', 'B!ru-Kuda7_Laut', 'password'], 2, 'Panjang dan memadukan huruf, angka, serta simbol.', 'manual'],
    [guru, 'Matematika', 9, 'Aritmetika sosial', 'Pedagang membeli 20 kg jeruk seharga Rp300.000 dan menjualnya Rp18.000 per kg. Tentukan untung atau rugi beserta persentasenya.', null, null, 'Penjualan 20 × 18.000 = Rp360.000. Untung Rp60.000, yaitu 60.000/300.000 × 100% = 20%.', 'manual'],
    [guru, 'Matematika', 8, 'Teorema Pythagoras', 'Tangga sepanjang 5 m disandarkan ke tembok. Jarak kaki tangga ke tembok 3 m. Berapa tinggi tembok yang dicapai tangga?', null, null, '√(5² − 3²) = √16 = 4 m.', 'ai'],
    [wali, 'IPA', 8, 'Sistem pencernaan', 'Jelaskan perbedaan pencernaan mekanik dan kimiawi beserta contohnya.', null, null, 'Mekanik: makanan diperkecil tanpa mengubah zatnya (mengunyah). Kimiawi: zat dipecah oleh enzim (amilase memecah amilum).', 'manual'],
    [wali, 'IPA', 7, null, 'Mengapa es mengapung di atas air?', null, null, null, 'manual'], // tanpa topik & kunci
  ];
  for (const [i, [owner, mapel, grade, topic, body, options, correct, answer, source]] of BANK.entries()) {
    await c.query(
      `INSERT INTO bank_questions (school_id,subject_id,grade_level,type,body,options,correct_index,answer,topic,source,created_by,created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now() - $12 * interval '1 hour')`,
      [sid, subjects.find((s) => s.name === mapel).id, grade, options ? 'pilihan_ganda' : 'esai', body, options, correct, answer, topic, source, owner, BANK.length - i]);
  }
  await c.query(`INSERT INTO bank_questions (school_id,subject_id,grade_level,type,body,options,correct_index,created_by)
                 VALUES ($1,$2,10,'pilihan_ganda','Nilai dari ²log 32 adalah …',ARRAY['3','4','5','6','8'],2,$3)`, [sma, smaMath, dua]);

  // ---------- Audit: jejak yang cocok dengan keadaan di atas ----------
  const id = (name) => allClasses.find((k) => k.name === name).id;
  const AUDIT = [ // [pelaku, aksi, objek, id objek, detail, jam yang lalu]
    ['operator@demo.id', 'master.students_imported', 'student', null, { added: 252, total: 252, placed: 252 }, 240],
    ['operator@demo.id', 'rbac.role_granted', 'user', pembina, { role: 'pembina_ekskul' }, 230],
    ['guru@demo.id', 'grade.saved', 'class', id('VIII B'), { subjectId: sub.Matematika.id, changed: 155, cleared: 0 }, 170],
    ['waka@demo.id', 'grade.unlock', 'class', id('IX A'), { subjectId: sub.Matematika.id, reason: 'Salah input nilai PTS' }, 160],
    ['guru01@demo.id', 'report.submitted', 'class', id('VII A'), { students: 28 }, 96],
    ['kepsek@demo.id', 'report.approved', 'class', id('VII A'), { students: 28 }, 72],
    ['operator@demo.id', 'report.published', 'class', id('VII A'), { students: 28 }, 48],
    ['kepsek@demo.id', 'report.returned', 'class', id('IX A'), { students: 28, reason: 'Catatan wali kelas belum lengkap' }, 30],
    ['ortu@demo.id', 'authz.denied', 'role:manage', null, {}, 5],
  ];
  for (const [email, action, entity, entityId, detail, hours] of AUDIT) {
    await c.query(`INSERT INTO audit_logs (school_id,actor_id,action,entity,entity_id,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6, now() - $7 * interval '1 hour')`,
                  [sid, await idOf(email), action, entity, entityId, detail, hours]);
  }

  // Periksa diri: rapor yang sudah diajukan/terbit wajib memenuhi syarat aplikasi (semua mapel final, tanpa nilai kosong).
  const bad = (await one(
    `SELECT (SELECT count(*) FROM assessments a JOIN class_members m ON m.class_id=a.class_id
               LEFT JOIN grades g ON g.assessment_id=a.id AND g.student_id=m.student_id
              WHERE a.class_id = ANY($1::uuid[]) AND g.id IS NULL)
          + (SELECT count(*) FROM teaching_assignments t WHERE t.class_id = ANY($1::uuid[])
                AND NOT EXISTS (SELECT 1 FROM grade_finalizations f WHERE f.class_id=t.class_id AND f.subject_id=t.subject_id)) AS n`,
    [at('published', 'approved', 'submitted', 'final')])).n;
  if (Number(bad) !== 0) throw new Error(`Skenario tidak konsisten: ${bad} nilai kosong/mapel belum final`);
}

const total = (await one(`SELECT count(*)::int AS n FROM students WHERE school_id=$1`, [sid])).n;
console.log(`Data uji: ${allClasses.length} kelas, ${subjects.length} mapel, ${TEACHERS.length + 2} guru, ${total} siswa.`);
console.log(`Selesai. Kata sandi semua akun demo: ${PASSWORD}`);
console.log('operator@demo.id · waka@demo.id · kepsek@demo.id (ketiganya wajib MFA) · guru@ · wali@ · bk@ · pembina@ · siswa@ · ortu@ · guru01–guru12@ · duasekolah@demo.id');
await c.end();
