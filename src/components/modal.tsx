'use client';
import { useId, useRef } from 'react';
import { Icon, type IconName } from './icon';

/** Buka dialog dengan fokus di isian pertamanya (bawaannya jatuh ke tombol tutup). */
export function openDialog(d: HTMLDialogElement | null) {
  d?.showModal();
  d?.querySelector<HTMLElement>(':scope > .modal-body :is(input:not([type=hidden]), select, textarea, button)')?.focus();
}

export function Dialog({ ref, title, children, className = '' }: {
  ref: React.RefObject<HTMLDialogElement | null>; title: string; children: React.ReactNode; className?: string;
}) {
  const id = useId();
  return (
    <dialog ref={ref} className={`modal ${className}`} aria-labelledby={id}
            // Batal atau selesai: isian kembali ke nilai tersimpan, jadi dibuka lagi tidak menampilkan ketikan lama.
            onClose={() => ref.current?.querySelectorAll('form').forEach((f) => f.reset())}>
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="iconbtn" aria-label="Tutup" onClick={() => ref.current?.close()}><Icon name="close" /></button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

/** Tombol yang membuka formulir dalam dialog. ActionForm di dalamnya menutup dialog setelah aksi berhasil. */
export function Modal({ label, title, icon = 'plus', className = 'btn primary', wide, 'aria-label': ariaLabel, children }: {
  label?: string; title: string; icon?: IconName; className?: string; wide?: boolean; 'aria-label'?: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-label={ariaLabel} title={ariaLabel}
              onClick={() => openDialog(ref.current)}><Icon name={icon} />{label}</button>
      <Dialog ref={ref} title={title} className={wide ? 'wide' : ''}>{children}</Dialog>
    </>
  );
}
