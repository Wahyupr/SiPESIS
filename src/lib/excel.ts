import 'server-only';
import ExcelJS from 'exceljs';

export type StudentRow = { line: number; name: string; nisn: string; kelas: string };
export const MAX_IMPORT_ROWS = 1000;

/** Membaca lembar pertama: kolom dicari dari judul (Nama…, NISN, Kelas); bila tak ada judul, urutan A=Nama, B=NISN, C=Kelas. */
export async function readStudentSheet(buf: ArrayBuffer): Promise<StudentRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w) => w.state === 'visible') ?? wb.worksheets[0];
  if (!ws) return [];

  const col = { name: 1, nisn: 2, kelas: 3 };
  let headerRow = 0;
  for (let r = 1; r <= Math.min(10, ws.rowCount) && !headerRow; r++) {
    ws.getRow(r).eachCell((c, i) => {
      const t = c.text.trim().toLowerCase();
      if (t.startsWith('nama')) { col.name = i; headerRow = r; }
      else if (t.startsWith('nisn')) col.nisn = i;
      else if (t.startsWith('kelas')) col.kelas = i;
    });
  }

  const text = (row: ExcelJS.Row, i: number) => {
    const c = row.getCell(i);
    // NISN 10 digit yang diketik sebagai angka kehilangan nol di depan; kembalikan.
    if (i === col.nisn && c.type === ExcelJS.ValueType.Number) return String(Math.trunc(Number(c.value))).padStart(10, '0');
    return c.text.trim();
  };
  const out: StudentRow[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const rec = { line: r, name: text(row, col.name), nisn: text(row, col.nisn), kelas: text(row, col.kelas) };
    if (rec.name || rec.nisn || rec.kelas) out.push(rec);
    if (out.length > MAX_IMPORT_ROWS) break; // cukup untuk memicu pesan batas
  }
  return out;
}

/** Template impor siswa: lembar Siswa (dropdown kelas), Daftar_Kelas, dan Petunjuk. */
export async function studentTemplate(classNames: string[], yearLabel: string): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Siswa', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Nama Lengkap', key: 'name', width: 38 },
    { header: 'NISN', key: 'nisn', width: 16 },
    { header: 'Kelas', key: 'kelas', width: 14 },
  ];
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5750F1' } };
  ws.getColumn(2).numFmt = '@'; // teks, agar nol di depan NISN tidak hilang

  const list = wb.addWorksheet('Daftar_Kelas');
  list.getCell('A1').value = `Kelas ${yearLabel}`;
  list.getCell('A1').font = { bold: true };
  list.getColumn(1).width = 24;
  classNames.forEach((n, i) => { list.getCell(i + 2, 1).value = n; });

  for (let r = 2; r <= MAX_IMPORT_ROWS + 1; r++) {
    ws.getCell(r, 2).numFmt = '@';
    if (classNames.length) {
      ws.getCell(r, 3).dataValidation = {
        type: 'list', allowBlank: true, formulae: [`Daftar_Kelas!$A$2:$A$${classNames.length + 1}`],
        showErrorMessage: true, errorTitle: 'Kelas tidak dikenal', error: 'Pilih kelas dari daftar (lembar Daftar_Kelas).',
      };
    }
  }

  const help = wb.addWorksheet('Petunjuk');
  help.getColumn(1).width = 100;
  [
    'Petunjuk impor siswa',
    '1. Isi lembar "Siswa" mulai baris 2, satu siswa per baris. Jangan ubah baris judul.',
    '2. Nama Lengkap wajib (2–120 karakter).',
    '3. NISN opsional, angka 5–20 digit. Siswa dengan NISN yang sudah terdaftar tidak dibuat ulang.',
    `4. Kelas opsional; pilih dari dropdown (kelas tahun ajaran ${yearLabel}). Kosongkan bila belum ada kelas.`,
    `5. Maksimal ${MAX_IMPORT_ROWS} baris per file. Simpan sebagai .xlsx lalu unggah di halaman Data master → Siswa.`,
    '',
    'Contoh:',
    'Ahmad Fauzi | 0051234567 | VII A',
    'Siti Aisyah | (kosong)   | (kosong)',
  ].forEach((t, i) => { help.getCell(i + 1, 1).value = t; });
  help.getCell('A1').font = { bold: true, size: 14 };

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
