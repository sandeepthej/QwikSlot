import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-all duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 tap-target',
          variant === 'primary' &&
            'gloss-btn bg-gradient-to-b from-teal-500 to-teal-700 text-white shadow-[0_8px_20px_-6px_rgba(15,118,110,0.6),inset_0_1px_0_rgba(255,255,255,0.35)] hover:-translate-y-0.5 hover:from-teal-400 hover:to-teal-600 hover:shadow-[0_12px_26px_-6px_rgba(15,118,110,0.72),inset_0_1px_0_rgba(255,255,255,0.45)] dark:from-teal-300 dark:to-teal-500 dark:text-[#04211e] dark:shadow-[0_8px_22px_-6px_rgba(45,212,191,0.5),inset_0_1px_0_rgba(255,255,255,0.55)]',
          variant === 'secondary' &&
            'bg-surface-muted text-fg shadow-sm hover:-translate-y-0.5 hover:bg-surface',
          variant === 'outline' &&
            'border border-border bg-surface/85 text-fg shadow-sm backdrop-blur-md hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface',
          variant === 'ghost' && 'text-fg-muted hover:bg-surface-muted hover:text-fg',
          variant === 'danger' &&
            'gloss-btn bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_8px_18px_-6px_rgba(190,18,60,0.55)] hover:-translate-y-0.5',
          size === 'sm' && 'px-3.5 text-sm',
          size === 'md' && 'px-4 text-sm',
          size === 'lg' && 'px-6 text-base',
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

