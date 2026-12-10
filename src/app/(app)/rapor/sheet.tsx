import type { Rapor } from '@/lib/report-data';
import { PREDICATE_LABEL } from '@/lib/report';

/** Satu lembar rapor siap cetak. Nilai mapel yang belum final tidak ditampilkan. */
export function RaporSheet({ r, s }: { r: Rapor; s: Rapor['students'][number] }) {
  const official = s.status === 'approved' || s.status === 'published';
  const ek = r.ekskul.get(s.id) ?? [];
  return (
    <article className="card sheet">
      {!official && <p className="sheet-draft">DRAF: rapor ini belum disetujui kepala sekolah.</p>}
      <header>
        <h2>Laporan Hasil Belajar</h2>
        <div>{r.school}</div>
      </header>
      <dl className="sheet-id">
        <div><dt>Nama</dt><dd>{s.full_name}</dd></div>
        <div><dt>Kelas</dt><dd>{r.class_name}</dd></div>
        <div><dt>NISN</dt><dd>{s.nisn || '—'}</dd></div>
        <div><dt>Semester</dt><dd>{r.semester} ({r.semester === 1 ? 'Ganjil' : 'Genap'})</dd></div>
        <div><dt>Tahun ajaran</dt><dd>{r.year}</dd></div>
      </dl>
      <div className="scroll">
        <table className="sheet-grades">
          <thead><tr><th>No</th><th>Mata Pelajaran</th><th>Nilai Akhir</th><th>Capaian Kompetensi</th></tr></thead>
          <tbody>
            {r.subjects.length === 0 && <tr><td colSpan={4}>Belum ada mata pelajaran.</td></tr>}
            {r.subjects.map((m, i) => {
              const v = r.results.get(`${s.id}:${m.id}`);
              return (
                <tr key={m.id}>
                  <td>{i + 1}</td>
                  <td>{m.name}</td>
                  {m.final
                    ? <><td className="num">{v?.score ?? '—'}</td><td>{v?.desc}</td></>
                    : <td colSpan={2} className="muted">Nilai belum final</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="scroll">
        <table className="sheet-grades">
          <thead><tr><th>No</th><th>Ekstrakurikuler</th><th>Predikat</th><th>Keterangan</th></tr></thead>
          <tbody>
            {ek.length === 0 && <tr><td colSpan={4}>Tidak mengikuti ekstrakurikuler.</td></tr>}
            {ek.map((e, i) => (
              <tr key={e.name}><td>{i + 1}</td><td>{e.name}</td><td className="num">{e.predicate ? PREDICATE_LABEL[e.predicate] : '—'}</td><td>{e.note}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sheet-extra">
        <table className="sheet-grades">
          <thead><tr><th colSpan={2}>Ketidakhadiran</th></tr></thead>
          <tbody>
            <tr><td>Sakit</td><td className="num">{s.sick} hari</td></tr>
            <tr><td>Izin</td><td className="num">{s.permit} hari</td></tr>
            <tr><td>Tanpa keterangan</td><td className="num">{s.absent} hari</td></tr>
          </tbody>
        </table>
        <div className="sheet-note"><strong>Catatan wali kelas</strong><p>{s.note || '—'}</p></div>
      </div>
      <div className="sheet-sign">
        <div>Orang Tua/Wali<span /></div>
        <div>Wali Kelas<span />{r.wali ?? ''}</div>
        <div>Kepala Sekolah<span />{r.kepsek ?? ''}</div>
      </div>
    </article>
  );
}
