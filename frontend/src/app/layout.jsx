import './globals.css';

export const metadata = {
  title: 'Krikbuzz Live — Live Cricket Scores & Match Centre',
  description:
    'Live cricket scores, ball-by-ball commentary, scorecards, wagon wheels, over predictions, and fan chat.',
  manifest: '/manifest.webmanifest',
};

export const viewport = {
  themeColor: '#14191F',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=JetBrains+Mono:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Sofia+Sans+Extra+Condensed:wght@600;700;800&family=Sofia+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#F2F4F1] font-sans text-[#14191F] antialiased selection:bg-[#AD1049] selection:text-white">
        {children}
      </body>
    </html>
  );
}
