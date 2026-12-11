'use client';
import { useEffect, useRef, useState } from 'react';

/** Opsi dibedakan dengan huruf + bentuk + warna (bukan warna saja) agar terbaca oleh siswa buta warna. */
export const OPT = [
  { letter: 'A', shape: '▲' },
  { letter: 'B', shape: '◆' },
  { letter: 'C', shape: '●' },
  { letter: 'D', shape: '■' },
] as const;

/**
 * Sisa waktu hitung mundur; tenggat diset ulang tiap resetKey berganti.
 * Tenggat dihitung saat render agar tidak ada satu frame "waktu habis" palsu sebelum efek berjalan.
 */
export function useCountdown(remainingMs: number | null | undefined, resetKey: string) {
  const ref = useRef({ key: '', remaining: -1, deadline: 0 });
  if (remainingMs != null && (ref.current.key !== resetKey || ref.current.remaining !== remainingMs)) {
    ref.current = { key: resetKey, remaining: remainingMs, deadline: Date.now() + remainingMs };
  }
  const [, force] = useState(0);
  useEffect(() => {
    if (!remainingMs) return;
    const t = setInterval(() => force((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [remainingMs, resetKey]);
  return remainingMs == null ? 0 : Math.max(0, ref.current.deadline - Date.now());
}

export function TimerBar({ leftMs, totalSec }: { leftMs: number; totalSec: number }) {
  const pct = Math.max(0, Math.min(100, (leftMs / (totalSec * 1000)) * 100));
  return (
    <div className="timer" role="timer" aria-label={`Sisa waktu ${Math.ceil(leftMs / 1000)} detik`}>
      <div className="timer-bar"><span style={{ width: `${pct}%` }} /></div>
      <b>{Math.ceil(leftMs / 1000)}</b>
    </div>
  );
}
