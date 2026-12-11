import Link from 'next/link';
import { guardPage } from '@/lib/rbac/guard';
import { NAV } from '@/lib/rbac/routes';
import { can } from '@/lib/rbac/policy';
import { withTenant } from '@/lib/db';
import { getMe } from '@/lib/me';

const ROLE_LABEL: Record<string, string> = {
  operator: 'Operator Sekolah', waka_kurikulum: 'Waka Kurikulum', kepala_sekolah: 'Kepala Sekolah/Madrasah',
  guru_mapel: 'Guru Mapel', wali_kelas: 'Wali Kelas', guru_bk: 'Guru BK', pembina_ekskul: 'Pembina Ekskul',
  siswa: 'Siswa', orang_tua: 'Orang Tua/Wali',
};

const HINT: Record<string, string> = {
  '/penilaian': 'Isi dan tinjau nilai per kelas dan mata pelajaran.',
  '/rapor': 'Lihat, ajukan, dan terbitkan rapor.',
  '/ekskul': 'Isi anggota dan nilai ekstrakurikuler binaan.',
  '/kuis': 'Kuis seru satu kelas lewat PIN, tanpa login siswa.',
  '/bank-soal': 'Soal pilihan ganda dan esai, tulis sendiri atau buat dengan AI.',
  '/admin/data': 'Tahun ajaran, mapel, kelas, dan siswa.',
  '/admin/pengguna': 'Beri peran, buat akun, atur penugasan mengajar.',
  '/admin/audit': 'Jejak perubahan dan akses yang ditolak.',
};

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date()));
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
}

export default async function Home() {
  const ctx = await guardPage();
  const me = await getMe(ctx.userId);
  const schoolName = me.schools.find((s) => s.school_id === ctx.schoolId)?.school_name ?? '';
  const firstName = me.fullName.split(/\s+/)[0] ?? '';
  const today = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());

  const a = ctx.assignments;
  const schoolWide = ctx.grants.some((g) => g.scope === 'all');

  // Angka sekolah hanya untuk peran yang punya akses seluruh sekolah; RLS membatasi ke sekolah aktif.
  const counts = schoolWide
    ? await withTenant(ctx.schoolId, async (q) => (await q.query<{ kelas: number; siswa: number; pengguna: number }>(
        `SELECT (SELECT count(*)::int FROM classes) AS kelas,
                (SELECT count(*)::int FROM students) AS siswa,
                (SELECT count(DISTINCT user_id)::int FROM user_roles) AS pengguna`)).rows[0])
    : null;

  const tiles: { n: number; label: string }[] = counts
    ? [{ n: counts.kelas, label: 'Kelas' }, { n: counts.siswa, label: 'Siswa' }, { n: counts.pengguna, label: 'Pengguna' }]
    : [
        { n: a.teaching.length, label: 'Penugasan mengajar' },
        { n: a.homeroomClassIds.length, label: 'Kelas perwalian' },
        { n: a.extracurricularIds.length, label: 'Ekskul binaan' },
        { n: a.childStudentIds.length, label: 'Anak terhubung' },
      ].filter((t) => t.n > 0);

  const links = NAV.filter((n) => n.href !== '/' && (!n.permission || can(ctx, n.permission)));
  const empty = counts && counts.kelas === 0 && counts.siswa === 0;

  return (
    <>
      <header className="pagehead">
        <p className="eyebrow">{today}</p>
        <h1>{greeting()}, {firstName} <span className="wave" aria-hidden="true">👋</span></h1>
        <p className="lede">{schoolName}</p>
        <div className="roles">{ctx.roles.map((r) => <span key={r.key} className="pill">{ROLE_LABEL[r.key] ?? r.key}</span>)}</div>
      </header>

      {tiles.length > 0 && (
        <section aria-label="Ringkasan" className="tiles">
          {tiles.map((t) => (
            <div key={t.label} className="tile">
              <span className="tile-n">{t.n}</span>
              <span className="tile-l">{t.label}</span>
            </div>
          ))}
        </section>
      )}

      {empty && (
        <p className="emptynote">
          Sekolah ini belum memiliki kelas atau siswa.{' '}
          {can(ctx, 'master_data:manage') ? <>Mulai dari <Link href="/admin/data">Data master</Link>.</> : 'Hubungi operator sekolah.'}
        </p>
      )}

      {links.length > 0 && (
        <section aria-labelledby="mulai">
          <h2 id="mulai" className="sectionhead">Mulai dari sini</h2>
          <div className="linkgrid">
            {links.map((n) => (
              <Link key={n.href} href={n.href} className="linkcard">
                <strong>{n.label}</strong>
                <span>{HINT[n.href] ?? ''}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
