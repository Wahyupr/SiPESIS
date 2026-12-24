'use client';
import { useState } from 'react';

export function PasswordField({ label = 'Kata sandi', hint, ...input }: { label?: string; hint?: string } & React.ComponentProps<'input'>) {
  const [show, setShow] = useState(false);
  return (
    <label className="field">{label}
      <span className="reveal">
        <input name="password" autoComplete="current-password" required {...input} type={show ? 'text' : 'password'} />
        <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}>{show ? 'Sembunyikan' : 'Tampilkan'}</button>
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}
