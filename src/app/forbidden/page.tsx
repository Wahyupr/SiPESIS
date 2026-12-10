import Link from 'next/link';

export default function Forbidden() {
  return (
    <main className="center">
      <div className="card">
        <h1>Akses ditolak</h1>
        <p className="muted">Peran Anda tidak memiliki hak untuk membuka halaman atau data ini. Percobaan ini dicatat.</p>
        <Link className="btn" href="/">Kembali ke beranda</Link>
      </div>
    </main>
  );
}
