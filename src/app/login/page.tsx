import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { devBypassEnabled } from '@/lib/auth/dev-bypass';
import { greeting } from '@/lib/greeting';
import { AuthShell } from '@/components/auth-shell';
import { PasswordField } from '@/components/password-field';
import { PendingButton } from '@/components/pending-button';

const ERRORS: Record<string, string> = {
  salah: 'Email atau kata sandi salah.',
  'tanpa-peran': 'Akun ini belum memiliki peran di sekolah mana pun. Hubungi operator sekolah.',
  'terlalu-banyak': 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (devBypassEnabled()) redirect('/'); // mode lihat-tampilan: lewati login
  const { error } = await searchParams;
  const email = error ? (await cookies()).get('login_email')?.value : undefined;
  const hello = greeting();
  return (
    <AuthShell field="email" words={error ? ['COBA LAGI'] : [hello.toUpperCase(), 'SEMANGAT MENGAJAR', 'NILAI RAPI', 'RAPOR SELESAI']}>
      <header>
        <h1>{hello}</h1>
        <p className="lede">Masuk dengan akun yang diberikan sekolah.</p>
      </header>
      <form method="post" action="/api/auth/login" className="stack">
        {error && <p className="notice" role="alert">{ERRORS[error] ?? 'Gagal masuk.'}</p>}
        <label className="field">Email<input name="email" type="email" autoComplete="username" defaultValue={email} autoFocus={!email} required /></label>
        <PasswordField autoFocus={!!email} />
        <PendingButton pendingText="Memeriksa…" className="btn primary big">Masuk</PendingButton>
      </form>
      <p className="hint">Lupa kata sandi atau belum punya akun? Hubungi operator sekolah.</p>
    </AuthShell>
  );
}
