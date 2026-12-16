'use client';

import { useEffect, useState } from 'react';
import { Loader2, Power, X, Zap } from 'lucide-react';
import type { ApiRobotCommand } from '@/types/api';
import { Modal } from '@/components/ui/Modal';
import { deriveConnection } from '../_lib/connection';
import { normalizeProgressEvents } from '../_lib/missions';
import { friendlyError } from '../_lib/friendlyError';
import { ProgressTimeline } from './ProgressTimeline';

type Props = {
  robotId: string;
  command: ApiRobotCommand | null;
  robotOnline: boolean;
  connectionState: ApiRobotCommand['connection'];
  submitting: boolean;
  error: string | null;
  timedOut: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onCancel: () => void;
  onRetry: () => void;
};

/**
 * The one-click "Connect robot" control, inside the robot card. The button carries the state —
 * Connect when idle, Disconnect once up — and while working it shows the current step and Cancel.
 * A confirmed failure surfaces in a small modal offering Try again / Cancel; a slow command stays
 * in progress and exposes retry inline without interrupting the operator. Success is silent, the
 * button just flips to Disconnect. The progress tree stays inline under "Show details".
 */
export function ConnectControl({
  robotId,
  command,
  robotOnline,
  connectionState,
  submitting,
  error,
  timedOut,
  onConnect,
  onDisconnect,
  onCancel,
  onRetry,
}: Props) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const view = deriveConnection(command);
  const events = normalizeProgressEvents(command?.progress_events);
  /* The command state only says "the last connect succeeded" — it never expires. If the robot's
   * heartbeat has since gone quiet (powered off, lost link), it isn't really connected anymore, so
   * fall back to the Connect button instead of stranding a Disconnect on a robot that's gone. */
  const targetReached = view.busy && (
    (command?.kind === 'connect' && connectionState === 'connected')
    || (command?.kind === 'disconnect' && connectionState === 'disconnected')
  );
  const disconnectStillRunning = view.busy
    && command?.kind === 'disconnect'
    && !targetReached;
  const connected = connectionState === 'connected' && robotOnline && !disconnectStillRunning;
  // A newer physical observation wins over a lifecycle command whose terminal update was lost.
  const busy = submitting || (view.busy && !targetReached);

  const failedByStatus = command?.kind === 'connect' && command?.status === 'failed';
  // A browser timer is not proof that connection failed. The panel can legitimately continue
  // bringing up localization and navigation after that threshold, so only an explicit terminal
  // failure from the robot agent may interrupt the operator with a modal.
  const showFailure = !connected && failedByStatus && !dismissed;

  // A new command means a fresh terminal result to show.
  useEffect(() => setDismissed(false), [command?.id]);

  // What is happening right now, from the robot's own steps ("Starting navigation").
  const currentStep = view.busy ? [...events].reverse().find((event) => event.status === 'running')?.label : null;
  const busyLabel = currentStep ?? (view.busy ? view.label : connected ? 'Disconnecting…' : 'Connecting…');

  const failureMessage = friendlyError(command?.detail) ?? 'The robot could not be connected.';

  if (!robotId) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <>
            <span role="status" className="inline-flex max-w-[260px] items-center gap-2 text-[13px] text-amber-100">
              <Loader2 size={15} className="shrink-0 animate-spin text-amber-300" />
              <span className="truncate" title={busyLabel}>{busyLabel}</span>
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-2 rounded-xl border border-base-700 px-4 py-2.5 text-[13px] font-medium text-ink-100 transition hover:border-ink-400"
            >
              Cancel
            </button>
            {timedOut ? (
              <button
                type="button"
                onClick={onRetry}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-[13px] font-medium text-base-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Zap size={15} />
                Cancel and try again
              </button>
            ) : null}
          </>
        ) : connected ? (
          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex items-center gap-2 rounded-xl border border-base-700 px-4 py-2.5 text-[13px] font-medium text-ink-100 transition hover:border-ink-400"
          >
            <Power size={15} />
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={onConnect}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-[13px] font-medium text-base-950 transition hover:bg-amber-400"
          >
            <Zap size={15} />
            Connect robot
          </button>
        )}

        {events.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="text-[12px] text-ink-400 underline decoration-dotted underline-offset-2 transition hover:text-ink-200"
          >
            {open ? 'Hide details' : 'Show details'}
          </button>
        ) : null}
      </div>

      {error ? <p className="basis-full text-[12px] text-red-200">{error}</p> : null}

      {open && events.length > 0 ? (
        <div className="basis-full rounded-xl border border-base-800 bg-base-950/60 px-3 py-3">
          <ProgressTimeline events={events} />
        </div>
      ) : null}

      <Modal
        open={showFailure}
        onClose={() => setDismissed(true)}
        title="Couldn’t connect the robot"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="inline-flex items-center gap-2 rounded-md border border-base-700 px-3.5 py-1.5 text-[13px] font-medium text-ink-200 transition hover:border-ink-400"
            >
              <X size={14} />
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                onRetry();
              }}
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3.5 py-1.5 text-[13px] font-semibold text-base-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Zap size={14} />
              Try again
            </button>
          </>
        }
      >
        <p className="text-[13px] text-ink-200">{failureMessage}</p>
      </Modal>
    </>
  );
}
