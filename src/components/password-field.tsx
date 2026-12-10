'use client';
import { useState } from 'react';

export function PasswordField({ name = 'password', label = 'Kata sandi' }: { name?: string; label?: string }) {
  const [show, setShow] = useState(false);
  return (
    <label className="af">
      <span className="af-label">{label}</span>
      <span className="af-wrap">
        <input name={name} type={show ? 'text' : 'password'} autoComplete="current-password" required />
        <button type="button" className="af-toggle" onClick={() => setShow((v) => !v)} aria-pressed={show}>
          {show ? 'Sembunyikan' : 'Tampilkan'}
        </button>
      </span>
    </label>
  );
}
