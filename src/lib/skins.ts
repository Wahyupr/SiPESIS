/**
 * Tema tampilan. Menambah tema: satu baris di sini, satu berkas di src/app/tema/ (diimpor di app/layout.tsx), gambarnya di
 * components/skin-art.tsx, dan cuplikannya di components/skin-picker.tsx. Terang/gelap terpisah dan berlaku di semua tema.
 */
export const SKINS = [
  { id: 'ijazah', name: 'Ijazah', about: 'Yang formal: sampul marun bertinta emas, garis ganda kop surat, dan segel yang terisi seiring nilai final.' },
  { id: 'gunung', name: 'Dua gunung', about: 'Gambar pemandangan yang dulu selalu kita buat di kelas. Matahari naik seiring nilai yang selesai.' },
  { id: 'kertas', name: 'Kertas ujian', about: 'Lembar jawaban komputer: bulatan diarsir pensil, stabilo kuning.' },
  { id: 'papan', name: 'Papan tulis', about: 'Papan tulis berbingkai kayu dengan coretan kapur, isinya di buku tulis bergaris.' },
] as const;

export type Skin = (typeof SKINS)[number]['id'];
export const SKIN_COOKIE = 'tema';

/** Isi cookie bisa diubah siapa saja; yang tidak dikenal menjadi tema bawaan. */
export const skinOf = (value?: string): Skin => SKINS.find((s) => s.id === value)?.id ?? 'kertas';
