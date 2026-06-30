import { clamp } from '@/lib/utils';
import { cn } from '@/lib/utils';

interface BarProps {
  value: number;
  max: number;
  type: 'hp' | 'mana' | 'xp' | 'skill';
  label?: string;
  className?: string;
}

export function Bar({ value, max, type, label, className }: BarProps) {
  const pct = max <= 0 ? 0 : clamp((value / max) * 100, 0, 100);
  return (
    <div className={cn('bar', type, className)}>
      <div className="fill" style={{ width: `${pct}%` }} />
      <span className="label">{label ?? `${Math.floor(value)} / ${Math.floor(max)}`}</span>
    </div>
  );
}
