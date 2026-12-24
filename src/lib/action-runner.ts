import 'server-only';
import { RedirectType, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { AuthzError, GATE } from '@/lib/rbac/guard';

/** Kesalahan input yang aman ditampilkan ke pengguna. */
export class UserError extends Error {}
export const need = (ok: unknown, msg: string): void => { if (!ok) throw new UserError(msg); };
export const str = (fd: FormData, k: string): string => String(fd.get(k) ?? '').trim();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID.test(v);
export const uuid = (fd: FormData, k: string): string => {
  const v = str(fd, k);
  need(UUID.test(v), 'Data tidak valid');
  return v;
};

/** Pelanggaran unique constraint Postgres -> pesan ramah. */
export function onUnique(e: unknown, msg: string): never {
  if ((e as { code?: string })?.code === '23505') throw new UserError(msg);
  throw e;
}

// Hanya jalur internal ini yang boleh jadi tujuan kembali (mencegah open redirect).
const SAFE_BACK = /^\/(admin\/data|admin\/pengguna|kuis|penilaian|bank-soal|rapor|ekskul)(\/[a-z0-9-]+)*(\?[A-Za-z0-9=&_%.+-]*)?$/;

/**
 * Menjalankan aksi formulir. Kegagalan input -> pesan di halaman; kegagalan hak -> halaman di GATE.
 * Tujuan kembali diambil dari field tersembunyi `back` (divalidasi) agar filter halaman tidak hilang.
 */
export async function runAction(fd: FormData, fallback: string, fn: () => Promise<string>): Promise<never> {
  const back = str(fd, 'back');
  const target = SAFE_BACK.test(back) ? back : fallback;
  let flash: string;
  try {
    flash = `ok=${encodeURIComponent(await fn())}`;
  } catch (e) {
    if (e instanceof UserError) flash = `err=${encodeURIComponent(e.message)}`;
    else if (e instanceof AuthzError) redirect(GATE[e.code]);
    else throw e;
  }
  const [path, query] = target.split('?');
  revalidatePath('/admin/data', 'layout');
  revalidatePath('/admin/pengguna');
  revalidatePath('/kuis', 'layout');
  revalidatePath('/penilaian', 'layout');
  revalidatePath('/bank-soal');
  revalidatePath('/rapor', 'layout');
  revalidatePath('/ekskul', 'layout');
  revalidatePath('/');
  // replace: menyimpan berkali-kali tidak menumpuk riwayat, jadi tombol mundur browser langsung ke halaman sebelumnya.
  redirect(`${path}?${[query, flash].filter(Boolean).join('&')}`, RedirectType.replace);
}
