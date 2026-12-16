import type { ApiRobotMission, ApiRobotMissionStep, ApiRobotSummary } from '@/types/api';
import { deviceName } from '@/lib/deviceName';
import { parseUtcTimestamp } from './robotMap';
import { deviceProblem, stepNote, stepWords } from './robotWords';

export const ACTIVE_MISSION_STATUSES = [
  'queued',
  'dispatched',
  'running',
  'cancel_requested',
  'cancelling',
  'returning_to_start',
  'stop_requested',
];
export const MISSION_LIST_LIMIT = 25;
/* A running capture polls fast, so it fetches only the newest few missions and splices them over
 * the cached list. The full list is worth re-pulling on the slow idle poll, not every 2 seconds. */
export const ACTIVE_MISSION_POLL_LIMIT = 5;
export const ACTIVE_POLL_MS = 2000;
export const IDLE_POLL_MS = 30000;

export type CaptureOutput = 'image' | 'pointcloud';
export type MissionProgressStatus = 'pending' | 'running' | 'succeeded' | 'warning' | 'failed' | 'skipped' | 'cancelled';

export type MissionProgressEvent = {
  id: string;
  label: string;
  status: MissionProgressStatus;
  detail?: string | null;
  at?: string;
  /** The stop it belongs to, counted from 1. */
  stop?: number;
};

export function isActiveMissionStatus(status: string): boolean {
  return ACTIVE_MISSION_STATUSES.includes(status);
}

export function canCancelMission(status: string): boolean {
  return ['queued', 'dispatched', 'running'].includes(status);
}

export function canStopMission(status: string): boolean {
  return status === 'returning_to_start';
}

export function canForceCloseMission(status: string): boolean {
  return ['cancel_requested', 'cancelling', 'stop_requested'].includes(status);
}

export function canDeleteMission(status: string): boolean {
  return [
    'queued',
    'dispatched',
    'running',
    'cancelled',
    'cancel_failed',
    'failed',
    'succeeded',
  ].includes(status);
}

/* Splice the newest missions from a fast poll over the cached list so the longer history
 * survives between full refreshes. Relies on the API's created_at DESC ordering, and trims to
 * the same limit a full fetch would return so the two cannot drift apart. */
export function mergeMissions(current: ApiRobotMission[], fresh: ApiRobotMission[]): ApiRobotMission[] {
  const freshById = new Map(fresh.map((mission) => [mission.id, mission]));
  const known = new Set(current.map((mission) => mission.id));
  return [
    ...fresh.filter((mission) => !known.has(mission.id)),
    ...current.map((mission) => freshById.get(mission.id) ?? mission),
  ].slice(0, MISSION_LIST_LIMIT);
}

export function orderedSteps(mission: ApiRobotMission): ApiRobotMissionStep[] {
  return [...mission.steps].sort((a, b) => a.sequence_index - b.sequence_index);
}

/** The stops a capture visits, by name, what "3 waypoints" should have said all along. */
export function routeStopNames(mission: ApiRobotMission): string[] {
  return orderedSteps(mission).map((step) => step.waypoint_name);
}

export function routeSummary(mission: ApiRobotMission, max = 2): string {
  const names = routeStopNames(mission);
  if (names.length === 0) return 'No stops';
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} +${names.length - max} more`;
}

/** What the robot is doing now, and at which stop. Null when the capture is not running. Read from
 *  the robot's live progress: the mission's own steps are only updated when it ends. */
export function missionHeadline(mission: ApiRobotMission): { text: string; stop: string | null } | null {
  if (!isActiveMissionStatus(mission.status)) return null;
  if (mission.status === 'cancel_requested') return { text: 'Cancellation requested…', stop: null };
  if (mission.status === 'cancelling') return { text: 'Stopping current navigation…', stop: null };
  if (mission.status === 'returning_to_start') return { text: 'Returning to start position…', stop: null };
  if (mission.status === 'stop_requested') return { text: 'Stopping at the current position…', stop: null };
  if (mission.status !== 'running') return { text: 'Waiting for the robot to start', stop: null };
  const events = missionProgressEvents(mission).reverse();
  const now = events.find((event) => event.status === 'running');
  const stop = (now ?? events.find((event) => event.stop))?.stop;
  return {
    text: now?.label ?? (stop ? 'Getting ready for the next step' : 'Getting ready to drive'),
    stop: stop ? `Stop ${stop} of ${Math.max(stop, mission.steps.length)}` : null,
  };
}

/* Mission timestamps are naive UTC (the API strips tzinfo), so they must be parsed as UTC
 * rather than handed to `new Date`, which would read them as local time. */
export function formatMissionTime(value: string | null | undefined): string {
  const timestamp = parseUtcTimestamp(value);
  if (timestamp === null) return '—';
  const at = new Date(timestamp);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const isToday = at.toDateString() === new Date().toDateString();
  if (isToday) return `Today ${time}`;
  return `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

/** A capture's human identity, replacing the raw mission UUID. */
export function missionLabel(mission: ApiRobotMission): string {
  return `${formatMissionTime(mission.created_at)} · ${routeSummary(mission)}`;
}

export function scheduleNameOf(mission: ApiRobotMission): string | null {
  if (!mission.schedule_id) return null;
  const name = mission.robot_meta?.['schedule_name'];
  return typeof name === 'string' && name.trim() ? name : 'Recurring schedule';
}

export function missionFailureMessage(mission: ApiRobotMission): string | null {
  const stepError = orderedSteps(mission).find((step) => step.error_message)?.error_message;
  if (stepError) return stepError;
  const resultError = mission.result?.['error'];
  return typeof resultError === 'string' && resultError.trim() ? resultError : null;
}

/** Why each capture type can't be done right now. A type that isn't listed is available. */
export type UnavailableCaptures = Partial<Record<CaptureOutput, string>>;

export function unavailableCaptures(robot: ApiRobotSummary | null | undefined): UnavailableCaptures {
  const result: UnavailableCaptures = {};
  for (const item of robot?.capture_capabilities ?? []) {
    if (!item.available && (item.output === 'image' || item.output === 'pointcloud')) {
      result[item.output] = deviceProblem(item.reason, 'Not available on the robot right now.');
    }
  }
  return result;
}

export function captureOutputsOf(mission: ApiRobotMission): CaptureOutput[] {
  const raw = mission.robot_meta?.['capture_outputs'];
  const outputs = Array.isArray(raw)
    ? raw.filter((value): value is CaptureOutput => value === 'image' || value === 'pointcloud')
    : [];
  if (outputs.length > 0) return outputs;
  // An order for other payloads only (robot_meta.payloads, no photo or 3D scan).
  if (Array.isArray(mission.robot_meta?.['payloads']) && !Array.isArray(raw)) return [];
  return mission.capture_mode === 'pointcloud' ? ['pointcloud'] : ['image'];
}

/** What a payload was ordered to make, by payload id: "realsense" -> "image and video". Output
 *  names start with the device's id ("realsense_image"), which is dropped here. */
function payloadDataOf(mission: ApiRobotMission): Map<string, string> {
  const raw = mission.robot_meta?.['payloads'];
  const result = new Map<string, string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!isRecord(item) || typeof item.id !== 'string' || !Array.isArray(item.outputs)) continue;
    const prefix = `${item.id}_`;
    const kinds = item.outputs.map(String).map((output) => {
      const kind = output.startsWith(prefix) ? output.slice(prefix.length) : output;
      return kind.replace(/_/g, ' ');
    });
    if (kinds.length) result.set(item.id, joinWords(kinds));
  }
  return result;
}

export function joinWords(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** What the other payloads of a mission were ordered to make ("image and video from realsense"). */
export function extraPayloadNamesOf(mission: ApiRobotMission): string[] {
  const raw = mission.robot_meta?.['payloads'];
  if (!Array.isArray(raw)) return [];
  const dataOf = payloadDataOf(mission);
  return raw
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const record = item as Record<string, unknown>;
      const id = String(record.id ?? '');
      const outputs = Array.isArray(record.outputs) ? record.outputs.map(String) : [];
      // The camera's photo and the LiDAR's scan are named by formatCaptureOutputs already.
      if (id === 'camera' || id === 'lidar') {
        const covered = id === 'camera' ? 'image' : 'pointcloud';
        return outputs.filter((o) => o !== covered).map((o) => o.replace(/_/g, ' '));
      }
      return id ? [[dataOf.get(id), id.replace(/_/g, ' ')].filter(Boolean).join(' from ')] : [];
    });
}

/** "PCD" is as much jargon as Swagger is; users get 360 image and 3D scan. */
export function formatCaptureOutputs(outputs: CaptureOutput[]): string {
  const photo = outputs.includes('image');
  const scan = outputs.includes('pointcloud');
  if (photo && scan) return '360 image + 3D scan';
  if (scan) return '3D scan';
  return '360 image';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeProgressStatus(value: unknown): MissionProgressStatus {
  const status = typeof value === 'string' ? value.toLowerCase() : '';
  if (status === 'running') return 'running';
  if (status === 'succeeded' || status === 'success' || status === 'done') return 'succeeded';
  if (status === 'warning' || status === 'flagged') return 'warning';
  if (status === 'failed' || status === 'error' || status === 'cancel_failed') return 'failed';
  if (status === 'skipped') return 'skipped';
  if (status === 'cancelled' || status === 'canceled') return 'cancelled';
  return 'pending';
}

const STAGE_VERB: Record<string, string> = { capturing: 'Capturing', uploading: 'Uploading' };

/** The robot writes "Capturing room2", or only the device ("Capturing Realsense at room2"). Say
 *  which data is captured: "Capturing 3D scan at room2", "Capturing image from Realsense at room2".
 *  For another payload `media_type` is its id, and `payloadData` says what was ordered from it. */
function stageLabel(event: Record<string, unknown>, label: string, payloadData: Map<string, string>): string | null {
  const verb = STAGE_VERB[String(event.phase)];
  const place = typeof event.waypoint_name === 'string' ? event.waypoint_name.trim() : '';
  const media = event.media_type;
  if (!verb || !place) return null;
  if (media === 'image' || media === 'pointcloud') return `${verb} ${formatCaptureOutputs([media])} at ${place}`;
  const data = payloadData.get(String(media));
  const start = `${verb} `;
  const end = ` at ${place}`;
  if (!data || !label.startsWith(start) || !label.endsWith(end)) return null;
  const device = deviceName(label.slice(start.length, -end.length).trim());
  return device ? `${verb} ${data} from ${device} at ${place}` : null;
}

const NO_PAYLOADS: Map<string, string> = new Map();

function normalizeProgressEvent(value: unknown, index: number, payloadData = NO_PAYLOADS): MissionProgressEvent | null {
  if (!isRecord(value)) return null;
  const label = typeof value.label === 'string' && value.label.trim() ? value.label : null;
  if (!label) return null;
  const clearLabel = stageLabel(value, label, payloadData);
  const status = normalizeProgressStatus(value.status);
  const raw = typeof value.detail === 'string' && value.detail.trim() ? value.detail : null;
  const detail = status === 'failed' ? raw : stepNote(raw);
  const at = [value.completed_at_utc, value.updated_at_utc, value.started_at_utc]
    .find((candidate): candidate is string => typeof candidate === 'string');
  return {
    id: typeof value.id === 'string' && value.id.trim() ? value.id : `progress-${index}`,
    label: clearLabel ?? stepWords(label),
    status,
    detail,
    at,
    stop: typeof value.waypoint_index === 'number' ? value.waypoint_index : undefined,
  };
}

/**
 * What each status reads as after the waypoint name. Every status needs an entry:
 * cancelling a mission marks its remaining steps `cancelled`, and continue-on-failure
 * can leave a step `skipped` — both of which used to fall through to "waiting".
 */
const STEP_STATUS_LABEL: Record<MissionProgressStatus, string> = {
  pending: 'waiting',
  running: 'capturing now',
  succeeded: 'captured',
  warning: 'captured with a quality warning',
  failed: 'could not capture',
  skipped: 'skipped',
  cancelled: 'cancelled',
};

function stepsAsProgressEvents(mission: ApiRobotMission): MissionProgressEvent[] {
  return orderedSteps(mission).map((step, index) => {
    const status = normalizeProgressStatus(step.status);
    return {
      id: `step:${step.id}`,
      label: `${step.waypoint_name}, ${STEP_STATUS_LABEL[status]}`,
      status,
      /* navigation_result is robot-internal; only a real error is worth showing. */
      detail: step.error_message,
      at: step.completed_at ?? step.started_at ?? undefined,
      stop: index + 1,
    };
  });
}

/** Normalize a raw progress_events array (e.g. from a connect command) into render-ready events. */
export function normalizeProgressEvents(raw: unknown): MissionProgressEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((event, index) => normalizeProgressEvent(event, index))
    .filter((event): event is MissionProgressEvent => Boolean(event));
}

export function missionProgressEvents(mission: ApiRobotMission): MissionProgressEvent[] {
  const queued: MissionProgressEvent = {
    id: 'task:queued',
    label: mission.schedule_id ? 'Scheduled capture queued' : 'Capture requested',
    status: mission.status === 'queued' || mission.status === 'dispatched'
      ? 'running'
      : mission.status === 'cancelled'
        ? 'cancelled'
        : 'succeeded',
    at: mission.created_at,
  };

  const raw = mission.result?.['progress_events'];
  const payloadData = payloadDataOf(mission);
  const fromResult = Array.isArray(raw)
    ? raw
      .map((event, index) => normalizeProgressEvent(event, index, payloadData))
      .filter((event): event is MissionProgressEvent => Boolean(event))
    : [];

  const usingSteps = fromResult.length === 0;
  const body = usingSteps ? stepsAsProgressEvents(mission) : fromResult;

  // The robot's own progress events already end with a terminal "Task completed/failed", so a
  // synthesized closing would just duplicate it. Only add one when we fell back to raw steps,
  // which carry no terminal of their own.
  const closing: MissionProgressEvent[] = usingSteps && mission.completed_at
    ? [{
      id: mission.status === 'failed' ? 'task:failed' : 'task:completed',
      label: mission.status === 'failed' ? 'Capture failed' : 'Capture complete',
      status: normalizeProgressStatus(mission.status),
      detail: missionFailureMessage(mission),
      at: mission.completed_at,
    }]
    : [];

  return [queued, ...body, ...closing];
}
