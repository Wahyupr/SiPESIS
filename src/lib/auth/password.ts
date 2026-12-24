import { randomInt } from 'node:crypto';

/** Pesan bila kata sandi baru tidak memenuhi syarat; null = sah. bcrypt hanya membaca 72 byte pertama, sisanya diabaikan diam-diam. */
export function passwordError(pw: string): string | null {
  if (pw.length < 10) return 'Kata sandi minimal 10 karakter';
  if (new TextEncoder().encode(pw).length > 72) return 'Kata sandi terlalu panjang (maksimal 72 karakter)';
  return null;
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // tanpa i, l, o, 0, 1 yang mudah tertukar saat disalin dari kertas

/** Kata sandi sementara acak, mis. "k7mqa-x3vtd". */
export function randomPassword(): string {
  const five = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return `${five()}-${five()}`;
}
