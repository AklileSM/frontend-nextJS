'use client';

/** The robot's payloads: one line with how many are ready, which opens into a list of every device
 *  it reports. It stays one line however many there are. A payload added to the robot also pops up once as a notice.
 *
 *  Built only from the robot's payload catalogue (`ApiRobotSummary.payloads`), so a new kind of
 *  payload shows here with no SiteScope change. */

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Cpu, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ApiRobotPayload, ApiRobotSummary } from '@/types/api';
import { DEFAULT_SHAPE_REGISTRY } from '@/lib/shapes';
import { getPayloadSetupAccess, listSchedulesWithPayload } from '@/services/apiClient';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { captureChoices } from '../_lib/payloadOrder';
import { runSetupStep } from '../_lib/payloadSetup';
import { AddPayloadDialog } from './AddPayloadDialog';

const SHAPE_LABELS = new Map(DEFAULT_SHAPE_REGISTRY.shapes.map((s) => [s.key, s.label]));

function statusOf(payload: ApiRobotPayload): string {
  if (payload.status === 'unavailable') return 'Unavailable';
  if (payload.status === 'download_only') return 'Some download only';
  return 'Ready';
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

function NewBadge({ label }: { label: string }) {
  return (
    <span className="shrink-0 text-[11px] text-amber-300">
      {label}
    </span>
  );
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
  const [listOpen, setListOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ changeId: string | null } | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const mayAdd = useMayAddPayloads(robot?.username, projectId);
  const payloads = robot?.payloads ?? [];
  if (!robot) return null;

  const reported = payloads.some((p) => p.reported);
  const choices = captureChoices(robot);
  const readyCount = payloads.filter((p) => p.available).length;
  const newCount = payloads.filter((p) => p.is_new).length;
  const summary = [
    ...(readyCount ? [`${readyCount} ready`] : []),
    ...(readyCount < payloads.length ? [`${payloads.length - readyCount} unavailable`] : []),
  ].join(' · ');
  // What can be used comes first.
  const sorted = [...payloads.filter((p) => p.available), ...payloads.filter((p) => !p.available)];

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
    <section aria-label="Payloads">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          onClick={() => setListOpen((current) => !current)}
          aria-expanded={listOpen}
          className="flex min-w-0 flex-1 basis-full items-center gap-2 rounded-lg sm:basis-0 px-1 py-1 text-left text-[13px] text-ink-200 transition hover:text-white"
        >
          <Cpu size={14} className="shrink-0 text-ink-400" />
          <span className="shrink-0 font-medium">{payloads.length === 1 ? '1 payload' : `${payloads.length} payloads`}</span>
          <span className="truncate text-ink-400">{summary}</span>
          {newCount ? <NewBadge label={newCount === 1 ? '1 new' : `${newCount} new`} /> : null}
          <ChevronDown size={14} className={`shrink-0 text-ink-400 transition-transform ${listOpen ? 'rotate-180' : ''}`} />
        </button>
        {mayAdd ? (
          <button
            type="button"
            onClick={() => setDialog({ changeId: null })}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-base-700 px-3 py-2 text-[12px] text-ink-100 transition hover:border-ink-400"
          >
            <Plus size={13} /> Add payload
          </button>
        ) : null}
      </div>

      {listOpen ? (
        <div className="mt-2 max-h-[340px] divide-y divide-base-800 overflow-y-auto rounded-xl border border-base-800 bg-base-950/60">
          {!reported ? (
            <p className="px-3 py-2.5 text-[12px] text-ink-400">
              This robot&apos;s agent doesn&apos;t report its payloads, so the 360 camera and LiDAR are assumed.
            </p>
          ) : null}
          {sorted.map((payload) => {
            const status = statusOf(payload);
            const selected = open === payload.id;
            return (
              <div key={payload.id}>
                <button
                  type="button"
                  onClick={() => setOpen(selected ? null : payload.id)}
                  aria-expanded={selected}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] transition hover:bg-base-800/50"
                >
                  <span className={`min-w-0 truncate sm:w-52 sm:shrink-0 ${payload.available ? 'text-white' : 'text-ink-400'}`} title={payload.name}>
                    {payload.name}
                  </span>
                  {payload.is_new ? <NewBadge label="New" /> : null}
                  <span className="hidden min-w-0 flex-1 truncate text-[12px] text-ink-400 sm:block">
                    {choices.filter((choice) => choice.payloadId === payload.id).map((choice) => choice.label).join(', ')}
                  </span>
                  <span className={`ml-auto shrink-0 text-[12px] ${payload.available ? 'text-ink-200' : 'text-ink-400'}`}>{status}</span>
                  <ChevronDown size={13} className={`shrink-0 text-ink-400 transition-transform ${selected ? 'rotate-180' : ''}`} />
                </button>
                {selected ? (
                  <div className="space-y-1.5 px-3 pb-3 text-[12px]">
                    {payload.reason ? <p className="text-amber-200/80">{payload.reason}</p> : null}
                    {payload.detail && payload.available ? <p className="text-ink-300">{payload.detail}</p> : null}
                    <p className="text-ink-400">
                      Captures:{' '}
                      {payload.outputs.map((output) => (
                        `${output.label} (${output.has_viewer ? SHAPE_LABELS.get(output.shape) ?? output.shape : 'download only'})`
                      )).join(', ')}
                    </p>
                    {payload.settings.length ? (
                      <p className="text-ink-400">
                        Settings when ordering: {payload.settings.map((s) => (s.has_default ? s.label : `${s.label} (must be chosen)`)).join(', ')}
                      </p>
                    ) : null}
                    {payload.download_only_note ? <p className="text-ink-400">{payload.download_only_note}</p> : null}
                    {formatDay(payload.first_seen_at) ? (
                      <p className="text-ink-400">First seen on this robot {formatDay(payload.first_seen_at)}</p>
                    ) : null}
                    {mayAdd && payload.added_from_website ? (
                      <div className="flex gap-2 pt-1">
                        <button type="button" onClick={() => setDialog({ changeId: payload.id })} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-ink-200 hover:border-base-600">
                          <Pencil size={12} /> Change
                        </button>
                        <button type="button" onClick={() => void askToRemove(payload)} className="inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-ink-200 hover:border-red-700/60 hover:text-red-200">
                          <Trash2 size={12} /> Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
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
