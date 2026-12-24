'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Titik pensil yang melebar dari tempat tombol ditekan. Satu pendengar untuk semua .btn. */
export function Ripple() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const b = (e.target as Element).closest?.<HTMLElement>('.btn, .iconbtn');
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty('--x', `${e.clientX - r.left}px`);
      b.style.setProperty('--y', `${e.clientY - r.top}px`);
      b.removeAttribute('data-ink');
      void b.offsetWidth; // paksa hitung ulang supaya animasinya terputar lagi pada klik berikutnya
      b.setAttribute('data-ink', '');
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, []);
  return null;
}

/**
 * Tanda "sedang membuka" untuk semua tautan: yang diklik diberi atribut data-pending (gayanya di CSS) dan garis pemindai
 * berjalan di bawah bilah atas, sampai alamat halaman berganti.
 */
export function LinkPending() {
  const path = usePathname();
  const params = useSearchParams();
  const link = useRef<Element>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [busy, setBusy] = useState(false);

  const clear = () => {
    clearTimeout(timer.current);
    link.current?.removeAttribute('data-pending');
    link.current = null;
    setBusy(false);
  };
  useEffect(clear, [path, params]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')
        || a.origin !== location.origin || a.href.split('#')[0] === location.href.split('#')[0]) return;
      clear();
      a.closest<HTMLElement>('[popover]')?.hidePopover();
      link.current = a;
      a.setAttribute('data-pending', '');
      setBusy(true);
      timer.current = setTimeout(clear, 20000); // navigasi gagal: jangan berputar selamanya
    };
    window.addEventListener('click', onClick);
    window.addEventListener('pageshow', clear);
    return () => { window.removeEventListener('click', onClick); window.removeEventListener('pageshow', clear); };
  }, []);

  return <div className="scanbar" data-busy={busy || undefined} aria-hidden="true" />;
}
