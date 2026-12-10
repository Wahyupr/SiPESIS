/** Pesan hasil aksi formulir (dari ?ok= / ?err=). */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  return (
    <>
      {ok && <div className="notice ok" role="status">{ok}</div>}
      {err && <div className="notice" role="alert">{err}</div>}
    </>
  );
}
