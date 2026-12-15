'use client';

/** The stops along a walkthrough video (one video recorded along the whole route): a bar with a
 *  marker per stop and the list of stops. Clicking a stop jumps the video there; the stop the
 *  video is at is highlighted, and a stop with a capture record links to its stop page.
 *
 *  Flexible payload data, part B. The robot sends the stop times with the video
 *  (payload.walkthrough, see backend/app/services/walkthrough.py). */

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { stopHref } from '@/services/api/captures';
import type { ApiWalkthroughStop } from '@/types/api';

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Index of the stop the video is at: the last one whose time has passed. */
export function currentStopIndex(stops: ApiWalkthroughStop[], time: number): number {
  let found = -1;
  stops.forEach((stop, i) => { if (stop.t <= time + 0.05) found = i; });
  return found;
}

export function WalkthroughTimeline({
  stops,
  time,
  duration,
  onSeek,
}: {
  stops: ApiWalkthroughStop[];
  time: number;
  /** 0 when the video doesn't say how long it is: then only the list is shown. */
  duration: number;
  onSeek: (t: number) => void;
}) {
  if (stops.length === 0) return null;
  const at = currentStopIndex(stops, time);
  return (
    <div className="mt-3 space-y-2 rounded-md border border-base-800 bg-base-950/50 p-3" aria-label="Walkthrough stops">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
          Walkthrough · {stops.length} stop{stops.length === 1 ? '' : 's'}
        </p>
        {at >= 0 && <p className="text-[12px] text-amber-300">At {stops[at].label}</p>}
      </div>
      {duration > 0 && (
        <div className="relative h-5">
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-base-800" />
          <div
            className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded bg-amber-500/60"
            style={{ width: `${Math.min(100, (time / duration) * 100)}%` }}
          />
          {stops.map((stop, i) => (
            <button
              key={`${stop.t}-${i}`}
              type="button"
              onClick={() => onSeek(stop.t)}
              title={`${stop.label} at ${clock(stop.t)}`}
              aria-label={`Jump to ${stop.label} at ${clock(stop.t)}`}
              className={`absolute top-1/2 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm transition-colors ${
                i === at ? 'bg-amber-400' : 'bg-ink-300 hover:bg-white'
              }`}
              style={{ left: `${Math.min(100, (stop.t / duration) * 100)}%` }}
            />
          ))}
        </div>
      )}
      <ol className="flex flex-wrap gap-1.5">
        {stops.map((stop, i) => (
          <li key={`${stop.t}-${i}`} className="flex items-center">
            <button
              type="button"
              onClick={() => onSeek(stop.t)}
              className={`inline-flex items-center gap-1.5 rounded-l-md border px-2 py-1 text-[12px] transition-colors ${
                i === at
                  ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                  : 'border-base-700 text-ink-200 hover:border-ink-400 hover:text-white'
              } ${stop.capture_id ? '' : 'rounded-r-md'}`}
            >
              <span className="font-mono text-[11px] text-ink-400">{clock(stop.t)}</span>
              {stop.label}
            </button>
            {stop.capture_id && (
              <Link
                href={stopHref(stop.capture_id)}
                title="Open this stop's page (all its data)"
                aria-label={`Open the stop page for ${stop.label}`}
                className="inline-flex h-[26px] items-center rounded-r-md border border-l-0 border-base-700 px-1.5 text-ink-300 hover:border-ink-400 hover:text-white"
              >
                <MapPin size={12} />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The timeline for a plain <video> element (a flat walkthrough video). */
export function VideoElementTimeline({
  videoRef,
  stops,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  stops: ApiWalkthroughStop[];
}) {
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => setTime(v.currentTime);
    const onDuration = () => setDuration(Number.isFinite(v.duration) ? v.duration : 0);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('durationchange', onDuration);
    v.addEventListener('loadedmetadata', onDuration);
    onDuration();
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('durationchange', onDuration);
      v.removeEventListener('loadedmetadata', onDuration);
    };
  }, [videoRef]);
  return (
    <WalkthroughTimeline
      stops={stops}
      time={time}
      duration={duration}
      onSeek={(t) => { if (videoRef.current) videoRef.current.currentTime = t; setTime(t); }}
    />
  );
}
