// Gambar hiasan bersama untuk halaman masuk dan sidebar aplikasi (tema papan tulis). Hiasan saja: aria-hidden.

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
    <svg className="sidebar-doodle" viewBox="0 0 220 150" aria-hidden="true" focusable="false">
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
  );
}
