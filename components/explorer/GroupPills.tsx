'use client';

/** The small "3 IMG · 1 PCD · 2 FILE" count pills under a room or date heading.
 *  Covers the four original groups, any extra group (audio, download only, ...)
 *  and the stop measurements. */

import type { ApiRoomMediaGroup } from '@/types/api';
import { groupCounts } from '@/lib/shapes';

const PILL_STYLE: Record<string, { label: string; bg: string; text: string }> = {
  images:       { label: 'IMG',  bg: 'bg-amber-500/10',   text: 'text-amber-400' },
  videos:       { label: 'VID',  bg: 'bg-steel-500/10',   text: 'text-steel-400' },
  pointclouds:  { label: 'PCD',  bg: 'bg-violet-500/10',  text: 'text-violet-400' },
  pdfs:         { label: 'PDF',  bg: 'bg-base-700/50',    text: 'text-ink-300' },
  audio:        { label: 'AUD',  bg: 'bg-emerald-500/10', text: 'text-emerald-300' },
  measurements: { label: 'DATA', bg: 'bg-sky-500/10',     text: 'text-sky-300' },
  other:        { label: 'FILE', bg: 'bg-base-800',       text: 'text-ink-400' },
};

export function GroupPills({ group }: { group: ApiRoomMediaGroup }) {
  const counts = groupCounts(group);
  const measurementFiles = counts.measurements ?? 0;
  counts.measurements = measurementFiles + (group.measurement_count ?? 0);
  const order = ['images', 'videos', 'pointclouds', 'pdfs', 'audio', 'measurements'];
  const keys = [
    ...order,
    ...Object.keys(counts).filter((k) => !order.includes(k) && k !== 'other'),
    'other',
  ];
  return (
    <>
      {keys.map((key) => {
        const count = counts[key] ?? 0;
        if (!count) return null;
        const style = PILL_STYLE[key] ?? { label: key.slice(0, 4).toUpperCase(), bg: 'bg-base-800', text: 'text-ink-300' };
        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${style.bg} ${style.text}`}
          >
            <span className="tabular-nums">{count}</span>
            <span className="opacity-70">{style.label}</span>
          </span>
        );
      })}
    </>
  );
}
