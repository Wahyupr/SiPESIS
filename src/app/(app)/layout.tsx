import { Fragment } from 'react';
import Link from 'next/link';
import { guardPage } from '@/lib/rbac/guard';
import { navFor } from '@/lib/rbac/policy';
import { NAV } from '@/lib/rbac/routes';
import { initials } from '@/lib/initials';
import { getMe } from '@/lib/me';
import { AuthzProvider } from '@/components/authz';
import { Icon } from '@/components/icon';
import { LinkPending } from '@/components/motion';
import { MenuButton } from '@/components/mobile-nav';
import { NavLinks } from '@/components/nav-links';
import { PendingButton } from '@/components/pending-button';
import { Logo, SkinArt } from '@/components/skin-art';
import { ThemeToggle } from '@/components/theme-toggle';
import { DEMO_ACCOUNTS, devBypassEnabled } from '@/lib/auth/dev-bypass';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await guardPage(); // wajib login (+ MFA bila perannya mewajibkan)
  const { schools, fullName, email } = await getMe(ctx.userId);
  const bypass = devBypassEnabled();
  const schoolName = schools.find((s) => s.school_id === ctx.schoolId)?.school_name ?? '';

  const items = navFor(ctx, NAV);
  const groups = ['Penilaian', 'Kelas', 'Administrasi'] as const;

  return (
    <AuthzProvider value={ctx}>
      <div className="shell">
        <aside id="sidebar" className="sidebar">
          <Link href="/" className="brand"><Logo />Penilaian Siswa</Link>
          <nav aria-label="Menu utama">
            {groups.map((g) => {
              const list = items.filter((n) => n.group === g);
              return list.length === 0 ? null : (
                <div key={g}>
                  <p className="navgroup">{g}</p>
                  <NavLinks items={list.map(({ href, label, icon }) => ({ href, label, icon }))} />
                </div>
              );
            })}
          </nav>
          <SkinArt at="side" />
        </aside>

        <div className="main">
          <header className="topbar">
            <MenuButton />
            {schools.length > 1 ? (
              <form method="post" action="/api/auth/switch-school" className="topform">
                <label className="sr-only" htmlFor="schoolId">Sekolah</label>
                <select id="schoolId" name="schoolId" defaultValue={ctx.schoolId}>
                  {schools.map((s) => <option key={s.school_id} value={s.school_id}>{s.school_name}</option>)}
                </select>
                <PendingButton className="btn small" pendingText="Pindah…">Pindah</PendingButton>
              </form>
            ) : <strong className="schoolname">{schoolName}</strong>}
            <div className="topright">
              {bypass && (
                <form method="post" action="/api/dev/as" className="topform dev">
                  <label htmlFor="as">Lihat sebagai</label>
                  <select id="as" name="email" defaultValue={email ?? ''}>
                    {DEMO_ACCOUNTS.map((a) => <option key={a.email} value={a.email}>{a.label}</option>)}
                  </select>
                  <PendingButton className="btn small" pendingText="Ganti…">Ganti</PendingButton>
                </form>
              )}
              <ThemeToggle />
              <button type="button" className="who" popoverTarget="menu-akun" aria-label={`Menu akun ${fullName}`}>
                <span className="avatar" aria-hidden="true">{initials(fullName)}</span>
                <span className="whoname">{fullName}</span>
              </button>
              <div id="menu-akun" popover="auto" className="whomenu">
                <p><strong>{fullName}</strong>{email && <small>{email}</small>}</p>
                <Link href="/akun"><Icon name="settings" />Pengaturan</Link>
                {!bypass && (
                  <form method="post" action="/api/auth/logout">
                    <PendingButton className="btn" pendingText="Keluar…">Keluar</PendingButton>
                  </form>
                )}
              </div>
            </div>
            <LinkPending />
          </header>
          {/* Fragment berkunci ini perlu: tanpa itu, bila berkas error.tsx selesai dimuat di tengah hidrasi, React mengulang <main> dari
              posisi yang salah lalu memasang ulang seluruh halaman (galat #418, tema gelap ikut hilang).
              Jangan tambah loading.tsx atau <Suspense> di sekeliling halaman: React bawaan Next 15.5 lalu melewatkan kabar bahwa datanya
              sudah tiba, dan di versi produksi pencarian serta pindah halaman daftar macet. */}
          <main className="content"><Fragment key="isi">{children}</Fragment></main>
        </div>
      </div>
    </AuthzProvider>
  );
}
