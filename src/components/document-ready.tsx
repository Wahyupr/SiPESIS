'use client';
import { use } from 'react';

const parsed = typeof document === 'undefined' || document.readyState !== 'loading' ? null
  : new Promise<void>((done) => { document.addEventListener('DOMContentLoaded', () => done(), { once: true }); });

/**
 * Menunda hidrasi sampai seluruh dokumen diterima. React bawaan Next 15.5 salah menghitung posisi elemen bila isi halaman masih
 * mengalir saat hidrasi dimulai (galat #418): seluruh halaman dipasang ulang, mode gelap dan ketikan awal hilang.
 * shortcut: menambal cacat React bawaan Next 15.5, boleh dihapus setelah naik ke Next 16.
 */
export function DocumentReady({ children }: { children: React.ReactNode }) {
  if (parsed) use(parsed);
  return children;
}
