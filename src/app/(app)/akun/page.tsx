import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { getSkin } from '@/components/skin-art';
import { SkinPicker } from '@/components/skin-picker';
import { getMe } from '@/lib/me';
import { guardPage } from '@/lib/rbac/guard';
import { changePassword } from './actions';

export default async function AkunPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage();
  const { email } = await getMe(ctx.userId);
  const { ok, err } = await searchParams;
  return (
    <>
      <PageHead title="Pengaturan">{email}</PageHead>
      <Flash ok={ok} err={err} />
      <section className="card" aria-labelledby="tema">
        <h2 id="tema">Tema tampilan</h2>
        <SkinPicker current={await getSkin()} />
        <p className="hint">Langsung tersimpan di browser ini, termasuk untuk halaman masuk. Terang atau gelap diatur lewat tombol lingkaran di kanan atas.</p>
      </section>
      <ActionForm action={changePassword} className="card narrow">
        <h2>Ganti kata sandi</h2>
        <input type="hidden" name="username" autoComplete="username" value={email ?? ''} />
        <label className="field">Kata sandi lama<input name="current" type="password" autoComplete="current-password" required /></label>
        <label className="field">Kata sandi baru<input name="next" type="password" minLength={10} autoComplete="new-password" required /><small>Minimal 10 karakter.</small></label>
        <label className="field">Ulangi kata sandi baru<input name="repeat" type="password" minLength={10} autoComplete="new-password" required /></label>
        <p className="hint">Setelah diganti, perangkat lain yang masih masuk akan dikeluarkan.</p>
        <div><PendingButton pendingText="Menyimpan…">Ganti kata sandi</PendingButton></div>
      </ActionForm>
    </>
  );
}
