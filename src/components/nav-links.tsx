'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONS: Record<string, React.ReactNode> = {
  '/': <path d="M4 11l8-7 8 7M6 10v10h4v-6h4v6h4V10" />,
  '/penilaian': <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />,
  '/rapor': <path d="M7 3h8l4 4v14H7V3zM15 3v4h4M10 12h6M10 16h6" />,
  '/kuis': <path d="M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17.2v.1" />,
  '/bank-soal': <path d="M4 5a2 2 0 012-2h12v16H6a2 2 0 00-2 2V5zM4 19a2 2 0 012-2h12M9 7h6M9 11h4" />,
  '/ekskul': <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9L12 3z" />,
  '/admin/data':<path d="M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />,
  '/admin/pengguna': <path d="M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.5 3.5 0 010 6.5M18 14c1.9.7 3 2.6 3 6" />,
  '/admin/audit': <path d="M12 7v5l3 2M21 12a9 9 0 11-3-6.7M21 4v4h-4" />,
};

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => {
        const active = n.href === '/' ? path === '/' : path === n.href || path.startsWith(n.href + '/');
        return (
          <Link key={n.href} href={n.href} className="navlink" aria-current={active ? 'page' : undefined}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
                 strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n.href]}</svg>
            <span>{n.label}</span>
          </Link>
        );
      })}
    </>
  );
}
