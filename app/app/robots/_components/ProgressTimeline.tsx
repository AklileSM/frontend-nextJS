'use client';

import { useState } from 'react';
import { AlertTriangle, Check, Minus, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { formatMissionTime } from '../_lib/missions';
import type { MissionProgressEvent, MissionProgressStatus } from '../_lib/missions';
import { friendlyError, hasTechnicalDetail } from '../_lib/friendlyError';

/**
 * A failure line in plain English. Administrators can also open the robot's own text.
 * Shared by the mission progress view and the connect/disconnect progress tree.
 */
export function FailureDetail({ raw, className }: { raw: string | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const isAdmin = useAuth().user?.is_admin ?? false;
  const friendly = friendlyError(raw);
  if (!friendly) return null;
  return (
    <div className={className}>
      <p className="break-words text-red-200">{friendly}</p>
      {isAdmin && hasTechnicalDetail(raw, friendly) ? (
        <>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="mt-0.5 text-[10px] text-ink-400 underline decoration-dotted underline-offset-2 transition hover:text-ink-300"
          >
            {open ? 'Hide technical details' : 'Technical details'}
          </button>
          {open ? (
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md border border-base-800 bg-base-950 px-2 py-1 font-mono text-[10px] text-ink-400">
              {raw}
            </pre>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** What stands in front of a step: a quiet check when it is done, the blinking dot while it runs. */
function StepMark({ status }: { status: MissionProgressStatus }) {
  if (status === 'running') {
    return (
      <span className="relative h-2 w-2 rounded-full bg-amber-400">
        <span className="absolute -inset-1 animate-ping rounded-full bg-amber-400/50" />
      </span>
    );
  }
  if (status === 'succeeded') return <Check size={14} className="text-ink-300" />;
  if (status === 'warning') return <AlertTriangle size={13} className="text-amber-400" />;
  if (status === 'failed') return <X size={14} className="text-red-400" />;
  if (status === 'pending') return <span className="h-2 w-2 rounded-full border border-base-500" />;
  return <Minus size={14} className="text-ink-400" />;
}

const TEXT_STYLES: Record<MissionProgressStatus, string> = {
  pending: 'text-ink-400',
  running: 'text-amber-100',
  succeeded: 'text-white',
  warning: 'text-amber-100',
  failed: 'text-red-100',
  skipped: 'text-ink-400',
  cancelled: 'text-ink-400',
};

/** A vertical timeline of progress events, used for both a capture mission and a connect run. */
export function ProgressTimeline({ events }: { events: MissionProgressEvent[] }) {
  return (
    <ol>
      {events.map((event, index) => {
        const isLast = index === events.length - 1;
        const muted = event.status === 'pending' || event.status === 'skipped' || event.status === 'cancelled';
        return (
          <li key={`${event.id}-${index}`} className={`relative flex gap-3 ${muted ? 'opacity-50' : ''} ${isLast ? '' : 'pb-4'}`}>
            {!isLast ? <span className="absolute bottom-0 left-[7px] top-[22px] w-px bg-base-800" /> : null}
            <span className="mt-[3px] flex h-3.5 w-3.5 shrink-0 items-center justify-center">
              <StepMark status={event.status} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className={`min-w-0 text-[13px] ${TEXT_STYLES[event.status]}`}>{event.label}</p>
                {event.at ? (
                  <span className="font-mono text-[11px] text-ink-400">{formatMissionTime(event.at)}</span>
                ) : null}
              </div>
              {event.detail ? (
                event.status === 'warning' || event.status === 'succeeded' ? (
                  <p className={`mt-1 break-words text-[11px] ${event.status === 'warning' ? 'text-amber-200' : 'text-ink-400'}`}>
                    {event.detail}
                  </p>
                ) : (
                  <FailureDetail raw={event.detail} className="mt-1 text-[11px]" />
                )
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
