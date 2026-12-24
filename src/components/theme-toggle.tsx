'use client';
import { Icon } from './icon';

/** Ganti tampilan lewat `flip`; yang baru membuka dari `from` seperti bulatan yang melebar. */
export function lens(from: Element, flip: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return flip();
  const el = document.documentElement;
  const r = from.getBoundingClientRect();
  el.style.setProperty('--vx', `${r.left + r.width / 2}px`);
  el.style.setProperty('--vy', `${r.top + r.height / 2}px`);
  el.dataset.vt = 'theme';
  document.startViewTransition(flip).finished.finally(() => { delete el.dataset.vt; });
}

/** Tombol terang/gelap; pilihannya disimpan di localStorage. */
export function ThemeToggle() {
  const toggle = (e: React.MouseEvent) => lens(e.currentTarget, () => {
    const el = document.documentElement;
    const dark = el.dataset.theme !== 'dark';
    if (dark) el.dataset.theme = 'dark'; else delete el.dataset.theme;
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
  });
  return <button type="button" className="iconbtn" onClick={toggle} aria-label="Ganti terang/gelap" title="Ganti terang/gelap"><Icon name="theme" size={20} /></button>;
}
