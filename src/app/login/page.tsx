import { redirect } from 'next/navigation';
import { devBypassEnabled } from '@/lib/auth/dev-bypass';
import { AuthShell } from '@/components/auth-shell';
import { PasswordField } from '@/components/password-field';

const ERRORS: Record<string, string> = {
  salah: 'Email atau kata sandi salah.',
  'tanpa-peran': 'Akun ini belum memiliki peran di sekolah mana pun. Hubungi operator sekolah.',
  'terlalu-banyak': 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (devBypassEnabled()) redirect('/'); // mode lihat-tampilan: lewati login
  const { error } = await searchParams;
  return (
    <AuthShell>
      <form method="post" action="/api/auth/login" className="auth-form">
        <header>
          <h1>Masuk</h1>
          <p>Gunakan akun yang diberikan sekolah Anda.</p>
        </header>
        {error && <div className="auth-error" role="alert">{ERRORS[error] ?? 'Gagal masuk.'}</div>}
        <label className="af">
          <span className="af-label">Email</span>
          <span className="af-wrap">
            <input name="email" type="email" autoComplete="username" autoFocus required />
          </span>
        </label>
        <PasswordField />
        <button className="auth-submit" type="submit">Masuk</button>
        <p className="auth-help">Lupa kata sandi atau belum punya akun? Hubungi operator sekolah.</p>
      </form>
    </AuthShell>
  );
}
