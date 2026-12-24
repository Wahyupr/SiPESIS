'use client';
import { Icon } from './icon';

export function PrintButton({ label = 'Cetak' }: { label?: string }) {
  return <button type="button" className="btn primary" onClick={() => window.print()}><Icon name="print" />{label}</button>;
}
