import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { loadRapor } from '@/lib/report-data';
import { STATUS_LABEL } from '@/lib/report';
import { PrintButton } from '@/components/print-button';
import { RaporSheet } from '../../sheet';

export default async function RaporSiswaPage({ params }: { params: Promise<{ classId: string; studentId: string }> }) {
  const { classId, studentId } = await params;
  if (!isUuid(classId) || !isUuid(studentId)) notFound();
  const session = await getSession();
  if (!session) redirect('/login');
  const ctx = await guardPage('report:read', { schoolId: session.schoolId, classId, studentId });

  // Staf (semua kelas / wali kelasnya) melihat sejak draf; siswa dan orang tua hanya rapor yang sudah terbit.
  const staff = can(ctx, 'report:read', { schoolId: ctx.schoolId, classId });
  const r = await withTenant(ctx.schoolId, (q) => loadRapor(q, classId, studentId));
  const s = r?.students[0];
  if (!r || !s || (!staff && s.status !== 'published')) notFound();

  return (
    <>
      <div className="pagebar noprint">
        <div>
          <Link href={staff ? `/rapor/${classId}` : '/rapor'} className="muted">← Kembali</Link>
          <h1 style={{ marginTop: 6 }}>Rapor {s.full_name}</h1>
          <span className="muted">Status: {STATUS_LABEL[s.status]}</span>
        </div>
        <PrintButton />
      </div>
      <RaporSheet r={r} s={s} />
    </>
  );
}
