/** Jenis penilaian (enum assessment_kind di migrasi 005) dan labelnya. */
export const KIND_LABEL: Record<string, string> = { formatif: 'Formatif', sumatif: 'Sumatif', pts: 'PTS', pas: 'PAS' };

/**
 * Angka dari formulir nilai/bobot: '' = kosong (null), selain itu 0–100 dengan paling banyak 2 desimal
 * (koma atau titik, sesuai numeric(5,2)). undefined = tidak valid.
 */
export function parseScore(raw: string): number | null | undefined {
  const v = raw.trim().replace(',', '.');
  if (v === '') return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return undefined;
  const n = Number(v);
  return n <= 100 ? n : undefined;
}
