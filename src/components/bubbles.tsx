import { STATUS_LABEL, type ReportStatus } from '@/lib/report';

/** Satu bulatan = satu satuan; yang terarsir = sudah selesai. Angkanya selalu ditulis di sampingnya. */
export function Bubbles({ n, total, className = '' }: { n: number; total: number; className?: string }) {
  return (
    <span className={`bubbles ${className}`} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < n ? 'on' : undefined} style={{ '--i': i } as React.CSSProperties} />)}
    </span>
  );
}

const LEVEL: Record<ReportStatus, number> = { draft: 0, submitted: 1, approved: 2, published: 3 };

/** Status rapor: bulatan makin penuh makin dekat terbit, selalu bersama tulisannya. */
export function StatusMark({ status, children }: { status: ReportStatus; children?: React.ReactNode }) {
  return <span className="mark"><i className={`lvl l${LEVEL[status]}`} aria-hidden="true" />{children ?? STATUS_LABEL[status]}</span>;
}
