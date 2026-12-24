'use client';
import { useEffect, useState } from 'react';

/** Menulis ulang isian `field` di dalam gambar halaman masuk, mengecil bila panjang (`room` = lebar yang tersedia). Kata sandi tidak pernah dibaca. */
export function Typed({ field, size, room, ...at }: { field: 'email' | 'code'; size: number; room: number; x: number; y: number }) {
  const [value, setValue] = useState('');
  useEffect(() => {
    const read = () => setValue(document.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.value ?? '');
    read(); // isian bisa sudah terisi sebelum halaman siap
    window.addEventListener('input', read);
    return () => window.removeEventListener('input', read);
  }, [field]);
  return <text className="typed" {...at} style={{ fontSize: Math.min(size, room / (value.length * 0.6)) }}>{value}</text>;
}
