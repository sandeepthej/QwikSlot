import * as React from 'react';
import type { ResourceState } from '@slotsync/shared';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-control bg-surface-muted', className)}
      {...props}
    />
  );
}

const STATE_STYLES: Record<ResourceState, string> = {
  available: 'bg-status-available-soft text-status-available border-status-available/30',
  booked: 'bg-status-booked-soft text-status-booked border-status-booked/30',
  occupied: 'bg-status-occupied-soft text-status-occupied border-status-occupied/30',
  blocked: 'bg-status-blocked-soft text-status-blocked border-status-blocked/30',
  maintenance: 'bg-status-maintenance-soft text-status-maintenance border-status-maintenance/30',
};

export function ResourceStatusBadge({
  state,
  label,
}: {
  state: ResourceState;
  label: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        STATE_STYLES[state],
      )}
    >
      <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface-muted/40 px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-fg-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

