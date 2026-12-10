'use client';

/** Tombol terang/gelap ala header NextAdmin; nilai disimpan di localStorage. */
export function ThemeToggle() {
  const toggle = () => {
    const el = document.documentElement;
    const dark = el.dataset.theme !== 'dark';
    if (dark) el.dataset.theme = 'dark'; else delete el.dataset.theme;
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
  };
  return (
    <button type="button" className="iconbtn" onClick={toggle} aria-label="Ganti tema terang/gelap" title="Ganti tema">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
           strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
      </svg>
    </button>
  );
}
