import { Typed } from './typed';

/** Satu elips yang diputar berulang: pola guilloche, garis pengaman di ijazah dan uang kertas. */
const rosette = (rx: number, ry: number, n: number) => Array.from({ length: n }, (_, i) => (
  <ellipse key={i} rx={rx} ry={ry} pathLength={1} transform={`rotate(${(i * 180) / n})`} style={{ '--i': i / n } as React.CSSProperties} />
));

/** Lambang aplikasi: buku terbuka dalam lingkaran berbutir. Jangan diganti Garuda atau Tut Wuri Handayani; pemakaiannya diatur negara. */
const EMBLEM = (
  <g className="emblem" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round">
    <circle r="18.4" pathLength={96} strokeWidth="1.5" strokeLinecap="round" strokeDasharray="0 2" /><circle r="15.6" />
    <path d="M0-5.6C-2.8-7.7-6.2-8.2-9.6-7.8V5.8C-6.2 5.4-2.8 5.9 0 8 2.8 5.9 6.2 5.4 9.6 5.8V-7.8C6.2-8.2 2.8-7.7 0-5.6V8" />
  </g>
);
export const Emblem = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="-20 -20 40 40" aria-hidden="true" focusable="false">{EMBLEM}</svg>;

/** Garis segel dipakai dua kali: pucat seluruhnya, lalu emas sebesar `--pct` (dipotong CSS). */
const LINES = <>{rosette(83, 56, 30)}{rosette(56, 45, 18)}</>;
const Rim = ({ text }: { text: string }) => (
  <>
    <circle className="bead" r="97.5" pathLength={400} />
    <path id="segel-atas" d="M-86.5 0A86.5 86.5 0 0 1 86.5 0" /><path id="segel-bawah" d="M-92.7 0A92.7 92.7 0 0 0 92.7 0" />
    <text><textPath href="#segel-atas" startOffset="50%">{text}</textPath></text>
    <text><textPath href="#segel-bawah" startOffset="50%">SISTEM PENILAIAN SISWA</textPath></text>
    <path className="star" d="M-89.6-3.5V3.5M-93.1 0H-86.1M89.6-3.5V3.5M86.1 0H93.1" />
  </>
);

/** Segel di Beranda. `p` 0-100 = persentase nilai final; angkanya ditulis halaman di tengah segel. Tanpa `p`, tengahnya lambang. */
export function Seal({ p }: { p?: number }) {
  return (
    <div className="art seal" aria-hidden="true" style={{ '--pct': p ?? 100 } as React.CSSProperties}>
      <svg viewBox="-100 -100 200 200" focusable="false">
        <Rim text={p === undefined ? 'JUJUR · TELITI · ADIL' : 'NILAI YANG SUDAH FINAL'} />{LINES}
        {p === undefined && <g transform="scale(1.9)">{EMBLEM}</g>}
      </svg>
      <svg className="seal-on" viewBox="-100 -100 200 200" focusable="false">{LINES}</svg>
    </div>
  );
}

/**
 * Halaman masuk: map ijazah yang terbuka, isinya "Surat Tanda Masuk". Nama terisi dari email yang diketik, tanda tangan tergores
 * begitu sandi terisi, dan segel dicap saat diproses (diatur CSS lewat :has). Satu kata di `words` = keadaan khusus: dicap merah.
 */
export function Certificate({ words = [] }: { words?: string[] }) {
  const stamp = words.length === 1 ? words[0] : '', w = stamp.length * 24.8;
  return (
    <div className="art folder" aria-hidden="true">
      <div className="folder-front"><Emblem size={120} /><p>Penilaian Siswa</p></div>
      <svg className="paper" viewBox="60 66 500 726" focusable="false">
        <defs>
          <linearGradient id="pelangi" x2="1" y2="1"><stop className="i1" offset=".1" /><stop className="i2" offset=".5" /><stop className="i3" offset=".9" /></linearGradient>
          <mask id="tanda-air"><g transform="translate(310 420)" stroke="#fff" fill="none" strokeWidth="1">{rosette(248, 166, 36)}{rosette(166, 56, 30)}</g></mask>
        </defs>
        <rect width="620" height="840" fill="url(#pelangi)" mask="url(#tanda-air)" opacity=".3" />
        <g transform="translate(310 118) scale(2.3)">{EMBLEM}</g>
        <text className="caps" x="310" y="204">SISTEM PENILAIAN SISWA</text>
        <text className="title" x="310" y="264">Surat Tanda Masuk</text>
        <text className="start" x="214" y="306">Nomor</text><path className="dots" d="M274 309H414" /><Typed field="code" size={22} room={140} x={344} y={304} />
        <text x="310" y="376">Dengan ini menerangkan bahwa</text>
        <path className="dots" d="M90 440H530" /><Typed field="email" size={31} room={430} x={310} y={430} />
        <text x="310" y="484">berhak membuka nilai dan rapor sesuai</text>
        <text x="310" y="512">dengan peran yang diberikan sekolah.</text>

        <text x="434" y="604">{new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(new Date())}</text>
        <path className="sign" pathLength={1} d="M352 692C356 650 372 628 380 642 388 660 360 700 366 704 376 708 388 674 398 672 408 672 396 700 406 700 416 698 420 674 430 674 440 676 428 700 438 700 450 698 452 668 462 650 470 636 476 644 470 658 460 680 456 700 466 700 478 698 484 676 494 678 502 680 492 698 502 698 514 696 520 686 532 682M346 716C400 702 470 704 526 710" />
        <path className="rule" d="M338 728H530" /><text className="small" x="434" y="752">Pemegang akun</text>
        <circle className="dots" cx="182" cy="676" r="72" /><text className="small" x="182" y="681">tempat cap</text>
        <g className="cap" transform="translate(182 676)"><g className="cap-in">
          <path className="ribbon" d="M-34 52-52 112-30 102-18 118 0 60 18 118 30 102 52 112 34 52Z" /><circle className="seal-face" r="78" />
          <g transform="scale(.76)"><Rim text="SURAT TANDA MASUK" />{LINES}<g transform="scale(1.9)">{EMBLEM}</g></g>
        </g></g>

        {stamp && <g className="stamp" transform="translate(310 600) rotate(-11)"><g className="cap-in"><rect x={-w / 2 - 30} y="-44" width={w + 60} height="88" rx="6" /><rect x={-w / 2 - 22} y="-36" width={w + 44} height="72" rx="3" /><text dy=".36em" textLength={w} lengthAdjust="spacingAndGlyphs">{stamp}</text></g></g>}
      </svg>
    </div>
  );
}
