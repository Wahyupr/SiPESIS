import Link from 'next/link';

export { SearchForm } from './search-form';

/** Alat daftar bersama (cari + halaman) untuk halaman data master. Semua lewat query string, tanpa JS. */
export const PAGE_SIZE = 20;
export const pageNum = (p?: string) => Math.max(1, Math.floor(Number(p)) || 1);
export const cleanTerm = (q?: string) => (q ?? '').trim().slice(0, 80);

/** URL dengan parameter yang tidak kosong; p=1 dihilangkan. */
export function urlWith(base: string, params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || ((k === 'p' || k === 'pc') && v === 1)) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

/** "Menampilkan 21–40 dari 312" + nomor halaman (1 … 4 5 6 … 16). */
export function Pager({ total, page, href, size = PAGE_SIZE }: {
  total: number; page: number; href: (p: number) => string; size?: number;
}) {
  if (total === 0) return null;
  const pages = Math.max(1, Math.ceil(total / size));
  const from = Math.min(total, (page - 1) * size + 1);
  const to = Math.min(total, page * size);
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <nav className="pager" aria-label="Halaman">
      <span className="muted">Menampilkan {from}–{to} dari {total}</span>
      {pages > 1 && (
        <div className="pages">
          {page > 1 ? <Link href={href(page - 1)} aria-label="Halaman sebelumnya">‹</Link> : <span aria-hidden="true">‹</span>}
          {nums.map((n, i) => (
            <span key={n} style={{ display: 'contents' }}>
              {i > 0 && n - nums[i - 1] > 1 && <span className="gap">…</span>}
              {n === page ? <span aria-current="page">{n}</span> : <Link href={href(n)}>{n}</Link>}
            </span>
          ))}
          {page < pages ? <Link href={href(page + 1)} aria-label="Halaman berikutnya">›</Link> : <span aria-hidden="true">›</span>}
        </div>
      )}
    </nav>
  );
}
