import type { Metadata, Viewport } from 'next';
import { Amiri, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';

const amiri = Amiri({
  subsets: ['arabic', 'latin'],
  weight: ['400', '700'],
  variable: '--font-display',
  display: 'swap',
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ui',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'متتبع الصقل الذاتي — Cultivation Tracker',
  description: 'نظام شخصي لصقل التركيز العميق، متابعة المراتب الـ 39، وإدارة بوابة الرواية.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#070E1A',
  width: 'device-width',
  initialScale: 1,
};

const ANTI_FOUC_SCRIPT = `
(function(){
  try {
    var root = document.documentElement;
    var theme = localStorage.getItem('ct_theme');
    if (theme) root.setAttribute('data-theme', theme);
    var nav = localStorage.getItem('ct_nav_position');
    if (nav === 'top' || nav === 'bottom') root.setAttribute('data-nav', nav);
    var atlas = localStorage.getItem('ct_atlas_state');
    if (atlas === 'expanded' || atlas === 'collapsed' || atlas === 'hidden') root.setAttribute('data-atlas', atlas);
    var motion = localStorage.getItem('ct_motion_mode');
    if (motion === 'full' || motion === 'system' || motion === 'reduced') root.setAttribute('data-motion', motion);
    var scale = Number(localStorage.getItem('ct_font_scale'));
    if (scale === 90 || scale === 100 || scale === 115 || scale === 130) {
      root.style.setProperty('--ct-font-scale', String(scale / 100));
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme="starlight-paper"
      data-nav="bottom"
      data-atlas="expanded"
      data-motion="full"
      className={`${amiri.variable} ${ibmPlexArabic.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ANTI_FOUC_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
