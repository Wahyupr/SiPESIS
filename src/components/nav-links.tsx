'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './icon';

export function NavLinks({ items }: { items: { href: string; label: string; icon: IconName }[] }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => {
        const active = n.href === '/' ? path === '/' : path === n.href || path.startsWith(n.href + '/');
        return (
          <Link key={n.href} href={n.href} className="navlink" aria-current={active ? 'page' : undefined}>
            <span className="navbubble"><Icon name={n.icon} size={17} /></span>{n.label}
          </Link>
        );
      })}
    </>
  );
}
