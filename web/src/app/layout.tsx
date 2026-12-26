import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';
import SessionWatermark from '@/components/SessionWatermark';
import SuccessToastViewport from '@/components/SuccessToastViewport';
import PrintBlocker from '@/components/PrintBlocker';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

// The CSP nonce is created per request, so pages must render per request to receive it.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Seaspan Manning Partner Portal',
  description: 'Secure access to Seaspan CBA wage scales and the FPD Manual.',
  referrer: 'no-referrer',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body className={inter.variable}>{children}<PrintBlocker /><SessionWatermark /><SuccessToastViewport /></body></html>;
}
