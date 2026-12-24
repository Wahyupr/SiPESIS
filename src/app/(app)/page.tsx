import Link from 'next/link';
import { percent } from '@/lib/activity';
import { guardPage } from '@/lib/rbac/guard';
import { NAV } from '@/lib/rbac/routes';
import { can, navFor } from '@/lib/rbac/policy';
import { withTenant } from '@/lib/db';
import { greeting } from '@/lib/greeting';
import { getMe } from '@/lib/me';
import { StatusMark } from '@/components/bubbles';
import { Icon } from '@/components/icon';
import { SkinArt } from '@/components/skin-art';
import { Dashboard, loadDashboard, seesDashboard } from './dashboard';
import { loadGradeRows } from './penilaian/rows';

const ROLE_LABEL: Record<string, string> = {
  operator: 'Operator Sekolah', waka_kurikulum: 'Waka Kurikulum', kepala_sekolah: 'Kepala Sekolah/Madrasah',
  guru_mapel: 'Guru Mapel', wali_kelas: 'Wali Kelas', guru_bk: 'Guru BK', pembina_ekskul: 'Pembina Ekskul',
  siswa: 'Siswa', orang_tua: 'Orang Tua/Wali',
};

const HINT: Record<string, string> = {
  '/penilaian': 'Nilai per kelas dan mata pelajaran.',
  '/rapor': 'Lihat dan cetak rapor per semester.',
  '/ekskul': 'Isi anggota dan nilai ekstrakurikuler binaan.',
  '/kuis': 'Kuis satu kelas bareng-bareng di layar proyektor.',
  '/bank-soal': 'Soal pilihan ganda dan esai, tulis sendiri atau buat dengan AI.',
  '/admin/data': 'Tahun ajaran, mapel, kelas, dan siswa.',
  '/admin/pengguna': 'Beri peran, buat akun, atur penugasan mengajar.',
  '/admin/audit': 'Jejak perubahan dan akses yang ditolak.',
};

export default async function Home() {
  const ctx = await guardPage();
  const me = await getMe(ctx.userId);
  const schoolName = me.schools.find((s) => s.school_id === ctx.schoolId)?.school_name ?? '';
  const firstName = me.fullName.split(/\s+/)[0] ?? '';
  const today = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());

  const head = (
    <>
      <h1>{greeting()}, {firstName}</h1>
      <dl className="ident">
        <div><dt>Tanggal</dt><dd>{today}</dd></div>
        <div><dt>Sekolah</dt><dd>{schoolName}</dd></div>
        <div><dt>Peran</dt><dd>{ctx.roles.map((r) => ROLE_LABEL[r.key] ?? r.key).join(', ')}</dd></div>
      </dl>
    </>
  );

  // Belum ada kelas di tahun ajaran aktif: jatuh ke beranda biasa dengan petunjuk pengisian.
  const dash = seesDashboard(ctx) ? await loadDashboard(ctx) : null;
  if (dash) return <Dashboard ctx={ctx} data={dash}>{head}</Dashboard>;

  // Angka sekolah hanya untuk peran yang punya akses seluruh sekolah; RLS membatasi ke sekolah aktif.
  const counts = seesDashboard(ctx)
    ? await withTenant(ctx.schoolId, async (q) => (await q.query<{ kelas: number; siswa: number; pengguna: number }>(
        `SELECT (SELECT count(*)::int FROM classes) AS kelas,
                (SELECT count(*)::int FROM students) AS siswa,
                (SELECT count(DISTINCT user_id)::int FROM user_roles) AS pengguna`)).rows[0])
    : null;

  // Yang dikerjakan guru setiap hari: nilai kelas-mapelnya sendiri di tahun ajaran aktif.
  const mine = can(ctx, 'grade:write')
    ? (await loadGradeRows(ctx)).filter((x) => !x.year && can(ctx, 'grade:write', { schoolId: ctx.schoolId, classId: x.class_id, subjectId: x.subject_id }))
    : [];
  const links = navFor(ctx, NAV).filter((n) => n.href !== '/');
  const empty = counts && counts.kelas === 0 && counts.siswa === 0;

  return (
    <>
      <section className="card hero"><SkinArt at="hero" /><div className="hero-main">{head}</div></section>

      {counts && (
        <section aria-label="Ringkasan" className="stats">
          <div><span>Kelas</span><b>{counts.kelas}</b></div>
          <div><span>Siswa</span><b>{counts.siswa}</b></div>
          <div><span>Pengguna</span><b>{counts.pengguna}</b></div>
        </section>
      )}

      {empty && (
        <p className="emptynote">
          Sekolah ini belum memiliki kelas atau siswa.{' '}
          {can(ctx, 'master_data:manage') ? <>Mulai dari <Link href="/admin/data">Data master</Link>.</> : 'Hubungi operator sekolah.'}
        </p>
      )}

      {mine.length > 0 && (
        <section className="card" aria-labelledby="nilai-saya">
          <h2 id="nilai-saya">Nilai yang Anda isi <span className="count">{mine.length}</span></h2>
          <ol className="answers">
            {mine.map((x) => (
              <li key={`${x.class_id}:${x.subject_id}`}>
                <Link href={`/penilaian/${x.class_id}/${x.subject_id}`}>
                  <strong>{x.class_name}</strong>
                  <span className="answers-who">{x.subject_name}<small>{x.total > 0 ? `${x.filled} dari ${x.total} nilai terisi` : 'Belum ada kolom penilaian'}</small></span>
                  <span className="bar" aria-hidden="true"><i style={{ width: `${percent(x.filled, x.total)}%` }} /></span>
                  <span className="answers-n">{percent(x.filled, x.total)}%</span>
                  <StatusMark status={x.final ? 'published' : 'draft'}>{x.final ? 'Final' : 'Draf'}</StatusMark>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {links.length > 0 && (
        <section aria-labelledby="mulai">
          <h2 id="mulai" className="sectionhead">Mulai dari sini</h2>
          <div className="linkgrid">
            {links.map((n) => (
              <Link key={n.href} href={n.href} className="card linkcard">
                <span className="navbubble"><Icon name={n.icon} /></span>
                <strong>{n.label}</strong>
                <span>{HINT[n.href] ?? ''}</span>
                <Icon name="arrow" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
