'use client';

import * as React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  href?: string;
  ctaLabel?: string;
}

export interface LocationMapProps {
  center: { lat: number; lng: number };
  zoom?: number;
  heightClass?: string;
  selectedPin?: { lat: number; lng: number } | null;
  interactivePin?: boolean;
  onPinChange?: (coords: { lat: number; lng: number }) => void;
  markers?: MapMarker[];
}

function createPinIcon(color: string, label?: string) {
  return L.divIcon({
    className: 'slotsync-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);color:#ffffff;font-size:12px;font-weight:700;">${label ?? ''}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function LocationMapInner({
  center,
  zoom = 13,
  heightClass = 'h-72',
  selectedPin,
  interactivePin = false,
  onPinChange,
  markers = [],
}: LocationMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const pinRef = React.useRef<L.Marker | null>(null);
  const markersLayerRef = React.useRef<L.LayerGroup | null>(null);
  const onPinChangeRef = React.useRef(onPinChange);
  onPinChangeRef.current = onPinChange;

  const initialRef = React.useRef({ center, zoom, interactivePin });

  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const { center: initCenter, zoom: initZoom, interactivePin: initInteractive } =
      initialRef.current;
    const map = L.map(containerRef.current, {
      center: [initCenter.lat, initCenter.lng],
      zoom: initZoom,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    if (initInteractive) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPinChangeRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Keep map centered smoothly when parent updates center.
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.lat, center.lng], map.getZoom(), { animate: true });
  }, [center.lat, center.lng]);

  // Update user / shop owner pin.
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedPin) {
      if (pinRef.current) {
        pinRef.current.remove();
        pinRef.current = null;
      }
      return;
    }

    if (!pinRef.current) {
      const marker = L.marker([selectedPin.lat, selectedPin.lng], {
        draggable: interactivePin,
        icon: createPinIcon('#0f766e', '●'),
      }).addTo(map);

      if (interactivePin) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onPinChangeRef.current?.({ lat: pos.lat, lng: pos.lng });
        });
      }
      pinRef.current = marker;
    } else {
      pinRef.current.setLatLng([selectedPin.lat, selectedPin.lng]);
    }
  }, [selectedPin, interactivePin]);

  // Update shop markers layer.
  React.useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const m of markers) {
      const marker = L.marker([m.lat, m.lng], {
        icon: createPinIcon('#0ea5e9', 'S'),
      });
      const parts = [
        `<div style="min-width:150px;font-family:system-ui,sans-serif;">`,
        `<div style="font-weight:700;font-size:13px;color:#0f172a;">${escapeHtml(m.title)}</div>`,
      ];
      if (m.subtitle) {
        parts.push(`<div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(m.subtitle)}</div>`);
      }
      if (m.href) {
        parts.push(
          `<a href="${escapeHtml(m.href)}" style="display:inline-block;margin-top:6px;padding:4px 10px;border-radius:6px;background:#0f766e;color:#ffffff;font-size:11px;font-weight:600;text-decoration:none;">${escapeHtml(m.ctaLabel ?? 'Book slot')}</a>`,
        );
      }
      parts.push(`</div>`);
      marker.bindPopup(parts.join(''));
      marker.addTo(layer);
    }
  }, [markers]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-control border border-border ${heightClass}`}
      aria-label="Interactive location map"
    />
  );
}
