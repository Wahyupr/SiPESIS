import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { DocumentReady } from '@/components/document-ready';
import { Ripple } from '@/components/motion';
import { getSkin } from '@/components/skin-art';
import './globals.css';
import './tema/gunung.css';
import './tema/ijazah.css';
import './tema/papan.css';

// Berkas font (Google Fonts, subset latin) disimpan di repo: next/font/google mengunduh saat build dan bisa menggagalkan deploy.
const sans = localFont({ src: './fonts/plus-jakarta-sans.woff2', weight: '200 800', variable: '--font-sans' });
// Huruf mesin pemindai: hanya untuk isi bulatan, nilai, dan nomor.
const mono = localFont({ src: './fonts/azeret-mono.woff2', weight: '100 900', variable: '--font-mono' });
// Huruf tema lain: baru diunduh browser bila temanya dipakai.
const formal = localFont({ src: './fonts/besley.woff2', weight: '400 900', variable: '--font-formal', preload: false, adjustFontFallback: 'Times New Roman' });
const story = localFont({ src: './fonts/caprasimo.woff2', weight: '400', variable: '--font-story', preload: false });
const fun = localFont({ src: './fonts/fredoka.woff2', weight: '500 600', variable: '--font-fun', preload: false });
const inter = localFont({ src: './fonts/inter.woff2', weight: '100 900', variable: '--font-inter', preload: false });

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
