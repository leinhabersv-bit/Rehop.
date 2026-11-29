'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { circleMarker, divIcon, latLng, map, marker, polyline, tileLayer, type Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { DrivingRoute } from '@/lib/maps';
import { measureRoute, routeScreenHeading } from '@/lib/route-path';
import type { Location } from '@/types';

type DrivingMapProps = Pick<DrivingRoute, 'coordinates'> & {
  pickup: Location;
  dropoff: Location;
  driver?: { progress: number; marker: ReactNode };
};

export default function DrivingMap({ coordinates, pickup, dropoff, driver }: DrivingMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const viewRef = useRef<LeafletMap | null>(null);
  const resetView = useRef<(() => void) | null>(null);
  const [view, setView] = useState<LeafletMap>();
  const [cab, setCab] = useState<HTMLDivElement>();
  const placeDriver = useRef<((progress: number) => void) | undefined>(undefined);
  const tracking = driver !== undefined;
  const track = useMemo(() => tracking ? measureRoute(coordinates) : null, [coordinates, tracking]);
  const progress = driver?.progress;
  const [panning, setPanning] = useState(false);
  const { lat: pickupLat, lng: pickupLng } = pickup;
  const { lat: dropoffLat, lng: dropoffLng } = dropoff;

  useEffect(() => {
    if (!container.current) return;
    const compact = window.matchMedia('(max-width: 639px)');
    const view = map(container.current, {
      scrollWheelZoom: false,
      dragging: !compact.matches,
      attributionControl: false,
    });
    viewRef.current = view;
    setView(view);
    const points = coordinates.map(([lng, lat]) => latLng(lat, lng));
    const start = latLng(pickupLat, pickupLng);
    const end = latLng(dropoffLat, dropoffLng);
    tileLayer(process.env.NEXT_PUBLIC_REHOP_MAP_TILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(view);
    const outline = polyline(points, { color: '#fff', weight: 9, interactive: false }).addTo(view);
    polyline(points, { color: '#173ed7', weight: 5, interactive: false }).addTo(view);
    circleMarker(start, { color: '#fff', weight: 3, radius: 7, fillColor: '#173ed7', fillOpacity: 1 })
      .addTo(view).bindTooltip('Pickup');
    circleMarker(end, { color: '#fff', weight: 3, radius: 7, fillColor: '#a64e24', fillOpacity: 1 })
      .addTo(view).bindTooltip('Destination');
    const bounds = outline.getBounds().extend(start).extend(end);
    resetView.current = () => view.fitBounds(bounds, { padding: [28, 28], maxZoom: 16, animate: false });
    resetView.current();
    const onResize = new ResizeObserver(() => view.invalidateSize({ pan: false }));
    onResize.observe(container.current);
    return () => {
      onResize.disconnect();
      resetView.current = null;
      viewRef.current = null;
      view.remove();
    };
  }, [coordinates, pickupLat, pickupLng, dropoffLat, dropoffLng]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const compact = window.matchMedia('(max-width: 639px)');
    const apply = () => {
      if (!compact.matches || panning) view.dragging.enable();
      else view.dragging.disable();
    };
    apply();
    compact.addEventListener('change', apply);
    return () => compact.removeEventListener('change', apply);
  }, [panning, coordinates, pickupLat, pickupLng, dropoffLat, dropoffLng]);

  useEffect(() => {
    if (!view || !track) return;
    const shell = document.createElement('div');
    const node = document.createElement('div');
    shell.append(node);
    const [lng, lat] = track.pointAt(0);
    const icon = divIcon({ className: '', html: shell, iconSize: [0, 0] });
    const position = marker([lat, lng], { icon, interactive: false }).addTo(view);
    placeDriver.current = (fraction) => {
      const distance = fraction * track.length;
      const [lng, lat] = track.pointAt(distance);
      position.setLatLng([lat, lng]);
      node.style.transform = `rotate(${routeScreenHeading(track.pointAt(distance - 12), track.pointAt(distance + 12))}deg)`;
    };
    setCab(node);
    return () => {
      placeDriver.current = undefined;
      position.remove();
    };
  }, [view, track]);

  useEffect(() => {
    if (progress !== undefined) placeDriver.current?.(progress);
  }, [view, track, progress]);

  return (
    <>
      <div ref={container} role="region" aria-label="Driving route map" className="driving-route-map isolate z-0 h-[clamp(14rem,36svh,22rem)] w-full bg-[#e8edf8] sm:h-80" />
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-[#d9dbe7] px-3 text-xs font-semibold text-[#475673]">
        <span className="inline-flex flex-wrap items-center gap-3 py-2">
          <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-2 rounded-full bg-[#173ed7]" /> Pickup</span>
          <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-2 rounded-full bg-[#a64e24]" /> Destination</span>
        </span>
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={panning} onClick={() => setPanning(!panning)} className="min-h-11 text-[#173ed7] underline underline-offset-2 sm:hidden">Pan map</button>
          <button type="button" onClick={() => resetView.current?.()} className="min-h-11 text-[#173ed7] underline underline-offset-2">Fit route</button>
        </div>
      </div>
      {cab && driver && createPortal(driver.marker, cab)}
    </>
  );
}
