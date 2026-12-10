'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/** Tombol ☰ + latar gelap untuk membuka sidebar sebagai laci di layar < 1024px. */
export function MenuButton() {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  useEffect(() => setOpen(false), [path]); // tutup setelah pindah halaman
  useEffect(() => {
    const el = document.documentElement;
    if (open) el.dataset.nav = 'open'; else delete el.dataset.nav;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    if (open) window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="iconbtn menubtn" aria-controls="sidebar" aria-expanded={open}
              aria-label={open ? 'Tutup menu' : 'Buka menu'} onClick={() => setOpen(!open)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
             strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      {open && <div className="navscrim" aria-hidden="true" onClick={() => setOpen(false)} />}
    </>
  );
}
