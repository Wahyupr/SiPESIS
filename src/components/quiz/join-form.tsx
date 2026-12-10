'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export function JoinForm({ initialPin, kicked }: { initialPin: string; kicked: boolean }) {
  const router = useRouter();
  const [pin, setPin] = useState(initialPin);
  const [nick, setNick] = useState('');
  const [err, setErr] = useState(kicked ? 'Kamu keluar dari kuis. Masukkan PIN lagi untuk bergabung.' : '');
  const [busy, setBusy] = useState(false);

  // Sudah punya sesi pemain yang sah (mis. halaman dimuat ulang): langsung kembali ke permainan.
  useEffect(() => {
    if (kicked) return;
    fetch('/api/main/state', { cache: 'no-store' }).then((r) => { if (r.ok) router.replace('/main/play'); }).catch(() => {});
  }, [router, kicked]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/main/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, nickname: nick }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) router.replace('/main/play'); else setErr(d.error ?? 'Gagal bergabung');
    } catch { setErr('Tidak bisa terhubung. Periksa internet kamu.'); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="auth-form">
      <header>
        <h1>Gabung kuis</h1>
        <p>Masukkan PIN yang tampil di layar guru.</p>
      </header>
      {err && <div className="auth-error" role="alert">{err}</div>}
      <label className="af">
        <span className="af-label">PIN</span>
        <span className="af-wrap">
          <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                 inputMode="numeric" autoComplete="off" pattern="\d{6}" placeholder="000000" className="af-code" required autoFocus={!initialPin} />
        </span>
      </label>
      <label className="af">
        <span className="af-label">Nama panggilan</span>
        <span className="af-wrap">
          <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={20} minLength={2} autoComplete="off" required autoFocus={!!initialPin} />
        </span>
      </label>
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Masuk…' : 'Masuk'}</button>
      <p className="auth-help">Cukup nama panggilan, tanpa akun. Hasil kuis tidak masuk nilai.</p>
    </form>
  );
}
