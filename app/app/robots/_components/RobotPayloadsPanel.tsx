'use client';

/** The robot's payloads at a glance: every device it reports, whether it can be used now, and
 *  which ones are new. A payload added to the robot also pops up once as a notice.
 *
 *  Built only from the robot's payload catalogue (`ApiRobotSummary.payloads`), so a new kind of
 *  payload shows here with no SiteScope change. */

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Cpu, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ApiRobotPayload, ApiRobotSummary } from '@/types/api';
import { DEFAULT_SHAPE_REGISTRY } from '@/lib/shapes';
import { getPayloadSetupAccess, listSchedulesWithPayload } from '@/services/apiClient';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { runSetupStep } from '../_lib/payloadSetup';
import { AddPayloadDialog } from './AddPayloadDialog';

const SHAPE_LABELS = new Map(DEFAULT_SHAPE_REGISTRY.shapes.map((s) => [s.key, s.label]));

function statusOf(payload: ApiRobotPayload): { label: string; dot: string } {
  if (payload.status === 'unavailable') return { label: 'Unavailable', dot: 'bg-ink-500' };
  if (payload.status === 'download_only') return { label: 'Some data download only', dot: 'bg-amber-400' };
  return { label: 'Ready', dot: 'bg-emerald-400' };
}

function formatDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const SEEN_KEY = 'sitescope.announcedPayloads';

function readAnnounced(): Record<string, string[]> {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAnnounced(value: Record<string, string[]>): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(value));
  } catch {
    /* private window or blocked storage: the notice may show again, nothing else breaks */
  }
}

/** One notice per new payload per browser; the panel's "New" badge stays for the week anyway. */
function useNewPayloadNotice(robot: ApiRobotSummary | null): void {
  const fresh = useMemo(() => (robot?.payloads ?? []).filter((p) => p.is_new), [robot?.payloads]);
  const robotName = robot?.username ?? '';
  useEffect(() => {
    if (!robotName || !fresh.length) return;
    const announced = readAnnounced();
    const already = new Set(announced[robotName] ?? []);
    const toShow = fresh.filter((p) => !already.has(p.id));
    if (!toShow.length) return;
    for (const payload of toShow) {
      toast.info(`New payload on ${robotName}: ${payload.name}`, {
        description: payload.available
          ? 'It can be ordered from the Route tab, the schedules and the assistant.'
          : `It isn't usable yet: ${payload.reason ?? 'not connected'}`,
        duration: 10000,
      });
    }
    writeAnnounced({ ...announced, [robotName]: [...already, ...toShow.map((p) => p.id)].slice(-64) });
  }, [fresh, robotName]);
}

/** May this person add payloads to this robot? Asked again only when the robot or project changes. */
function useMayAddPayloads(robotId: string | undefined, projectId: string | null): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    setAllowed(false);
    if (!robotId || !projectId) return;
    let stale = false;
    getPayloadSetupAccess(robotId, projectId)
      .then((access) => !stale && setAllowed(access.allowed))
      .catch(() => undefined); // an older SiteScope server: no button
    return () => {
      stale = true;
    };
  }, [projectId, robotId]);
  return allowed;
}

type Removal = { payload: ApiRobotPayload; schedules: string | null };

function scheduleWarning(names: string[], hidden: number): string | null {
  const total = names.length + hidden;
  if (!total) return null;
  const listed = [...names.map((n) => `“${n}”`), ...(hidden ? [`${hidden} in other projects`] : [])].join(', ');
  return `${total === 1 ? 'A schedule orders' : `${total} schedules order`} it and will skip its runs: ${listed}.`;
}

export function RobotPayloadsPanel({
  robot,
  projectId,
  onChanged,
}: {
  robot: ApiRobotSummary | null;
  projectId: string | null;
  /** Payloads were added, changed or removed: read the robot again. */
  onChanged: () => Promise<void>;
}) {
  useNewPayloadNotice(robot);
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ changeId: string | null } | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const mayAdd = useMayAddPayloads(robot?.username, projectId);
  const payloads = robot?.payloads ?? [];
  if (!robot) return null;

  const reported = payloads.some((p) => p.reported);
  const openPayload = payloads.find((p) => p.id === open) ?? null;

  const askToRemove = async (payload: ApiRobotPayload) => {
    const orders = await listSchedulesWithPayload(robot.username, payload.id).catch(() => null);
    setRemoval({
      payload,
      schedules: orders ? scheduleWarning(orders.names, orders.hidden) : "SiteScope couldn't check whether a schedule orders it.",
    });
  };

  const remove = async () => {
    if (!removal || !projectId) return;
    try {
      await runSetupStep(robot.username, projectId, 'remove', { id: removal.payload.id, name: removal.payload.name }, new AbortController().signal);
      toast.success(`${removal.payload.name} was removed from the robot.`);
      setOpen(null);
      await onChanged().catch(() => undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The robot couldn't remove it.");
    }
    setRemoval(null);
  };

  return (
    <section aria-label="Payloads" className="rounded-2xl border border-base-800 bg-base-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-500">
          <Cpu size={12} /> Payloads
        </span>
        {payloads.map((payload) => {
          const status = statusOf(payload);
          const selected = open === payload.id;
          return (
            <button
              key={payload.id}
              type="button"
              onClick={() => setOpen(selected ? null : payload.id)}
              aria-expanded={selected}
              title={status.label}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] transition ${
                selected ? 'border-amber-500/50 bg-amber-500/5 text-white' : 'border-base-700 text-ink-200 hover:border-base-600'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden />
              <span className={payload.available ? '' : 'text-ink-400'}>{payload.name}</span>
              {payload.is_new ? (
                <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                  <Sparkles size={10} /> New
                </span>
              ) : null}
              <ChevronDown size={12} className={`text-ink-500 transition ${selected ? 'rotate-180' : ''}`} />
            </button>
          );
        })}
        {!reported ? (
          <span className="text-[11px] text-ink-500">
            This robot&apos;s agent doesn&apos;t report its payloads, so the 360° camera and LiDAR are assumed.
          </span>
        ) : null}
        {mayAdd ? (
          <button
            type="button"
            onClick={() => setDialog({ changeId: null })}
            className="flex items-center gap-1.5 rounded-full border border-dashed border-base-600 px-3 py-1.5 text-[12px] text-ink-200 transition hover:border-amber-500/60 hover:text-white"
          >
            <Plus size={13} /> Add payload
          </button>
        ) : null}
      </div>

      {openPayload ? (
        <div className="mt-3 grid gap-3 rounded-xl border border-base-800 bg-base-950/60 p-3 text-[12px] sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-white">{openPayload.name}</p>
            <p className="text-ink-400">
              {statusOf(openPayload).label}
              {openPayload.detail && openPayload.available ? ` · ${openPayload.detail}` : ''}
            </p>
            {openPayload.reason ? <p className="text-amber-200/80">{openPayload.reason}</p> : null}
            {openPayload.download_only_note ? <p className="text-ink-400">{openPayload.download_only_note}</p> : null}
            {formatDay(openPayload.first_seen_at) ? (
              <p className="text-ink-500">First seen on this robot {formatDay(openPayload.first_seen_at)}</p>
            ) : null}
            {mayAdd && openPayload.added_from_website ? (
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setDialog({ changeId: openPayload.id })} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-ink-200 hover:border-base-600">
                  <Pencil size={12} /> Change
                </button>
                <button type="button" onClick={() => void askToRemove(openPayload)} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-ink-200 hover:border-red-700/60 hover:text-red-200">
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            ) : null}
          </div>
          <div className="space-y-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-500">Captures</p>
              <ul className="mt-1 space-y-0.5 text-ink-200">
                {openPayload.outputs.map((output) => (
                  <li key={output.id}>
                    {output.label}{' '}
                    <span className="text-ink-500">
                      ({output.has_viewer ? SHAPE_LABELS.get(output.shape) ?? output.shape : 'download only'})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {openPayload.settings.length ? (
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-500">Settings when ordering</p>
                <p className="mt-1 text-ink-300">
                  {openPayload.settings.map((s) => (s.has_default ? s.label : `${s.label} (must be chosen)`)).join(', ')}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {dialog && projectId ? (
        <AddPayloadDialog
          key={`${robot.username}:${projectId}:${dialog.changeId ?? 'new'}`}
          robotId={robot.username}
          projectId={projectId}
          changeId={dialog.changeId}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void onChanged().catch(() => undefined);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={!!removal}
        danger
        title={`Remove ${removal?.payload.name ?? 'this payload'}?`}
        body={`It can no longer be ordered. What it already captured stays in SiteScope.${removal?.schedules ? ` ${removal.schedules}` : ''}`}
        confirmLabel="Remove"
        onConfirm={remove}
        onCancel={() => setRemoval(null)}
      />
    </section>
  );
}
