import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live · Real-Time AI Cricket Match Centre',
  description:
    'Sub-second live cricket scores, zero-drop sequence catch-up, over predictions, moderated fan chat, and strictly grounded AI Q&A.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#070B12',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-obsidian font-sans text-slate-100 antialiased selection:bg-floodlight selection:text-obsidian">
        {children}
      </body>
    </html>
  );
}
