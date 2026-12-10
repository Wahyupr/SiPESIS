import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';

export default async function AuditPage() {
  const ctx = await guardPage('audit:read');
  const { rows } = await withTenant(ctx.schoolId, (q) =>
    q.query<{ id: string; created_at: Date; actor: string | null; action: string; entity: string | null; detail: unknown }>(
      `SELECT a.id::text, a.created_at, u.full_name AS actor, a.action, a.entity, a.detail
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
        ORDER BY a.created_at DESC, a.id DESC LIMIT 100`));
  return (
    <>
      <div><h1>Audit trail</h1><span className="muted">100 kejadian terakhir.</span></div>
      <section className="card scroll">
        <table className="table">
          <thead><tr><th>Waktu</th><th>Pelaku</th><th>Aksi</th><th>Objek</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.created_at).toLocaleString('id-ID')}</td>
                <td data-label="Pelaku">{r.actor ?? '—'}</td>
                <td data-label="Aksi"><span className={r.action === 'authz.denied' ? 'pill warn' : 'pill'}>{r.action}</span></td>
                <td data-label="Objek">{r.entity ?? '—'}</td>
                <td data-label="Detail" className="muted" style={{ maxWidth: 360, wordBreak: 'break-word' }}>{JSON.stringify(r.detail)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
