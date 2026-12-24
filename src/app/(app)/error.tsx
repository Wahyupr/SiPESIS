'use client';
import { useRouter } from 'next/navigation';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';

export default function AppError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <>
      <PageHead title="Halaman gagal dimuat">Server atau database sedang tidak bisa dihubungi. Bila tetap gagal, hubungi operator sekolah.</PageHead>
      {/* refresh mengambil ulang datanya; reset saja hanya menampilkan lagi jawaban yang gagal tadi. */}
      <form action={() => { router.refresh(); reset(); }}><PendingButton pendingText="Memuat ulang…">Coba lagi</PendingButton></form>
    </>
  );
}
