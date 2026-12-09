import localFont from 'next/font/local';
import '@/styles/globals.css';

// Fonts are self-hosted (latin subset, variable weight 400-700) so production
// builds never depend on fetching from Google Fonts, which intermittently
// broke `next/font/google` during Vercel builds.
const cormorant = localFont({
  src: [
    {
      path: './fonts/CormorantGaramond-Variable.woff2',
      weight: '400 700',
      style: 'normal',
    },
    {
      path: './fonts/CormorantGaramond-Italic-Variable.woff2',
      weight: '400 700',
      style: 'italic',
    },
  ],
  variable: '--font-cormorant',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

const jakarta = localFont({
  src: './fonts/PlusJakartaSans-Variable.woff2',
  weight: '400 700',
  style: 'normal',
  variable: '--font-jakarta',
  display: 'swap',
  fallback: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
});

export const metadata = {
  title: 'RIXA — Fashion Design Learning & 3D Visualization Studio',
  description:
    'A digital fashion design studio where Costume Design and Fashion students transform creative sketches into 2D and 3D fashion experiences.',
};

export const viewport = {
  colorScheme: 'light',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${cormorant.variable} ${jakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
