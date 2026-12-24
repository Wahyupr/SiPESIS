'use client';
import { useEffect, useState } from 'react';

const SHEETS = {
  huruf: { rows: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', cols: 18, dx: 34, dy: 29, r: 10.5, x: 66, y: 112, label: 'Nama pengguna' },
  angka: { rows: '0123456789', cols: 6, dx: 80, dy: 66, r: 24, x: 92, y: 172, label: 'Kode 6 digit' },
} as const;
/** Goresan pensil di bulatan berjari-jari 10,5 dengan pusat 0,0. */
export const SHADE = 'M-7 -5 3 -9 -9 1 8 -6 -8 6 9 0 -4 9 8 5';

/**
 * Lembar jawaban di halaman masuk: huruf yang diketik di isian `field` langsung diarsir pensil di kolomnya.
 * Sebelum ada yang mengetik, pensil menulis `words`. Hiasan saja; kata sandi tidak pernah dibaca.
 */
export function AnswerGrid({ sheet = 'huruf', field, words = [] }: { sheet?: keyof typeof SHEETS; field?: string; words?: string[] }) {
  const g = SHEETS[sheet];
  const [text, setText] = useState('');
  const [scan, setScan] = useState(false);
  const script = words.join('|');

  useEffect(() => {
    const list = script ? script.split('|') : [];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer: ReturnType<typeof setTimeout>;
    const write = (w: number, n: number) => {
      const word = list[w] ?? '';
      setText(still ? word : word.slice(0, n));
      const done = n >= word.length;
      if (still || (done && list.length < 2)) return;
      timer = setTimeout(() => (done ? write((w + 1) % list.length, 0) : write(w, n + 1)), done ? 2400 : n ? 230 : 600);
    };
    const show = (value: string) => {
      clearTimeout(timer);
      const v = value.toUpperCase().replace(/\s/g, '');
      // Lebih panjang dari jumlah kolom: lanjut di lembar kosong berikutnya.
      if (v) setText(v.slice(Math.floor((v.length - 1) / g.cols) * g.cols).slice(0, g.cols)); else write(0, 0);
    };
    const onInput = (e: Event) => { const el = e.target as HTMLInputElement; if (el.name === field) show(el.value); };
    const onSubmit = () => setScan(true);
    const onShow = () => setScan(false);
    show(field ? document.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.value ?? '' : '');
    window.addEventListener('input', onInput);
    window.addEventListener('submit', onSubmit);
    window.addEventListener('pageshow', onShow);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('input', onInput);
      window.removeEventListener('submit', onSubmit);
      window.removeEventListener('pageshow', onShow);
    };
  }, [field, script, g]);

  const w = g.x + (g.cols - 1) * g.dx + g.dx, h = g.y + (g.rows.length - 1) * g.dy + g.dy;
  const box = Math.min(g.dx - 4, 62), k = g.r / 10.5;
  const at = Math.max(0, text.length - 1);
  const row = g.rows.indexOf(text[at] ?? '?');
  // Ujung pensil: di bulatan yang diarsir, atau di kotak huruf bila tandanya tidak punya bulatan (@, titik, spasi).
  const tip = { x: g.x + at * g.dx, y: row < 0 ? g.y - g.dy : g.y + row * g.dy };

  return (
    <svg className={`ljk ${scan ? 'scanning' : ''}`} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
      <defs>
        <g id="ljk-col">
          {[...g.rows].map((c, i) => (
            <g key={c} transform={`translate(0 ${g.y + i * g.dy})`}><circle r={g.r} /><text fontSize={g.r} dy=".36em">{c}</text></g>
          ))}
        </g>
        <linearGradient id="ljk-scan" x2="0" y2="1"><stop offset="0" stopOpacity="0" /><stop offset=".85" stopOpacity=".55" /><stop offset="1" /></linearGradient>
      </defs>

      <rect className="ljk-strip" x={g.x - g.dx / 2} width={g.cols * g.dx} height="30" rx="4" />
      <text className="ljk-label" x={g.x - g.dx / 2 + 14} y="20">{field ? g.label : 'Keterangan'}</text>
      {[...g.rows].map((c, i) => <rect key={c} className="ljk-tick" x="0" y={g.y + i * g.dy - 4} width="20" height="8" style={{ '--i': i } as React.CSSProperties} />)}

      {Array.from({ length: g.cols }, (_, i) => {
        const c = text[i], r = g.rows.indexOf(c ?? '?');
        return (
          <g key={i} transform={`translate(${g.x + i * g.dx} 0)`}>
            {i % 2 === 0 && <rect className="ljk-band" x={-g.dx / 2} y={g.y - g.dy * 0.62} width={g.dx} height={g.rows.length * g.dy + g.dy * 0.24} />}
            <rect className="ljk-box" x={-box / 2} y={40} width={box} height={g.y - g.dy * 0.62 - 50} rx="4" />
            <text className="ljk-char" key={`t${c}`} fontSize={18 * Math.min(k, 1.9)} y={40 + (g.y - g.dy * 0.62 - 50) / 2} dy=".36em">{c}</text>
            <use href="#ljk-col" />
            {r >= 0 && <path key={c} className="ljk-shade" pathLength={1} d={SHADE} transform={`translate(0 ${g.y + r * g.dy}) scale(${k})`} />}
          </g>
        );
      })}

      <rect className="ljk-scan" x={g.x - g.dx / 2} y="-120" width={g.cols * g.dx} height="120" fill="url(#ljk-scan)" style={{ '--h': `${h + 120}px` } as React.CSSProperties} />

      <g className="ljk-pencil" style={{ transform: `translate(${tip.x}px, ${tip.y}px)` }}>
        <g key={`${at}${text[at]}`} className={text ? 'ljk-rub' : 'ljk-wait'}>
          <g transform="rotate(48)">
            <path className="p-wood" d="M0 0 30 -11V11Z" />
            <path className="p-lead" d="M0 0 11 -4V4Z" />
            <rect className="p-body" x="30" y="-11" width="150" height="22" />
            <rect className="p-side" x="30" y="4" width="150" height="7" />
            <path className="p-end" d="M180 -11h12a8 8 0 018 8v6a8 8 0 01-8 8h-12z" />
            <text className="p-text" x="148" y="1.5">2B</text>
          </g>
        </g>
      </g>
    </svg>
  );
}
