import { withTenant } from '@/lib/db';
import { ACTION_LABEL, ago } from '@/lib/activity';
import { guardPage } from '@/lib/rbac/guard';
import { PageHead } from '@/components/page-head';

const fmt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

export default async function AuditPage() {
  const ctx = await guardPage('audit:read');
  const { rows } = await withTenant(ctx.schoolId, (q) =>
    q.query<{ id: string; created_at: Date; actor: string | null; action: string; entity: string | null; detail: Record<string, unknown> | null }>(
      `SELECT a.id::text, a.created_at, u.full_name AS actor, a.action, a.entity, a.detail
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
        ORDER BY a.created_at DESC, a.id DESC LIMIT 100`));
  return (
    <>
      <PageHead title="Audit trail">100 kejadian terakhir di sekolah ini.</PageHead>
      <section className="card">
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Kejadian</th><th>Waktu</th><th>Objek</th><th>Detail</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.action === 'authz.denied' ? 'is-warn' : ''}>
                  <td><strong>{r.actor ?? 'Tanpa nama'}</strong> {ACTION_LABEL[r.action] ?? r.action}<small className="mono">{r.action}</small></td>
                  <td data-label="Waktu"><time dateTime={r.created_at.toISOString()} title={ago(r.created_at)}>{fmt.format(r.created_at)}</time></td>
                  <td data-label="Objek">{r.entity ?? '—'}</td>
                  <td data-label="Detail" className="audit-detail">
                    {Object.entries(r.detail ?? {}).map(([k, v]) => <span key={k}><b>{k}</b> {typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
