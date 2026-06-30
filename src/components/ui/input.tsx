import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'tibia-panel-inset h-10 w-full rounded-lg px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--foreground)]/38 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mana)]',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--accent-strong)]', className)}
      {...props}
    />
  ),
);
Label.displayName = 'Label';
