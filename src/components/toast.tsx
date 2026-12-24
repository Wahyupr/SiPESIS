'use client';
import { useEffect, useState } from 'react';
import { Icon } from './icon';

/** Berhasil: hilang sendiri, lebih lama untuk pesan panjang (berhenti menghitung selama disorot). Gagal: tetap sampai ditutup. */
export function Toast({ kind, text }: { kind: 'ok' | 'err'; text: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    // Pesan dibuang dari alamat supaya tidak muncul lagi saat halaman dimuat ulang.
    const u = new URL(location.href);
    u.searchParams.delete('ok');
    u.searchParams.delete('err');
    history.replaceState(null, '', u.pathname + u.search);
  }, []);
  if (!open) return null;
  return (
    <div className={`toast ${kind}`} role={kind === 'ok' ? 'status' : 'alert'}>
      <span className="toast-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path pathLength={1} d={kind === 'ok' ? 'M5 13l5 5L19 7' : 'M7 7l10 10M17 7L7 17'} /></svg>
      </span>
      <p>{text}</p>
      <button type="button" className="iconbtn" aria-label="Tutup pesan" onClick={() => setOpen(false)}><Icon name="close" /></button>
      {kind === 'ok' && <i className="toast-life" style={{ animationDuration: `${Math.max(6, text.length / 12)}s` }} onAnimationEnd={() => setOpen(false)} />}
    </div>
  );
}
