'use client';
import { useFormStatus } from 'react-dom';

/** Tombol kirim yang terkunci selama aksi berjalan (mencegah klik ganda pada aksi lama seperti AI). */
export function PendingButton({ children, pendingText, className = 'btn primary' }: {
  children: React.ReactNode; pendingText: string; className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
