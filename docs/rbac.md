# RBAC Sistem Penilaian Siswa

Hak akses = **role** (apa yang boleh dilakukan) × **scope** (atas data yang mana).
Satu user boleh memegang banyak role di satu sekolah (mis. guru + wali kelas + operator di madrasah kecil); hak efektifnya adalah gabungan semua role.

## Lapisan pertahanan

| Lapis | Mekanisme | Mencegah |
| --- | --- | --- |
| 1. Server Action / Route Handler | `requirePermission(permission, resource)` | Akses tanpa hak, akses data di luar penugasan |
| 2. Postgres RLS | `app.school_id` per transaksi (`withTenant`) | Kebocoran antar sekolah akibat bug query |
| 3. Kunci nilai | Cek finalisasi sebelum tulis | Perubahan nilai setelah final tanpa izin |
| 4. Audit | `audit_logs` (`authz.denied`, `grade.unlock`, dst.) | Penyangkalan, investigasi |

Menyembunyikan menu/tombol di UI lewat `can()` hanya untuk kenyamanan; keputusan keamanan selalu di server.

## Matriks role × hak

`A` = semua data sekolah · `T` = kelas+mapel yang diampu · `W` = kelas perwalian · `E` = ekskul binaan · `O` = diri sendiri · `C` = anak

| Hak | Operator | Waka Kur. | Kepsek | Guru Mapel | Wali Kelas | Guru BK | Pembina Ekskul | Siswa | Orang Tua |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| master_data:manage | A | | | | | | | | |
| user:manage, role:manage | A | | | | | | | | |
| assessment_plan:read | A | A | | T | | | | | |
| assessment_plan:write | | A | | T | | | | | |
| assessment_policy:manage | | A | | | | | | | |
| grade:read | A | A | A | T | W | | | O | C |
| grade:write | | | | T | | | | | |
| grade:finalize | | | | T | | | | | |
| grade:unlock | | A | | | | | | | |
| remedial:manage | | | | T | | | | | |
| attendance:write, homeroom_note:write, kokurikuler:write | | | | | W | | | | |
| behavior_note:write | | | | | | A | | | |
| extracurricular:write | | | | | | | E | | |
| report:read | A | A | A | | W | | | O | C |
| report:submit | | | | | W | | | | |
| report:approve | | | A | | | | | | |
| report:export | A | | A | | W | | | | |
| dashboard:progress | | A | A | | W | | | | |
| analytics:read | | A | A | T | | A | | | |
| notification:send | | A | | | W | | | | |
| audit:read | A | A | A | | | | | | |
| quiz:manage (kuis kelas & bank soal, tidak masuk nilai) | | | | A | A | A | A | | |

Operator, Waka Kurikulum, dan Kepala Sekolah ditandai `requires_mfa`.

## Alur 1 — Setiap request

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as Server Action
  participant G as requirePermission
  participant R as Redis
  participant P as Postgres
  U->>A: saveGrades(classId, subjectId, tabel nilai)
  A->>G: requirePermission('grade:write', resource)
  G->>G: getSession() -> userId, schoolId, mfaVerified
  alt aksi sensitif (finalize, unlock, kelola role, approve)
    G->>P: loadFromDb (lewati cache)
  else aksi biasa
    G->>R: GET authz:school:user (TTL 60 dtk)
    R-->>G: hit / miss
    G->>P: (bila miss) effective_permissions + penugasan
    G->>R: SET (TTL 60 dtk)
  end
  G->>G: can(ctx, permission, resource)
  alt ditolak
    G->>P: INSERT audit_logs 'authz.denied'
    G-->>U: 403 FORBIDDEN
  else diizinkan
    G-->>A: AuthzContext
    A->>P: withTenant(): SET LOCAL app.school_id, cek kunci nilai, tulis
    A-->>U: OK
  end
```

## Alur 2 — Memberi / mencabut hak

1. Operator membuka **Pengaturan → Pengguna** dan memberi role (`user_roles`). Butuh `role:manage` (selalu data segar, bukan cache).
2. Untuk guru mapel/wali kelas, operator juga mengisi **penugasan** (`teaching_assignments`, `homeroom_assignments`). Role tanpa penugasan = tidak bisa mengakses data apa pun (scope `assigned_*` kosong).
3. Trigger DB menaikkan `users.authz_version`; aplikasi memanggil `invalidateAuthz()` sehingga cache Redis dibuang. Paling lambat 60 detik hak lama hilang bila invalidasi terlewat, dan seketika untuk aksi sensitif.
4. Perubahan dicatat di `audit_logs` (`rbac.role_granted`, `rbac.role_revoked`).
5. Guru pengganti: beri `user_roles.expires_at`, hak habis otomatis.

## Alur 3 — Siklus nilai & rapor

```mermaid
stateDiagram-v2
  [*] --> Draf: guru mapel grade:write (T)
  Draf --> Final: guru mapel grade:finalize (T)
  Final --> Draf: waka kurikulum grade:unlock (A) + alasan + audit
  Final --> RaporDiajukan: wali kelas report:submit (W)
  RaporDiajukan --> Disetujui: kepala sekolah report:approve (A)
  RaporDiajukan --> Final: ditolak, kembali ke wali kelas
  Disetujui --> Terbit: report:export (W / operator / kepsek)
  Terbit --> [*]
```

Nilai yang sudah final tidak bisa diubah oleh pemiliknya; hanya `grade:unlock` (waka kurikulum) yang membuka, dengan alasan wajib dan jejak audit.

## Alur 4 — Orang tua & siswa

- Orang tua dan siswa login dengan email + kata sandi. Hak `child` hanya berlaku untuk anak di `guardianships` yang **sudah ada `consented_at`** (persetujuan UU PDP). Tanpa persetujuan, tidak ada data yang terlihat.
- Siswa memakai scope `own` lewat `students.user_id`.
- Operator menghubungkannya di Data master → Siswa: ikon akun per siswa, atau **Akun sekelas** (unduh daftar Excel satu kelas, isi email, unggah). Aturannya ada di `src/lib/accounts.ts`: akun orang tua boleh dipakai beberapa anak dan boleh milik guru, akun siswa hanya untuk satu siswa, akun sekolah lain ditolak. Persetujuan dicatat operator; melepas akun langsung menghentikan aksesnya.

## Memakai di kode

```ts
// Server Action / Route Handler
const ctx = await requirePermission('grade:write', { schoolId, classId, subjectId, studentId });

// Daftar: pakai filter, jangan cek satu per satu
const f = listFilter(ctx, 'grade:read'); // all | none | restricted{teaching, classIds, studentIds}

// Komponen UI (hanya untuk menyembunyikan tombol)
can(ctx, 'report:approve')
```

## Penerapan di Next.js (App Router)

| Lapis | Berkas | Tugas |
| --- | --- | --- |
| Gerbang Edge | `src/middleware.ts` | Hanya memastikan ada sesi valid (JWT HS256, cookie httpOnly). Tidak mengakses DB. |
| Sesi | `src/lib/auth/session*.ts`, `src/app/api/auth/*`, `src/app/ganti-sandi` | Login (bcrypt, pembatas laju, anti-enumerasi), MFA TOTP, pindah sekolah, logout. Kata sandi buatan operator (akun baru atau reset) menandai `users.must_change_password` (migrasi 011): `getAuthz` menolak semua halaman dan aksi sampai pemiliknya membuat yang baru di `/ganti-sandi`, sesudah MFA |
| Otorisasi | `src/lib/rbac/{policy,loader,guard}.ts` | `can`, `listFilter`, cache Redis 60 dtk, `guardPage`, `requirePermission` |
| Halaman | `src/app/(app)/**` | Setiap halaman memanggil `guardPage(permission, resource?)`; menu disaring dari `NAV` |
| Admin | `src/app/(app)/admin/pengguna` | Beri/cabut peran, buat pengguna, penugasan mengajar, wali kelas. Kelola akun (`user:manage`): nonaktifkan/aktifkan, reset kata sandi, reset MFA; ditolak untuk akun sendiri, admin platform, dan akun yang juga dipakai sekolah lain. Audit `user.*` |
| Pengaturan | `src/app/(app)/akun` | Semua peran memilih tema tampilan (cookie `tema`, berlaku per browser, termasuk halaman masuk) dan mengganti kata sandinya sendiri (kata sandi lama wajib; perangkat lain dikeluarkan) |
| Data master | `src/app/(app)/admin/data/**` | Tahun ajaran, mapel, kelas (+anggota, pilih banyak sekaligus), siswa (+impor Excel dari template `/admin/data/siswa/template`, atau tempel teks; +akun siswa dan orang tua, butuh `user:manage` dan `role:manage`, daftar Excel `/admin/data/siswa/akun?kelas=…`, audit `student.*`), kenaikan kelas per kelas ke tahun ajaran berikutnya (`/admin/data/kenaikan`, tujuan bisa berbeda per siswa: penjurusan ke beberapa kelas atau tinggal kelas, kelas baru dibuat sekaligus, nama yang tinggal kelas dicatat di audit, aman diulang; lulus = tingkat 9 untuk SMP/MTs, 12 untuk SMA/MA/SMK). Daftar punya pencarian, filter, dan halaman (20 baris). Hak `master_data:manage`; siswa, mapel, dan kelas bisa diubah namanya (audit mencatat nilai lama dan baru); data yang sudah terpakai (nilai, anggota, penilaian) tidak bisa dihapus. Semua aksi lewat `src/lib/action-runner.ts` dan tercatat di audit (`master.*`) |
| Kuis kelas (main bareng) | `src/app/(app)/kuis/**`, `src/components/quiz/**` | Guru (`quiz:manage`) membuat kuis lalu memutarnya di satu layar (proyektor) di `/kuis/[id]/main`; satu kelas menjawab bersama, tanpa HP, PIN, atau akun siswa. Soal (termasuk kunci) hanya dikirim ke browser pemilik kuis; permainan berjalan di browser tanpa sesi atau polling. Tabel `quiz_sessions`/`quiz_players`/`quiz_answers` dan fungsi `quiz_find_session`/`quiz_player_ctx` dari migrasi 006 tidak dipakai lagi |
| Input nilai | `src/app/(app)/penilaian/**`, `src/lib/grades.ts` | Rencana penilaian (kolom: nama, jenis, bobot, KKTP bila dipakai; `assessment_plan:write`), tabel nilai siswa × kolom (`grade:write`, simpan sekaligus, hanya sel yang berubah ditulis, sel kosong = hapus), isi dari Excel (unduh `/penilaian/<kelas>/<mapel>/excel`, atau tempel kolom dari file sendiri; isinya masuk ke tabel di layar untuk diperiksa dan baru tersimpan lewat Simpan nilai; sel kosong di file dilewati), remedial (`remedial:manage`, migrasi 012: nilai di bawah KKTP muncul di kartu Remedial; `grades.value` tetap nilai awal, `grades.remedial` terpisah, dan yang dipakai di nilai akhir, rapor, dan dasbor adalah yang tertinggi: `usedScore`, di SQL `GREATEST(value, remedial)`), finalisasi (`grade:finalize`, wajib lengkap + konfirmasi) dan buka kunci (`grade:unlock`, alasan wajib, audit `grade.unlock`). Simpan nilai/kolom dan finalisasi memakai `pg_advisory_xact_lock` per kelas+mapel agar tidak saling balap. Kolom yang sudah berisi nilai tidak bisa dihapus |
| Bank soal | `src/app/(app)/bank-soal/**`, `src/lib/{questions,ai}.ts`, migrasi 007 | Soal pilihan ganda (2–5 pilihan) atau esai per mapel + tingkat kelas, ditulis manual atau dibuat AI (`AI_BASE_URL`/`AI_API_KEY`/`AI_MODEL`, format Anthropic Messages API; yang dikirim hanya mapel, kelas, jenis, jumlah, topik). Keluaran AI divalidasi (`cleanGenerated`) dan diberi lencana AI. Hak `quiz:manage`; semua guru melihat, hanya pembuat yang menghapus; pembuatan AI dibatasi 20×/jam per guru (butuh Redis) |
| Rapor | `src/app/(app)/rapor/**`, `src/lib/{report,report-data}.ts` | Nilai akhir per mapel = rata-rata berbobot semua kolom (dengan nilai remedial bila lebih tinggi), dibulatkan (.5 ke atas). Deskripsi capaian otomatis dari kolom formatif/sumatif tertinggi ("Menunjukkan penguasaan yang baik dalam …") dan terendah ("Perlu peningkatan dalam …"), jadi nama kolom sebaiknya nama materi. Halaman kelas berisi status mapel + leger. Alur per kelas: ajukan (`report:submit`, wajib semua mapel final dan tanpa nilai kosong) → setujui (`report:approve`) → terbit (`report:export`, baru terlihat siswa/orang tua) ; kepsek bisa mengembalikan ke draf dengan alasan. Selama rapor diajukan/disetujui/terbit, buka kunci nilai ditolak (kunci advisori per kelas mencegah balapan). Cetak lewat dialog cetak browser (`/rapor/<kelas>/cetak` satu siswa per halaman); rapor yang belum disetujui bertanda DRAF. Audit `report.*`. Wali kelas mengisi ketidakhadiran (sakit/izin/tanpa keterangan, rekap hari per semester) dan catatan wali kelas di halaman rapor kelas (`attendance:write` + `homeroom_note:write`, kolom di `reports`, migrasi 008); terkunci setelah diajukan |
| Ekstrakurikuler | `src/app/(app)/ekskul/**`, `admin/data/ekskul`, migrasi 008 | Operator mengisi daftar ekskul (Data master) dan menugaskan pembina (Pengguna & peran, peran Pembina Ekskul wajib). Pembina (`extracurricular:write`, scope ekskul binaan) menambah anggota dari siswa yang berkelas di tahun ajaran aktif, lalu mengisi predikat (Sangat Baik/Baik/Cukup/Kurang) + keterangan. Nilai ekskul siswa yang rapornya sudah diajukan terkunci. Ekskul yang punya anggota atau pembina tidak bisa dihapus. Audit `ekskul.*` |
| UI klien | `src/components/authz.tsx` | `<Can>` / `useCan()` hanya untuk menyembunyikan elemen |
| Tampilan | `src/app/globals.css`, `src/app/tema/*.css`, `src/lib/skins.ts`, `src/components/{action-form,pending-button,modal,motion}.tsx` | `globals.css` = dasar dan tema bawaan "Kertas ujian"; warna terang dan gelap ada di bagian token paling atas. Tema lain (`ijazah`, `gunung`, `papan`) hanya menimpanya di layar, jadi hasil cetak sama di semua tema; cara menambah tema ada di `src/lib/skins.ts`. Formulir aksi memakai `<ActionForm>` + `<PendingButton>`: bulatan terarsir selama diproses, lalu ✓ atau ✕; `confirm` untuk bertanya dulu. Komponen klien menerima aksi server sebagai prop, jangan mengimpornya dari `actions.ts`. Jangan menambah `loading.tsx` selama masih di Next 15.5 (alasannya di `src/app/(app)/layout.tsx`) |

Aturan yang dipaksakan di kode:

- Server Action bisa dipanggil siapa pun yang tahu ID action-nya, jadi **setiap action memanggil `requireSchoolPermission`**; menyembunyikan form tidak cukup.
- Pencabutan peran ditolak bila itu peran terakhir pengguna (kecuali ia masih punya peran di sekolah lain) atau pengguna mencabut perannya sendiri.
- Penugasan hanya bisa menunjuk kelas/mapel sekolah aktif (dipaksa RLS) dan hanya untuk pengguna ber-peran sesuai.
- Redis hanya cache. Bila Redis mati, otorisasi tetap berjalan dari Postgres (tanpa cache, tanpa pembatas laju).

## Menjalankan

```bash
cp .env.example .env            # isi SESSION_SECRET (>= 32 karakter)
docker compose up -d            # Postgres + Redis
npm install
npm run db:migrate              # migrasi 001, 003 + seed RBAC (idempotent)
npm run db:seed-dev             # data demo + skenario uji semua fitur (lihat di bawah); kata sandi Password123!
npm run dev
npm test                        # tes policy
```

Tanpa Docker: `npm run dev:demo` (Postgres tertanam di `.pglite/`, login dilewati, ganti peran lewat "Lihat sebagai"). Untuk melihat halaman masuk, setel `DEV_AUTH_BYPASS=0` dulu.
Mulai dari nol: hentikan server, hapus folder `.pglite`, jalankan lagi.

### Data uji

Skenario dibuat sekali per database (penanda `demo.scenario_seeded` di `audit_logs`), jadi hasil uji coba tidak tertimpa saat seed diulang.
`db:seed-dev` membaca `.env.local`: pastikan isinya bukan database produksi.

| Akun (`@demo.id`) | Untuk menguji |
| --- | --- |
| `operator`, `waka`, `kepsek` | Data master, buka kunci nilai, persetujuan rapor. Wajib MFA: login pertama diarahkan ke `/mfa` untuk mendaftarkan kunci TOTP |
| `guru` | Matematika VIII B (lengkap, ada nilai di bawah KKTP 75 untuk uji remedial, siap difinalkan) dan VIII C (ada nilai kosong, finalisasi ditolak); 3 kuis, satu tanpa soal |
| `wali` | Wali VIII B + guru IPA/Fikih |
| `bk`, `pembina` | Kuis dan bank soal; pembina juga Pramuka (dinilai semua) dan PMR (sebagian belum) |
| `siswa` | Citra (VIII B): rapor semester lalu sudah terbit |
| `ortu` / `ortu2` | Dua anak dengan rapor terbit / belum memberi persetujuan, jadi tidak melihat apa pun |
| `guru01`–`guru12` | Guru mapel; `guru01`–`guru07` juga wali kelas, `guru12` juga pembina Futsal |
| `duasekolah` | Guru di dua sekolah (MTs + SMA): pindah sekolah dan isolasi data |
| `nonaktif`, `pengganti` | Login ditolak: akun nonaktif, masa peran habis |

| Kelas 2026/2027 smt 1 | Keadaan |
| --- | --- |
| VII A / VII B / VII C | Rapor terbit / disetujui (siap terbit) / diajukan (menunggu kepsek) |
| VIII A, IX A | Semua mapel final, rapor masih draf |
| VIII B | Tinggal Matematika yang belum final. Urutan uji: `guru` finalkan → `wali` ajukan → `kepsek` setujui → `operator` terbitkan → `ortu` melihat |
| VIII C, IX B | Nilai belum lengkap |
| IX C | Kosong, untuk uji dari nol |

Tahun 2025/2026 semester 2 berisi rapor terbit; 2026/2027 semester 2 dan 2027/2028 kosong sebagai tujuan kenaikan kelas. 15 siswa ber-NISN dan 1 siswa tanpa NISN belum punya kelas.

### Supabase

Migrasi `004_app_role_and_hardening.sql` menyiapkan Supabase:

1. **Role `app_user`** tanpa `BYPASSRLS`. Role `postgres` bawaan Supabase *melewati RLS*; bila aplikasi memakainya, isolasi antar sekolah mati diam-diam. Aplikasi wajib memakai `app_user`; `postgres` hanya untuk migrasi.
2. **Hak `anon`/`authenticated` dicabut** dari semua tabel dan fungsi di `public`. Tanpa ini, Data API Supabase mengekspos `users` (`password_hash`, `mfa_secret`) lewat anon key.
3. **RLS aktif di semua tabel**; `permissions` dan `role_permissions` baca-saja bagi aplikasi.

Urutan pertama kali:

```bash
# 1. isi .env.local (lihat .env.example): DATABASE_URL_ADMIN, DATABASE_URL, DATABASE_SSL=require, SESSION_SECRET
npm run db:migrate                 # memakai DATABASE_URL_ADMIN
# 2. di SQL Editor Supabase (sekali): ALTER ROLE app_user WITH PASSWORD '<kata-sandi-kuat>';
# 3. isi DATABASE_URL dengan app_user.<project-ref>, lalu: npm run dev / deploy
```

Akun Operator pertama (belum ada akun sama sekali setelah migrasi):

```bash
npm run db:create-admin      # interaktif; kata sandi min. 12 karakter, diketik tersembunyi
```

Skrip membuat sekolah (jenjang SMP, MTS, SMA, MA, atau SMK; SMK butuh migrasi 010) atau memakai yang bernama sama tanpa mengubah jenjangnya, lalu satu akun Operator. Login pertama akan meminta pendaftaran MFA. Akun lain dibuat dari halaman **Pengguna & peran**.

Setelah migrasi, jalankan **Security Advisor** di dashboard Supabase dan pastikan tidak ada temuan "RLS disabled" / "SECURITY DEFINER exposed".
Pooler transaksi (6543) aman dipakai: seluruh `set_config('app.school_id', …, true)` berada di dalam transaksi (`withTenant`).

**Produksi:** jangan jalankan `db:seed-dev`; akun pertama dibuat lewat SQL/skrip terpisah dengan kata sandi kuat.

## Hasil pengujian

Diuji end-to-end (build produksi + Postgres WASM) dengan curl:

- Tanpa sesi: halaman dialihkan ke `/login`, `/api/me` 401.
- Guru mapel hanya melihat kelas+mapel miliknya; membuka kelas/mapel lain dialihkan ke `/forbidden` dan tercatat `authz.denied`.
- Wali kelas melihat semua mapel di kelas perwaliannya; orang tua hanya anaknya; keduanya ditolak di `/admin/*`.
- Operator tanpa MFA diarahkan ke `/mfa`; kode salah ditolak, kode benar membuka akses.
- Server action: guru yang memakai ID action operator ditolak (peran tidak berubah); pemberian/pencabutan peran oleh operator langsung berlaku.

Belum teruji: Redis sungguhan (diuji dalam keadaan mati, jalur fallback), RLS lewat aplikasi (pengujian memakai superuser; RLS diuji terpisah di level SQL), dan browser (hanya HTTP).

## Belum dicakup

- KKTP hanya dipakai di input nilai, tidak dicetak di rapor; aturan remedial tingkat sekolah (mis. batas nilai) dan pengayaan belum ada. Deskripsi capaian belum bisa diedit guru. Presensi hanya rekap jumlah hari (belum absensi harian). Anggota ekskul diisi per semester (belum ada salin dari semester lalu). Persentase per jenis penilaian (mis. PAS 30%) belum ada: rumus nilai akhir memakai bobot kolom (`assessment_policy:manage` belum dipakai).
- Login orang tua lewat OTP WhatsApp belum dibuat; sementara memakai email + kata sandi. Aplikasi tidak mengirim email, jadi kata sandi awal dibagikan sekolah sendiri.
- Cookie sesi berupa JWT 8 jam yang memuat `users.session_version` (migrasi 009). `getSession` mencocokkannya ke database tiap request, jadi nonaktif, reset, dan ganti kata sandi langsung mengeluarkan semua sesi lama. Satu perangkat saja belum bisa dicabut sendiri.
