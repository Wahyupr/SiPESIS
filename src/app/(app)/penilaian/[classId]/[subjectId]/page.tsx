import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { KIND_LABEL, fmtNum } from '@/lib/grades';
import { ActionForm } from '@/components/action-form';
import { StatusMark } from '@/components/bubbles';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { createAssessment, deleteAssessment, finalizeGrades, saveGrades, unlockGrades, updateAssessment } from '../../actions';
import { GradeSheet } from '../../grade-sheet';

export default async function KelasMapelPage({ params, searchParams }: {
  params: Promise<{ classId: string; subjectId: string }>; searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { classId, subjectId } = await params;
  const { ok, err } = await searchParams;
  if (!isUuid(classId) || !isUuid(subjectId)) notFound();

  // Cek tingkat resource: guru mapel lain / kelas lain => /forbidden (+ tercatat di audit).
  const session = await getSession();
  if (!session) redirect('/login');
  const ctx = await guardPage('grade:read', { schoolId: session.schoolId, classId, subjectId });

  const d = await withTenant(ctx.schoolId, async (q) => {
    const head = (await q.query<{ class_name: string; subject_name: string }>(
      `SELECT c.name AS class_name, s.name AS subject_name FROM classes c, subjects s WHERE c.id = $1 AND s.id = $2`,
      [classId, subjectId])).rows[0];
    if (!head) return null;
    const students = (await q.query<{ id: string; full_name: string }>(
      `SELECT s.id, s.full_name FROM class_members m JOIN students s ON s.id = m.student_id
        WHERE m.class_id = $1 ORDER BY s.full_name`, [classId])).rows;
    const assessments = (await q.query<{ id: string; name: string; kind: string; weight: number; n: number }>(
      `SELECT a.id, a.name, a.kind, a.weight::float8 AS weight,
              (SELECT count(*)::int FROM grades g WHERE g.assessment_id = a.id) AS n
         FROM assessments a WHERE a.class_id = $1 AND a.subject_id = $2 ORDER BY a.created_at, a.name`,
      [classId, subjectId])).rows;
    const grades = (await q.query<{ a: string; s: string; v: number }>(
      `SELECT g.assessment_id AS a, g.student_id AS s, g.value::float8 AS v
         FROM grades g JOIN assessments a ON a.id = g.assessment_id WHERE a.class_id = $1 AND a.subject_id = $2`,
      [classId, subjectId])).rows;
    const final = (await q.query<{ at: Date; by: string | null }>(
      `SELECT f.finalized_at AS at, u.full_name AS by FROM grade_finalizations f LEFT JOIN users u ON u.id = f.finalized_by
        WHERE f.class_id = $1 AND f.subject_id = $2`, [classId, subjectId])).rows[0] ?? null;
    return { ...head, students, assessments, grades: new Map(grades.map((g) => [`${g.a}:${g.s}`, g.v])), final };
  });
  if (!d) notFound();

  const res = { schoolId: ctx.schoolId, classId, subjectId };
  const open = !d.final;
  const canWrite = open && can(ctx, 'grade:write', res);
  const canPlan = open && can(ctx, 'assessment_plan:write', res);
  const canFinalize = open && can(ctx, 'grade:finalize', res);
  const canUnlock = !open && can(ctx, 'grade:unlock', res);
  const total = d.students.length * d.assessments.length;
  const empty = total - d.grades.size;
  const back = `/penilaian/${classId}/${subjectId}`;
  const ids = (<>
    <input type="hidden" name="classId" value={classId} />
    <input type="hidden" name="subjectId" value={subjectId} />
    <input type="hidden" name="back" value={back} />
  </>);

  const kinds = Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>);

  const plan = (canPlan || d.assessments.length > 0) && (
    <section className="card" key="kolom">
      <div className="cardhead">
        <h2>Kolom penilaian <span className="count">{d.assessments.length}</span></h2>
        {canPlan && (
          <Modal label="Tambah kolom" title="Tambah kolom penilaian" className={d.assessments.length ? 'btn' : 'btn primary'}>
            <ActionForm action={createAssessment} className="stack">
              {ids}
              <label className="field">Nama kolom<input name="name" maxLength={80} required placeholder="mis. Bilangan bulat" autoComplete="off" />
                <small>Tulis materinya: nama kolom formatif dan sumatif dipakai di deskripsi capaian rapor.</small></label>
              <div className="row">
                <label className="field grow">Jenis<select name="kind" defaultValue="sumatif">{kinds}</select></label>
                <label className="field">Bobot<input name="weight" type="number" min="0.01" max="100" step="0.01" defaultValue={1} required className="num" /></label>
              </div>
              <p className="hint">Bobot bersifat relatif, mis. 1 dan 2, atau 30 dan 70.</p>
              <PendingButton pendingText="Menambah…">Tambah kolom</PendingButton>
            </ActionForm>
          </Modal>
        )}
      </div>
      {d.assessments.length === 0 ? <p className="emptynote">Tambahkan kolom penilaian dulu, misalnya satu sumatif per materi. Nilainya diisi setelah itu.</p> : (
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Nama</th><th>Jenis</th><th>Bobot</th><th>Terisi</th><th></th></tr></thead>
            <tbody>
              {d.assessments.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.name}</strong></td>
                  <td data-label="Jenis">{KIND_LABEL[a.kind] ?? a.kind}</td>
                  <td data-label="Bobot" className="mono">{fmtNum(a.weight)}</td>
                  <td data-label="Terisi" className="mono">{a.n}/{d.students.length}</td>
                  <td className="actions">
                    {canPlan && (
                      <Modal title="Ubah kolom penilaian" icon="edit" className="btn small ghost iconic" aria-label={`Ubah ${a.name}`}>
                        <ActionForm action={updateAssessment} className="stack">
                          {ids}
                          <input type="hidden" name="assessmentId" value={a.id} />
                          <label className="field">Nama kolom<input name="name" defaultValue={a.name} maxLength={80} required autoComplete="off" /></label>
                          <div className="row">
                            <label className="field grow">Jenis<select key={a.kind} name="kind" defaultValue={a.kind}>{kinds}</select></label>
                            <label className="field">Bobot<input name="weight" type="number" min="0.01" max="100" step="0.01" defaultValue={a.weight} required className="num" /></label>
                          </div>
                          <PendingButton pendingText="Menyimpan…">Simpan</PendingButton>
                        </ActionForm>
                      </Modal>
                    )}
                    {canPlan && a.n === 0 && (
                      <ActionForm action={deleteAssessment}>
                        {ids}
                        <input type="hidden" name="assessmentId" value={a.id} />
                        <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus ${a.name}`}
                                       confirm={`Hapus kolom ${a.name}? Kolom ini belum berisi nilai.`}><Icon name="trash" /></PendingButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const sheet = d.assessments.length > 0 && (
    <ActionForm action={saveGrades} className="card" key="nilai">
      {ids}
      <GradeSheet classId={classId} subjectId={subjectId} students={d.students} assessments={d.assessments} saved={Object.fromEntries(d.grades)} canWrite={canWrite} />
    </ActionForm>
  );

  return (
    <>
      <Flash ok={ok} err={err} />
      <PageHead title={`${d.subject_name}, ${d.class_name}`} back={{ href: '/penilaian', label: 'Semua kelas dan mapel' }}
                actions={<StatusMark status={d.final ? 'published' : 'draft'}>{d.final ? 'Final' : 'Draf'}</StatusMark>}>
        {canWrite ? 'Ketik nilainya, lalu simpan. Enter pindah ke siswa berikutnya.' : 'Mode baca saja.'}
      </PageHead>

      {d.final && (
        <section className="card">
          <h2>Nilai terkunci</h2>
          <p>Final sejak {d.final.at.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}{d.final.by && <> oleh {d.final.by}</>}.</p>
          {canUnlock && (
            <ActionForm action={unlockGrades} className="row">
              {ids}
              <label className="field grow">Alasan membuka kunci
                <input name="reason" minLength={5} maxLength={300} required placeholder="mis. salah input nilai PAS Budi" />
              </label>
              <PendingButton className="btn" pendingText="Membuka…">Buka kunci</PendingButton>
            </ActionForm>
          )}
        </section>
      )}

      {/* Belum ada kolom: kolomnya dulu. Sudah ada: yang dibuka guru setiap hari adalah lembar nilainya. */}
      {sheet || plan || <p className="emptynote">Belum ada kolom penilaian. Kolomnya dibuat oleh guru mapel.</p>}
      {sheet && plan}

      {canFinalize && total > 0 && (
        <ActionForm action={finalizeGrades} className="card">
          {ids}
          <h2>Finalkan nilai</h2>
          {empty > 0 ? <p>Tersedia setelah semua nilai terisi. Masih kosong: {empty} dari {total}.</p> : (
            <>
              <label className="check"><input type="checkbox" name="confirm" value="1" required />
                Nilai sudah saya periksa. Setelah final, hanya waka kurikulum yang bisa membuka kunci.</label>
              <div><PendingButton pendingText="Memfinalkan…">Finalkan nilai</PendingButton></div>
            </>
          )}
        </ActionForm>
      )}
    </>
  );
}
