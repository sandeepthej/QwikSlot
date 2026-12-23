'use client';

import dynamic from 'next/dynamic';
import type { LocationMapProps } from './location-map-inner';

export type { LocationMapProps, MapMarker } from './location-map-inner';

export const LocationMap = dynamic<LocationMapProps>(
  () => import('./location-map-inner'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 w-full items-center justify-center rounded-control border border-border bg-surface-muted text-xs text-fg-muted">
        Loading map...
      </div>
    ),
  },
);

