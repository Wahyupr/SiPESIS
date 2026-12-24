'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SKIN_COOKIE, SKINS, type Skin } from '@/lib/skins';
import { SHADE } from './answer-grid';
import { lens } from './theme-toggle';

/** Pilihan tema di Pengaturan. Berlaku saat itu juga; cookie-nya dibaca server supaya halaman berikutnya langsung benar. */
export function SkinPicker({ current }: { current: Skin }) {
  const router = useRouter();
  const [skin, setSkin] = useState(current);
  const pick = (id: Skin, from: Element) => {
    setSkin(id);
    document.cookie = `${SKIN_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    lens(from, () => { document.documentElement.dataset.skin = id; });
    router.refresh(); // lambang dan gambar di sidebar dipilih server
  };
  return (
    <fieldset className="skins">
      <legend className="sr-only">Tema tampilan</legend>
      {SKINS.map((s) => (
        <label key={s.id} className="skin" data-skin={s.id}>
          <input type="radio" name="tema" value={s.id} checked={skin === s.id} onChange={(e) => pick(s.id, e.currentTarget.closest('label')!)} />
          <Peek skin={s.id} />
          <strong>{s.name}</strong>
          <small>{s.about}</small>
        </label>
      ))}
    </fieldset>
  );
}

const at = (n: number, f: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => <g key={i}>{f(i)}</g>);

/** Cuplikan Beranda tiap tema. Warnanya dari token tema itu sendiri (data-skin di kartunya), jadi ikut terang atau gelap. */
function Peek({ skin }: { skin: Skin }) {
  return (
    <svg className="peek" viewBox="0 0 240 150" aria-hidden="true" focusable="false">
      <rect className="k-bg" width="240" height="150" />
      {skin === 'ijazah' && <>
        <rect className="k-cover" width="62" height="150" /><path className="k-foil-line" d="M4.5 4.5h53v141h-53zM10 58h42v13H10z" />
        <circle className="k-foil-line" cx="31" cy="21" r="7" /><path className="k-foil-line" d="M31 19.5q-2-1.5-4.5-1.2v5.4q2.5-.3 4.5 1.2 2-1.5 4.5-1.2v-5.4q-2.5-.3-4.5 1.2z" /><rect className="k-foil" x="13" y="34" width="36" height="3.5" /><path className="k-foil" d="M10 43h42v.8H10zM10 45h42v.8H10z" />
        {at(4, (i) => <rect className="k-foil" x="21" y={62.5 + i * 17} width={i % 2 ? 20 : 26} height="4" opacity={i ? 0.6 : 1} />)}
        <rect className="k-sheet" x="62" width="178" height="17" /><rect className="k-ink" x="74" y="6" width="52" height="5" /><path className="k-kop" d="M62 15.5h178v2H62zM62 18.5h178v.8H62z" />
        <rect className="k-sheet" x="74" y="29" width="154" height="64" /><path className="k-gold" d="M78 33h146v56H78zM81 36h140v50H81z" />
        <rect className="k-ink" x="90" y="46" width="58" height="8" /><rect className="k-soft" x="90" y="61" width="40" height="4" /><rect className="k-soft" x="90" y="70" width="50" height="4" />
        {at(12, (i) => <ellipse className="k-gold" cx="191" cy="61" rx="20" ry="11" strokeWidth=".8" transform={`rotate(${i * 15} 191 61)`} />)}
        <rect className="k-sheet" x="74" y="103" width="154" height="38" />{at(3, (i) => <><rect className="k-ink" x={82 + i * 52} y="110" width="18" height="8" /><rect className="k-soft" x={82 + i * 52} y="123" width="28" height="3" /></>)}
        <linearGradient id="k-pelangi" gradientUnits="userSpaceOnUse" x1="74" x2="228"><stop className="i1" /><stop className="i2" offset=".5" /><stop className="i3" offset="1" /></linearGradient>
        <path fill="none" stroke="url(#k-pelangi)" d={`M74 134q5.5-6 11 0${'t11 0'.repeat(13)}M74 134q5.5 6 11 0${'t11 0'.repeat(13)}`} />
      </>}
      {skin === 'kertas' && <>
        <path className="k-sheet" d="M0 0h62v150H0zM74 26h154v66H74zM74 102h154v40H74z" />
        {at(9, (i) => <rect className="k-ink" y={6 + i * 16.5} width={i === 2 ? 9 : 4} height="3" />)}
        {at(4, (i) => <><circle className={i ? 'k-ring' : 'k-ink'} cx="22" cy={41 + i * 17} r="5.5" /><rect className="k-soft" x="33" y={39 + i * 17} width={i % 2 ? 17 : 22} height="4" rx="2" /></>)}
        <path className="k-ink" d="M78 30h4v4h-4zM220 30h4v4h-4zM78 84h4v4h-4zM220 84h4v4h-4z" />
        <rect className="k-ink" x="86" y="38" width="64" height="8" rx="2" /><rect className="k-soft" x="86" y="52" width="46" height="4" rx="2" />
        <rect className="k-ink" x="86" y="68" width="34" height="12" rx="6" />
        {at(24, (i) => { const x = 166 + (i % 6) * 9, y = 40 + Math.floor(i / 6) * 11; return i < 15 ? <path className="k-shade" d={SHADE} transform={`translate(${x} ${y}) scale(.36)`} /> : <circle className="k-ring" cx={x} cy={y} r="3.4" />; })}
        <rect className="k-mark" x="84" y="110" width="16" height="9" />
      </>}
      {skin === 'papan' && <>
        <rect className="k-sheet" x="70" y="8" width="162" height="134" rx="8" />
        {at(7, (i) => <path className="k-rule" d={`M70 ${26 + i * 17}h162`} />)}
        <path stroke="#ff8f8f" d="M80 8v134" />
        <rect x="8" y="8" width="54" height="134" rx="7" fill="#b8793f" /><rect x="12" y="12" width="46" height="123" rx="4" fill="#1d195d" />
        {at(4, (i) => <rect x="19" y={33 + i * 13} width={i % 2 ? 20 : 27} height="4" rx="2" fill={i ? '#fff' : '#ffc93c'} opacity={i ? 0.6 : 1} />)}
        <circle cx="26" cy="105" r="7" fill="none" stroke="#fff" strokeWidth="1.5" opacity=".85" /><path d="M36 118l12-6 3 1-1 3-12 5z" fill="#ffc93c" />
        <rect x="88" y="22" width="134" height="52" rx="7" fill="#221e6b" />
        <rect x="98" y="33" width="52" height="8" rx="4" fill="#fff" /><rect x="98" y="47" width="34" height="4" rx="2" fill="#fff" opacity=".6" /><rect x="98" y="57" width="42" height="4" rx="2" fill="#ffc93c" />
        <circle cx="198" cy="48" r="14" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="5" /><path d="M198 34a14 14 0 1 1-13.3 18.3" fill="none" stroke="#ffc93c" strokeWidth="5" strokeLinecap="round" />
        {at(3, (i) => <><rect className="k-card" x={88 + i * 46} y="88" width="42" height="40" rx="5" /><rect x={93 + i * 46} y="85" width="16" height="5" fill={['#ffc93c', '#3dd6b5', '#ff8fa3'][i]} transform={`rotate(-4 ${101 + i * 46} 87)`} /><rect className="k-ink" x={94 + i * 46} y="101" width="18" height="8" rx="2" /><rect className="k-soft" x={94 + i * 46} y="115" width="26" height="4" rx="2" /></>)}
      </>}
      {skin === 'gunung' && <>
        <rect className="k-side" width="62" height="150" />
        <path className="k-mount" d="M0 128Q14 120 20 106 24 99 28 106L38 119 45 108Q49 101 53 108 58 118 62 122V150H0z" /><path className="k-field" d="M0 134Q30 126 62 134V150H0z" />
        {at(4, (i) => <><circle className={i ? 'k-sheet' : 'k-sun'} cx="16" cy={30 + i * 17} r="5.5" /><rect className={i ? 'k-soft' : 'k-ink'} x="27" y={28 + i * 17} width={i % 2 ? 18 : 24} height="4" rx="2" /></>)}
        <svg x="74" y="16" width="154" height="78" viewBox="0 0 154 78">
          <clipPath id="k-hero"><rect width="154" height="78" rx="10" /></clipPath>
          <g clipPath="url(#k-hero)"><rect className="k-sky" width="154" height="78" /><circle className="k-sun" cx="107" cy="25" r="10" /><path className="k-mount" d="M52 62C72 58 80 40 88 26Q92 19 96 26L108 46 119 28Q123 21 127 28C134 42 144 58 160 62z" /><path className="k-field" d="M0 60Q80 52 154 60V78H0z" /><path className="k-road" d="M107 58Q114 63 96 78h30Q118 64 109 58z" /></g>
        </svg>
        <rect className="k-ink" x="84" y="27" width="50" height="8" rx="3" /><rect className="k-soft" x="84" y="41" width="34" height="4" rx="2" />
        {at(3, (i) => <><rect className="k-sheet" x={74 + i * 53} y="103" width="48" height="38" rx="8" /><rect className="k-ink" x={82 + i * 53} y="112" width="18" height="8" rx="2" /><rect className="k-soft" x={82 + i * 53} y="126" width="30" height="4" rx="2" /></>)}
      </>}
    </svg>
  );
}
