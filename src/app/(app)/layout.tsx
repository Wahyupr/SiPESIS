import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { NAV } from '@/lib/rbac/routes';
import { getMe } from '@/lib/me';
import { AuthzProvider } from '@/components/authz';
import { NavLinks } from '@/components/nav-links';
import { ThemeToggle } from '@/components/theme-toggle';
import { MenuButton } from '@/components/mobile-nav';
import { DEMO_ACCOUNTS, devBypassEnabled } from '@/lib/auth/dev-bypass';

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await guardPage(); // wajib login (+ MFA bila perannya mewajibkan)
  const { schools, fullName, email } = await getMe(ctx.userId);
  const bypass = devBypassEnabled();
  const schoolName = schools.find((s) => s.school_id === ctx.schoolId)?.school_name ?? '';

  const items = NAV.filter((n) => !n.permission || can(ctx, n.permission));
  const groups = ['Penilaian', 'Kelas', 'Administrasi'] as const;

  return (
    <AuthzProvider value={ctx}>
      <div className="shell">
        <aside id="sidebar" className="sidebar">
          <div className="brand">
            <svg width="32" height="32" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
              <rect width="28" height="28" rx="7" fill="#5750f1" />
              <line x1="9" y1="5" x2="9" y2="23" stroke="#c7d2fe" strokeWidth="1.5" />
              <line x1="12.5" y1="10" x2="21" y2="10" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="12.5" y1="14.5" x2="21" y2="14.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="12.5" y1="19" x2="18" y2="19" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span>Penilaian Siswa</span>
          </div>
          <nav aria-label="Menu utama" className="nav">
            {groups.map((g) => {
              const list = items.filter((n) => n.group === g);
              return list.length === 0 ? null : (
                <div key={g} className="navsection">
                  <div className="navgroup">{g}</div>
                  <NavLinks items={list.map(({ href, label }) => ({ href, label }))} />
                </div>
              );
            })}
          </nav>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topleft">
            <MenuButton />
            <form method="post" action="/api/auth/switch-school" className="schoolpick">
              {schools.length > 1 ? (
                <>
                  <label className="sr-only" htmlFor="schoolId">Sekolah</label>
                  <select id="schoolId" name="schoolId" defaultValue={ctx.schoolId}>
                    {schools.map((s) => <option key={s.school_id} value={s.school_id}>{s.school_name}</option>)}
                  </select>
                  <button className="btn small" type="submit">Pindah</button>
                </>
              ) : (
                <span className="schoolname">{schoolName}</span>
              )}
            </form>
            </div>
            <div className="topright">
              {bypass && (
                <form method="post" action="/api/dev/as" className="row" style={{ alignItems: 'center' }}>
                  <span className="pill warn">Mode lihat-tampilan</span>
                  <label className="sr-only" htmlFor="as">Lihat sebagai</label>
                  <select id="as" name="email" defaultValue={email ?? ''}>
                    {DEMO_ACCOUNTS.map((a) => <option key={a.email} value={a.email}>{a.label}</option>)}
                  </select>
                  <button className="btn small" type="submit">Ganti</button>
                </form>
              )}
              <ThemeToggle />
              <details className="who">
                <summary>
                  <span className="avatar" aria-hidden="true">{initials(fullName)}</span>
                  <span className="whoname">{fullName}</span>
                </summary>
                <div className="whomenu">
                  <div className="whoinfo"><strong>{fullName}</strong>{email && <span>{email}</span>}</div>
                  {!bypass && (
                    <form method="post" action="/api/auth/logout">
                      <button type="submit">Keluar</button>
                    </form>
                  )}
                </div>
              </details>
            </div>
          </header>
          <div className="content">{children}</div>
        </div>
      </div>
    </AuthzProvider>
  );
}
