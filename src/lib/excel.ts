import 'server-only';
import ExcelJS from 'exceljs';
import type { GradeFile } from '@/lib/grades';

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

function styleHead(ws: ExcelJS.Worksheet) {
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5750F1' } };
}

function helpSheet(wb: ExcelJS.Workbook, lines: string[]) {
  const help = wb.addWorksheet('Petunjuk');
  help.getColumn(1).width = 100;
  lines.forEach((t, i) => { help.getCell(i + 1, 1).value = t; });
  help.getCell('A1').font = { bold: true, size: 14 };
}

/** Jawaban unduhan .xlsx. */
export const xlsxResponse = (body: Uint8Array, filename: string) => new Response(body as BodyInit, {
  headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  },
});

/** Template impor siswa: lembar Siswa (dropdown kelas), Daftar_Kelas, dan Petunjuk. */
export async function studentTemplate(classNames: string[], yearLabel: string): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Siswa', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Nama Lengkap', key: 'name', width: 38 },
    { header: 'NISN', key: 'nisn', width: 16 },
    { header: 'Kelas', key: 'kelas', width: 14 },
  ];
  styleHead(ws);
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

  helpSheet(wb, [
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
  ]);

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export type AccountRow = { id: string; name: string; nisn: string; email: string; password: string; parent: string; parentEmail: string; parentPassword: string; consent: string };
const ACCOUNT_COLS: { key: keyof AccountRow; header: string; width: number }[] = [
  { key: 'id', header: 'ID (jangan diubah)', width: 6 },
  { key: 'name', header: 'Nama siswa', width: 30 },
  { key: 'nisn', header: 'NISN', width: 14 },
  { key: 'email', header: 'Email siswa', width: 30 },
  { key: 'password', header: 'Kata sandi siswa', width: 18 },
  { key: 'parent', header: 'Nama orang tua', width: 28 },
  { key: 'parentEmail', header: 'Email orang tua', width: 30 },
  { key: 'parentPassword', header: 'Kata sandi orang tua', width: 21 },
  { key: 'consent', header: 'Orang tua setuju', width: 17 },
];

/** Daftar akun satu kelas: siswanya sudah terisi, operator tinggal melengkapi email dan nama orang tua. */
export async function accountTemplate(className: string, rows: AccountRow[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Akun', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.columns = ACCOUNT_COLS.map((c) => ({ ...c, style: { numFmt: '@' }, hidden: c.key === 'id' }));
  styleHead(ws);
  ws.addRows(rows);
  for (let r = 2; r <= rows.length + 1; r++) {
    ws.getCell(r, ACCOUNT_COLS.length).dataValidation = {
      type: 'list', allowBlank: true, formulae: ['"Ya"'],
      showErrorMessage: true, errorTitle: 'Isi Ya atau kosongkan', error: 'Isi "Ya" bila orang tua sudah menyetujui. Kosongkan bila belum.',
    };
  }
  helpSheet(wb, [
    `Akun siswa dan orang tua kelas ${className}`,
    '1. Isi lembar "Akun". Baris atau kolom yang emailnya kosong dilewati, jadi boleh dicicil. Jangan ubah baris judul.',
    '2. Aplikasi tidak mengirim surat ke email itu; alamatnya hanya dipakai untuk masuk dan harus berbeda untuk tiap orang.',
    '3. Kata sandi sudah dibuatkan dan hanya untuk masuk pertama kali: setelah itu pemiliknya wajib membuat yang baru.',
    '4. Kakak beradik boleh memakai email orang tua yang sama. Akun yang sudah ada tetap memakai kata sandi lamanya.',
    '5. "Orang tua setuju": isi Ya bila orang tua sudah menyetujui data anaknya dibuka lewat aplikasi (UU PDP). Tanpa itu ia belum bisa melihat rapor.',
    '6. Simpan sebagai .xlsx, unggah di Data master → Siswa → Akun sekelas, lalu bagikan kata sandinya ke masing-masing orang.',
    '7. Berkas ini berisi kata sandi. Hapus setelah semuanya dibagikan.',
  ]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/** Membaca lembar pertama daftar akun; null = bukan berkas dari accountTemplate. */
export async function readAccountSheet(buf: ArrayBuffer): Promise<(AccountRow & { line: number })[] | null> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return null;
  const at = new Map<string, number>();
  ws.getRow(1).eachCell((c, i) => { at.set(c.text.trim().toLowerCase(), i); });
  const cols = ACCOUNT_COLS.map((c) => ({ key: c.key, i: at.get(c.header.toLowerCase()) }));
  if (cols.some((c) => !c.i)) return null;
  const out: (AccountRow & { line: number })[] = [];
  for (let r = 2; r <= ws.rowCount && out.length <= MAX_IMPORT_ROWS; r++) {
    const row = Object.fromEntries(cols.map((c) => [c.key, ws.getRow(r).getCell(c.i!).text.trim()])) as AccountRow;
    if (row.id || row.email || row.parentEmail) out.push({ line: r, ...row });
  }
  return out;
}

/** File nilai satu kelas+mapel. Lembar tersembunyi "id" memasangkan judul kolom dengan penilaiannya, jadi file mapel lain ketahuan. */
export async function gradeTemplate(title: string, cols: { id: string; label: string }[], rows: { id: string; name: string; scores: (number | undefined)[] }[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Nilai', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.columns = [
    { header: 'ID (jangan diubah)', width: 6, hidden: true },
    { header: 'Nama siswa', width: 34 },
    ...cols.map((c) => ({ header: c.label, width: 18 })),
  ];
  styleHead(ws);
  ws.getRow(1).height = 48;
  ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
  ws.addRows(rows.map((r) => [r.id, r.name, ...r.scores]));
  for (let r = 2; r <= rows.length + 1; r++) for (let c = 3; c < cols.length + 3; c++) {
    ws.getCell(r, c).dataValidation = {
      type: 'decimal', operator: 'between', allowBlank: true, formulae: [0, 100],
      showErrorMessage: true, errorTitle: 'Nilai tidak valid', error: 'Isi angka 0 sampai 100, atau kosongkan.',
    };
  }
  wb.addWorksheet('id', { state: 'hidden' }).addRows(cols.map((c) => [c.id, c.label]));
  helpSheet(wb, [
    `Nilai ${title}`,
    '1. Isi lembar "Nilai". Boleh memakai rumus; hasilnya dibulatkan ke 2 desimal. Jangan ubah judul kolom.',
    '2. Sel yang kosong dilewati. Untuk menghapus nilai, kosongkan selnya di aplikasi.',
    '3. Simpan sebagai .xlsx, lalu pilih file ini di halaman yang sama lewat "Isi dari Excel".',
    '4. Nilainya masuk ke tabel di layar dulu. Periksa sel yang ditandai, lalu tekan "Simpan nilai".',
  ]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/** Membaca file dari gradeTemplate; null = file lain. */
export async function readGradeSheet(buf: ArrayBuffer): Promise<GradeFile | null> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0], ids = wb.getWorksheet('id');
  if (!ws || !ids) return null;
  const at = new Map<string, number>();
  ws.getRow(1).eachCell((c, i) => { at.set(c.text.trim(), i); });
  const all: { id: string; label: string }[] = [];
  ids.eachRow((r) => { all.push({ id: r.getCell(1).text, label: r.getCell(2).text.trim() }); });
  const cols = all.filter((c) => at.has(c.label)), idCol = at.get('ID (jangan diubah)');
  if (!idCol) return null;
  const score = (c: ExcelJS.Cell) => {
    const v = c.type === ExcelJS.ValueType.Formula ? c.result : c.value;
    if (v && typeof v === 'object' && 'error' in v) return String(v.error); // mis. #DIV/0!
    return typeof v === 'number' ? String(v) : c.text;
  };
  const rows: GradeFile['rows'] = [];
  ws.eachRow((r, line) => {
    if (line > 1) rows.push({ line, id: r.getCell(idCol).text.trim(), name: r.getCell(idCol + 1).text.trim(), scores: cols.map((c) => score(r.getCell(at.get(c.label)!))) });
  });
  return { cols, missing: all.filter((c) => !at.has(c.label)).map((c) => c.label), rows };
}
