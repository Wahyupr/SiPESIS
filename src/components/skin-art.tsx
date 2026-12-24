import { cookies } from 'next/headers';
import { SKIN_COOKIE, skinOf } from '@/lib/skins';
import { Emblem, Seal } from './certificate';
import { BoardScene, HeroDoodle, Logo as BookLogo, SidebarDoodle } from './doodles';
import { Landscape } from './landscape';

export const getSkin = async () => skinOf((await cookies()).get(SKIN_COOKIE)?.value);

/** Gambar milik tema, hanya dikirim bila temanya dipakai. Gambar halaman masuk Kertas ujian dan Ijazah ada di AuthShell. */
export async function SkinArt({ at, p }: { at: 'side' | 'hero' | 'auth'; p?: number }) {
  const skin = await getSkin();
  if (skin === 'gunung') return <Landscape at={at} p={p} />;
  if (skin === 'papan') return at === 'side' ? <SidebarDoodle /> : at === 'hero' ? <HeroDoodle /> : <BoardScene />;
  return skin === 'ijazah' && at === 'hero' ? <Seal p={p} /> : null;
}

/** Lambang aplikasi menurut tema: buku berbingkai butir, dua gunung, buku tulis, atau bulatan yang sudah diarsir. */
export async function Logo() {
  const skin = await getSkin();
  if (skin === 'papan') return <BookLogo size={32} />;
  if (skin === 'ijazah') return <Emblem size={46} />;
  return skin === 'gunung' ? (
    <svg width={34} height={34} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="16" fill="#9bdaf7" /><circle cx="16.5" cy="12" r="5.5" fill="#ffbf2e" />
      <path fill="#2f7f86" d="M.6 20Q6.5 19 9.3 11.8 11 8.4 12.7 11.8L16.5 18.5 19.9 12.8Q21.6 9.6 23.2 12.8 26 19 31.4 20A16 16 0 0 1 .6 20Z" />
      <path fill="#6cc463" d="M2.4 24.5Q16 19.5 29.6 24.5A16 16 0 0 1 2.4 24.5Z" />
    </svg>
  ) : (
    <svg className="logo" width={32} height={32} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="14" />
      <path pathLength={1} d="M7 12 18 6 7 18 25 9 8 23 26 15 13 26 25 21" />
    </svg>
  );
}
