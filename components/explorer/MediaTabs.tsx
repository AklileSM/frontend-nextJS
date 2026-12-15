'use client';

import { motion } from 'framer-motion';

/** A tab is an explorer *group* from the shape registry (lib/shapes.ts): the
 *  four original tabs plus e.g. "audio", "measurements" and "other"
 *  (Download only). */
export type MediaTab = string;

export type MediaTabSpec = { id: MediaTab; label: string; downloadOnly?: boolean };

export const DEFAULT_TABS: MediaTabSpec[] = [
  { id: 'images', label: 'Images' },
  { id: 'videos', label: 'Videos' },
  { id: 'pointclouds', label: 'Point clouds' },
  { id: 'pdfs', label: 'PDFs' },
];

type Props = {
  active: MediaTab;
  counts: Record<MediaTab, number>;
  onChange: (tab: MediaTab) => void;
  railId?: string;
  /** Tabs to show, in order. Defaults to the four original tabs. */
  tabs?: MediaTabSpec[];
};

export function MediaTabs({ active, counts, onChange, railId = 'media-tab-rail', tabs = DEFAULT_TABS }: Props) {
  return (
    <div className="flex justify-center">
      <div
        role="tablist"
        className="inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-base-800 bg-base-800/50 p-1.5"
      >
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => onChange(t.id)}
              title={t.downloadOnly ? 'Files SiteScope keeps but cannot display. Download them to open.' : undefined}
              className={`relative flex items-center gap-2.5 rounded-xl px-5 py-2.5 text-[15px] font-medium transition-colors ${
                isActive ? 'text-white' : 'text-ink-400 hover:text-white'
              } ${t.downloadOnly && !isActive ? 'border border-dashed border-base-600' : 'border border-transparent'}`}
            >
              {isActive && (
                <motion.span
                  layoutId={railId}
                  className="absolute inset-0 rounded-xl bg-base-950 shadow-sm shadow-black/40"
                />
              )}
              <span className="relative">{t.label}</span>
              <span
                className={`relative rounded-md px-2 py-0.5 font-mono text-[11px] ${
                  isActive ? 'bg-amber-500/15 text-amber-500' : 'bg-base-700/50 text-ink-500'
                }`}
              >
                {counts[t.id] ?? 0}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
