import type { Metadata, Viewport } from 'next';
import { GeistSans } from 'geist/font/sans';
import { GeistSerif } from 'geist/font/serif';
import { identity } from '@/content';
import './globals.css';

// the production domain first: VERCEL_URL is the per-deployment address, which is often behind Vercel login,
// so link previews on LinkedIn and X came out blank
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const site = process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: identity.name,
  description: identity.description,
  openGraph: { title: identity.name, description: identity.ogDescription, type: 'website', images: ['/og.png'] },
  twitter: { card: 'summary_large_image', title: identity.name, description: identity.ogDescription, images: ['/og.png'] },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f6f8f9' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistSerif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
