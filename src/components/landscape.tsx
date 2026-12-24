import { greeting } from '@/lib/greeting';

/** Satu gambar, tiga potongan: [viewBox, tepi kiri, tepi kanan]. */
const VIEW = {
  hero: ['0 0 1200 420', 0, 1200],
  auth: ['400 -330 1200 750', 400, 1600],
  side: ['600 50 500 370', 590, 1110],
} as const;

/** Pohon di kaki gunung: gundukan yang lebarnya tampak acak, tetapi selalu sama. */
const trees = (from: number, to: number) => {
  let d = `M${from} 322V306`;
  for (let x = from, s = 7; x < to; s = (s * 73 + 41) % 101) {
    const w = Math.round(18 + (s % 10) * 2.2);
    d += `q${w / 2}-${w} ${w} 0`;
    x += w;
  }
  return `${d}V322Z`;
};

/** Titik tanam padi sepanjang satu petak, dilewati di tempat jalan. */
const rice = (from: number, to: number, y0: number, step: number) => {
  let d = '';
  for (let x = from, i = 0; x < to; x += step, i++) {
    const y = y0 + 5 * Math.sin(x / 170) + ((i * 7) % 3);
    const t = (y - 317) / 107;
    if (x < 831 - 91 * t || x > 894 + 90 * t) d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
  }
  return d;
};

const TERRACES = [[318, 322, 314], [334, 340, 330], [356, 364, 352], [384, 394, 380]].map(([a, b, c]) =>
  `M0 ${a}C260 ${a - 10} 560 ${b + 6} 855 ${b}S1100 ${c - 8} 1200 ${c}S1500 ${c + 10} 1700 ${c + 2}H1700`);
const ROWS = [[326, 16, 0.8], [348, 20, 1], [376, 26, 1.35], [408, 34, 1.8]] as const;

/**
 * Gambar tema "Dua gunung": dua gunung, matahari di tengah, jalan, sawah, dan sekolah berbendera. Warna langitnya mengikuti jam
 * (tema gelap selalu malam). `p` 0–100 = tinggi matahari: di Beranda persentase nilai final; di halaman masuk diatur CSS mengikuti
 * isian. Awan, burung, dan layang-layang di luar <svg> utama supaya geraknya tidak menggambar ulang seluruh pemandangan.
 */
export function Landscape({ at, p }: { at: keyof typeof VIEW; p?: number }) {
  const [viewBox, from, to] = VIEW[at];
  const id = `gb-${at}`;
  return (
    <div className="art scene" data-waktu={at === 'side' ? 'siang' : greeting().split(' ')[1]} aria-hidden="true"
         style={p === undefined ? undefined : { '--pct': p } as React.CSSProperties}>
      <i className="stars" /><i className="stars two" />
      <i className="cloud" /><i className="cloud two" />
      <svg viewBox={viewBox} preserveAspectRatio={`${at === 'hero' ? 'xMaxYMax' : at === 'auth' ? 'xMinYMax' : 'xMidYMax'} slice`} focusable="false">
        <defs>
          <radialGradient id={`${id}-glow`}><stop offset="0" /><stop offset=".45" stopOpacity=".34" /><stop offset="1" stopOpacity="0" /></radialGradient>
          <linearGradient id={`${id}-mist`} x2="0" y2="1">
            <stop offset="0" stopOpacity="0" /><stop offset=".35" stopOpacity=".1" /><stop offset=".7" stopOpacity=".5" /><stop offset="1" stopOpacity=".95" />
          </linearGradient>
          <marker id={`${id}-rice`} viewBox="0 0 8 10" markerWidth="8" markerHeight="10" refX="4" refY="9"><path className="rice" d="M4 9 1.8 4M4 9V2.5M4 9 6.2 4" /></marker>
        </defs>
        <g className="sun">
          <circle className="glow" cx="855" cy="70" r="150" fill={`url(#${id}-glow)`} />
          <g className="rays">{Array.from({ length: 14 }, (_, i) => <path key={i} d={i % 2 ? 'M855 10V-4' : 'M855 6V-14'} transform={`rotate(${Math.round(i * 25.714)} 855 70)`} />)}</g>
          <circle className="disc" cx="855" cy="70" r="46" />
          <path className="moon" d="M853.6 30A40 40 0 1 0 891.4 86.4A34 34 0 1 1 853.6 30Z" />
        </g>
        <path className="far" d="M0 306V262C70 236 130 250 200 244S330 214 420 236s150 30 240 16 300 20 380 4 100-24 160-14 140 26 260 14 160-22 240-12V306Z" />
        <path className="mount" d="M420 306C560 292 636 214 698 130Q714 110 733 110T768 130C830 214 884 286 990 306ZM720 306C826 288 886 226 944 146Q960 125 978 125T1012 146C1074 226 1140 290 1290 306Z" />
        <path className="shade" d="M420 306C560 292 636 214 698 130Q714 110 733 110C722 140 744 160 726 190C712 214 738 236 716 262C704 278 706 292 700 306ZM978 125Q995 125 1012 146C1074 226 1140 290 1290 306H1012C1022 288 1000 268 1010 244C1022 218 992 200 1000 176C1004 158 984 148 978 125Z" />
        <path className="ridge" d="M760 150c10 24 4 40 20 62M776 196c10 26 26 34 34 62M944 172c-10 22-2 38-20 58M930 232c-8 16-26 26-34 44" />
        <rect className="mist" x="0" y="196" width="1700" height="116" fill={`url(#${id}-mist)`} />
        <path className="trees" d={trees(from, to)} />
        <path className="f0" d="M0 312C300 304 600 316 855 312S1150 304 1700 312V420H0Z" />
        {TERRACES.map((d, i) => <g key={i}><path className={`f${i + 1}`} d={`${d}V420H0Z`} /><path className="dike" d={d} /></g>)}
        <path className="water" d="M118 347C240 339 380 343 470 350C420 361 220 364 96 358ZM1010 344C1070 338 1130 338 1200 341V350C1130 352 1060 353 990 351Z" />
        {ROWS.map(([y, step, k]) => <path key={y} d={rice(from + 8, to, y, step)} fill="none" strokeWidth={k} markerMid={`url(#${id}-rice)`} />)}
        <path className="road" d="M853 317C850 326 868 331 872 341C878 357 812 372 762 424H962C934 384 902 366 890 345C883 333 862 327 857 317Z" />
        <path className="lane" d="M856 321C860 331 880 336 881 347C882 362 866 384 862 424" />
        <path className="trunk" d="M640 338c4-26 2-44 12-66M668 344c-2-18 0-30-6-46" />
        <path className="palm" d="M652 272c-14-10-28-8-36 4c14-6 24-6 36-4c-10-16-22-20-34-14c14 2 24 6 34 14c-2-16-10-24-22-26c10 8 16 16 22 26c4-14 0-24-8-32c4 12 8 20 8 32c12-10 14-22 10-32c-2 12-4 22-10 32c14-8 26-6 34 4c-12-6-22-6-34-4zM662 298c-10-8-20-6-26 3c10-4 18-4 26-3c-6-12-16-14-24-10c10 1 16 5 24 10c0-12-6-18-14-20c6 6 10 12 14 20c6-10 14-12 20-12c-8 2-14 8-20 12c10-4 18-2 24 5c-8-4-16-5-24-5z" />
        <path className="wall" d="M1018 299h74v25h-74z" />
        <path className="window" d="M1026 307h9v8h-9zM1040 307h9v8h-9zM1062 307h9v8h-9zM1076 307h9v8h-9z" />
        <path className="door" d="M1052 306h7v18h-7z" />
        <path className="roof" d="M1012 300l12-15h62l12 15z" />
        <path className="pole" d="M1000 326V269" />
        <path className="flag" d="M1000 270q8-3 14 0t12 0v8q-6 3-12 0t-14 0z" /><path className="flag white" d="M1000 278q8-3 14 0t12 0v8q-6 3-12 0t-14 0z" />
      </svg>
      <svg className="birds" viewBox="0 0 90 40" focusable="false"><path d="M4 20q7-9 13 0q6-9 13 0M38 10q6-8 11 0q5-8 11 0M54 28q5-7 9 0q4-7 9 0" /></svg>
      {at === 'auth' && (
        <svg className="kite" viewBox="0 0 120 190" focusable="false">
          <path className="string" d="M46 52C60 110 96 130 112 188" />
          <path className="tail" d="M46 84q-14 12-4 26t-6 28" /><path className="bow" d="M37 98l-9-5v10l9-5 9-5v10zM41 122l-9-4 1 10 8-6 9-4v10zM36 140l-9-5v10l9-5 9-5v10z" />
          <path fill="#e8443a" d="M46 8 76 42H46z" /><path fill="#ffc83d" d="M46 8 16 42h30z" /><path fill="#ffc83d" d="M76 42 46 86V42z" /><path fill="#e8443a" d="M16 42l30 44V42z" />
        </svg>
      )}
    </div>
  );
}
