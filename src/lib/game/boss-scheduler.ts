import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Biweekly schedule: one boss spawns every Monday and Thursday at 20:00 UTC,
 * lives for 48 hours (or until defeated).
 *
 * `ensureActiveBoss` is called from public read endpoints. If the currently
 * scheduled window has no row yet, it creates one by picking the next template
 * in rotation (round-robin by `sort_order`, continuing from the last spawned
 * template). If an old boss is past `ends_at`, it is marked `expired`.
 */

const WINDOW_HOURS = 48;

export interface BossTemplateRow {
  id: string;
  name: string;
  description: string | null;
  tier: number;
  hp: number;
  attack: number;
  defense: number;
  armor: number;
  element: string;
  min_level: number;
  sort_order: number;
}

export interface WorldBossRow {
  id: string;
  template_id: string;
  name: string;
  max_hp: number;
  current_hp: number;
  attack: number;
  defense: number;
  armor: number;
  element: string;
  min_level: number;
  status: 'active' | 'defeated' | 'expired';
  spawned_at: string;
  ends_at: string;
  defeated_at: string | null;
  total_participants: number;
  total_damage: number;
}

/** Resolve the most recent Mon/Thu 20:00 UTC at or before `now`. */
export function currentWindowStart(now: Date = new Date()): Date {
  // Walk backwards day-by-day until we hit Monday(1) or Thursday(4) at 20:00.
  const anchor = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      20,
      0,
      0,
      0,
    ),
  );
  // If today's 20:00 is in the future, step back one day first.
  if (anchor.getTime() > now.getTime()) anchor.setUTCDate(anchor.getUTCDate() - 1);
  // Now step back to the most recent Mon(1) or Thu(4).
  // Guaranteed to find one within 3 steps.
  for (let i = 0; i < 7; i++) {
    const dow = anchor.getUTCDay();
    if (dow === 1 || dow === 4) return anchor;
    anchor.setUTCDate(anchor.getUTCDate() - 1);
  }
  return anchor;
}

export function nextWindowStart(after: Date): Date {
  const d = new Date(after);
  for (let i = 0; i < 14; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow === 1 || dow === 4) {
      d.setUTCHours(20, 0, 0, 0);
      return d;
    }
  }
  return d;
}

async function pickNextTemplate(service: SupabaseClient): Promise<BossTemplateRow | null> {
  const { data: templates } = await service
    .from('world_boss_templates')
    .select('*')
    .order('sort_order', { ascending: true });
  if (!templates || templates.length === 0) return null;

  const { data: last } = await service
    .from('world_bosses')
    .select('template_id')
    .order('spawned_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const lastTemplateId = (last as { template_id: string } | null)?.template_id ?? null;
  const idx = lastTemplateId
    ? templates.findIndex((t) => (t as BossTemplateRow).id === lastTemplateId)
    : -1;
  const next = templates[(idx + 1) % templates.length];
  return next as BossTemplateRow;
}

/**
 * Ensures a world boss exists for the current window; returns the active
 * (or most recent) boss row for the UI to render.
 */
export async function ensureActiveBoss(
  service: SupabaseClient,
  now: Date = new Date(),
): Promise<WorldBossRow | null> {
  // Expire any overdue rows first.
  await service
    .from('world_bosses')
    .update({ status: 'expired' })
    .lt('ends_at', now.toISOString())
    .eq('status', 'active');

  // Already have an active boss whose window covers `now`? Use it.
  const { data: current } = await service
    .from('world_bosses')
    .select('*')
    .eq('status', 'active')
    .gte('ends_at', now.toISOString())
    .order('spawned_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (current) return current as WorldBossRow;

  // Otherwise spawn one for the current window.
  const windowStart = currentWindowStart(now);
  const ends = new Date(windowStart.getTime() + WINDOW_HOURS * 3600 * 1000);

  // Guard against duplicate spawns by checking if a boss already exists whose
  // spawned_at falls inside this window (even if it is defeated/expired).
  const { data: existing } = await service
    .from('world_bosses')
    .select('*')
    .gte('spawned_at', windowStart.toISOString())
    .lte('spawned_at', ends.toISOString())
    .order('spawned_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) return existing as WorldBossRow;

  const tpl = await pickNextTemplate(service);
  if (!tpl) return null;

  const { data: inserted } = await service
    .from('world_bosses')
    .insert({
      template_id: tpl.id,
      name: tpl.name,
      max_hp: tpl.hp,
      current_hp: tpl.hp,
      attack: tpl.attack,
      defense: tpl.defense,
      armor: tpl.armor,
      element: tpl.element,
      min_level: tpl.min_level,
      status: 'active',
      spawned_at: windowStart.toISOString(),
      ends_at: ends.toISOString(),
    })
    .select('*')
    .maybeSingle();
  return (inserted as WorldBossRow) ?? null;
}
