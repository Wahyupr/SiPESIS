import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { loadRapor, readiness } from '@/lib/report-data';
import { STATUS_LABEL, type ReportStatus } from '@/lib/report';
import { Flash } from '@/components/flash';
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

  return (
    <>
      <Flash ok={ok} err={err} />
      <div>
        <Link href="/rapor" className="muted">← Semua kelas</Link>
        <h1 style={{ marginTop: 6 }}>Rapor {r.class_name}</h1>
        <span className="muted">{r.year} semester {r.semester} · Wali kelas: {r.wali ?? 'belum ditetapkan'}</span>
      </div>

      <section className="card status" aria-label="Status rapor">
        <span>
          {(Object.keys(n) as ReportStatus[]).filter((k) => n[k] > 0).map((k) => (
            <span key={k} className={k === 'draft' ? 'pill warn' : 'pill'}>{STATUS_LABEL[k]}: {n[k]} siswa</span>
          ))}
          {r.students.length === 0 && <span className="muted">Kelas ini belum punya siswa.</span>}
        </span>
        <div className="row">
          {canSubmit && (
            <form action={submitReports}>{ids}
              <button className="btn primary" type="submit" disabled={!!blocker}>Ajukan ke kepala sekolah</button>
            </form>
          )}
          {canApprove && <form action={approveReports}>{ids}<button className="btn primary" type="submit">Setujui rapor</button></form>}
          {canPublish && <form action={publishReports}>{ids}<button className="btn primary" type="submit">Terbitkan ke siswa &amp; orang tua</button></form>}
          {canPrint && <Link className="btn" href={`/rapor/${classId}/cetak`}>Cetak semua</Link>}
        </div>
        {canSubmit && blocker && <p className="muted" style={{ margin: 0, width: '100%' }}>Belum bisa diajukan: {blocker}.</p>}
        {canReturn && (
          <form action={returnReports} className="row" style={{ width: '100%' }}>
            {ids}
            <label className="field grow">Alasan mengembalikan ke wali kelas
              <input name="reason" minLength={5} maxLength={300} required placeholder="mis. nilai PAS Matematika perlu dicek ulang" />
            </label>
            <button className="btn danger" type="submit">Kembalikan</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>Mata pelajaran <span className="count">{r.subjects.length}</span></h2>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Mata pelajaran</th><th>Guru</th><th>Nilai</th></tr></thead>
            <tbody>
              {r.subjects.length === 0 && <tr><td colSpan={3} className="muted">Belum ada mata pelajaran di kelas ini.</td></tr>}
              {r.subjects.map((m) => (
                <tr key={m.id}>
                  <td>{can(ctx, 'grade:read', { ...res, subjectId: m.id }) ? <Link href={`/penilaian/${classId}/${m.id}`}>{m.name}</Link> : m.name}</td>
                  <td data-label="Guru">{m.teacher ?? <span className="muted">—</span>}</td>
                  <td data-label="Nilai">{m.final ? <span className="pill">Final</span> : <span className="pill warn">Draf</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canExtras && (
        <form action={saveExtras} className="card">
          {ids}
          <h2>Kehadiran &amp; catatan wali kelas</h2>
          <p className="muted" style={{ margin: 0 }}>Jumlah hari tidak hadir selama semester ini. Rapor yang sudah diajukan tidak bisa diubah.</p>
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
                      <td><span className="muted">{i + 1}.</span> {s.full_name}</td>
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
          {n.draft > 0 && <div><button className="btn primary" type="submit">Simpan kehadiran &amp; catatan</button></div>}
        </form>
      )}

      <section className="card">
        <h2>Leger nilai akhir <span className="count">{r.students.length}</span></h2>
        <p className="muted" style={{ margin: 0 }}>Nilai akhir = rata-rata berbobot semua kolom penilaian mapel, dibulatkan. Mapel bertanda draf belum final.</p>
        <div className="scroll">
          <table className="table grades">
            <thead><tr>
              <th>Nama siswa</th>
              {r.subjects.map((m) => <th key={m.id}>{m.name}{!m.final && <small>draf</small>}</th>)}
              <th>Rata-rata</th><th />
            </tr></thead>
            <tbody>
              {r.students.length === 0 && <tr><td colSpan={r.subjects.length + 3} className="muted">Kelas ini belum punya siswa.</td></tr>}
              {r.students.map((s, i) => {
                const scores = r.subjects.map((m) => r.results.get(`${s.id}:${m.id}`)?.score ?? null);
                const got = scores.filter((v): v is number => v != null);
                return (
                  <tr key={s.id}>
                    <td><span className="muted">{i + 1}.</span> {s.full_name}</td>
                    {scores.map((v, j) => <td key={r.subjects[j]!.id} data-label={r.subjects[j]!.name}>{v ?? <span className="muted">—</span>}</td>)}
                    <td data-label="Rata-rata">{got.length ? (got.reduce((a, b) => a + b, 0) / got.length).toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '—'}</td>
                    <td className="actions"><Link href={`/rapor/${classId}/${s.id}`}>Lihat rapor</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
