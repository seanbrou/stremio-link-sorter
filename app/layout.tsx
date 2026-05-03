import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'StreamSorter — Intelligent Stremio Stream Sorter',
  description: 'Merge and rank streams from Torrentio, TorBox, and Debridio with intelligent scoring and optional AI verification.',
  icons: { icon: '/icon-192.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
