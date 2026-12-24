import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { loadRapor } from '@/lib/report-data';
import { PageHead } from '@/components/page-head';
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
      <PageHead title={`Cetak rapor ${r.class_name}`} back={{ href: `/rapor/${classId}`, label: `Rapor ${r.class_name}` }}
                actions={r.students.length > 0 && <PrintButton label="Cetak semua" />}>
        {r.students.length} siswa, satu rapor per halaman. Rapor yang belum disetujui tercetak dengan tanda DRAF.
      </PageHead>
      {r.students.map((s) => <RaporSheet key={s.id} r={r} s={s} />)}
      {r.students.length === 0 && <p className="emptynote">Kelas ini belum punya siswa.</p>}
    </>
  );
}
