import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { AuthShell } from '@/components/auth-shell';
import { PasswordField } from '@/components/password-field';
import { PendingButton } from '@/components/pending-button';
import { getSession } from '@/lib/auth/session';
import { getMe } from '@/lib/me';
import { replaceTempPassword } from '../(app)/akun/actions';

/** Wajib dilalui setelah masuk dengan kata sandi dari operator (akun baru atau hasil reset). */
export default async function GantiSandiPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const session = await getSession();
  if (!session) redirect('/login');
  if (!session.mustChangePassword) redirect('/');
  const { err } = await searchParams;
  const { fullName, email } = await getMe(session.userId);
  return (
    <AuthShell words={['KATA SANDI BARU', 'HANYA ANDA TAHU']}>
      <header>
        <h1>Buat kata sandi Anda</h1>
        <p className="lede">Halo, {fullName}. Kata sandi yang tadi dipakai berasal dari sekolah. Ganti dengan yang hanya Anda ketahui.</p>
      </header>
      <ActionForm action={replaceTempPassword} className="stack">
        {err && <p className="notice" role="alert">{err}</p>}
        <input type="hidden" name="email" autoComplete="username" value={email ?? ''} />
        <PasswordField label="Kata sandi baru" hint="Minimal 10 karakter." autoComplete="new-password" minLength={10} autoFocus />
        <PendingButton pendingText="Menyimpan…" className="btn primary big">Simpan dan lanjutkan</PendingButton>
      </ActionForm>
      <form method="post" action="/api/auth/logout">
        <PendingButton pendingText="Keluar…" className="btn ghost">Bukan Anda? Keluar</PendingButton>
      </form>
    </AuthShell>
  );
}
