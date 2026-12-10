import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { KIND_LABEL } from '@/lib/grades';
import { Flash } from '@/components/flash';
import { createAssessment, deleteAssessment, finalizeGrades, saveGrades, unlockGrades, updateAssessment } from '../../actions';

const fmtNum = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });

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

  return (
    <>
      <Flash ok={ok} err={err} />
      <div>
        <Link href="/penilaian" className="muted">← Semua kelas</Link>
        <h1 style={{ marginTop: 6 }}>{d.subject_name} · {d.class_name}</h1>
        <span className="muted">{canWrite ? 'Isi nilai lalu tekan Simpan nilai.' : 'Mode baca saja.'}</span>
      </div>

      <section className="card status" aria-label="Status nilai">
        {d.final ? (
          <>
            <span><strong>Final</strong> sejak {d.final.at.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}{d.final.by && <> oleh {d.final.by}</>}. Nilai terkunci.</span>
            {canUnlock && (
              <form action={unlockGrades} className="row">
                {ids}
                <label className="field grow">Alasan membuka kunci
                  <input name="reason" minLength={5} maxLength={300} required placeholder="mis. salah input nilai PAS Budi" />
                </label>
                <button className="btn" type="submit">Buka kunci</button>
              </form>
            )}
          </>
        ) : (
          <>
            <span><strong>Draf</strong> · {total - empty} dari {total} nilai terisi{empty > 0 && total > 0 ? ` (${empty} kosong)` : ''}.</span>
            {canFinalize && (
              <form action={finalizeGrades} className="row">
                {ids}
                <label className="check"><input type="checkbox" name="confirm" value="1" required />
                  Nilai sudah saya periksa. Setelah final, hanya waka kurikulum yang bisa membuka kunci.</label>
                <button className="btn primary" type="submit" disabled={total === 0 || empty > 0}>Finalkan nilai</button>
              </form>
            )}
          </>
        )}
      </section>

      {(canPlan || d.assessments.length > 0) && (
        <section className="card">
          <h2>Rencana penilaian</h2>
          {d.assessments.length > 0 && (
            <div className="scroll">
              <table className="table plan">
                <thead><tr><th>Nama</th><th>Jenis</th><th>Bobot</th><th>Terisi</th><th></th></tr></thead>
                <tbody>
                  {d.assessments.map((a) => {
                    const fid = `a-${a.id}`;
                    return canPlan ? (
                      <tr key={a.id}>
                        <td><input form={fid} name="name" defaultValue={a.name} maxLength={80} required aria-label="Nama penilaian" /></td>
                        <td data-label="Jenis">
                          <select form={fid} name="kind" defaultValue={a.kind} aria-label={`Jenis ${a.name}`}>
                            {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        </td>
                        <td data-label="Bobot"><input form={fid} name="weight" type="number" min="0.01" max="100" step="0.01" defaultValue={a.weight} required aria-label={`Bobot ${a.name}`} /></td>
                        <td data-label="Terisi">{a.n}/{d.students.length}</td>
                        <td className="actions">
                          <form id={fid} action={updateAssessment}>
                            {ids}
                            <input type="hidden" name="assessmentId" value={a.id} />
                            <button className="btn small" type="submit">Simpan</button>
                            {a.n === 0 && <> <button className="btn small danger" type="submit" formAction={deleteAssessment} formNoValidate aria-label={`Hapus ${a.name}`}>Hapus</button></>}
                          </form>
                        </td>
                      </tr>
                    ) : (
                      <tr key={a.id}>
                        <td>{a.name}</td>
                        <td data-label="Jenis">{KIND_LABEL[a.kind] ?? a.kind}</td>
                        <td data-label="Bobot">{fmtNum(a.weight)}</td>
                        <td data-label="Terisi">{a.n}/{d.students.length}</td>
                        <td />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {canPlan && (
            <form action={createAssessment} className="row">
              {ids}
              <label className="field grow">Kolom baru<input name="name" maxLength={80} required placeholder="mis. Bilangan bulat" autoComplete="off" /></label>
              <label className="field">Jenis
                <select name="kind" defaultValue="sumatif">
                  {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="field">Bobot<input name="weight" type="number" min="0.01" max="100" step="0.01" defaultValue={1} required className="num" /></label>
              <button className="btn primary" type="submit">Tambah kolom</button>
            </form>
          )}
          {canPlan && <p className="muted" style={{ margin: 0 }}>Bobot bersifat relatif, mis. 1 dan 2, atau 30 dan 70. Nama kolom formatif/sumatif dipakai di deskripsi capaian rapor, jadi tulis materinya.</p>}
        </section>
      )}

      <form action={saveGrades} className="card">
        {ids}
        <h2>Nilai siswa <span className="count">{d.students.length}</span></h2>
        {d.assessments.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            {canPlan ? 'Tambahkan kolom penilaian dulu, lalu isi nilainya di sini.' : 'Belum ada kolom penilaian.'}
          </p>
        )}
        <div className="scroll">
          <table className="table grades">
            <thead><tr><th>Nama siswa</th>{d.assessments.map((a) => (
              <th key={a.id}>{a.name}<small>{KIND_LABEL[a.kind] ?? a.kind} · bobot {fmtNum(a.weight)}</small></th>
            ))}</tr></thead>
            <tbody>
              {d.students.length === 0 && <tr><td colSpan={d.assessments.length + 1} className="muted">Kelas ini belum punya siswa.</td></tr>}
              {d.students.map((s, i) => (
                <tr key={s.id}>
                  <td><span className="muted">{i + 1}.</span> {s.full_name}</td>
                  {d.assessments.map((a) => {
                    const v = d.grades.get(`${a.id}:${s.id}`);
                    return (
                      <td key={a.id} data-label={a.name}>
                        {canWrite
                          ? <input name={`g:${a.id}:${s.id}`} type="number" inputMode="decimal" min={0} max={100} step="0.01"
                                   defaultValue={v ?? ''} aria-label={`${a.name}, ${s.full_name}`} />
                          : v == null ? <span className="muted">—</span> : fmtNum(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canWrite && d.assessments.length > 0 && d.students.length > 0 && (
          <div className="row">
            <button className="btn primary" type="submit">Simpan nilai</button>
            <span className="muted">Nilai 0–100. Kosongkan sel untuk menghapus nilai.</span>
          </div>
        )}
      </form>
    </>
  );
}
