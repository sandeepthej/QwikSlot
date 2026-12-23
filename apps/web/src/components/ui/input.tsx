import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        'tap-target w-full rounded-control border border-border bg-surface px-3.5 text-sm text-fg placeholder:text-fg-muted transition-colors focus:border-accent',
        className,
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export function Label({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('mb-1.5 block text-sm font-medium text-fg', className)}
      {...props}
    />
  );
}

