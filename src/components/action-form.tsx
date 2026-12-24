'use client';
import { createContext, useEffect, useRef, useState } from 'react';
import { Toast } from './toast';

/** ok = tersimpan, halaman barunya masih ditunggu; done = sudah terpasang, ✓ bertahan sebentar lagi. */
type Result = 'idle' | 'busy' | 'ok' | 'done' | 'err';
/**
 * Keadaan formulir ini, dibaca PendingButton; null = tombolnya di luar ActionForm. Dicatat sendiri karena useFormStatus di React
 * bawaan Next 15.5 kembali ke "tidak diproses" bila tombolnya digambar ulang di tengah proses: klik kedua lolos, datanya dobel.
 */
export const ResultContext = createContext<Result | null>(null);

const DOWN = 'Server atau database sedang tidak bisa dihubungi. Isian Anda tidak hilang; coba lagi sebentar lagi. Bila tetap gagal, muat ulang halaman.';
const EXPIRED = 'Sesi masuk Anda sudah berakhir. Isian Anda belum hilang: buka tab baru, masuk lagi, lalu kembali ke sini dan tekan tombolnya sekali lagi.';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const closeAll = (root: ParentNode) => root.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());

/** Pesan gagal dari sebuah aksi server; '' bila berhasil. Pindah ke halaman lain dilempar lagi: Next yang menanganinya. */
export function failure(e: unknown): string {
  const digest = (e as { digest?: unknown } | null)?.digest;
  if (e instanceof Error && e.message === 'UNAUTHENTICATED') return EXPIRED; // dari middleware.ts
  if (typeof digest !== 'string' || !digest.startsWith('NEXT_')) {
    console.error(e);
    return DOWN; // koneksi putus atau galat server: tanpa ini halaman diganti error.tsx dan semua ketikan hilang
  }
  if (digest.startsWith('NEXT_REDIRECT;')) {
    const to = new URL(digest.split(';').slice(2, -2).join(';'), location.origin);
    if (to.pathname === location.pathname) return to.searchParams.get('err') ?? '';
  }
  throw e;
}

/**
 * <form> untuk aksi server. Aksi di sini berakhir dengan redirect ke halaman yang sama (?ok= / ?err=), dan isi halaman
 * yang baru sudah ikut di jawabannya. Tanpa pembungkus ini Next memasang ulang seluruh halaman untuk redirect itu:
 * animasi tombol terputus, ketikan hilang saat gagal, dan data diambil dua kali.
 */
export function ActionForm({ action, children, ...rest }: Omit<React.ComponentProps<'form'>, 'action'> & {
  action: (fd: FormData) => Promise<void>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const phase = useRef<'idle' | 'running' | 'returned'>('idle'); // returned = aksi berhasil, halaman barunya belum terpasang
  const saved = useRef(false); // aksi terakhir berhasil
  const typed = useRef(false); // ada ketikan baru sejak dikirim
  const [result, setResult] = useState<Result>('idle');
  const [error, setError] = useState<{ text: string; inline: boolean }>();

  useEffect(() => {
    // Setelah aksi, React mengosongkan formulir, kadang baru beberapa detik kemudian. Itu dibatalkan bila aksinya gagal atau
    // sudah ada ketikan baru; isian dialog dikosongkan saat dialognya ditutup.
    // Pendengar asli (bukan onReset) karena React mematikan event-nya sendiri selama commit.
    const el = form.current!;
    const onReset = (e: Event) => {
      if (phase.current === 'returned') { phase.current = 'idle'; setResult('done'); }
      const dialog = el.closest('dialog');
      if (dialog ? dialog.open : !saved.current || typed.current) e.preventDefault(); else setError(undefined);
    };
    const onInput = () => { typed.current = true; };
    el.addEventListener('reset', onReset);
    el.addEventListener('input', onInput);
    return () => { el.removeEventListener('reset', onReset); el.removeEventListener('input', onInput); };
  }, []);
  useEffect(() => {
    if (result !== 'done' && result !== 'err') return;
    const t = setTimeout(() => setResult('idle'), result === 'done' ? 1000 : 1600);
    return () => clearTimeout(t);
  }, [result]);

  const onSubmit = (e: React.FormEvent) => {
    // Klik ganda ditolak; ketikan baru setelah tersimpan boleh langsung dikirim lagi.
    if (phase.current === 'running' || (phase.current === 'returned' && !typed.current)) return e.preventDefault();
    setResult('busy');
    setError(undefined);
  };
  const run = async (fd: FormData) => {
    phase.current = 'running';
    saved.current = typed.current = false;
    try {
      await action(fd);
    } catch (e) {
      const text = failure(e);
      if (text) {
        if (form.current) closeAll(form.current); // dialog konfirmasi di dalam formulir ini
        const inline = !!form.current?.closest('dialog');
        // Di luar dialog, pesan dari server sudah ditampilkan Flash di halaman yang baru.
        setError(inline || text === DOWN || text === EXPIRED ? { text, inline } : undefined);
        setResult('err');
        phase.current = 'idle';
        return;
      }
    }
    saved.current = true;
    setResult('ok');
    // Halaman baru ditahan sebentar: ✓ terlihat, dialog menutup, baru datanya berganti.
    await wait(450);
    closeAll(document);
    await wait(180);
    phase.current = 'returned';
  };

  return (
    <ResultContext value={result}>
      <form {...rest} ref={form} action={run} onSubmit={onSubmit}>
        {children}
        {error && (error.inline ? <p className="notice" role="alert">{error.text}</p> : <Toast kind="err" text={error.text} />)}
      </form>
    </ResultContext>
  );
}
