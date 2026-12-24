import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { createEkskul, deleteEkskul } from '../actions';

const BASE = '/admin/data/ekskul';

export default async function EkskulPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;

  const rows = await withTenant(ctx.schoolId, async (q) => (await q.query<{ id: string; name: string; coaches: string | null; members: number }>(
    `SELECT e.id, e.name,
            (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM extracurricular_coaches ec
               JOIN users u ON u.id = ec.user_id WHERE ec.extracurricular_id = e.id) AS coaches,
            (SELECT count(*)::int FROM extracurricular_members m JOIN academic_years y ON y.id = m.academic_year_id
              WHERE m.extracurricular_id = e.id AND y.is_active) AS members
       FROM extracurriculars e ORDER BY e.name`)).rows);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <section>
        <div className="cardhead">
          <h2>Ekstrakurikuler <span className="count">{rows.length}</span></h2>
          <Modal label="Tambah ekskul" title="Tambah ekstrakurikuler">
            <ActionForm action={createEkskul} className="stack">
              <input type="hidden" name="back" value={BASE} />
              <label className="field">Nama ekstrakurikuler
                <textarea name="name" rows={3} placeholder="Pramuka, PMR, Futsal" maxLength={2000} required />
                <small className="hint">Pisahkan dengan koma atau baris baru untuk menambah banyak sekaligus.</small>
              </label>
              <PendingButton pendingText="Menambah…">Tambah</PendingButton>
            </ActionForm>
          </Modal>
        </div>
        {rows.length === 0 && <p className="emptynote">Belum ada ekstrakurikuler. Klik “Tambah ekskul” untuk memulai.</p>}
        <div className="classgrid">
          {rows.map((e) => (
            <div key={e.id} className="card itemcard">
              <div className="itemcard-top">
                <strong>{e.name}</strong>
                {!e.coaches && e.members === 0 && (
                  <ActionForm action={deleteEkskul}>
                    <input type="hidden" name="ekskulId" value={e.id} />
                    <input type="hidden" name="back" value={BASE} />
                    <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus ${e.name}`}
                                   confirm={`Hapus ekstrakurikuler ${e.name}? Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
                  </ActionForm>
                )}
              </div>
              <span>{e.coaches ?? <span className="pill warn">Belum ada pembina</span>}</span>
              <div className="itemcard-foot"><Icon name="users" size={16} />{e.members} anggota</div>
            </div>
          ))}
        </div>
        <p className="hint">
          Pembina ditetapkan di <Link href="/admin/pengguna?bagian=pembina">Pengguna &amp; peran</Link>, lalu mengisi anggota dan nilai di menu Ekstrakurikuler.
          Anggota dihitung di tahun ajaran aktif. Ekskul yang punya pembina atau anggota tidak bisa dihapus.
        </p>
      </section>
    </>
  );
}
