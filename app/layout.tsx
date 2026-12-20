import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import { FirebaseErrorBoundary } from '@/components/FirebaseErrorBoundary';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { getServerFirebaseConfig } from '@/lib/firebase-server-config';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-heading',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-code',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Pred/Bask — Coletor Multi-Ligas de Basquete',
  description:
    'Coletor multi-ligas e normalizador universal de estatísticas de basquete no padrão NBA via 365Scores e Parser IA.',
  openGraph: {
    title: 'Pred/Bask — Coletor Multi-Ligas de Basquete',
    description:
      'Coletor multi-ligas e normalizador universal de estatísticas de basquete no padrão NBA via 365Scores e Parser IA.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Pred/Bask — Coletor Multi-Ligas de Basquete',
    description:
      'Coletor multi-ligas e normalizador universal de estatísticas de basquete no padrão NBA via 365Scores e Parser IA.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const firebaseConfig = getServerFirebaseConfig();

  return (
    <html
      lang="pt-BR"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="bg-[#F8FAFC] text-[#0F172A] antialiased selection:bg-[#EA580C]/15 selection:text-[#9A3412]"
        suppressHydrationWarning
      >
        <FirebaseErrorBoundary>
          <FirebaseProvider config={firebaseConfig}>{children}</FirebaseProvider>
        </FirebaseErrorBoundary>
      </body>
    </html>
  );
}

