'use client';

/** The explorer's Measurements tab: the waypoints measured on the selected
 *  date (and rooms), and the chosen waypoint's history over every visit. */

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { LineChart as LineChartIcon, MapPin } from 'lucide-react';
import { listMeasuredWaypoints, stopHref, waypointHref } from '@/services/api/captures';
import type { ApiMeasuredWaypoint } from '@/types/api';
import { EmptyState } from '@/components/ui/EmptyState';
import { MeasurementChart } from './MeasurementChart';
import { formatMeasurement, measurementLabel } from './measurementLabels';

type Props = {
  projectRef: string;
  /** Only waypoints measured on this date (YYYY-MM-DD). */
  date?: string;
  /** Only waypoints measured in these rooms. */
  roomIds?: string[];
  /** For links to the waypoint's history page. */
  projectSlug?: string;
};

export function MeasurementsPanel({ projectRef, date, roomIds, projectSlug }: Props) {
  const [waypoints, setWaypoints] = useState<ApiMeasuredWaypoint[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const roomKey = useMemo(() => (roomIds ?? []).slice().sort().join(','), [roomIds]);

  useEffect(() => {
    let cancelled = false;
    setWaypoints(null);
    listMeasuredWaypoints(projectRef, { date, roomIds: roomKey ? roomKey.split(',') : undefined })
      .then((list) => {
        if (cancelled) return;
        setWaypoints(list);
        setSelected((cur) => (cur && list.some((w) => w.waypoint_key === cur) ? cur : list[0]?.waypoint_key ?? null));
      })
      .catch(() => { if (!cancelled) setWaypoints([]); });
    return () => { cancelled = true; };
  }, [projectRef, date, roomKey]);

  if (waypoints === null) {
    return <div className="h-64 animate-pulse rounded-lg bg-base-800/40" />;
  }
  if (!waypoints.length) {
    return (
      <EmptyState
        icon={LineChartIcon}
        title="No measurements here"
        body="Numbers collected at robot stops (temperatures, sound levels, photo quality…) appear here."
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <nav aria-label="Waypoints" className="space-y-1.5">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-500">Waypoints</p>
        {waypoints.map((w) => {
          const active = w.waypoint_key === selected;
          const first = w.names[0];
          return (
            <button
              key={w.waypoint_key}
              type="button"
              onClick={() => setSelected(w.waypoint_key)}
              aria-current={active ? 'true' : undefined}
              className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                active
                  ? 'border-amber-500/60 bg-amber-500/5'
                  : 'border-base-800 bg-base-900/30 hover:border-base-600'
              }`}
            >
              <span className="flex items-center gap-1.5 text-[13px] font-medium text-white">
                <MapPin size={12} className={active ? 'text-amber-400' : 'text-ink-500'} />
                <span className="truncate">{w.waypoint_name ?? w.waypoint_key}</span>
              </span>
              <span className="mt-1 block truncate text-[11px] text-ink-500">
                {w.room_name ? `${w.room_name} · ` : ''}
                {w.names.length} measurement{w.names.length === 1 ? '' : 's'}
                {first?.last_value != null
                  ? ` · ${measurementLabel(first.name)} ${formatMeasurement(first.last_value, first.unit)}`
                  : ''}
              </span>
            </button>
          );
        })}
      </nav>
      <div className="min-w-0">
        {selected && projectSlug ? (
          <div className="mb-3 flex justify-end">
            <Link href={waypointHref(projectSlug, selected)} className="text-[12px] text-amber-400 hover:text-amber-300">
              Open this waypoint over time →
            </Link>
          </div>
        ) : null}
        {selected && <MeasurementChart projectRef={projectRef} waypointKey={selected} stopLink={stopHref} />}
      </div>
    </div>
  );
}
