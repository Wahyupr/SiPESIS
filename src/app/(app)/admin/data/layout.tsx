import Link from 'next/link';
import { Icon } from '@/components/icon';
import { guardPage } from '@/lib/rbac/guard';
import { withTenant } from '@/lib/db';
import { DataTabs } from '@/components/data-tabs';
import { PageHead } from '@/components/page-head';

export default async function DataLayout({ children }: { children: React.ReactNode }) {
  const ctx = await guardPage('master_data:manage');
  const year = await withTenant(ctx.schoolId, async (q) => (await q.query<{ label: string; semester: number }>(
    'SELECT label, semester FROM academic_years WHERE is_active')).rows[0]);
  return (
    <>
      <PageHead title="Data master" actions={(
        <Link href="/admin/data/tahun-ajaran" className="yearpill">
          <Icon name="calendar" />
          {year ? <span><small>Tahun ajaran aktif</small><b>{year.label} semester {year.semester}</b></span> : <b>Belum ada tahun ajaran aktif</b>}
        </Link>
      )}>
        Data dasar sekolah yang dipakai nilai, rapor, dan ekstrakurikuler.
      </PageHead>
      <DataTabs />
      {children}
    </>
  );
}
