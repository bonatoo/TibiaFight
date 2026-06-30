import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TibiaArena — PvP Vocations Arena',
  description:
    'Persistent browser PvP arena built on authentic Tibia mechanics. Pick a vocation, sharpen your skills, dominate the leaderboard.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
