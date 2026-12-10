'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/data', label: 'Ikhtisar' },
  { href: '/admin/data/tahun-ajaran', label: 'Tahun ajaran' },
  { href: '/admin/data/mapel', label: 'Mata pelajaran' },
  { href: '/admin/data/kelas', label: 'Kelas' },
  { href: '/admin/data/siswa', label: 'Siswa' },
  { href: '/admin/data/ekskul', label: 'Ekstrakurikuler' },
  { href: '/admin/data/kenaikan', label: 'Kenaikan kelas' },
];

export function DataTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Data master" className="tabs">
      {TABS.map((t) => {
        const active = t.href === '/admin/data' ? path === t.href : path === t.href || path.startsWith(t.href + '/');
        return <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}>{t.label}</Link>;
      })}
    </nav>
  );
}
