'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { OPT, TimerBar, useCountdown } from './shared';

export interface PlayQuestion { body: string; options: string[]; correctIndex: number; timeLimit: number }

type Phase = 'intro' | 'ready' | 'question' | 'reveal' | 'end';

const CHEERS = ['Hebat! 🎉', 'Keren! 🌟', 'Mantap! 🚀', 'Yeay! 🥳', 'Luar biasa! 🏆'];
const COLORS = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];

/** Kuis bareng satu layar (proyektor): guru memandu, kelas menjawab bersama. Tanpa HP, tanpa PIN, semua di browser. */
export function ClassPlay({ quizId, title, questions }: { quizId: string; title: string; questions: PlayQuestion[] }) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [i, setI] = useState(0);
  const [count, setCount] = useState(3);
  const [run, setRun] = useState(0); // naik tiap soal dimulai: mereset timer dan memutar ulang animasi
  const q = questions[i];
  const left = useCountdown(phase === 'question' ? q.timeLimit * 1000 : null, String(run));

  // Layar penuh pada panggung saja: menu & sidebar aplikasi tidak ikut tampil. Esc keluar (bawaan browser).
  const stage = useRef<HTMLDivElement>(null);
  const [canFull, setCanFull] = useState(false); // iPhone Safari tidak mendukung Fullscreen API
  const [full, setFull] = useState(false);
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const enterFull = () => { if (document.fullscreenEnabled && !document.fullscreenElement) stage.current?.requestFullscreen().catch(() => {}); };
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : enterFull());

  const ask = (n: number) => { setI(n); setRun((r) => r + 1); setPhase('question'); };
  const start = () => { enterFull(); setCount(3); setPhase('ready'); };
  const next = () => (i + 1 < questions.length ? ask(i + 1) : setPhase('end'));

  // Hitung mundur 3-2-1-Ayo! sebelum soal pertama.
  useEffect(() => {
    if (phase !== 'ready') return;
    const t = setTimeout(() => (count > 0 ? setCount(count - 1) : ask(0)), 800);
    return () => clearTimeout(t);
  }, [phase, count]);

  useEffect(() => { if (phase === 'question' && left <= 0) setPhase('reveal'); }, [phase, left]);

  return (
    <div className="live stage" ref={stage}>
      <div className="live-head">
        <Link href={`/kuis/${quizId}`} className="muted">← {title}</Link>
        <div className="row" style={{ alignItems: 'center' }}>
          {(phase === 'question' || phase === 'reveal') && <span className="pill">Soal {i + 1} dari {questions.length}</span>}
          {canFull && <button className="btn" onClick={toggleFull}>{full ? 'Keluar layar penuh' : 'Layar penuh ⛶'}</button>}
        </div>
      </div>

      {phase === 'intro' && (
        <div className="stage-center">
          <span className="stage-emoji" aria-hidden="true">🎮</span>
          <h1 className="stage-title">{title}</h1>
          <p className="stage-sub">{questions.length} soal · jawab bareng-bareng, ya!</p>
          <button className="btn primary big" onClick={start} autoFocus>Mulai! 🚀</button>
        </div>
      )}

      {phase === 'ready' && (
        <div className="stage-center" aria-live="assertive">
          <span key={count} className="count-num">{count > 0 ? count : 'Ayo!'}</span>
        </div>
      )}

      {(phase === 'question' || phase === 'reveal') && (
        <>
          <section key={run} className="qcard q-in">
            <p className="qbody">{q.body}</p>
            {phase === 'question' && (
              <div className={left <= 5000 ? 'hurry' : ''}><TimerBar leftMs={left} totalSec={q.timeLimit} /></div>
            )}
          </section>
          <div className="opts-grid" key={`o${run}`}>
            {q.options.map((o, k) => {
              const right = phase === 'reveal' && k === q.correctIndex;
              const dim = phase === 'reveal' && !right;
              return (
                <div key={k} className={`opt o${k} ${right ? 'right' : ''} ${dim ? 'dim' : ''}`} style={{ animationDelay: right ? '0s' : `${k * 90}ms` }}>
                  <span className="opt-shape" aria-hidden="true">{OPT[k].shape}</span>
                  <span className="opt-text"><b>{OPT[k].letter}.</b> {o}{right && <span className="sr-only"> (jawaban benar)</span>}</span>
                </div>
              );
            })}
          </div>

          {phase === 'question' && (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setPhase('reveal')}>Lihat jawaban</button>
            </div>
          )}
          {phase === 'reveal' && (
            <>
              <Confetti key={run} />
              <p className="cheer" role="status">
                {CHEERS[i % CHEERS.length]} Jawabannya <b>{OPT[q.correctIndex].letter}</b>
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn primary big" onClick={next} autoFocus>
                  {i + 1 < questions.length ? 'Soal berikutnya →' : 'Selesai! 🏁'}
                </button>
              </div>
            </>
          )}
        </>
      )}

      {phase === 'end' && (
        <div className="stage-center">
          <Confetti n={120} />
          <div className="stage-stars" aria-hidden="true">
            {['⭐', '🏆', '🎈', '🌟', '🎉'].map((e, k) => <span key={k} style={{ animationDelay: `${k * 150}ms` }}>{e}</span>)}
          </div>
          <h1 className="stage-title">Hore, kuis selesai!</h1>
          <p className="stage-sub">Terima kasih sudah ikut main bareng. Kalian hebat!</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn primary big" onClick={start}>Main lagi 🔁</button>
            <Link href={`/kuis/${quizId}`} className="btn big">Kembali ke kuis</Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** Hiasan murni CSS; disembunyikan bila pengguna memilih gerak dikurangi. */
function Confetti({ n = 70 }: { n?: number }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, k) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.5,
    dur: 1.8 + Math.random() * 1.6,
    size: 6 + Math.random() * 8,
    rot: Math.round(Math.random() * 1080 - 540),
    color: COLORS[k % COLORS.length],
  })), [n]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, k) => (
        <i key={k} style={{
          left: `${b.left}%`, width: b.size, height: b.size * 0.5, background: b.color,
          animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--rot': `${b.rot}deg`,
        } as CSSProperties} />
      ))}
    </div>
  );
}
