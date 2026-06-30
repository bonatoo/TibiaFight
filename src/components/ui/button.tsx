import * as React from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

const variantClasses: Record<Variant, string> = {
  primary: 'tibia-button',
  ghost:
    'border border-[var(--panel-border)]/80 bg-white/[0.03] text-[var(--foreground)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[var(--panel-border-strong)] hover:bg-white/[0.07] hover:shadow-[0_0_18px_rgba(57,164,255,0.12)]',
  danger:
    'border border-red-400/40 bg-gradient-to-b from-red-400 to-red-800 text-white shadow-[0_0_18px_var(--glow-hp)] hover:brightness-110',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-50',
        sizeClasses[size],
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
