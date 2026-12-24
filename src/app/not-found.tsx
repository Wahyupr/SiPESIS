import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';

export default function NotFound() {
  return (
    <AuthShell words={['TIDAK DITEMUKAN']}>
      <header>
        <h1>Halaman tidak ditemukan</h1>
        <p className="lede">Alamatnya salah, atau datanya sudah dihapus.</p>
      </header>
      <Link className="btn primary big" href="/">Kembali ke beranda</Link>
    </AuthShell>
  );
}
