import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { loadRapor } from '@/lib/report-data';
import { PrintButton } from '@/components/print-button';
import { RaporSheet } from '../../sheet';

/** Semua rapor satu kelas, satu siswa per halaman kertas. */
export default async function CetakRaporPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  if (!isUuid(classId)) notFound();
  const session = await getSession();
  if (!session) redirect('/login');
  const ctx = await guardPage('report:export', { schoolId: session.schoolId, classId });
  const r = await withTenant(ctx.schoolId, (q) => loadRapor(q, classId));
  if (!r) notFound();

  return (
    <>
      <div className="pagebar noprint">
        <div>
          <Link href={`/rapor/${classId}`} className="muted">← Rapor {r.class_name}</Link>
          <h1 style={{ marginTop: 6 }}>Cetak rapor {r.class_name}</h1>
          <span className="muted">{r.students.length} siswa, satu rapor per halaman. Rapor yang belum disetujui tercetak dengan tanda DRAF.</span>
        </div>
        {r.students.length > 0 && <PrintButton label="Cetak semua" />}
      </div>
      {r.students.map((s) => <RaporSheet key={s.id} r={r} s={s} />)}
      {r.students.length === 0 && <p className="muted">Kelas ini belum punya siswa.</p>}
    </>
  );
}
