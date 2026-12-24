import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';

export default function Forbidden() {
  return (
    <AuthShell words={['AKSES DITOLAK']}>
      <header>
        <h1>Akses ditolak</h1>
        <p className="lede">Peran Anda tidak memiliki hak untuk membuka halaman atau data ini. Percobaan ini dicatat.</p>
      </header>
      <Link className="btn primary big" href="/">Kembali ke beranda</Link>
    </AuthShell>
  );
}
