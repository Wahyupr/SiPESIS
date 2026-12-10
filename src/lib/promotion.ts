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
