'use client';
import { useEffect, useRef, useState } from 'react';
import { PendingButton } from './pending-button';

/** Bilah kirim untuk daftar centang: menampilkan jumlah terpilih dan terkunci selama belum ada yang dicentang. */
export function PickButton({ name, action, pendingText }: { name: string; action: string; pendingText: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  // Tanpa daftar dependensi: daftar siswa bisa berganti (cari, halaman, setelah dikirim) tanpa kejadian change.
  useEffect(() => {
    const form = ref.current?.closest('form');
    const count = () => setN(form?.querySelectorAll(`input[name="${name}"]:checked`).length ?? 0);
    const later = () => setTimeout(count, 0); // setelah CheckAll mencentang / formulir dikosongkan
    count();
    form?.addEventListener('change', later);
    form?.addEventListener('reset', later);
    return () => { form?.removeEventListener('change', later); form?.removeEventListener('reset', later); };
  });
  return (
    <div className="pickbar" ref={ref}>
      <span role="status">{n > 0 ? `${n} siswa dipilih` : 'Belum ada yang dipilih'}</span>
      <PendingButton pendingText={pendingText} disabled={n === 0}>{action}</PendingButton>
    </div>
  );
}
