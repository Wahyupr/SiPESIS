import { redirect } from 'next/navigation';
import { pool } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { AuthShell } from '@/components/auth-shell';
import { PendingButton } from '@/components/pending-button';
import { decryptSecret, encryptSecret, newBase32Secret, otpauthUri } from '@/lib/auth/totp';

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.mfaVerified) redirect('/');
  const { error } = await searchParams;

  const { rows } = await pool.query<{ email: string | null; full_name: string; mfa_enabled: boolean; mfa_secret: string | null }>(
    'SELECT email, full_name, mfa_enabled, mfa_secret FROM users WHERE id = $1', [session.userId]);
  const u = rows[0];
  if (!u) redirect('/login');

  // Pendaftaran pertama: buat rahasia dan tampilkan sekali sampai kode pertama terverifikasi.
  let base32: string | null = null;
  if (!u.mfa_enabled) {
    if (u.mfa_secret) {
      base32 = decryptSecret(u.mfa_secret);
    } else {
      base32 = newBase32Secret();
      await pool.query('UPDATE users SET mfa_secret = $1 WHERE id = $2 AND mfa_secret IS NULL',
        [encryptSecret(base32), session.userId]);
    }
  }

  return (
    <AuthShell sheet="angka" field="code">
      <header>
        <h1>Verifikasi dua langkah</h1>
        <p className="lede">Peran Anda mewajibkan kode dari aplikasi autentikator.</p>
      </header>
      {base32 && (
        <div className="auth-setup">
          <p>Pertama kali? Di Google Authenticator, Authy, atau sejenisnya, pilih tambah akun lalu masukkan kunci ini:</p>
          <code className="auth-secret">{base32.match(/.{1,4}/g)?.join(' ')}</code>
          <details>
            <summary>Pakai tautan otpauth</summary>
            <code className="auth-uri">{otpauthUri(base32, u.email ?? u.full_name)}</code>
          </details>
        </div>
      )}
      <form method="post" action="/api/auth/mfa" className="stack">
        {error && <p className="notice" role="alert">{error === 'salah' ? 'Kode salah.' : 'Terlalu banyak percobaan. Coba lagi nanti.'}</p>}
        <label className="field">Kode 6 digit
          <input name="code" className="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" autoFocus required />
        </label>
        <PendingButton pendingText="Memeriksa…" className="btn primary big">Verifikasi</PendingButton>
      </form>
      <form method="post" action="/api/auth/logout">
        <PendingButton pendingText="Keluar…" className="btn ghost">Bukan Anda? Keluar</PendingButton>
      </form>
    </AuthShell>
  );
}
