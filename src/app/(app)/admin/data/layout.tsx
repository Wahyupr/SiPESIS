import { guardPage } from '@/lib/rbac/guard';
import { DataTabs } from '@/components/data-tabs';

export default async function DataLayout({ children }: { children: React.ReactNode }) {
  await guardPage('master_data:manage');
  return (
    <>
      <header>
        <h1>Data master</h1>
        <p className="muted" style={{ margin: 0 }}>Tahun ajaran, mata pelajaran, kelas, siswa, dan ekstrakurikuler. Isi berurutan dari kiri ke kanan.</p>
      </header>
      <DataTabs />
      {children}
    </>
  );
}
