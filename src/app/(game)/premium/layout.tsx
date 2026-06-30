import type { ReactNode } from 'react';
import { Cinzel } from 'next/font/google';

const premiumDisplay = Cinzel({ subsets: ['latin'], weight: ['400', '700'] });

export default function PremiumLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${premiumDisplay.className} min-h-[calc(100vh-6rem)] rounded-xl border border-[#FFD700]/35 bg-[#0a0a0f] shadow-[0_0_40px_rgba(255,215,0,0.12)]`}
    >
      {children}
    </div>
  );
}
