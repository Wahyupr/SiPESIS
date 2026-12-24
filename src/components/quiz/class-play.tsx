'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SHADE } from '@/components/answer-grid';
import { Icon } from '@/components/icon';
import { OPT, TimerBar, useCountdown } from './shared';

export interface PlayQuestion { body: string; options: string[]; correctIndex: number; timeLimit: number }

type Phase = 'intro' | 'ready' | 'question' | 'reveal' | 'end';

const CHEERS = ['Hebat! 🎉', 'Keren! 🌟', 'Mantap! 🚀', 'Yeay! 🥳', 'Luar biasa! 🏆'];
const COLORS = ['#d6336c', '#1c5fbf', '#a86400', '#008672', '#ffdb3a'];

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
        <Link href={`/kuis/${quizId}`} className="backlink"><Icon name="back" size={16} />{title}</Link>
        {(phase === 'question' || phase === 'reveal') && <span className="live-no">Soal <b>{i + 1}</b> dari {questions.length}</span>}
        {canFull && <button type="button" className="btn small" onClick={toggleFull}>{full ? 'Keluar layar penuh' : 'Layar penuh'}</button>}
      </div>

      {phase === 'intro' && (
        <div className="stage-center">
          <span className="stage-emoji" aria-hidden="true">🎮</span>
          <h1 className="stage-title">{title}</h1>
          <p className="stage-sub">{questions.length} soal · jawab bareng-bareng, ya!</p>
          <button type="button" className="btn primary big" onClick={start} autoFocus>Mulai! 🚀</button>
        </div>
      )}

      {phase === 'ready' && (
        <div className="stage-center" aria-live="assertive">
          <span key={count} className="count-num"><svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="10.6" /><path pathLength={1} d={SHADE} /></svg><b>{count > 0 ? count : 'Ayo!'}</b></span>
        </div>
      )}

      {(phase === 'question' || phase === 'reveal') && (
        <>
          <section key={run} className="qcard">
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
                  <span className="opt-bubble">
                    <b>{OPT[k].letter}</b><i aria-hidden="true">{OPT[k].shape}</i>
                    {right && <svg viewBox="-12 -12 24 24" aria-hidden="true"><path pathLength={1} d={SHADE} /></svg>}
                  </span>
                  <span className="opt-text">{o}{right && <span className="sr-only"> (jawaban benar)</span>}</span>
                </div>
              );
            })}
          </div>

          {phase === 'question' && (
            <div className="live-next"><button type="button" className="btn big" onClick={() => setPhase('reveal')}>Lihat jawaban</button></div>
          )}
          {phase === 'reveal' && (
            <>
              <Confetti key={run} />
              <div className="live-next">
                <p className="cheer" role="status">{CHEERS[i % CHEERS.length]} Jawabannya <b>{OPT[q.correctIndex].letter}</b></p>
                <button type="button" className="btn primary big" onClick={next} autoFocus>
                  {i + 1 < questions.length ? <>Soal berikutnya<Icon name="arrow" /></> : 'Selesai! 🏁'}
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
          <div className="row">
            <button type="button" className="btn primary big" onClick={start}>Main lagi</button>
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
