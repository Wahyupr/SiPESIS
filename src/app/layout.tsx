import type { Metadata } from 'next';
import { Fredoka, Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
// Huruf bulat yang ramah anak untuk judul dan hiasan papan tulis.
const fun = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-fun' });

export const metadata: Metadata = { title: 'Sistem Penilaian Siswa' };

// Pasang tema tersimpan sebelum render pertama agar tidak berkedip.
const THEME_INIT = "try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${fun.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body>{children}</body>
    </html>
  );
}
