'use client';

/** Kotak "pilih semua" untuk checkbox bernama `name` di formulir yang sama. */
export function CheckAll({ name, label }: { name: string; label: string }) {
  return (
    <input type="checkbox" aria-label={label} onChange={(e) => {
      e.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`)
        .forEach((c) => { c.checked = e.currentTarget.checked; });
    }} />
  );
}
