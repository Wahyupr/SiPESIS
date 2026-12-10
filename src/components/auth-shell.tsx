/** Kerangka halaman masuk/MFA: panel buku tulis di kiri, formulir di kanan. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="auth-brand">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
            <rect x="1" y="1" width="26" height="26" rx="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="8" y1="1" x2="8" y2="27" stroke="#c7d2fe" strokeWidth="1.5" />
            <line x1="12" y1="10" x2="23" y2="10" stroke="currentColor" strokeWidth="1.5" />
            <line x1="12" y1="15" x2="23" y2="15" stroke="currentColor" strokeWidth="1.5" />
            <line x1="12" y1="20" x2="19" y2="20" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span>Sistem Penilaian Siswa</span>
        </div>
        <div className="auth-statement">
          <p>Nilai tercatat.<br />Rapor terbit.<br />Akses terjaga.</p>
          <small>Untuk SMP/MTs dan SMA/MA</small>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-panel">{children}</div>
      </main>
    </div>
  );
}
