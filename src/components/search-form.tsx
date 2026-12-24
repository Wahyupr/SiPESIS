'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';
import { Icon } from './icon';

/** Cari dan saring langsung saat diketik/dipilih. Tanpa JS tetap jalan sebagai formulir GET biasa (tekan Enter). */
export function SearchForm({ q, name = 'q', placeholder, keep = {}, resetHref, active, children }: {
  q: string; name?: string; placeholder: string; keep?: Record<string, string | undefined>;
  resetHref: string; active?: boolean; children?: React.ReactNode;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, start] = useTransition();

  // Reset, tombol mundur, dan tab mengubah URL tanpa memuat ulang: samakan isian, kecuali yang sedang diketik.
  useEffect(() => {
    for (const el of form.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[type=search], select') ?? []) {
      const v = params.get(el.name) ?? '';
      if (el === document.activeElement || (el instanceof HTMLSelectElement && ![...el.options].some((o) => o.value === v))) continue;
      el.value = v;
    }
  }, [params]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const go = () => {
    clearTimeout(timer.current);
    if (!form.current) return;
    const sp = new URLSearchParams();
    for (const [k, v] of new FormData(form.current)) if (typeof v === 'string' && v.trim()) sp.set(k, v);
    start(() => router.replace(sp.size ? `${path}?${sp}` : path, { scroll: false }));
  };

  return (
    <form ref={form} method="get" className="toolbar" role="search" aria-busy={pending}
          onSubmit={(e) => { e.preventDefault(); go(); }}
          onChange={(e) => {
            clearTimeout(timer.current);
            if ((e.target as Element).tagName === 'SELECT') go();
            else timer.current = setTimeout(go, 350);
          }}>
      {Object.entries(keep).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <label className="searchbox">
        <span className="sr-only">{placeholder}</span>
        <Icon name="search" />
        <input type="search" name={name} defaultValue={q} placeholder={placeholder} autoComplete="off" />
      </label>
      {children}
      {(active ?? !!q) && <Link href={resetHref} scroll={false} className="btn ghost" onClick={() => clearTimeout(timer.current)}>Reset</Link>}
    </form>
  );
}
