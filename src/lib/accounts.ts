// Aturan menghubungkan akun ke siswa (tanpa I/O): akun mana yang dibuat, dipakai ulang, atau ditolak.
import { passwordError } from './auth/password.ts';

export type AccountRole = 'siswa' | 'orang_tua';
/** Satu permintaan: akun `email` menjadi akun siswa itu sendiri, atau orang tuanya. `line` = baris di berkas, 0 = dari formulir. */
export type Want = { line: number; studentId: string; role: AccountRole; email: string; name: string; password: string; consent: boolean };
export type Student = { id: string; full_name: string; user_id: string | null; guardians: { user_id: string; consented: boolean }[] };
/** `roles` = perannya di sekolah ini (kosong: akun sekolah lain); `student_id` = siswa pemilik akun ini. */
export type Account = { id: string; email: string; roles: string[]; student_id: string | null };

export type Plan = {
  errors: string[];
  create: { email: string; name: string; password: string }[];
  links: { email: string; studentId: string; role: AccountRole; consent: boolean }[];
  /** Yang memakai akun yang sudah ada, jadi kata sandi yang diisikan tidak berlaku. Mis. "9 (orang tua)". */
  reused: string[];
};

export function planLinks(wants: Want[], students: Student[], accounts: Account[]): Plan {
  const studentOf = new Map(students.map((s) => [s.id, s]));
  const accountOf = new Map(accounts.map((a) => [a.email, a]));
  const made = new Map<string, AccountRole>(); // akun baru dari baris sebelumnya
  const plan: Plan = { errors: [], create: [], links: [], reused: [] };

  for (const w of wants) {
    const who = w.role === 'siswa' ? 'siswa' : 'orang tua';
    const fail = (msg: string) => { plan.errors.push(w.line ? `baris ${w.line}, ${msg}` : msg[0]!.toUpperCase() + msg.slice(1)); };
    const student = studentOf.get(w.studentId);
    const account = accountOf.get(w.email);
    const link = () => {
      plan.links.push({ email: w.email, studentId: w.studentId, role: w.role, consent: w.consent });
      if (w.role === 'siswa') student!.user_id = account?.id ?? w.email; // baris berikutnya untuk siswa yang sama ikut diperiksa
    };

    if (!student) { fail('siswanya tidak ditemukan di sekolah ini'); continue; }
    if (!/^\S+@\S+\.\S+$/.test(w.email)) { fail(`email ${who} ${w.email ? 'tidak valid' : 'masih kosong'}`); continue; }
    if (w.role === 'siswa' && student.user_id && student.user_id !== account?.id) { fail(`${student.full_name} sudah punya akun lain`); continue; }

    if (account) {
      if (account.roles.length === 0) { fail(`email ${w.email} terdaftar di sekolah lain`); continue; }
      if (w.role === 'siswa') {
        if (student.user_id) continue; // sudah terhubung
        if (!account.roles.includes('siswa')) { fail(`email ${w.email} bukan milik akun siswa`); continue; }
        if (account.student_id) { fail(`email ${w.email} sudah dipakai siswa lain`); continue; }
        account.student_id = student.id;
      } else {
        if (account.roles.includes('siswa')) { fail(`email ${w.email} milik akun siswa`); continue; }
        const old = student.guardians.find((g) => g.user_id === account.id);
        if (old) { if (w.consent && !old.consented) link(); continue; } // terhubung; paling-paling persetujuannya baru dicatat
      }
      plan.reused.push(`${w.line} (${who})`);
      link();
      continue;
    }

    const before = made.get(w.email);
    if (before) {
      // Kakak beradik boleh memakai satu akun orang tua; akun siswa selalu milik satu orang.
      if (before === 'siswa' || w.role === 'siswa') { fail(`email ${w.email} dipakai dua kali; tiap siswa perlu email sendiri`); continue; }
      plan.reused.push(`${w.line} (${who})`);
      link();
      continue;
    }
    const name = w.role === 'siswa' ? student.full_name : w.name.replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 120) { fail('nama orang tua 2–120 karakter'); continue; }
    const invalid = passwordError(w.password);
    if (invalid) { fail(`${w.line ? `${who}: ` : ''}${invalid[0]!.toLowerCase()}${invalid.slice(1)}`); continue; }
    made.set(w.email, w.role);
    plan.create.push({ email: w.email, name, password: w.password });
    link();
  }
  return plan;
}
