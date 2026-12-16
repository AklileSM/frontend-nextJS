/** The "Add payload" form's data: what the robot found, the device being described, and the steps
 *  the robot does for it.
 *
 *  A device here is the same entry the robot keeps (robot/payload_drivers/README.md, "Adding a
 *  device without code"), so a saved one can be opened again as it is. The robot checks every entry
 *  itself; the checks here only save a round trip. */

import { cancelPayloadSetupStep, getPayloadSetupStep, startPayloadSetupStep } from '@/services/apiClient';
import type { ApiPayloadSetupAction } from '@/types/api';

export type DriverKey = 'usb_camera' | 'serial_sensor' | 'ros_topic' | 'watched_folder';
export type ReadingUse = 'average' | 'max' | 'min' | 'last';

export type Reading = { measurement: string; unit?: string; field?: string; column?: number; use?: ReadingUse };
export type TopicEntry = {
  topic: string;
  category: string;
  label?: string;
  output?: string;
  measurement?: string;
  unit?: string;
  field?: string;
  use?: ReadingUse;
};
export type FileRule = { pattern: string; category: string; label?: string; output?: string };
export type Mount = { yaw_deg: number; pitch_deg: number; hfov_deg: number; vfov_deg: number };

export type DeviceEntry = {
  driver: DriverKey;
  id?: string;
  name: string;
  mount?: Mount;
  camera?: string;
  usb?: string;
  serial?: string;
  /** The picture sizes the camera has, as the robot found them. */
  resolutions?: string[];
  port?: string;
  baud?: number;
  readings?: Reading[];
  topics?: TopicEntry[];
  folder?: string;
  files?: FileRule[];
  [other: string]: unknown;
};

export type FoundCamera = { name: string; path: string; pick: { camera?: string; usb?: string; serial?: string; resolutions?: string[] } | null };
export type FoundSerial = { port: string; path: string };
export type FoundTopic = { topic: string; type: string; categories: string[]; fields?: string[] };
export type ScanResult = {
  cameras: FoundCamera[];
  serial: FoundSerial[];
  topics: FoundTopic[];
  topics_problem: string | null;
  folders: string[];
  folder_roots: string[];
  /** Where the robot creates a new folder itself; null when it can't. */
  new_folders_in: string | null;
  devices: DeviceEntry[];
};
export type ListenResult = { lines: string[]; suggestions: Array<{ field?: string; column?: number; example: number }> };
export type TestResult = {
  files: Array<{
    label: string;
    shape: string;
    file: string;
    size_bytes: number;
    preview: { type: string; data: string } | null;
    /** A small copy of a video. Missing from robots with older software. */
    clip?: { type: string; data: string } | null;
  }>;
  measurements: Array<{ name: string; value: number; unit: string | null }>;
  warnings: string[];
};
export type SaveResult = { id: string; connected: boolean; detail: string | null };

export const FILE_CATEGORIES = [
  'image', '360 image', 'video', '360 video', '3d', 'audio', 'document', 'download only',
] as const;
export const CATEGORY_LABELS: Record<string, string> = {
  image: 'Image',
  '360 image': '360° image',
  video: 'Video',
  '360 video': '360° video',
  '3d': '3D scan',
  audio: 'Audio',
  measurements: 'Measurements',
  document: 'Document',
  'download only': 'Download only',
};
export const USES: Record<ReadingUse, string> = { average: 'Average', max: 'Highest', min: 'Lowest', last: 'Latest' };
export const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];

export function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36);
}

const CABLE_WORDS = new Set(['usb', 'serial', 'uart', 'to', 'bridge', 'controller', 'converter', 'single', 'dual', 'inc', 'ltd', 'com', 'port', 'cdc']);

/** What to call each sensor in the list: the maker's name when the cable gives one
 *  ("usb-Arduino__www.arduino.cc__0043_8573-if00" -> "Sensor (Arduino)"), numbered when two look alike. */
export function sensorNames(ports: string[]): string[] {
  const names = ports.map((port) => {
    const maker = port.startsWith('/dev/') ? [] : port
      .replace(/^usb-/, '')
      .replace(/-if\d+(-port\d+)?$/, '')
      .split(/[_\s-]+/)
      .filter((word) => /^[A-Za-z]{2,}$/.test(word) && !CABLE_WORDS.has(word.toLowerCase()));
    const words = [...new Set(maker)].slice(0, 2).join(' ');
    return words ? `Sensor (${words})` : 'Sensor';
  });
  return names.map((name, index) => {
    if (names.filter((other) => other === name).length === 1) return name;
    return `${name} ${names.slice(0, index + 1).filter((other) => other === name).length}`;
  });
}

/** The speeds to try, the usual ones first, so nobody has to look one up. */
export const SPEEDS_TO_TRY = [9600, 115200, 57600, 38400, 19200, 4800];

/** Did the sensor send readable text with a number in it? At the wrong speed it is gibberish. */
export function isReadable(heard: ListenResult): boolean {
  const text = heard.lines.join('');
  if (!text || !heard.suggestions.length) return false;
  const odd = [...text].filter((c) => !/[\x20-\x7e°µ²³%]/.test(c) || c === '?').length;
  return odd / text.length < 0.1;
}

/** Does the device make a flat picture that could be laid over the 360 photo? */
export function makesImages(entry: DeviceEntry): boolean {
  if (entry.driver === 'usb_camera') return true;
  return [...(entry.topics ?? []), ...(entry.files ?? [])].some((item) => item.category === 'image');
}

export function entryProblem(entry: DeviceEntry): string | null {
  if (!slug(entry.name)) return 'Give the device a name.';
  if (entry.driver === 'serial_sensor') {
    if (!entry.readings?.length) return 'Choose at least one reading.';
    if (entry.readings.some((r) => !slug(r.measurement))) return 'Every reading needs a name.';
    const names = entry.readings.map((r) => slug(r.measurement));
    if (new Set(names).size !== names.length) return 'Two readings have the same name.';
  }
  if (entry.driver === 'ros_topic') {
    if (!entry.topics?.length) return 'Choose at least one topic.';
    const readings = entry.topics.filter((t) => t.category === 'measurements');
    if (readings.some((t) => !slug(t.measurement ?? ''))) return 'Every measurement needs a name.';
    const names = readings.map((t) => slug(t.measurement ?? ''));
    if (new Set(names).size !== names.length) return 'Two measurements have the same name.';
  }
  if (entry.driver === 'watched_folder') {
    if (!entry.folder?.trim()) return 'Choose the folder it saves to.';
    if (!entry.files?.length || entry.files.some((f) => !f.pattern.trim())) return 'Say which files to take.';
  }
  if (entry.mount && Object.values(entry.mount).some((v) => !Number.isFinite(v))) return 'Fill in all four numbers.';
  return null;
}

/** The entry to send: empty fields left out, and every output given a fixed name the first time, so
 *  renaming it later doesn't break saved schedules. */
export function cleanEntry(entry: DeviceEntry): DeviceEntry {
  const tidy = <T extends object>(item: T): T =>
    Object.fromEntries(
      Object.entries(item)
        .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
        .filter(([, value]) => value !== '' && value !== undefined && value !== null),
    ) as T;
  const named = <T extends { label?: string; output?: string; category: string }>(item: T): T =>
    tidy({ ...item, output: item.output || slug(item.label || item.category) });
  const next = tidy({ ...entry });
  if (entry.readings) next.readings = entry.readings.map(tidy);
  if (entry.topics) next.topics = entry.topics.map((t) => (t.category === 'measurements' ? tidy(t) : named(t)));
  if (entry.files) next.files = entry.files.map(named);
  if (!makesImages(entry)) delete next.mount;
  return next;
}

export class StepCancelled extends Error {}

const POLL_MS = 1000;

/** Ask the robot to do one step and wait for its answer. Throws with the robot's own reason.
 *  Aborting the signal cancels the step on the robot too. */
export async function runSetupStep<T>(
  robotId: string,
  projectId: string,
  action: ApiPayloadSetupAction,
  params: Record<string, unknown>,
  signal: AbortSignal,
): Promise<T> {
  let step = await startPayloadSetupStep(robotId, projectId, action, params);
  let misses = 0;
  while (['queued', 'dispatched', 'running'].includes(step.status)) {
    if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    if (signal.aborted) {
      await cancelPayloadSetupStep(robotId, projectId, step.id).catch(() => undefined);
      throw new StepCancelled();
    }
    try {
      step = await getPayloadSetupStep(robotId, projectId, step.id);
      misses = 0;
    } catch (err) {
      misses += 1; // one lost answer is not a failure
      if (misses >= 5) throw err;
    }
  }
  if (signal.aborted || step.status === 'cancelled') throw new StepCancelled();
  if (step.status !== 'succeeded') throw new Error(step.detail ?? "The robot couldn't do this.");
  return (step.result ?? {}) as T;
}
