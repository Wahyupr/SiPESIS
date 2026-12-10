'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostAction, HostState } from '@/lib/quiz-types';
import { OPT, TimerBar, useCountdown, usePoll } from './shared';

export function HostLive({ sessionId }: { sessionId: string }) {
  const url = `/api/kuis/host/${sessionId}`;
  const [gone, setGone] = useState(false);
  const { data: s, setData, offline } = usePoll<HostState>(url, 1200, () => setGone(true));
  const [msg, setMsg] = useState('');
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  const act = useCallback(async (action: HostAction, playerId?: string) => {
    setMsg('');
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, playerId }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) { setMsg(d?.error ?? 'Gagal'); return; }
    setData(d);
  }, [url, setData]);

  const left = useCountdown(s?.question?.remainingMs, `${s?.questionNo}:${s?.status}`);
  const all = !!s && s.players.length > 0 && s.answeredCount === s.players.length;

  // Otomatis tampilkan jawaban saat waktu habis (+jeda toleransi jaringan) atau semua sudah menjawab; sekali per soal.
  // Timer sengaja tidak dibersihkan oleh efek: efek ini jalan ulang tiap 100 ms dan akan membatalkannya sendiri.
  const fired = useRef('');
  useEffect(() => {
    if (!s || s.status !== 'question' || !s.question) return;
    const key = `${s.questionNo}`;
    if (fired.current === key) return;
    if (left <= 0 || all) { fired.current = key; setTimeout(() => act('reveal'), all && left > 0 ? 700 : 1200); }
  }, [s, left, all, act]);

  if (gone) return <p className="emptynote">Sesi ini tidak ditemukan atau bukan milik Anda. <Link href="/kuis">Kembali ke daftar kuis</Link>.</p>;
  if (!s) return <p className="muted" role="status">Memuat…</p>;

  const q = s.question;
  const last = s.questionNo >= s.total;

  return (
    <div className="live">
      {offline && <div className="notice" role="status">Koneksi terputus, mencoba lagi…</div>}
      {msg && <div className="notice" role="alert">{msg}</div>}

      <div className="live-head">
        <div><span className="muted">Kuis</span><h1>{s.title}</h1></div>
        <div className="live-head-r">
          {s.status !== 'lobby' && s.status !== 'ended' && <span className="pill">Soal {s.questionNo} dari {s.total}</span>}
          {s.status !== 'ended' && <button className="btn small danger" onClick={() => { if (confirm('Akhiri kuis sekarang?')) act('end'); }}>Akhiri</button>}
        </div>
      </div>

      {s.status === 'lobby' && (
        <>
          <section className="pin-card" aria-label="PIN kuis">
            <p>Buka <b>{origin ? origin.replace(/^https?:\/\//, '') : '…'}/main</b> di HP, lalu masukkan PIN</p>
            <div className="pin" aria-label={`PIN ${s.pin.split('').join(' ')}`}>{s.pin.slice(0, 3)} {s.pin.slice(3)}</div>
          </section>
          <section className="card">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>Pemain yang sudah masuk <span className="muted" style={{ fontWeight: 400 }}>({s.players.length})</span></h2>
              <button className="btn primary" onClick={() => act('start')} disabled={s.players.length === 0}>Mulai kuis</button>
            </div>
            {s.players.length === 0
              ? <p className="muted" style={{ margin: 0 }} aria-live="polite">Menunggu siswa bergabung…</p>
              : <ul className="chips" aria-live="polite">
                  {s.players.map((p) => (
                    <li key={p.id}>{p.nickname}
                      <button onClick={() => act('kick', p.id)} aria-label={`Keluarkan ${p.nickname}`} title="Keluarkan">×</button>
                    </li>
                  ))}
                </ul>}
          </section>
        </>
      )}

      {(s.status === 'question' || s.status === 'reveal') && q && (
        <>
          <section className="qcard">
            <p className="qbody">{q.body}</p>
            {s.status === 'question' && <TimerBar leftMs={left} totalSec={q.timeLimit} />}
          </section>
          <div className="opts-grid">
            {q.options.map((o, i) => {
              const right = s.status === 'reveal' && q.correctIndex === i;
              const dim = s.status === 'reveal' && !right;
              return (
                <div key={i} className={`opt o${i} ${right ? 'right' : ''} ${dim ? 'dim' : ''}`}>
                  <span className="opt-shape" aria-hidden="true">{OPT[i].shape}</span>
                  <span className="opt-text"><b>{OPT[i].letter}.</b> {o}{right && <span className="sr-only"> (jawaban benar)</span>}</span>
                  {s.distribution && <span className="opt-n">{s.distribution[i]}</span>}
                </div>
              );
            })}
          </div>

          {s.status === 'question' && (
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span aria-live="polite"><b>{s.answeredCount}</b> dari {s.players.length} sudah menjawab</span>
              <button className="btn" onClick={() => act('reveal')}>Tampilkan jawaban</button>
            </div>
          )}
          {s.status === 'reveal' && (
            <>
              <Board players={s.players} limit={5} title="Peringkat sementara" />
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn primary" onClick={() => act('next')}>{last ? 'Lihat hasil akhir' : 'Soal berikutnya'}</button>
              </div>
            </>
          )}
        </>
      )}

      {s.status === 'ended' && (
        <>
          <Podium players={s.players} />
          <Board players={s.players} limit={s.players.length} title="Semua peringkat" from={3} />
          <div className="row"><Link href="/kuis" className="btn primary">Kembali ke daftar kuis</Link></div>
        </>
      )}
    </div>
  );
}

function Board({ players, limit, title, from = 0 }: { players: HostState['players']; limit: number; title: string; from?: number }) {
  const rows = players.slice(from, limit);
  if (rows.length === 0) return null;
  return (
    <section className="card" aria-label={title}>
      <h2>{title}</h2>
      <ol className="lb" start={from + 1}>
        {rows.map((p) => (
          <li key={p.id}><span className="lb-rank">{p.rank}</span><span className="lb-name">{p.nickname}</span><b className="lb-score">{p.score}</b></li>
        ))}
      </ol>
    </section>
  );
}

function Podium({ players }: { players: HostState['players'] }) {
  const top = players.slice(0, 3);
  if (top.length === 0) return <p className="emptynote">Tidak ada pemain.</p>;
  // Urutan tampil 2-1-3 agar juara di tengah.
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return (
    <section className="podium" aria-label="Juara">
      {order.map((p) => (
        <div key={p.id} className={`pod pod${p.rank > 3 ? 3 : p.rank}`}>
          <span className="pod-name">{p.nickname}</span>
          <b className="pod-score">{p.score}</b>
          <span className="pod-step">{p.rank}</span>
        </div>
      ))}
    </section>
  );
}
