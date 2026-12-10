'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PlayerState } from '@/lib/quiz-types';
import { OPT, TimerBar, useCountdown, usePoll } from './shared';

export function PlayerLive() {
  const router = useRouter();
  const { data: s, setData, offline } = usePoll<PlayerState>('/api/main/state', 1200, () => router.replace('/main?x=out'));
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const left = useCountdown(s?.question?.remainingMs, `${s?.questionNo}:${s?.status}`);

  async function answer(choice: number) {
    if (sending || !s) return;
    setSending(true); setErr('');
    setData({ ...s, myChoice: choice }); // tampil terkirim seketika; server tetap pemutus akhir
    try {
      const r = await fetch('/api/main/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice }) });
      const d = await r.json().catch(() => null);
      if (r.status === 401) { router.replace('/main?x=out'); return; }
      if (r.ok && d?.state) {
        setData(d.state);
        if (d.result === 'closed') setErr('Waktu sudah habis.');
      } else if (!r.ok) setErr(d?.error ?? 'Gagal mengirim jawaban');
    } catch { setErr('Jawaban belum terkirim. Periksa internet kamu.'); }
    setSending(false);
  }

  if (!s) return <main className="play"><p className="muted" role="status">Memuat…</p></main>;
  const q = s.question;

  return (
    <main className="play">
      <header className="play-top">
        <span className="play-nick">{s.nickname}</span>
        <span className="play-score" aria-label={`Skor ${s.score}`}>{s.score}</span>
      </header>
      {offline && <div className="notice" role="status">Koneksi terputus, mencoba lagi…</div>}
      {err && <div className="notice" role="alert">{err}</div>}

      <div className="play-body" aria-live="polite">
        {s.status === 'lobby' && (
          <div className="play-center">
            <h1>Kamu sudah masuk</h1>
            <p>Lihat namamu di layar guru. Kuis dimulai sebentar lagi.</p>
            <p className="muted">{s.playerCount} pemain di ruangan</p>
          </div>
        )}

        {s.status === 'question' && q && (
          s.myChoice == null && left > 0 ? (
            <>
              <p className="muted play-count">Soal {s.questionNo} dari {s.total}</p>
              <TimerBar leftMs={left} totalSec={q.timeLimit} />
              <p className="qbody play-q">{q.body}</p>
              <div className="play-opts">
                {q.options.map((o, i) => (
                  <button key={i} className={`opt o${i}`} onClick={() => answer(i)} disabled={sending}>
                    <span className="opt-shape" aria-hidden="true">{OPT[i].shape}</span>
                    <span className="opt-text"><b>{OPT[i].letter}.</b> {o}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="play-center">
              <h1>{s.myChoice != null ? 'Jawaban terkirim' : 'Waktu habis'}</h1>
              <p>{s.myChoice != null ? `Kamu memilih ${OPT[s.myChoice]?.letter}. Menunggu pemain lain…` : 'Menunggu jawaban ditampilkan…'}</p>
            </div>
          )
        )}

        {s.status === 'reveal' && s.result && (
          <div className="play-center">
            <h1 className={s.result.correct ? 'ok' : 'no'}>{s.myChoice == null ? 'Tidak menjawab' : s.result.correct ? 'Benar!' : 'Belum tepat'}</h1>
            {s.result.correct && <p className="pts">+{s.result.points}</p>}
            {!s.result.correct && q && <p>Jawaban benar: <b>{OPT[s.result.correctIndex].letter}. {q.options[s.result.correctIndex]}</b></p>}
            <p className="play-rank">Peringkat kamu <b>{s.rank}</b> dari {s.playerCount}</p>
            <Top top={s.top} me={s.nickname} />
          </div>
        )}

        {s.status === 'ended' && (
          <div className="play-center">
            <h1>Kuis selesai</h1>
            <p className="play-rank">Kamu peringkat <b>{s.rank}</b> dari {s.playerCount} dengan <b>{s.score}</b> poin</p>
            <Top top={s.top} me={s.nickname} />
          </div>
        )}
      </div>
    </main>
  );
}

function Top({ top, me }: { top: PlayerState['top']; me: string }) {
  if (top.length === 0) return null;
  return (
    <ol className="lb play-lb" aria-label="Lima teratas">
      {top.map((t, i) => (
        <li key={i} className={t.nickname === me ? 'me' : ''}><span className="lb-rank">{i + 1}</span><span className="lb-name">{t.nickname}</span><b className="lb-score">{t.score}</b></li>
      ))}
    </ol>
  );
}
