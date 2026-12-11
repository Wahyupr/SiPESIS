import { ChalkFilter, Logo, PaperPlane, Pencil, Star, d } from '@/components/doodles';

/** Kerangka halaman masuk/MFA/gabung kuis: papan tulis beranimasi di kiri, kertas bergaris dengan formulir di kanan. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="auth-brand">
          <Logo />
          <span>Sistem Penilaian Siswa</span>
        </div>
        <BoardScene />
        <div className="auth-statement">
          <p>Belajar hari ini,<br />bangga di rapor nanti.</p>
          <small>Untuk SMP/MTs dan SMA/MA</small>
        </div>
        <div className="auth-ledge" aria-hidden="true"><i /><i /><i /></div>
      </aside>
      <main className="auth-main">
        <div className="auth-panel">{children}</div>
      </main>
    </div>
  );
}

const TRAIL = 'M-30 250 C 60 190, 110 110, 200 140 S 290 250, 330 180 S 370 50, 440 30';

/** Coretan kapur tergambar berurutan, pesawat kertas terbang, stiker alat tulis melayang. Hiasan saja. */
function BoardScene() {
  return (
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
  );
}
