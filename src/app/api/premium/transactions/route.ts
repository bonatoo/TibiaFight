import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/server/rate-limit';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const rl = rateLimit(`premium-ledger:${user.id}`, 60, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  const { data, error } = await supabase
    .from('premium_points_ledger')
    .select('id, delta, description, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('[premium-transactions]', error);
    return NextResponse.json({ error: 'Could not load transactions.' }, { status: 500 });
  }

  return NextResponse.json({
    transactions: (data ?? []) as { id: string; delta: number; description: string; created_at: string }[],
  });
}
