'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { failure } from '@/components/action-form';
import { Dialog, Modal, openDialog } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { Toast } from '@/components/toast';
import { KIND_LABEL, fmtNum, isBelow, isChanged, matchScores, parseScore, usedScore, type GradeFile } from '@/lib/grades';
import { summarize } from '@/lib/report';
import { readGradeFile } from './actions';

/**
 * Tabel nilai yang hidup: progres terisi dan nilai akhir tiap siswa (rumus yang sama dengan rapor) dihitung ulang
 * setiap guru mengetik. Sel yang berubah ditandai, dan meninggalkan halaman diperingatkan sampai nilai disimpan.
 */
export function GradeSheet({ classId, subjectId, students, assessments, saved, remedial, canWrite }: {
  classId: string; subjectId: string;
  students: { id: string; full_name: string }[];
  assessments: { id: string; name: string; kind: string; weight: number; kktp: number | null }[];
  saved: Record<string, number>; // `${assessmentId}:${studentId}` -> nilai tersimpan
  remedial: Record<string, number>; // kunci yang sama -> nilai remedial tersimpan
  canWrite: boolean;
}) {
  const table = useRef<HTMLTableElement>(null);
  const leave = useRef<HTMLDialogElement>(null);
  const target = useRef('');
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string> | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string; at: number }>(); // hasil dari Excel
  const [upload, setUpload] = useState<{ busy?: boolean; error?: string }>({});

  // Input tetap uncontrolled; isiannya dibaca dari formulir agar tetap benar setelah React me-reset formulir
  // sesudah simpan, setelah server merender ulang, atau saat browser memulihkan isian.
  useEffect(() => {
    const form = table.current?.closest('form');
    if (!canWrite || !form) return;
    const read = () => setTyped(Object.fromEntries(Array.from(
      form.querySelectorAll<HTMLInputElement>('input[name^="g:"]'), (el) => [el.name.slice(2), el.value])));
    const afterReset = () => setTimeout(read); // nilai bawaan baru terpasang sesudah event reset
    const onSubmit = () => setNote(undefined); // jangan menutupi pesan hasil simpan
    read();
    form.addEventListener('input', read);
    form.addEventListener('reset', afterReset);
    form.addEventListener('submit', onSubmit);
    return () => { form.removeEventListener('input', read); form.removeEventListener('reset', afterReset); form.removeEventListener('submit', onSubmit); };
  }, [canWrite, saved]);

  const raw = (k: string) => (canWrite && typed ? typed[k] ?? '' : String(saved[k] ?? ''));
  const keys = students.flatMap((s) => assessments.map((a) => `${a.id}:${s.id}`));
  const total = keys.length;
  const filled = keys.filter((k) => parseScore(raw(k)) != null).length;
  const changed = new Set(keys.filter((k) => isChanged(raw(k), saved[k])));
  const dirty = changed.size > 0;
  /** Nilai yang dipakai: ketikan sekarang atau remedialnya. null = kosong atau tidak sah. */
  const used = (k: string) => { const v = parseScore(raw(k)); return v == null ? null : usedScore(v, remedial[k]); };
  const low = (k: string, kktp: number | null) => { const v = used(k); return v != null && isBelow(v, kktp); };
  const below = assessments.flatMap((a) => students.filter((s) => low(`${a.id}:${s.id}`, a.kktp))).length;

  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    // Tautan Next.js tidak memicu beforeunload: kliknya dihentikan lebih dulu (fase capture), lalu ditanyakan.
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (!a || a.target || a.hasAttribute('download') || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      target.current = a.href;
      openDialog(leave.current);
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', unload); window.removeEventListener('click', click, true); };
  }, [dirty]);

  // Seperti lembar kerja: Enter dan panah berpindah siswa. Bawaannya Enter mengirim formulir dan panah mengubah angkanya.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const cell = (e.target as Element).closest('td');
    if (!step || !cell) return;
    e.preventDefault();
    const rows = table.current!.tBodies[0]!.rows;
    const next = rows[(cell.parentElement as HTMLTableRowElement).sectionRowIndex + step]?.cells[cell.cellIndex]?.querySelector('input');
    next?.focus();
    next?.select();
  };

  /** Isi Excel masuk ke tabel sebagai ketikan yang belum disimpan. Hasilnya pesan salah, atau '' bila berhasil. */
  const take = (file: GradeFile, after = ''): string => {
    const { cells, errors } = matchScores(file, students.map((s) => s.id), assessments.map((a) => a.id));
    if (errors.length) return `Tidak ada nilai yang dimasukkan: ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? `; dan ${errors.length - 5} lagi` : ''}.`;
    const form = table.current!.closest('form')!;
    let added = 0, replaced = 0, first: HTMLInputElement | undefined;
    for (const [k, v] of Object.entries(cells)) {
      const el = form.elements.namedItem(`g:${k}`) as HTMLInputElement, now = parseScore(el.value);
      if (now === v) continue;
      if (now == null) added++; else replaced++;
      el.value = String(v);
      first ??= el;
    }
    form.dispatchEvent(new Event('input'));
    first?.scrollIntoView({ block: 'center' });
    setNote({ kind: 'ok', at: Date.now(), text: [
      added + replaced === 0 ? 'Tidak ada nilai baru: isinya sama dengan yang di tabel.'
        : `${[added && `${added} nilai baru`, replaced && `${replaced} pengganti nilai lama`].filter(Boolean).join(' dan ')} masuk ke tabel, belum tersimpan. ${after || 'Periksa sel yang ditandai'}, lalu tekan Simpan nilai.`,
      file.missing.length ? `Dilewati karena tidak ada di file: ${file.missing.join(', ')}.` : '',
    ].filter(Boolean).join(' ') });
    return '';
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget, file = input.files?.[0], dialog = input.closest('dialog');
    if (!file) return;
    if (file.size > 900 * 1024) { input.value = ''; return setUpload({ error: 'Ukuran file maksimal 900 KB.' }); }
    const fd = new FormData();
    fd.set('classId', classId);
    fd.set('subjectId', subjectId);
    fd.set('file', file);
    setUpload({ busy: true });
    let error = '';
    try {
      const read = await readGradeFile(fd);
      error = read ? take(read) : 'File ini tidak dikenali. Pilih file nilai yang diunduh dari halaman ini, dalam format .xlsx.';
    } catch (err) {
      setUpload({});
      error = failure(err);
    } finally {
      input.value = ''; // file yang sama boleh dipilih lagi setelah diperbaiki
    }
    setUpload({ error });
    if (!error) dialog?.close();
  };

  // Kolom yang disalin dari Excel mengisi sel ke bawah dan ke kanan mulai dari sel ini. Bawaannya semua angka menyatu di satu sel.
  const onPaste = (e: React.ClipboardEvent) => {
    const block = e.clipboardData.getData('text').replace(/\s+$/, '').split(/\r?\n/).map((l) => l.split('\t'));
    const cell = e.target instanceof HTMLInputElement && e.target.closest('td');
    if (!cell || (block.length === 1 && block[0]!.length === 1)) return;
    e.preventDefault();
    const top = (cell.parentElement as HTMLTableRowElement).sectionRowIndex, left = cell.cellIndex - 1, width = Math.max(...block.map((l) => l.length));
    const error = top + block.length > students.length || left + width > assessments.length
      ? `Tidak ada nilai yang dimasukkan: yang ditempel ${block.length} baris × ${width} kolom, tidak muat mulai dari sel ini.`
      : take({
        cols: assessments.slice(left, left + width).map((a) => ({ id: a.id, label: a.name })), missing: [],
        rows: block.map((l, i) => ({ line: top + i + 1, id: students[top + i]!.id, name: students[top + i]!.full_name, scores: Array.from({ length: width }, (_, c) => l[c] ?? '') })),
      }, 'Pastikan urutan siswanya sama dengan di Excel');
    if (error) setNote({ kind: 'err', at: Date.now(), text: error });
  };

  return (
    <>
      <div className="cardhead">
        <h2>Nilai siswa <span className="count">{students.length}</span></h2>
        {canWrite && total > 0 && (
          <Modal label="Isi dari Excel" title="Isi nilai dari Excel" icon="upload" className="btn" wide>
            <ol className="howto">
              <li><a href={`/penilaian/${classId}/${subjectId}/excel`} download className="btn small">Unduh file nilai</a></li>
              <li><span>Isi nilainya di Excel. Sel yang kosong dilewati, jadi boleh dicicil.</span></li>
              <li><span>Pilih file itu di bawah. Nilainya masuk ke tabel dulu untuk diperiksa, dan baru tersimpan setelah menekan <b>Simpan nilai</b>.</span></li>
            </ol>
            <label className="field">File nilai yang sudah diisi (.xlsx)
              <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onFile} disabled={upload.busy} />
              <small role="status">{upload.busy ? 'Membaca file…' : ''}</small>
            </label>
            {upload.error && <p className="notice" role="alert">{upload.error}</p>}
            <p className="hint">Punya file sendiri? Salin kolom nilainya, klik sel siswa pertama di tabel, lalu tempel (Ctrl+V). Urutan siswanya harus sama.</p>
          </Modal>
        )}
      </div>
      {note && <Toast key={note.at} kind={note.kind} text={note.text} />}
      {total > 0 && (
        <div className={filled === total ? 'meter full' : 'meter'}>
          <div className="meter-bar" role="progressbar" aria-label="Nilai terisi" aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled}>
            <span style={{ width: `${(filled / total) * 100}%` }} />
          </div>
          <span>{filled} dari {total} nilai terisi</span>
          {filled === total && <span className="meter-done">Lengkap ✓</span>}
          {below > 0 && <span className="below">{below} di bawah KKTP</span>}
        </div>
      )}
      <div className="scroll">
        <table ref={table} className="table grades">
          <thead><tr>
            <th>Nama siswa</th>
            {assessments.map((a) => <th key={a.id}>{a.name}<small>{KIND_LABEL[a.kind] ?? a.kind} · bobot {fmtNum(a.weight)}{a.kktp != null && <> · KKTP&nbsp;{fmtNum(a.kktp)}</>}</small></th>)}
            {assessments.length > 0 && <th>Nilai akhir<small>rata-rata berbobot</small></th>}
          </tr></thead>
          {/* Roda tetikus di atas isian angka yang aktif diam-diam mengubah nilainya: lepas fokusnya dulu. */}
          <tbody onKeyDown={onKeyDown} onPaste={onPaste} onWheel={() => { if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur(); }}>
            {students.length === 0 && (
              <tr><td colSpan={assessments.length + (assessments.length ? 2 : 1)} className="emptycell">Kelas ini belum punya siswa.</td></tr>
            )}
            {students.map((s, i) => {
              const score = summarize(assessments.flatMap((a) => {
                const value = used(`${a.id}:${s.id}`);
                return value == null ? [] : [{ ...a, value }];
              })).score;
              return (
                <tr key={s.id}>
                  <td><span className="no">{i + 1}</span>{s.full_name}</td>
                  {assessments.map((a) => {
                    const k = `${a.id}:${s.id}`, v = saved[k], fail = low(k, a.kktp);
                    return (
                      <td key={a.id} data-label={a.name}>
                        {canWrite
                          ? <input name={`g:${k}`} type="number" inputMode="decimal" min={0} max={100} step="0.01" defaultValue={v ?? ''}
                                   className={`${changed.has(k) ? 'changed' : ''} ${fail ? 'below' : ''}`} aria-label={`${a.name}, ${s.full_name}${fail ? ', di bawah KKTP' : ''}`} />
                          : v == null ? <span className="muted">—</span> : <span className={fail ? 'below' : undefined}>{fmtNum(v)}</span>}
                        {remedial[k] != null && <small>remedial {fmtNum(remedial[k])}</small>}
                      </td>
                    );
                  })}
                  {/* key = nilai: elemen dibuat ulang saat nilainya berubah, jadi animasinya diputar ulang */}
                  {assessments.length > 0 && <td data-label="Nilai akhir"><b key={score ?? '-'} className="final-score">{score ?? '—'}</b></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canWrite && total > 0 && (
        <div className="savebar">
          <PendingButton pendingText="Menyimpan…">Simpan nilai</PendingButton>
          <span role="status">{dirty ? <b className="dirty">{changed.size} perubahan belum disimpan</b> : 'Semua perubahan tersimpan.'}</span>
          <span className="hint">Nilai 0–100. Kosongkan sel untuk menghapus nilai.</span>
        </div>
      )}
      <Dialog ref={leave} title="Tinggalkan halaman ini?" className="ask">
        <p>Ada {changed.size} perubahan nilai yang belum disimpan. Bila pindah halaman sekarang, perubahan itu hilang.</p>
        <div className="modal-actions">
          <button type="button" className="btn primary" onClick={() => leave.current?.close()}>Tetap di sini</button>
          <button type="button" className="btn danger" onClick={() => { leave.current?.close(); router.push(target.current); }}>Tinggalkan</button>
        </div>
      </Dialog>
    </>
  );
}
