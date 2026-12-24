import { randomUUID } from 'node:crypto';
import { Toast } from './toast';

/** Pesan hasil aksi formulir (dari ?ok= / ?err=). Kunci baru tiap render server: pesan yang sama dua kali tetap muncul lagi. */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  const text = err ?? ok;
  return text ? <Toast key={randomUUID()} kind={err ? 'err' : 'ok'} text={text} /> : null;
}
