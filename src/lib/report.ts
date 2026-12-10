// Fungsi murni rapor (tanpa I/O) agar mudah diuji.

export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'published';
export const STATUS_LABEL: Record<ReportStatus, string> = {
  draft: 'Draf', submitted: 'Diajukan', approved: 'Disetujui', published: 'Terbit',
};

export const PREDICATE_LABEL: Record<string, string> = {
  sangat_baik: 'Sangat Baik', baik: 'Baik', cukup: 'Cukup', kurang: 'Kurang',
};

/** Jumlah hari tidak hadir: '' = 0, bilangan bulat 0–200; selain itu undefined (tidak sah). */
export function parseDays(raw: string): number | undefined {
  const v = raw.trim();
  if (v === '') return 0;
  return /^\d{1,3}$/.test(v) && Number(v) <= 200 ? Number(v) : undefined;
}

export type Item = { name: string; kind: string; weight: number; value: number };
export type Summary = { score: number | null; desc: string };

/**
 * Nilai akhir = rata-rata berbobot semua nilai mapel, dibulatkan (.5 ke atas).
 * Deskripsi capaian (gaya Kurikulum Merdeka) dari kolom formatif/sumatif tertinggi dan terendah;
 * PTS/PAS ikut nilai akhir tetapi tidak dipakai di deskripsi karena namanya bukan materi.
 */
export function summarize(items: Item[]): Summary {
  if (items.length === 0) return { score: null, desc: '' };
  // Hitung dalam perseratus: nilai & bobot maksimal 2 desimal, jadi penjumlahannya bilangan bulat yang eksak.
  let num = 0, den = 0;
  for (const i of items) {
    const w = Math.round(i.weight * 100);
    num += Math.round(i.value * 100) * w;
    den += w;
  }
  const score = Math.round(num / (den * 100));

  const tp = items.filter((i) => i.kind === 'formatif' || i.kind === 'sumatif');
  if (tp.length === 0) return { score, desc: '' };
  const sorted = [...tp].sort((a, b) => b.value - a.value);
  const best = sorted[0]!, worst = sorted[sorted.length - 1]!;
  const desc = `Menunjukkan penguasaan yang baik dalam ${best.name}.`
    + (worst.value < best.value ? ` Perlu peningkatan dalam ${worst.name}.` : '');
  return { score, desc };
}
