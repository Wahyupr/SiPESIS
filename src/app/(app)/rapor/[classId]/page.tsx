import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { percent } from '@/lib/activity';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { loadRapor, readiness } from '@/lib/report-data';
import { STATUS_LABEL, type ReportStatus } from '@/lib/report';
import { ActionForm } from '@/components/action-form';
import { StatusMark } from '@/components/bubbles';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { approveReports, publishReports, returnReports, saveExtras, submitReports } from '../actions';

export default async function RaporKelasPage({ params, searchParams }: {
  params: Promise<{ classId: string }>; searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { classId } = await params;
  const { ok, err } = await searchParams;
  if (!isUuid(classId)) notFound();
  const session = await getSession();
  if (!session) redirect('/login');
  const ctx = await guardPage('report:read', { schoolId: session.schoolId, classId });

  const d = await withTenant(ctx.schoolId, async (q) => {
    const r = await loadRapor(q, classId);
    return r && { r, ready: await readiness(q, classId) };
  });
  if (!d) notFound();
  const { r, ready } = d;

  const res = { schoolId: ctx.schoolId, classId };
  const n = Object.fromEntries((Object.keys(STATUS_LABEL) as ReportStatus[])
    .map((k) => [k, r.students.filter((s) => s.status === k).length])) as Record<ReportStatus, number>;
  const canSubmit = n.draft > 0 && can(ctx, 'report:submit', res);
  const canApprove = n.submitted > 0 && can(ctx, 'report:approve', res);
  const canPublish = n.approved > 0 && can(ctx, 'report:export', res);
  const canReturn = r.students.length > n.draft && can(ctx, 'report:approve', res);
  const canPrint = r.students.length > 0 && can(ctx, 'report:export', res);
  const canExtras = r.students.length > 0 && can(ctx, 'attendance:write', res) && can(ctx, 'homeroom_note:write', res);
  const blocker = ready.members === 0 ? 'kelas ini belum punya siswa'
    : ready.subjects === 0 ? 'belum ada mata pelajaran'
    : ready.open > 0 ? `${ready.open} mata pelajaran belum final`
    : ready.empty > 0 ? `${ready.empty} nilai masih kosong` : null;
  const ids = (<>
    <input type="hidden" name="classId" value={classId} />
    <input type="hidden" name="back" value={`/rapor/${classId}`} />
  </>);

  const avg = (id: string) => {
    const got = r.subjects.map((m) => r.results.get(`${id}:${m.id}`)?.score).filter((v): v is number => v != null);
    return got.length ? (got.reduce((x, y) => x + y, 0) / got.length).toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '—';
  };

  return (
    <>
      <Flash ok={ok} err={err} />
      <PageHead title={`Rapor ${r.class_name}`} back={{ href: '/rapor', label: 'Semua kelas' }}
                actions={canPrint && <Link className="btn" href={`/rapor/${classId}/cetak`}><Icon name="print" />Cetak semua</Link>}>
        {r.year} semester {r.semester}. Wali kelas: {r.wali ?? 'belum ditetapkan'}.
      </PageHead>

      <section className="card">
        <h2>Alur rapor</h2>
        {r.students.length === 0 ? <p className="emptynote">Kelas ini belum punya siswa.</p> : (
          <ol className="steps" aria-label="Jumlah rapor per status">
            {(Object.keys(n) as ReportStatus[]).map((k) => (
              <li key={k} style={{ '--p': `${percent(n[k], r.students.length)}%` } as React.CSSProperties}><StatusMark status={k} /><b>{n[k]}</b><small>siswa</small></li>
            ))}
          </ol>
        )}
        {(canSubmit || canApprove || canPublish) && (
          <div className="row">
            {canSubmit && <ActionForm action={submitReports}>{ids}<PendingButton pendingText="Mengajukan…" disabled={!!blocker}>Ajukan ke kepala sekolah</PendingButton></ActionForm>}
            {canApprove && <ActionForm action={approveReports}>{ids}<PendingButton pendingText="Menyetujui…">Setujui rapor</PendingButton></ActionForm>}
            {canPublish && (
              <ActionForm action={publishReports}>{ids}
                <PendingButton pendingText="Menerbitkan…" confirm={`Terbitkan ${n.approved} rapor ke siswa dan orang tua? Mereka langsung bisa membukanya.`}>Terbitkan ke siswa dan orang tua</PendingButton>
              </ActionForm>
            )}
            {canSubmit && blocker && <p className="hint">Belum bisa diajukan: {blocker}.</p>}
          </div>
        )}
        {canReturn && (
          <details className="fold">
            <summary>Kembalikan ke wali kelas</summary>
            <ActionForm action={returnReports} className="row">
              {ids}
              <label className="field grow">Alasan
                <input name="reason" minLength={5} maxLength={300} required placeholder="mis. nilai PAS Matematika perlu dicek ulang" />
              </label>
              <PendingButton className="btn danger" pendingText="Mengembalikan…">Kembalikan</PendingButton>
            </ActionForm>
          </details>
        )}
      </section>

      <section className="card">
        <h2>Leger nilai akhir <span className="count">{r.students.length}</span></h2>
        <div className="scroll">
          <table className="table grades ledger">
            <thead><tr>
              <th>Nama siswa</th>
              {r.subjects.map((m) => (
                <th key={m.id} title={m.teacher ? `Guru: ${m.teacher}` : undefined}>
                  {can(ctx, 'grade:read', { ...res, subjectId: m.id }) ? <Link href={`/penilaian/${classId}/${m.id}`}>{m.name}</Link> : m.name}
                  <StatusMark status={m.final ? 'published' : 'draft'}>{m.final ? 'Final' : 'Draf'}</StatusMark>
                </th>
              ))}
              <th>Rata-rata</th>
            </tr></thead>
            <tbody>
              {r.students.length === 0 && <tr><td colSpan={r.subjects.length + 2} className="emptycell">Kelas ini belum punya siswa.</td></tr>}
              {r.students.map((s, i) => (
                <tr key={s.id}>
                  <td><span className="no">{i + 1}</span><Link href={`/rapor/${classId}/${s.id}`}>{s.full_name}</Link></td>
                  {r.subjects.map((m) => <td key={m.id} data-label={m.name}>{r.results.get(`${s.id}:${m.id}`)?.score ?? <span className="muted">—</span>}</td>)}
                  <td data-label="Rata-rata"><b>{avg(s.id)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Klik nama siswa untuk membuka rapornya. Nilai akhir = rata-rata berbobot semua kolom penilaian mapel, dibulatkan.</p>
      </section>

      {canExtras && (
        <ActionForm action={saveExtras} className="card">
          {ids}
          <h2>Kehadiran dan catatan wali kelas</h2>
          <p className="hint">Jumlah hari tidak hadir selama semester ini. Rapor yang sudah diajukan tidak bisa diubah.</p>
          <div className="scroll">
            <table className="table grades extras">
              <thead><tr><th>Nama siswa</th><th>Sakit</th><th>Izin</th><th>Tanpa ket.</th><th>Catatan wali kelas</th></tr></thead>
              <tbody>
                {r.students.map((s, i) => {
                  const open = s.status === 'draft';
                  const day = (p: string, v: number, l: string) => open
                    ? <input name={`${p}:${s.id}`} type="number" min={0} max={200} step={1} defaultValue={v} aria-label={`${l}, ${s.full_name}`} />
                    : v;
                  return (
                    <tr key={s.id}>
                      <td><span className="no">{i + 1}</span>{s.full_name}</td>
                      <td data-label="Sakit">{day('s', s.sick, 'Sakit')}</td>
                      <td data-label="Izin">{day('i', s.permit, 'Izin')}</td>
                      <td data-label="Tanpa ket.">{day('a', s.absent, 'Tanpa keterangan')}</td>
                      <td data-label="Catatan">{open
                        ? <textarea name={`n:${s.id}`} maxLength={1000} rows={2} defaultValue={s.note ?? ''} aria-label={`Catatan wali kelas, ${s.full_name}`} />
                        : <span className="qtext">{s.note || '—'}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {n.draft > 0 && <div className="savebar"><PendingButton pendingText="Menyimpan…">Simpan kehadiran dan catatan</PendingButton></div>}
        </ActionForm>
      )}
    </>
  );
}
