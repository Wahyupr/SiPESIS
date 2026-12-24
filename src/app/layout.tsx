import type { Metadata } from 'next';
import { Azeret_Mono, Besley, Caprasimo, Fredoka, Inter, Plus_Jakarta_Sans } from 'next/font/google';
import { DocumentReady } from '@/components/document-ready';
import { Ripple } from '@/components/motion';
import { getSkin } from '@/components/skin-art';
import './globals.css';
import './tema/gunung.css';
import './tema/ijazah.css';
import './tema/papan.css';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans' });
// Huruf mesin pemindai: hanya untuk isi bulatan, nilai, dan nomor.
const mono = Azeret_Mono({ subsets: ['latin'], variable: '--font-mono' });
// Huruf tema lain: baru diunduh browser bila temanya dipakai.
const formal = Besley({ subsets: ['latin'], variable: '--font-formal', preload: false });
const story = Caprasimo({ subsets: ['latin'], weight: '400', variable: '--font-story', preload: false });
const fun = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-fun', preload: false });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', preload: false });

export const metadata: Metadata = { title: 'Sistem Penilaian Siswa' };

// Terang/gelap dipasang sebelum render pertama agar tidak berkedip. Temanya (data-skin) sudah benar dari server.
const THEME_INIT = "try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" data-skin={await getSkin()} suppressHydrationWarning
          className={[sans, mono, formal, story, fun, inter].map((f) => f.variable).join(' ')}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body><DocumentReady>{children}<Ripple /></DocumentReady></body>
    </html>
  );
}
