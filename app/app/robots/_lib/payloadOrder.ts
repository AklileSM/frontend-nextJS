/** Orders for payloads beyond the built-in camera and LiDAR (flexible payload data, Phase 2).
 *
 *  The robot's drivers describe themselves (manifests); the backend turns them into a payload
 *  catalogue (`ApiRobotSummary.payloads`). The 360 image / 3D scan choice stays as it was
 *  (`capture_outputs`); any other payload is ordered with `robot_meta.payloads`, each with the
 *  settings its manifest declares. With no extra payload chosen the order is exactly the old
 *  one, so robots without drivers see no change. */

import type { ApiRobotPayload, ApiRobotPayloadSetting, ApiRobotSummary } from '@/types/api';
import { formatCaptureOutputs, unavailableCaptures, type CaptureOutput } from './missions';
import { deviceProblem } from './robotWords';

export type SettingValue = string | number | boolean;

export type PayloadSelection = {
  id: string;
  outputs: string[];
  settings: Record<string, SettingValue>;
};

/** The outputs the 360 image / 3D scan choice already covers. Anything else a payload makes (a
 *  camera's video, say) is ordered through the payload rows, with its settings. */
const BUILT_IN_OUTPUTS: Record<string, string> = { camera: 'image', lidar: 'pointcloud' };

/** Payload rows for the order form: every payload except what 360 image / 3D scan covers. A camera
 *  that also records video shows as a row with just its video output and video settings. */
export function extraPayloadsOf(robot: ApiRobotSummary | null | undefined): ApiRobotPayload[] {
  const rows: ApiRobotPayload[] = [];
  for (const payload of robot?.payloads ?? []) {
    const covered = BUILT_IN_OUTPUTS[payload.id];
    if (!covered) {
      rows.push(payload);
      continue;
    }
    const outputs = payload.outputs.filter((o) => o.id !== covered);
    if (!outputs.length) continue;
    const ids = outputs.map((o) => o.id);
    rows.push({
      ...payload,
      name: `${payload.name}: ${outputs.map((o) => o.label).join(', ')}`,
      outputs,
      settings: payload.settings.filter((s) => !s.outputs.length || s.outputs.some((o) => ids.includes(o))),
    });
  }
  return rows;
}

export function defaultSelection(payload: ApiRobotPayload): PayloadSelection {
  const settings: Record<string, SettingValue> = {};
  for (const setting of payload.settings) {
    if (setting.has_default && setting.default !== null && setting.default !== undefined) {
      settings[setting.key] = setting.default as SettingValue;
    }
  }
  return { id: payload.id, outputs: payload.outputs.map((o) => o.id), settings };
}

/** One thing the robot can capture: a kind of data and the device it comes from. */
export type CaptureChoice = {
  key: string;
  /** "360 image", "3D scan", "Image", "Video", "CO2 readings" */
  label: string;
  device: string;
  payloadId: string;
  outputId: string;
  /** Set when it is ordered through `capture_outputs` instead of `robot_meta.payloads`. */
  builtIn?: CaptureOutput;
  hasViewer: boolean;
  /** Why it can't be captured now; null when it can. */
  reason: string | null;
};

/** "Realsense photo" from the Realsense is an "Image": the device is named next to it, and the
 *  mission steps say "image" too. */
function dataLabel(payload: ApiRobotPayload, label: string): string {
  const own = label.toLowerCase().startsWith(`${payload.name.toLowerCase()} `) ? label.slice(payload.name.length + 1) : label;
  const data = own.trim().toLowerCase() === 'photo' ? 'image' : own.trim();
  return data.charAt(0).toUpperCase() + data.slice(1);
}

/** Everything the robot's payloads can capture, as one flat list for the order forms. */
export function captureChoices(robot: ApiRobotSummary | null | undefined): CaptureChoice[] {
  const unavailable = unavailableCaptures(robot);
  const builtIn = (output: CaptureOutput, payloadId: string, device: string): CaptureChoice => ({
    key: `${payloadId}:${output}`,
    label: formatCaptureOutputs([output]),
    device,
    payloadId,
    outputId: output,
    builtIn: output,
    hasViewer: true,
    reason: unavailable[output] ?? null,
  });
  const choices = (robot?.payloads ?? []).flatMap((payload) => payload.outputs.map((output): CaptureChoice => (
    BUILT_IN_OUTPUTS[payload.id] === output.id
      ? builtIn(output.id as CaptureOutput, payload.id, payload.name)
      : {
        key: `${payload.id}:${output.id}`,
        label: dataLabel(payload, output.label),
        device: payload.name,
        payloadId: payload.id,
        outputId: output.id,
        hasViewer: output.has_viewer,
        reason: payload.available ? null : deviceProblem(payload.reason, 'Not available on the robot right now.'),
      }
  )));
  // A robot that doesn't list its payloads still has these two.
  const missing = ([['image', 'camera', '360 camera'], ['pointcloud', 'lidar', 'LiDAR']] as const)
    .filter(([output]) => !choices.some((c) => c.builtIn === output))
    .map(([output, id, device]) => builtIn(output, id, device));
  return [...missing, ...choices];
}

/** "Video length 10 s", "Resolution 1280x720" */
export function settingSummary(setting: ApiRobotPayloadSetting, value: SettingValue | undefined): string {
  if (setting.type === 'boolean') return `${setting.label} ${value ? 'on' : 'off'}`;
  const text = setting.options?.find((o) => o.value === String(value))?.label ?? (value === undefined ? 'default' : String(value));
  return `${setting.label} ${text}${setting.unit && value !== undefined ? ` ${setting.unit}` : ''}`;
}

/** Settings that apply to the chosen outputs. */
export function activeSettings(payload: ApiRobotPayload, selection: PayloadSelection): ApiRobotPayloadSetting[] {
  return payload.settings.filter(
    (s) => !s.outputs.length || s.outputs.some((o) => selection.outputs.includes(o)),
  );
}

/** What still needs fixing before this payload can be ordered (plain English). */
export function selectionProblems(payload: ApiRobotPayload, selection: PayloadSelection): string[] {
  const problems: string[] = [];
  if (!selection.outputs.length) problems.push(`Choose what the ${payload.name} should capture.`);
  for (const setting of activeSettings(payload, selection)) {
    const value = selection.settings[setting.key];
    const missing = value === undefined || value === '';
    if (missing && !setting.has_default) {
      problems.push(`Choose ${setting.label.toLowerCase()}.`);
      continue;
    }
    if (missing) continue;
    if ((setting.type === 'number' || setting.type === 'integer') && typeof value !== 'boolean') {
      const n = Number(value);
      if (!Number.isFinite(n)) problems.push(`${setting.label} must be a number.`);
      else if (setting.type === 'integer' && !Number.isInteger(n)) problems.push(`${setting.label} must be a whole number.`);
      else if (setting.min != null && n < setting.min) problems.push(`${setting.label} must be at least ${setting.min}.`);
      else if (setting.max != null && n > setting.max) problems.push(`${setting.label} must be at most ${setting.max}.`);
    }
  }
  return problems;
}

/** The robot_meta capture part of an order. Old shape when only 360 image / 3D scan is chosen. */
export function captureRobotMeta(
  captureOutputs: CaptureOutput[],
  extras: PayloadSelection[],
): Record<string, unknown> {
  if (!extras.length) return { capture_outputs: captureOutputs };
  const payloads: Array<{ id: string; outputs: string[]; settings: Record<string, SettingValue> }> = [];
  if (captureOutputs.includes('image')) payloads.push({ id: 'camera', outputs: ['image'], settings: {} });
  if (captureOutputs.includes('pointcloud')) payloads.push({ id: 'lidar', outputs: ['pointcloud'], settings: {} });
  for (const extra of extras) {
    const settings: Record<string, SettingValue> = {};
    for (const [key, value] of Object.entries(extra.settings)) {
      if (value !== '' && value !== undefined) settings[key] = value;
    }
    // One entry per payload: a photo and a video are both the camera's.
    const same = payloads.find((p) => p.id === extra.id);
    if (same) {
      same.outputs = [...same.outputs, ...extra.outputs.filter((o) => !same.outputs.includes(o))];
      same.settings = { ...same.settings, ...settings };
    } else {
      payloads.push({ id: extra.id, outputs: extra.outputs, settings });
    }
  }
  return captureOutputs.length ? { capture_outputs: captureOutputs, payloads } : { payloads };
}

export function captureModeFor(captureOutputs: CaptureOutput[]): string {
  if (captureOutputs.includes('image')) return 'panorama';
  if (captureOutputs.includes('pointcloud')) return 'pointcloud';
  return 'payloads';
}

/** The extra payloads saved on a schedule or mission (`robot_meta.payloads`). */
export function extrasFromMeta(robotMeta: Record<string, unknown> | null | undefined): PayloadSelection[] {
  const raw = robotMeta?.payloads;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .filter((item) => typeof item.id === 'string')
    .map((item) => ({
      id: String(item.id),
      // What 360 image / 3D scan covers stays with those boxes; the rest is a payload row.
      outputs: (Array.isArray(item.outputs) ? item.outputs.map(String) : [])
        .filter((o) => o !== BUILT_IN_OUTPUTS[String(item.id)]),
      settings: (item.settings && typeof item.settings === 'object' ? item.settings : {}) as Record<string, SettingValue>,
    }))
    .filter((item) => item.outputs.length > 0);
}

/** "Thermal camera (palette iron, 3 frames)" style summary for lists. */
export function describeExtras(extras: PayloadSelection[], catalog: ApiRobotPayload[] = []): string {
  return extras
    .map((extra) => catalog.find((p) => p.id === extra.id)?.name ?? extra.id.replace(/_/g, ' '))
    .join(' + ');
}
