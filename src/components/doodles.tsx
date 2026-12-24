// Gambar tema papan tulis: halaman masuk, sidebar, dan kepala Beranda. Hiasan saja: aria-hidden.

export const d = (s: number) => ({ '--d': `${s}s` }) as React.CSSProperties;

/** Logo buku tulis bergaris, mengikuti warna teks. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="26" height="26" rx="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <line x1="8" y1="1" x2="8" y2="27" stroke="#c7d2fe" strokeWidth="1.5" />
      <line x1="12" y1="10" x2="23" y2="10" stroke="currentColor" strokeWidth="1.5" />
      <line x1="12" y1="15" x2="23" y2="15" stroke="currentColor" strokeWidth="1.5" />
      <line x1="12" y1="20" x2="19" y2="20" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function ChalkFilter() {
  return (
    <defs>
      <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="3" />
        <feDisplacementMap in="SourceGraphic" scale="1.6" />
      </filter>
    </defs>
  );
}

export function PaperPlane({ path, dur = 9 }: { path: string; dur?: number }) {
  return (
    <>
      <path className="trail" d={path} />
      <g className="plane">
        <g transform="translate(-14 0)">
          <path d="M0 -10 L28 0 L0 10 L6 0 Z" fill="#fff" />
          <path d="M6 0 L28 0 L9 5 Z" fill="#c7d2fe" />
        </g>
        <animateMotion dur={`${dur}s`} repeatCount="indefinite" rotate="auto" path={path} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .55 1" />
      </g>
    </>
  );
}

/** Pensil melayang; letak/putaran lewat transform pembungkus. */
export function Pencil({ transform, delay = 0 }: { transform: string; delay?: number }) {
  return (
    <g transform={transform}>
      <g className="bob" style={d(delay)}>
        <rect x="-52" y="-8" width="12" height="16" rx="3" fill="#ff8fa3" stroke="#16133d" strokeWidth="2" />
        <rect x="-41" y="-8" width="7" height="16" fill="#cfd4de" stroke="#16133d" strokeWidth="2" />
        <rect x="-34" y="-8" width="58" height="16" fill="#ffc93c" stroke="#16133d" strokeWidth="2" />
        <path d="M-34 -2.5 h58" stroke="#e0a51e" strokeWidth="2" />
        <path d="M24 -8 L42 0 L24 8 Z" fill="#f6d9ae" stroke="#16133d" strokeWidth="2" strokeLinejoin="round" />
        <path d="M36 -2.7 L42 0 L36 2.7 Z" fill="#16133d" />
      </g>
    </g>
  );
}

/** Bintang kuning berputar pelan. */
export function Star({ transform, delay = 0 }: { transform: string; delay?: number }) {
  return (
    <g transform={transform}>
      <g className="spin" style={d(delay)}>
        <path d="M0 -15 L4.4 -5.5 L14.5 -4.6 L6.8 2.2 L9.1 12.2 L0 6.9 L-9.1 12.2 L-6.8 2.2 L-14.5 -4.6 L-4.4 -5.5 Z"
              fill="#ffc93c" stroke="#16133d" strokeWidth="2" strokeLinejoin="round" />
      </g>
    </g>
  );
}

/** Coretan kapur kecil di kaki sidebar aplikasi. */
export function SidebarDoodle() {
  const trail = 'M-20 112 C 40 50, 110 130, 160 70 S 230 10, 250 -5';
  return (
    <div className="art side-doodle" aria-hidden="true">
      <svg viewBox="0 0 220 150" focusable="false">
        <ChalkFilter />
        <g filter="url(#chalk)">
          <circle className="chalk" pathLength={1} style={d(0.3)} cx="50" cy="58" r="30" transform="rotate(-100 50 58)" />
          <text className="chalk-text grade" x="50" y="69" style={d(1)}>A+</text>
          <text className="chalk-text small" x="12" y="138" style={d(1.6)}>Semangat belajar!</text>
        </g>
        <g className="twinkles" stroke="#fff" strokeWidth="2" strokeLinecap="round">
          <path style={d(0)} d="M106 20 h6 M109 17 v6" />
          <path style={d(1.2)} d="M200 96 h6 M203 93 v6" />
          <path style={d(2.1)} d="M14 12 h6 M17 9 v6" />
        </g>
        <PaperPlane path={trail} dur={8} />
        <Star transform="translate(150 28) scale(.85)" delay={0.4} />
        <Pencil transform="translate(170 104) rotate(-28) scale(.7)" delay={0.6} />
      </svg>
      <Ledge />
    </div>
  );
}

/** Tiga batang kapur di baki papan. */
const Ledge = () => <span className="ledge" aria-hidden="true"><i /><i /><i /></span>;

/** Kepala Beranda: bintang, pesawat kertas, dan pensil di antara salam dan cincin persentase. */
export function HeroDoodle() {
  return (
    <svg className="art hero-doodle" viewBox="0 0 260 150" aria-hidden="true" focusable="false">
      <PaperPlane path="M-10 130 C 60 60, 120 140, 170 80 S 240 20, 270 5" dur={9} />
      <Star transform="translate(60 40)" delay={0.3} />
      <Pencil transform="translate(180 112) rotate(-24) scale(.9)" delay={0.6} />
    </svg>
  );
}

const TRAIL = 'M-30 250 C 60 190, 110 110, 200 140 S 290 250, 330 180 S 370 50, 440 30';

/** Halaman masuk: coretan kapur tergambar berurutan, pesawat kertas terbang, stiker alat tulis melayang. */
export function BoardScene() {
  return (
    <div className="art board">
      <svg className="auth-scene" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        <ChalkFilter />

        {/* coretan kapur */}
        <g filter="url(#chalk)">
          <text className="chalk-text" x="28" y="62" style={d(0.2)}>a² + b² = c²</text>
          <path className="chalk" pathLength={1} style={d(0.9)} d="M28 76 q 12 -8 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0" />
          <path className="chalk" pathLength={1} style={d(1.5)} d="M40 130 L40 235 L150 235 Z" />
          <path className="chalk" pathLength={1} style={d(2.2)} d="M40 220 h15 v15" />
          <text className="chalk-text small" x="20" y="188" style={d(2.5)}>a</text>
          <text className="chalk-text small" x="90" y="258" style={d(2.6)}>b</text>
          <text className="chalk-text small" x="102" y="176" style={d(2.7)}>c</text>
          <circle className="chalk" pathLength={1} style={d(1.2)} cx="325" cy="70" r="36" transform="rotate(-100 325 70)" />
          <text className="chalk-text grade" x="325" y="82" style={d(1.9)}>A+</text>
          <path className="chalk" pathLength={1} style={d(3)} d="M200 40 l4 10 l11 1 l-8 7 l3 11 l-10 -6 l-10 6 l3 -11 l-8 -7 l11 -1 z" />
        </g>

        {/* debu kapur berkelip */}
        <g className="twinkles" stroke="#fff" strokeWidth="2" strokeLinecap="round">
          <path style={d(0)} d="M170 100 h8 M174 96 v8" />
          <path style={d(1.1)} d="M380 130 h8 M384 126 v8" />
          <path style={d(2.3)} d="M250 285 h8 M254 281 v8" />
          <path style={d(0.6)} d="M120 20 h6 M123 17 v6" />
        </g>

        <PaperPlane path={TRAIL} />

        {/* stiker alat sekolah */}
        <Pencil transform="translate(300 225) rotate(-32)" />
        <g transform="translate(205 262) rotate(-8)">
          <g className="bob" style={d(0.8)}>
            <rect x="-28" y="-19" width="56" height="38" rx="4" fill="#ff6b6b" stroke="#16133d" strokeWidth="2" />
            <rect x="-28" y="-19" width="9" height="38" rx="3" fill="#e2505b" stroke="#16133d" strokeWidth="2" />
            <rect x="-12" y="-9" width="30" height="11" rx="2" fill="#fff" />
            <path d="M-8 -4 h22" stroke="#ff6b6b" strokeWidth="2" strokeLinecap="round" />
            <path d="M-22 19 h48" stroke="#fff" strokeWidth="3" />
          </g>
        </g>
        <g transform="translate(362 150) rotate(14)">
          <g className="bob" style={d(1.6)}>
            <path d="M-20 -20 L22 22 L-20 22 Z" fill="#3dd6b5" stroke="#16133d" strokeWidth="2" strokeLinejoin="round" />
            <path d="M-11 2 L2 15 L-11 15 Z" fill="#221e6b" />
            <path d="M-20 -8 h5 M-20 2 h5 M-20 12 h5" stroke="#16133d" strokeWidth="2" />
          </g>
        </g>
        <Star transform="translate(262 100)" delay={0.4} />
      </svg>
      <p>Belajar hari ini,<br />bangga di rapor nanti.</p>
      <Ledge />
    </div>
  );
}
