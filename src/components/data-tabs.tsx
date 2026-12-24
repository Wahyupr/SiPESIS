'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Icon, type IconName } from './icon';

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: '/admin/data', label: 'Ikhtisar', icon: 'grid' },
  { href: '/admin/data/tahun-ajaran', label: 'Tahun ajaran', icon: 'calendar' },
  { href: '/admin/data/mapel', label: 'Mata pelajaran', icon: 'book' },
  { href: '/admin/data/kelas', label: 'Kelas', icon: 'door' },
  { href: '/admin/data/siswa', label: 'Siswa', icon: 'users' },
  { href: '/admin/data/ekskul', label: 'Ekstrakurikuler', icon: 'star' },
  { href: '/admin/data/kenaikan', label: 'Kenaikan kelas', icon: 'up' },
];

export function DataTabs() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // Di HP tab digeser mendatar: pastikan tab aktif kelihatan.
  useEffect(() => { nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [path]);
  return (
    <nav aria-label="Data master" className="tabs" ref={nav}>
      {TABS.map((t) => {
        const active = t.href === '/admin/data' ? path === t.href : path === t.href || path.startsWith(t.href + '/');
        return <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}><Icon name={t.icon} size={17} />{t.label}</Link>;
      })}
    </nav>
  );
}
