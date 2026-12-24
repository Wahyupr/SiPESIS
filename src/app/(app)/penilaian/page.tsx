import Link from 'next/link';
import { percent } from '@/lib/activity';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { StatusMark } from '@/components/bubbles';
import { SearchForm, cleanTerm } from '@/components/list-tools';
import { PageHead } from '@/components/page-head';
import { loadGradeRows } from './rows';

export default async function PenilaianPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await guardPage('grade:read');
  const term = cleanTerm((await searchParams).q);

  const rows = await loadGradeRows(ctx, term);
  const canWrite = can(ctx, 'grade:write');
  return (
    <>
      <PageHead title={canWrite ? 'Input nilai' : 'Nilai siswa'}>Pilih kelas dan mapel untuk {canWrite ? 'mengisi atau meninjau' : 'meninjau'} nilainya.</PageHead>
      <section className="card">
        <div className="cardhead">
          <h2>Kelas dan mapel <span className="count">{rows.length}</span></h2>
          <SearchForm q={term} placeholder="Cari kelas, mapel, atau guru" resetHref="/penilaian" />
        </div>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Kelas</th><th>Mapel</th><th>Guru pengampu</th><th>Nilai terisi</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="emptycell">{term ? 'Tidak ada yang cocok.' : 'Belum ada penugasan untuk Anda. Penugasan diatur operator sekolah.'}</td></tr>}
              {rows.map((r) => {
                const res = { schoolId: ctx.schoolId, classId: r.class_id, subjectId: r.subject_id };
                const write = !r.final && can(ctx, 'grade:write', res);
                return (
                  <tr key={`${r.class_id}:${r.subject_id}`}>
                    <td><strong>{r.class_name}</strong>{r.year && <small>{r.year}</small>}</td>
                    <td data-label="Mapel">{r.subject_name}</td>
                    <td data-label="Guru pengampu">{r.teacher}</td>
                    <td data-label="Nilai terisi">
                      {r.total === 0 ? <span className="muted">Belum ada kolom</span> : (
                        <span className="progress"><span className="bar" aria-hidden="true"><i style={{ width: `${percent(r.filled, r.total)}%` }} /></span><b>{r.filled}/{r.total}</b></span>
                      )}
                    </td>
                    <td data-label="Status"><StatusMark status={r.final ? 'published' : 'draft'}>{r.final ? 'Final' : 'Draf'}</StatusMark></td>
                    <td className="actions"><Link className={`btn small ${write ? 'primary' : ''}`} href={`/penilaian/${r.class_id}/${r.subject_id}`}>{write ? 'Isi nilai' : 'Lihat'}</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
