'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { VOCATIONS, type Vocation } from '@/lib/tibia/vocations';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export default function CreateCharacterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [vocation, setVocation] = useState<Vocation>('knight');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 3) {
      setError('Name must be at least 3 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch('/api/character', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), vocation }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? 'Failed to create character.');
      return;
    }
    router.push('/dashboard');
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Card>
        <CardHeader>
          <CardTitle>Forge Your Hero</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-xs text-[var(--foreground)]/70">
            Tibia 7.4 rules: every hero steps out of Rookgaard at{' '}
            <span className="font-semibold text-[var(--accent-strong)]">level 8</span>{' '}
            with <span className="font-semibold">185 HP</span> and{' '}
            <span className="font-semibold">35 mana</span>. Vocation only changes the
            gains earned on every level up from 9 onward.
          </p>
          <form onSubmit={handleCreate} className="space-y-6">
            <div>
              <Label htmlFor="name">Hero Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={20}
                placeholder="Bubble, Eternal Oblivion, Mauz…"
                required
              />
            </div>

            <div>
              <Label>Vocation</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {Object.values(VOCATIONS).map((v) => (
                  <button
                    type="button"
                    key={v.id}
                    onClick={() => setVocation(v.id)}
                    className={cn(
                      'tibia-panel p-3 text-left transition',
                      vocation === v.id
                        ? 'ring-2 ring-[var(--accent-strong)]'
                        : 'opacity-80 hover:opacity-100',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{v.emoji}</span>
                      <span className={cn('font-pixel text-lg uppercase', v.color)}>{v.name}</span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--foreground)]/80">{v.description}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px] uppercase tracking-wide text-[var(--accent)]">
                      <span>HP +{v.hpPerLevel}</span>
                      <span>MP +{v.mpPerLevel}</span>
                      <span>Cap +{v.capPerLevel}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-xs text-red-300">{error}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Forging…' : 'Step into the Arena'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
