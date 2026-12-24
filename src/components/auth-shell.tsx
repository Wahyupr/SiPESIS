import { AnswerGrid } from './answer-grid';
import { Certificate } from './certificate';
import { getSkin, Logo, SkinArt } from './skin-art';

/** Kerangka halaman masuk, MFA, dan akses ditolak: gambar tema di kiri (kertas ujian: lembar jawaban, ijazah: surat tanda masuk), isinya di kanan. */
export async function AuthShell({ children, ...grid }: { children: React.ReactNode } & React.ComponentProps<typeof AnswerGrid>) {
  const skin = await getSkin();
  return (
    <div className="auth">
      <aside className="auth-aside">{skin === 'kertas' ? <AnswerGrid {...grid} /> : skin === 'ijazah' ? <Certificate words={grid.words} /> : <SkinArt at="auth" />}</aside>
      <main className="auth-main">
        <div className="auth-panel">
          <p className="brand"><Logo />Penilaian Siswa</p>
          {children}
        </div>
      </main>
    </div>
  );
}
