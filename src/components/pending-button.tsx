'use client';
import { useContext, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { ResultContext } from './action-form';
import { Dialog, openDialog } from './modal';

/**
 * Tombol kirim: bulatan A–E terarsir bergantian selama diproses, lalu ✓ atau ✕. Terkunci selama proses, jadi klik ganda
 * tidak membuat data dobel. `confirm` = pertanyaan yang harus disetujui dulu; kata pertamanya menjadi label tombol setuju.
 */
export function PendingButton({ children, pendingText, confirm, className = 'btn primary', disabled, 'aria-label': label }: {
  children: React.ReactNode; pendingText: string; confirm?: string; className?: string; disabled?: boolean; 'aria-label'?: string;
}) {
  const { pending } = useFormStatus();
  const result = useContext(ResultContext);
  const [leaving, setLeaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // Formulir tanpa aksi server (masuk, pindah sekolah): browser sedang berpindah halaman dan useFormStatus tidak tahu.
    const onSubmit = (e: SubmitEvent) => { if (e.target === button.current?.form && !e.defaultPrevented) setLeaving(true); };
    const onShow = () => setLeaving(false); // kembali lewat tombol mundur browser
    window.addEventListener('submit', onSubmit);
    window.addEventListener('pageshow', onShow);
    return () => { window.removeEventListener('submit', onSubmit); window.removeEventListener('pageshow', onShow); };
  }, []);

  if (confirm) {
    // Dipotong di tanda tanya terakhir: nama yang disebut (mis. judul kuis) boleh berisi tanda tanya.
    const [ask, detail] = confirm.split(/(?<=\?)\s+(?!.*\?\s)/);
    return (
      <>
        <button type="button" className={className} disabled={disabled} aria-haspopup="dialog" aria-label={label} title={label}
                onClick={(e) => { if (e.currentTarget.form?.reportValidity()) openDialog(dialog.current); }}>{children}</button>
        <Dialog ref={dialog} title={ask} className="ask">
          {detail && <p>{detail}</p>}
          {/* Enter di sebuah isian menekan tombol kirim ini walau dialognya masih tertutup: tanyakan dulu. */}
          <div className="modal-actions" onClickCapture={(e) => { if (!dialog.current?.open) { e.preventDefault(); openDialog(dialog.current); } }}>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>Batal</button>
            <PendingButton pendingText={pendingText} className={/trash|danger/.test(className) ? 'btn danger' : 'btn primary'}>
              {typeof children === 'string' ? children : ask.split(' ')[0]}
            </PendingButton>
          </div>
        </Dialog>
      </>
    );
  }

  const busy = result ? result === 'busy' : pending || leaving;
  const state = busy ? 'busy' : result === 'ok' || result === 'done' ? 'ok' : result === 'err' ? 'err' : undefined;
  return (
    // aria-disabled, bukan disabled: fokus keyboard tidak terlempar ke awal halaman setelah selesai.
    <button ref={button} className={className} type="submit" disabled={disabled} data-state={state} aria-busy={busy || result === 'ok'} aria-disabled={busy || undefined}
            aria-label={label} title={label} onClick={(e) => { if (busy) e.preventDefault(); }}>
      <span className="btn-mark" aria-hidden="true">
        {state === 'busy' ? <><i /><i /><i /><i /><i /></>
          : state && <svg viewBox="0 0 24 24"><path pathLength={1} d={state === 'ok' ? 'M4 13l5 5L20 6' : 'M6 6l12 12M18 6L6 18'} /></svg>}
      </span>
      {state === 'busy' ? pendingText : children}
    </button>
  );
}
