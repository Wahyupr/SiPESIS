const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/**
 * Nama kelas tujuan kenaikan: "VII A" → "VIII A", "8B" → "9B", "X IPA 1" → "XI IPA 1".
 * step 0 = pindah semester (nama sama). null bila tingkat tidak tertulis di nama atau melewati 12.
 */
export function nextClassName(name: string, grade: number, step: 0 | 1): string | null {
  const to = grade + step;
  if (grade < 1 || to > 12) return null;
  if (step === 0) return name;
  const roman = new RegExp(`(?<![A-Za-z0-9])${ROMAN[grade]}(?![A-Za-z])`, 'i');
  if (roman.test(name)) return name.replace(roman, ROMAN[to]);
  const arabic = new RegExp(`(?<!\\d)${grade}(?!\\d)`);
  if (arabic.test(name)) return name.replace(arabic, String(to));
  return null;
}

export interface PromotionPlan {
  /** Kelas yang dibuat di tahun tujuan; `key` dirujuk oleh moves. */
  create: { key: string; name: string; level: number }[];
  /** [id siswa, id kelas tujuan atau key dari create] */
  moves: [student: string, target: string][];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Membaca rencana dari browser. null = bentuknya rusak atau ada isian tidak sah (jangan diproses sebagian). */
export function parsePlan(raw: string): PromotionPlan | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  const { create, moves } = (v ?? {}) as Record<string, unknown>;
  if (!Array.isArray(create) || !Array.isArray(moves) || create.length > 100 || moves.length > 5000) return null;
  const out: PromotionPlan = { create: [], moves: [] };
  for (const c of create) {
    const name = typeof c?.name === 'string' ? c.name.trim().replace(/\s+/g, ' ') : '';
    if (typeof c?.key !== 'string' || !name || name.length > 40 || /[,;]/.test(name)) return null;
    if (!Number.isInteger(c.level) || c.level < 1 || c.level > 12) return null;
    out.create.push({ key: c.key, name, level: c.level });
  }
  const keys = new Set(out.create.map((c) => c.key));
  const seen = new Set<string>();
  for (const m of moves) {
    if (!Array.isArray(m) || typeof m[0] !== 'string' || typeof m[1] !== 'string') return null;
    if (!UUID.test(m[0]) || seen.has(m[0]) || !(UUID.test(m[1]) || keys.has(m[1]))) return null;
    seen.add(m[0]);
    out.moves.push([m[0], m[1]]);
  }
  return out;
}
