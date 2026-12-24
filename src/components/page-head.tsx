import Link from 'next/link';
import { Icon } from './icon';

/** Kepala halaman yang seragam: tautan kembali, judul, keterangan, dan tombol di kanan. */
export function PageHead({ title, back, actions, children }: {
  title: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <header className="pagehead">
      <div>
        {back && <Link href={back.href} className="backlink"><Icon name="back" size={16} />{back.label}</Link>}
        <h1>{title}</h1>
        {children && <p className="lede">{children}</p>}
      </div>
      {actions && <div className="headtools">{actions}</div>}
    </header>
  );
}
