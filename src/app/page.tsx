import Link from 'next/link';
import { VOCATIONS } from '@/lib/tibia/vocations';
import { Button } from '@/components/ui/button';

export default function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col items-center px-4 py-10 text-center">
      <h1 className="font-pixel text-5xl font-bold uppercase tracking-widest text-[var(--accent-strong)] drop-shadow-lg">
        TibiaArena
      </h1>
      <p className="mt-3 max-w-2xl text-base text-[var(--foreground)]/80 sm:text-lg">
        A persistent browser PvP arena built on authentic Tibia mechanics. Pick a vocation,
        train real skills, and dominate the leaderboard one auto-battle at a time.
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/signup">
          <Button size="lg">Create Character</Button>
        </Link>
        <Link href="/login">
          <Button size="lg" variant="ghost">
            Login
          </Button>
        </Link>
      </div>

      <section className="mt-12 grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.values(VOCATIONS).map((v) => (
          <article key={v.id} className="tibia-panel p-4 text-left">
            <div className="flex items-center gap-3">
              <span className="text-3xl">{v.emoji}</span>
              <h2 className={`font-pixel text-xl uppercase ${v.color}`}>{v.name}</h2>
            </div>
            <p className="mt-2 text-xs text-[var(--foreground)]/80">{v.description}</p>
            <ul className="mt-3 space-y-1 text-xs text-[var(--foreground)]/70">
              <li>HP/lvl: <span className="text-[var(--accent-strong)]">+{v.hpPerLevel}</span></li>
              <li>MP/lvl: <span className="text-[var(--accent-strong)]">+{v.mpPerLevel}</span></li>
              <li>Cap/lvl: <span className="text-[var(--accent-strong)]">+{v.capPerLevel}</span></li>
            </ul>
          </article>
        ))}
      </section>

      <footer className="mt-14 text-xs text-[var(--foreground)]/40">
        Fan-made tribute. Tibia & all related vocations © CipSoft GmbH. This project is non-commercial.
      </footer>
    </main>
  );
}
