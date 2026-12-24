'use client';
import { useMemo, useState } from 'react';
import { nextClassName } from '@/lib/promotion';
import { ActionForm } from '@/components/action-form';
import { Icon } from '@/components/icon';
import { PendingButton } from '@/components/pending-button';

type Cls = { id: string; name: string; grade_level: number };
type Member = { id: string; full_name: string; class_id: string; placed: string | null };
type Target = { key: string; name: string; level: number; added?: boolean; isNew: boolean };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Rencana kenaikan: tiap kelas punya tujuan bawaan, tiap siswa boleh berbeda (penjurusan, tinggal kelas).
 * Tujuan '' = tidak dipindah. Tidak ada yang tersimpan sebelum tombol Proses.
 */
export function Planner({ action, from, to, back, step, finalLevel, classes, targets: existing, members }: {
  // Diteruskan dari halaman server: bila diimpor di sini, hasil build membuat pool database kedua untuk aksi ini.
  action: (fd: FormData) => Promise<void>;
  from: { id: string; label: string }; to: { id: string; label: string }; back: string; step: 0 | 1; finalLevel: number;
  classes: Cls[]; targets: Cls[]; members: Member[];
}) {
  const [added, setAdded] = useState<Target[]>([]);
  const [classDst, setClassDst] = useState<Record<string, string>>({});
  const [studentDst, setStudentDst] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newLevel, setNewLevel] = useState(() => Math.min(12, Math.min(...classes.map((c) => c.grade_level)) + step));

  // Kelas di tahun tujuan: yang sudah ada, saran naik, saran tinggal kelas (nama sama), lalu buatan pengguna.
  const { targets, suggest } = useMemo(() => {
    const list: Target[] = existing.map((t) => ({ key: t.id, name: t.name, level: t.grade_level, isNew: false }));
    const ensure = (name: string | null, level: number, extra?: Partial<Target>) => {
      if (!name) return '';
      let t = list.find((x) => same(x.name, name));
      if (!t) list.push(t = { key: `new:${name.toLowerCase()}`, name, level, isNew: true, ...extra });
      return t.key;
    };
    for (const a of added) ensure(a.name, a.level, { added: true });
    const suggest = new Map(classes.map((c) => {
      const graduate = step === 1 && c.grade_level >= finalLevel;
      return [c.id, {
        graduate,
        up: graduate ? '' : ensure(nextClassName(c.name, c.grade_level, step), c.grade_level + step),
        stay: step === 1 ? ensure(c.name, c.grade_level) : '',
      }];
    }));
    list.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'id', { numeric: true }));
    return { targets: list, suggest };
  }, [existing, added, classes, step, finalLevel]);

  const byKey = new Map(targets.map((t) => [t.key, t]));
  const dstOfClass = (c: Cls) => classDst[c.id] ?? suggest.get(c.id)!.up;
  const dstOf = (m: Member, c: Cls) => studentDst[m.id] ?? dstOfClass(c);
  const stays = (c: Cls, key: string) => step === 1 && !!key && byKey.get(key)!.level <= c.grade_level;

  const rows = classes.map((c) => {
    const list = members.filter((m) => m.class_id === c.id);
    const todo = list.filter((m) => !m.placed);
    const groups = new Map<string, number>();
    for (const m of todo) groups.set(dstOf(m, c), (groups.get(dstOf(m, c)) ?? 0) + 1);
    return { c, list, todo, groups, graduate: suggest.get(c.id)!.graduate };
  });
  const moves = rows.flatMap((r) => r.todo.map((m) => [m.id, dstOf(m, r.c)] as const).filter(([, k]) => k));
  const used = new Set(moves.map(([, k]) => k));
  const create = targets.filter((t) => t.isNew && (t.added || used.has(t.key)));
  const total = (f: (r: (typeof rows)[number], key: string) => boolean) =>
    rows.reduce((a, r) => a + [...r.groups].reduce((b, [k, n]) => b + (f(r, k) ? n : 0), 0), 0);
  const nStay = total((r, k) => stays(r.c, k));
  const nOut = total((r, k) => !k && r.graduate);
  const nNone = total((r, k) => !k && !r.graduate);
  const nMove = moves.length - nStay;

  const addClasses = () => {
    const names = [...new Set(newName.split(/[\n,;]/).map((x) => x.trim().replace(/\s+/g, ' ')).filter((x) => x && x.length <= 40))];
    // Saran yang sama namanya ikut memakai tingkat pilihan pengguna, karena `added` didahulukan.
    setAdded((a) => [...a, ...names.filter((n) => !a.some((x) => same(x.name, n)) && !existing.some((x) => same(x.name, n)))
      .map((name) => ({ key: '', name, level: newLevel, isNew: true }))]);
    setNewName('');
  };
  const removeClass = (t: Target) => {
    const drop = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, k]) => k !== t.key));
    setAdded((a) => a.filter((x) => !same(x.name, t.name)));
    setClassDst(drop);
    setStudentDst(drop);
  };
  const setStudents = (ids: string[], c: Cls, key: string) => setStudentDst((o) => {
    const next = { ...o };
    for (const id of ids) { if (key === dstOfClass(c)) delete next[id]; else next[id] = key; }
    return next;
  });

  const parts = [`${nMove} siswa ${step ? 'naik' : 'dilanjutkan'}`, nStay && `${nStay} tinggal kelas`, nOut && `${nOut} lulus`,
    nNone && `${nNone} tidak dipindah`, create.length && `${create.length} kelas baru dibuat`].filter(Boolean).join(', ');

  const options = (c: Cls) => {
    const label = (t: Target) => `${t.name}${t.isNew ? ' (baru)' : ''}`;
    const up = targets.filter((t) => !stays(c, t.key));
    const stay = targets.filter((t) => t.level === c.grade_level && stays(c, t.key));
    return (
      <>
        <option value="">{suggest.get(c.id)!.graduate ? 'Lulus' : 'Tidak dipindah'}</option>
        {up.length > 0 && <optgroup label={step ? 'Naik ke' : 'Lanjut ke'}>{up.map((t) => <option key={t.key} value={t.key}>{label(t)}</option>)}</optgroup>}
        {stay.length > 0 && <optgroup label="Tinggal kelas di">{stay.map((t) => <option key={t.key} value={t.key}>{label(t)}</option>)}</optgroup>}
      </>
    );
  };

  return (
    <section className="card">
      <div className="cardhead">
        <h2>{from.label} → {to.label}</h2>
        <div className="chips">
          <span>{step ? 'Naik' : 'Dilanjutkan'} <b>{nMove}</b></span>
          {step === 1 && <span>Tinggal kelas <b>{nStay}</b></span>}
          {nOut > 0 && <span>Lulus <b>{nOut}</b></span>}
          {nNone > 0 && <span>Tidak dipindah <b>{nNone}</b></span>}
        </div>
      </div>
      <p className="hint">
        Pilih tujuan tiap kelas. Untuk siswa yang {step ? 'tinggal kelas atau ' : ''}masuk kelas berbeda (misalnya XI IPA 1 atau XI TKJ 1), klik “Atur per siswa”.
        Siswa yang sudah punya kelas di {to.label} dilewati.
      </p>

      <div className="newtargets">
        <form className="row" onSubmit={(e) => { e.preventDefault(); addClasses(); }}>
          <label className="field grow">Tambah kelas tujuan baru
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="XI IPA 1, XI IPS 1, XI TKJ 1" maxLength={1000} autoComplete="off" />
          </label>
          <label className="field">Tingkat
            <select value={newLevel} onChange={(e) => setNewLevel(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="btn" type="submit" disabled={!newName.trim()}><Icon name="plus" />Tambah</button>
        </form>
        {create.length > 0 && (
          <div className="chips" aria-label="Kelas yang akan dibuat">
            <small className="hint">Akan dibuat:</small>
            {create.map((t) => (
              <span key={t.key}>{t.name}
                {t.added && <button type="button" aria-label={`Batal menambah ${t.name}`} onClick={() => removeClass(t)}><Icon name="close" size={14} /></button>}
              </span>
            ))}
          </div>
        )}
      </div>

      <ul className="plan-list">
        {rows.map(({ c, list, todo, groups }) => {
          const picked = todo.filter((m) => checked.has(m.id)).map((m) => m.id);
          const isOpen = open === c.id;
          return (
            <li key={c.id}>
              <div className="plan-row">
                <strong>{c.name}</strong>
                <Icon name="arrow" />
                <select aria-label={`Kelas tujuan untuk ${c.name}`} value={dstOfClass(c)} disabled={todo.length === 0}
                        onChange={(e) => setClassDst((o) => ({ ...o, [c.id]: e.target.value }))}>{options(c)}</select>
                <span className="plan-sum">
                  {[...groups].map(([k, n]) => (
                    <span key={k} className={`pill ${stays(c, k) ? 'warn' : ''}`}>
                      {n} {stays(c, k) ? `tinggal di ${byKey.get(k)!.name}` : k ? `ke ${byKey.get(k)!.name}` : suggest.get(c.id)!.graduate ? 'lulus' : 'tidak dipindah'}
                    </span>
                  ))}
                  {list.length > todo.length && <span className="muted">{list.length - todo.length} sudah di tujuan</span>}
                  {list.length === 0 && <span className="muted">Tidak ada siswa</span>}
                </span>
                <button type="button" className="btn small" aria-expanded={isOpen} disabled={list.length === 0}
                        onClick={() => { setOpen(isOpen ? null : c.id); setChecked(new Set()); }}>{isOpen ? 'Tutup' : 'Atur per siswa'}</button>
              </div>
              {isOpen && (
                <div className="plan-students">
                  {todo.length > 0 && (
                    <div className="plan-bulk">
                      <label className="check">
                        <input type="checkbox" checked={picked.length === todo.length}
                               onChange={(e) => setChecked(new Set(e.target.checked ? todo.map((m) => m.id) : []))} />
                        {picked.length > 0 ? `${picked.length} dipilih` : 'Pilih semua'}
                      </label>
                      <select aria-label={`Tujuan untuk ${picked.length} siswa terpilih`} value="?" disabled={picked.length === 0}
                              onChange={(e) => { setStudents(picked, c, e.target.value); setChecked(new Set()); }}>
                        <option value="?" disabled>Pindahkan ke…</option>{options(c)}
                      </select>
                    </div>
                  )}
                  <ul className="picklist tall">
                    {list.map((m) => (
                      <li key={m.id}>
                        <label>
                          <input type="checkbox" disabled={!!m.placed} checked={checked.has(m.id)} onChange={(e) => {
                            const next = new Set(checked);
                            if (e.target.checked) next.add(m.id); else next.delete(m.id);
                            setChecked(next);
                          }} />
                          <span>{m.full_name}</span>
                        </label>
                        {m.placed ? <span className="muted">Sudah di {m.placed}</span> : (
                          <select aria-label={`Tujuan ${m.full_name}`} value={dstOf(m, c)} className={stays(c, dstOf(m, c)) ? 'is-stay' : ''}
                                  onChange={(e) => setStudents([m.id], c, e.target.value)}>{options(c)}</select>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ActionForm action={action} className="pickbar">
        <input type="hidden" name="from" value={from.id} />
        <input type="hidden" name="to" value={to.id} />
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="plan" value={JSON.stringify({ create: create.map(({ key, name, level }) => ({ key, name, level })), moves })} />
        <span role="status">{moves.length > 0 ? `${moves.length} siswa akan ditempatkan` : 'Belum ada siswa yang ditempatkan'}</span>
        <PendingButton pendingText="Memproses…" disabled={moves.length === 0}
                       confirm={`Proses ${from.label} ke ${to.label}? ${parts}.`}>Proses kenaikan kelas</PendingButton>
      </ActionForm>
    </section>
  );
}
