import type { Metadata } from 'next';
import { Playfair_Display } from 'next/font/google';
import { AppProviders } from '@/components/providers';
import './globals.css';

const displaySerif = Playfair_Display({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'QwikSlot — Appointments & Live Queue for Salons & Barbers',
  description:
    'Book real available slots at nearby salons and barber shops. Online bookings and walk-ins share one live schedule.',
  manifest: '/manifest.webmanifest',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={displaySerif.variable} suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
