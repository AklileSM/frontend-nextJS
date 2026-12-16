'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Bot } from 'lucide-react';
import { toast } from 'sonner';
import {
  cancelRobotMission,
  createRobotMission,
  deleteRobotMission,
  forceCloseRobotMission,
  getRobotMap,
  listRobotCapturePoints,
  stopRobotMission,
} from '@/services/apiClient';
import { useAssistantPage, useRobotWorkspace } from '@/components/assistant/AssistantProvider';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Tabs } from '@/components/ui/Tabs';
import type { ApiRobotCapturePoint, ApiRobotMap, ApiRobotMission } from '@/types/api';
import type { RobotAssistantDraft } from '@/services/api/robotAssistant';
import { RobotContextBar } from './_components/RobotContextBar';
import { RobotPayloadsPanel } from './_components/RobotPayloadsPanel';
import { ConnectControl } from './_components/ConnectControl';
import { RouteTab } from './_components/RouteTab';
import { ProgressTab } from './_components/ProgressTab';
import { LiveMapTab } from './_components/LiveMapTab';
import { HistoryTab } from './_components/HistoryTab';
import { SchedulesTab } from './_components/SchedulesTab';
import { useRobotTelemetry } from './_hooks/useRobotTelemetry';
import { isActiveMissionStatus, routeSummary, unavailableCaptures } from './_lib/missions';
import type { CaptureOutput } from './_lib/missions';
import { captureModeFor, captureRobotMeta, type PayloadSelection } from './_lib/payloadOrder';
import { formatQuietFor } from './_lib/presence';

export const dynamic = 'force-dynamic';

type TabId = 'route' | 'schedules' | 'progress' | 'live' | 'history';

const TABS = [
  { id: 'route', label: 'Route' },
  { id: 'schedules', label: 'Schedules' },
  { id: 'progress', label: 'Progress' },
  { id: 'live', label: 'Live map' },
  { id: 'history', label: 'History' },
] as const satisfies readonly { id: TabId; label: string }[];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function RobotPage() {
  /* The project, robot, missions, connection and assistant are the app's (AssistantProvider), so
   * the chat carries on across pages and the robot is polled once. */
  const workspace = useRobotWorkspace();
  const {
    projects, projectSlug, setProjectSlug, robotId, setRobotId, robots, missions, activeMission, loading,
    refresh, connection, connectionState, isConnected, selectedRobot, presence,
  } = workspace;
  /* A tab the chat asked for from another page; a draft it's building then doesn't move off it. */
  const [initialTab] = useState(() => workspace.takePendingTab());
  const [tab, setTab] = useState<TabId>(initialTab ?? 'route');
  const [capturePoints, setCapturePoints] = useState<ApiRobotCapturePoint[]>([]);
  /* Points placed on an older robot map: shown apart on the Route tab, never used. */
  const [retiredPoints, setRetiredPoints] = useState<ApiRobotCapturePoint[]>([]);
  const [robotMap, setRobotMap] = useState<ApiRobotMap | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /* The assistant's live drafts: a schedule fills in the form on the Schedules tab, a route
   * selects its stops on the Route tab, so people see what the chat is building. */
  const [scheduleDraft, setScheduleDraft] = useState<Extract<RobotAssistantDraft, { kind: 'schedule' }> | null>(null);
  const [scheduleDraftHidden, setScheduleDraftHidden] = useState(false);
  const [schedulesRefreshKey, setSchedulesRefreshKey] = useState(0);
  const [highlightScheduleId, setHighlightScheduleId] = useState<string | null>(null);
  const draftKind = useRef<RobotAssistantDraft['kind'] | null>(initialTab ? workspace.draft?.kind ?? null : null);
  const [captureOutputs, setCaptureOutputs] = useState<CaptureOutput[]>([]);
  const [extraPayloads, setExtraPayloads] = useState<PayloadSelection[]>([]);
  const [continueOnFailure, setContinueOnFailure] = useState(true);
  const [safetyCheck, setSafetyCheck] = useState(false);
  const [starting, startCapture] = useTransition();
  const [pending, setPending] = useState<{ type: 'cancel' | 'stop' | 'force-close' | 'delete'; mission: ApiRobotMission } | null>(null);

  // Live position only connects while its tab is on screen, most sessions never open it.
  const telemetry = useRobotTelemetry(robotId, tab === 'live');

  const selectedProject = useMemo(
    () => projects.find((project) => project.slug === projectSlug) ?? null,
    [projectSlug, projects],
  );
  const projectId = selectedProject?.id ?? null;

  const loadCapturePoints = useCallback(() => {
    if (!projectId) return;
    listRobotCapturePoints(projectId)
      .then((points) => {
        const usable = points.filter((point) => !point.retired);
        setCapturePoints(usable);
        setRetiredPoints(points.filter((point) => point.retired));
        setSelectedIds((current) => current.filter((id) => usable.some((point) => point.id === id)));
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Could not load capture points'));
  }, [projectId]);

  useEffect(() => {
    if (!projectId) {
      setCapturePoints([]);
      setRetiredPoints([]);
      setSelectedIds([]);
      setRobotMap(null);
      return;
    }
    loadCapturePoints();
    getRobotMap(projectId)
      .then(setRobotMap)
      .catch(() => setRobotMap(null));
  }, [loadCapturePoints, projectId]);

  /* A capture that belongs to another robot or project should not drive this view. */
  const currentMission = useMemo(() => {
    if (!activeMission) return null;
    if (robotId && activeMission.robot_id !== robotId) return null;
    if (projectSlug && activeMission.project_slug !== projectSlug) return null;
    return activeMission;
  }, [activeMission, projectSlug, robotId]);

  const unavailable = useMemo(() => unavailableCaptures(selectedRobot), [selectedRobot]);

  /* The route starts with nothing to capture, so the robot only captures what was picked. A type
   * that stops working (an unplugged LiDAR) is dropped, never swapped for another one. */
  useEffect(() => {
    setCaptureOutputs((current) => {
      const usable = current.filter((output) => !unavailable[output]);
      return usable.length === current.length ? current : usable;
    });
  }, [unavailable]);

  // The next route starts empty again: no stops and nothing to capture.
  const clearRoute = useCallback(() => {
    setSelectedIds([]);
    setCaptureOutputs([]);
    setExtraPayloads([]);
  }, []);

  // While this page is open, the assistant's tab changes and drafts show here.
  useAssistantPage({
    onAction: (action) => {
      if (action.type === 'open_tab' && action.tab) setTab(action.tab);
      else if (action.type === 'robot_connecting' || action.type === 'robot_disconnecting') void connection.refresh();
      else if (action.type.startsWith('mission_')) {
        setTab('progress');
        void refresh();
      } else if (action.type.startsWith('schedule_')) {
        setTab('schedules');
        setSchedulesRefreshKey((key) => key + 1);
        setHighlightScheduleId(action.type === 'schedule_deleted' ? null : action.schedule_id ?? null);
      }
    },
    onDraft: (draft) => {
      const previousKind = draftKind.current;
      draftKind.current = draft?.kind ?? null;
      if (!draft) {
        setScheduleDraft(null);
        setScheduleDraftHidden(false);
        // A route the chat selected goes away with the conversation; a started capture moves to Progress.
        if (previousKind === 'route') clearRoute();
        return;
      }
      // Jump to the right tab once per conversation, so switching tabs by hand isn't undone each reply.
      if (draft.kind !== previousKind) setTab(draft.kind === 'schedule' ? 'schedules' : 'route');
      if (draft.kind === 'schedule') {
        setScheduleDraft(draft);
        return;
      }
      setSelectedIds(draft.point_ids);
      // "A thermal image" alone is not also a photo: the payloads count as a choice too.
      if (draft.capture.length || draft.payloads?.length) setCaptureOutputs(draft.capture);
      if (draft.payloads) setExtraPayloads(draft.payloads);
    },
  });

  // A schedule the chat just created glows briefly in the list.
  useEffect(() => {
    if (!highlightScheduleId) return;
    const timer = setTimeout(() => setHighlightScheduleId(null), 6000);
    return () => clearTimeout(timer);
  }, [highlightScheduleId]);

  const visibleMissions = useMemo(
    () => missions.filter((mission) => (
      (!projectSlug || mission.project_slug === projectSlug)
      && (!robotId || mission.robot_id === robotId)
    )),
    [missions, projectSlug, robotId],
  );

  const toggleStop = useCallback((pointId: string) => {
    setSelectedIds((current) => (
      current.includes(pointId) ? current.filter((id) => id !== pointId) : [...current, pointId]
    ));
  }, []);

  const handleStart = useCallback(() => {
    if (!robotId || !projectSlug) {
      toast.error('Pick a project and a robot first');
      return;
    }
    if (selectedIds.length === 0) {
      toast.error('Add at least one stop to the route');
      return;
    }
    if (!isConnected) {
      toast.error('Connect the robot before starting a capture');
      return;
    }
    startCapture(() => {
      createRobotMission({
        robot_id: robotId,
        project_slug: projectSlug,
        capture_point_ids: selectedIds,
        capture_mode: captureModeFor(captureOutputs),
        capture_date: todayIso(),
        retry_policy: { continue_on_failure: continueOnFailure },
        robot_meta: {
          ...captureRobotMeta(captureOutputs, extraPayloads),
          // The check runs on the 360 image, so it is off when none is taken.
          safety_check: safetyCheck && captureOutputs.includes('image'),
        },
      })
        .then((mission) => {
          toast.success(`Capture started, ${routeSummary(mission)}`);
          clearRoute();
          setTab('progress');
          return refresh();
        })
        .catch((err) => toast.error(err instanceof Error ? err.message : 'Could not start the capture'));
    });
  }, [captureOutputs, clearRoute, continueOnFailure, extraPayloads, isConnected, projectSlug, refresh, robotId, safetyCheck, selectedIds]);

  // Follow the robot into Progress when a capture starts, since that is the view that works.
  useEffect(() => {
    if (currentMission && tab === 'route' && selectedIds.length === 0) setTab('progress');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMission?.id]);

  const runPending = useCallback(async () => {
    if (!pending) return;
    try {
      if (pending.type === 'cancel') {
        const mission = await cancelRobotMission(pending.mission.id);
        toast.success(
          mission.status === 'cancelled'
            ? 'Queued task cancelled'
            : 'Cancellation requested — the robot will return to start',
        );
      } else if (pending.type === 'stop') {
        await stopRobotMission(pending.mission.id);
        toast.success('Stop requested — the robot will remain at its current position');
      } else if (pending.type === 'force-close') {
        await forceCloseRobotMission(pending.mission.id);
        toast.success('Stuck task closed');
      } else {
        await deleteRobotMission(pending.mission.id);
        toast.success('Capture deleted');
      }
      setPending(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'That did not work');
    }
  }, [pending, refresh]);

  return (
    <div className="px-6 py-10 sm:px-10 lg:px-12 xl:px-16">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"
      >
        <div>
          <p className="font-mono text-[12px] uppercase tracking-[0.22em] text-amber-500">Operations</p>
          <h1 className="mt-3 font-display text-[36px] font-semibold tracking-tight text-white">Robot</h1>
          <p className="mt-2 max-w-2xl text-[14px] text-ink-300">
            Send the robot to capture points around the site and watch its progress.
          </p>
        </div>
        <Link
          href="/app/robots/pairing"
          className="inline-flex shrink-0 items-center gap-2 rounded border border-base-700 px-3 py-2 text-[12px] text-white transition hover:border-ink-400"
        >
          <Bot size={14} />
          Pair robot
        </Link>
      </motion.section>

      <div className="mt-6 rounded-2xl border border-base-800 bg-base-900/60 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <RobotContextBar
            projects={projects}
            projectSlug={projectSlug}
            onProjectChange={setProjectSlug}
            robots={robots}
            robotId={robotId}
            onRobotChange={setRobotId}
          />
          {robotId ? (
            <ConnectControl
              robotId={robotId}
              command={connection.command}
              robotOnline={presence.online}
              connectionState={connectionState}
              submitting={connection.submitting}
              error={connection.error}
              timedOut={connection.timedOut}
              onConnect={connection.connect}
              onDisconnect={connection.disconnect}
              onCancel={connection.cancel}
              onRetry={connection.retry}
            />
          ) : null}
        </div>
        {robotId && selectedRobot ? (
          <div className="mt-3 border-t border-base-800 pt-3">
            <RobotPayloadsPanel robot={selectedRobot} projectId={projectId} onChanged={refresh} />
          </div>
        ) : null}
      </div>

      <div className="mt-6 overflow-x-auto pb-px [&>div]:min-w-max">
        <Tabs tabs={TABS} active={tab} onChange={setTab} railId="robot-tabs" />
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-base-800 bg-base-900/50" />
        ) : tab === 'route' ? (
          <RouteTab
            projectId={projectId}
            projectSlug={projectSlug}
            robotMap={robotMap}
            capturePoints={capturePoints}
            retiredPoints={retiredPoints}
            selectedIds={selectedIds}
            onToggle={toggleStop}
            robot={selectedRobot}
            captureOutputs={captureOutputs}
            extraPayloads={extraPayloads}
            onCaptureChange={(outputs, payloads) => {
              setCaptureOutputs(outputs);
              setExtraPayloads(payloads);
            }}
            continueOnFailure={continueOnFailure}
            onContinueOnFailureChange={setContinueOnFailure}
            safetyCheck={safetyCheck}
            onSafetyCheckChange={setSafetyCheck}
            onStart={handleStart}
            starting={starting}
            connected={isConnected}
            onCapturePointsChanged={loadCapturePoints}
          />
        ) : tab === 'schedules' ? (
          <SchedulesTab
            assistantDraft={scheduleDraftHidden ? null : scheduleDraft}
            onAssistantDraftClose={() => setScheduleDraftHidden(true)}
            refreshKey={schedulesRefreshKey}
            highlightId={highlightScheduleId}
            projectSlug={projectSlug}
            robotId={robotId}
            capturePoints={capturePoints}
            robot={selectedRobot}
            onMissionQueued={() => {
              void refresh();
              setTab('progress');
            }}
          />
        ) : tab === 'progress' ? (
          <ProgressTab
            mission={currentMission ?? visibleMissions[0] ?? null}
            onCancel={(mission) => setPending({ type: 'cancel', mission })}
            onStop={(mission) => setPending({ type: 'stop', mission })}
            onForceClose={(mission) => setPending({ type: 'force-close', mission })}
          />
        ) : tab === 'live' ? (
          <LiveMapTab
            robotMap={robotMap}
            capturePoints={capturePoints}
            telemetry={telemetry}
            captureRunning={Boolean(currentMission && isActiveMissionStatus(currentMission.status))}
            robotOnline={presence.online}
            robotQuietFor={formatQuietFor(presence.ageSeconds)}
            connected={isConnected}
          />
        ) : (
          <HistoryTab
            missions={visibleMissions}
            onDelete={(mission) => setPending({ type: 'delete', mission })}
          />
        )}
      </div>

      <ConfirmDialog
        open={!!pending}
        title={
          pending?.type === 'delete'
            ? 'Delete this capture?'
            : pending?.type === 'stop'
              ? 'Stop the robot now?'
              : pending?.type === 'force-close'
                ? 'Close task without robot confirmation?'
              : 'Cancel and return?'
        }
        body={
          pending?.type === 'delete'
            ? <>The record for <strong>{pending ? routeSummary(pending.mission) : ''}</strong> will be removed. Any files it already uploaded are kept.</>
            : pending?.type === 'stop'
              ? <>The return-to-start navigation will be cancelled. The robot will remain at its current position, so make sure it is safe to leave it there.</>
              : pending?.type === 'force-close'
                ? <>This only clears the stuck SiteScope task. It does not command or verify the robot. Continue only if the robot is already stopped or powered off.</>
              : <>The robot will stop its current navigation, skip the remaining stops, and return to its starting position. Captures already uploaded are kept.</>
        }
        confirmLabel={
          pending?.type === 'delete'
            ? 'Delete'
            : pending?.type === 'stop'
              ? 'Stop now'
              : pending?.type === 'force-close'
                ? 'Close stuck task'
              : 'Cancel and return'
        }
        danger={pending?.type === 'delete' || pending?.type === 'stop' || pending?.type === 'force-close'}
        onConfirm={runPending}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}
