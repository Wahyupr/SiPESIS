import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { createYear, deleteYear, setActiveYear } from '../actions';

export default async function TahunAjaranPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const { ok, err } = await searchParams;
  const years = await withTenant(ctx.schoolId, async (q) => (await q.query<{
    id: string; label: string; semester: number; is_active: boolean; kelas: number;
  }>(`SELECT y.id, y.label, y.semester, y.is_active,
             (SELECT count(*)::int FROM classes c WHERE c.academic_year_id = y.id) AS kelas
        FROM academic_years y ORDER BY y.label DESC, y.semester DESC`)).rows);

  // Saran isian = periode sesudah yang terakhir; bila belum ada, periode berjalan (semester 1 = Juli–Desember).
  const now = new Date();
  const last = years[0];
  const sem = last ? (last.semester === 1 ? 2 : 1) : now.getMonth() >= 6 ? 1 : 2;
  const start = last ? Number(last.label.slice(0, 4)) + (last.semester === 2 ? 1 : 0) : now.getFullYear() - (sem === 2 ? 1 : 0);
  const suggest = `${start}/${start + 1}`;
  return (
    <>
      <Flash ok={ok} err={err} />
      <section className="card">
        <div className="cardhead">
          <h2>Tahun ajaran <span className="count">{years.length}</span></h2>
          <Modal label="Tambah tahun ajaran" title="Tambah tahun ajaran">
            <ActionForm action={createYear} className="stack">
              <div className="row">
                <label className="field grow">Tahun ajaran
                  <input name="label" defaultValue={suggest} placeholder={suggest} pattern="\d{4}/\d{4}" title={`Format tahun ajaran, mis. ${suggest}`} required autoComplete="off" />
                </label>
                <label className="field grow">Semester
                  <select name="semester" defaultValue={String(sem)}><option value="1">1 (Ganjil)</option><option value="2">2 (Genap)</option></select>
                </label>
              </div>
              <label className="check"><input type="checkbox" name="active" /> Langsung jadikan aktif untuk seluruh sekolah</label>
              <PendingButton pendingText="Menambah…">Tambah</PendingButton>
            </ActionForm>
          </Modal>
        </div>
        <p>Hanya satu yang aktif. Beranda, siswa, dan ekskul mengikuti tahun ajaran aktif.</p>
        <div className="scroll">
        <table className="table">
          <thead><tr><th>Tahun ajaran</th><th>Semester</th><th>Kelas</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {years.length === 0 && <tr><td colSpan={5} className="emptycell">Belum ada tahun ajaran. Klik “Tambah tahun ajaran” untuk memulai.</td></tr>}
            {years.map((y) => (
              <tr key={y.id} className={y.is_active ? 'is-active' : ''}>
                <td><strong>{y.label}</strong></td>
                <td data-label="Semester">{y.semester} ({y.semester === 1 ? 'Ganjil' : 'Genap'})</td>
                <td data-label="Kelas">{y.kelas > 0 ? <Link href={`/admin/data/kelas?tahun=${y.id}`}>{y.kelas} kelas</Link> : <span className="muted">Belum ada</span>}</td>
                <td data-label="Status">{y.is_active ? <span className="pill good">Aktif</span> : <span className="muted">—</span>}</td>
                <td className="actions">
                  {!y.is_active && (
                    <ActionForm action={setActiveYear}>
                      <input type="hidden" name="yearId" value={y.id} />
                      <PendingButton className="btn small" pendingText="Mengaktifkan…" aria-label={`Jadikan ${y.label} semester ${y.semester} aktif`}
                                     confirm={`Jadikan ${y.label} semester ${y.semester} tahun ajaran aktif? Halaman nilai dan rapor seluruh sekolah akan memakai tahun ini.`}>
                        Jadikan aktif
                      </PendingButton>
                    </ActionForm>
                  )}
                  {y.kelas === 0 && (
                    <ActionForm action={deleteYear}>
                      <input type="hidden" name="yearId" value={y.id} />
                      <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus ${y.label} semester ${y.semester}`}
                                     confirm={`Hapus tahun ajaran ${y.label} semester ${y.semester}? Tindakan ini tidak bisa dibatalkan.`}>
                        <Icon name="trash" />
                      </PendingButton>
                    </ActionForm>
                  )}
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
