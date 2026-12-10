'use client';
import { useEffect, useRef, useState } from 'react';

/** Opsi dibedakan dengan huruf + bentuk + warna (bukan warna saja) agar terbaca oleh siswa buta warna. */
export const OPT = [
  { letter: 'A', shape: '▲' },
  { letter: 'B', shape: '◆' },
  { letter: 'C', shape: '●' },
  { letter: 'D', shape: '■' },
] as const;

/** Polling ringan: kuis kelas kecil, jadi lebih sederhana dan tahan banting daripada koneksi persisten. */
export function usePoll<T>(url: string, intervalMs: number, onUnauthorized?: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [offline, setOffline] = useState(false);
  const cb = useRef(onUnauthorized);
  cb.current = onUnauthorized;
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (r.status === 401 || r.status === 404) { cb.current?.(); return; }
        if (r.ok) { if (!stop) { setData(await r.json()); setOffline(false); } } else if (!stop) setOffline(true);
      } catch { if (!stop) setOffline(true); }
      if (!stop) timer = setTimeout(tick, intervalMs);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [url, intervalMs]);
  return { data, setData, offline };
}

/**
 * Sisa waktu lokal, disinkronkan dari remainingMs server tiap data baru (tanpa bergantung jam perangkat).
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
