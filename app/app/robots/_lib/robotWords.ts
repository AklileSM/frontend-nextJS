/** The robot's own words (robot/payload_drivers, robot/payload_setup.py, robot/control-panel) in
 *  plain English. The original is only shown to administrators. */

import { plainDeviceText } from '@/lib/deviceName';
import { asSentence, isTechnical } from '@/lib/plainMessage';

type Rule = [RegExp, string];

// First match wins, so the narrow ones come first.
const WRONG_READING: Rule = [/none of these are in it|no reading for/i, "The sensor answered, but the reading you chose wasn't in it."];

const DEVICE_RULES: Rule[] = [
  [/no new file/i, "The device didn't save a new file in time."],
  [/still being written/i, 'Some files were still being saved, so they were left out.'],
  [/new files; only the newest/i, 'There were too many new files, so only the newest were kept.'],
  [/isn't allowed to|permission denied/i, "The robot isn't allowed to use this device. Ask an administrator."],
  [/another program is using|resource busy/i, 'Something else on the robot is using this device. Try again in a moment.'],
  [/sent nothing/i, "The device didn't send anything. Check that it's plugged in and switched on."],
  [/unplugged|no such (file|device)|not found|no uvc|isn't connected|not connected|isn't plugged|no (usb )?(camera|device)|\/dev\/\S+ doesn't exist/i,
    "The device isn't connected. Check that it's plugged in and switched on."],
  [/timed out|took longer|didn't finish within/i, 'The device took too long to answer. Try again.'],
  [/topic|point cloud|nothing was received|nothing from/i, "The robot isn't getting anything from this device. Check that it's switched on."],
  [/isn't installed|doesn't exist|set up wrong|settings file/i, "This device isn't set up correctly on the robot. Ask an administrator."],
];

const DEVICE_FALLBACK = "The robot couldn't use this device. Check that it's plugged in and switched on, then try again.";

/** Why a device can't be used, or what went wrong while trying it. */
export function deviceProblem(raw: string | null | undefined, fallback = DEVICE_FALLBACK): string {
  const text = plainDeviceText(raw?.trim() ?? '');
  if (!text) return fallback;
  const size = /doesn't offer (\S+) .*so (\S+) was used/i.exec(text);
  if (size) return `The camera can't do ${size[1]} here, so ${size[2]} was used.`;
  if (WRONG_READING[0].test(text)) return WRONG_READING[1];
  if (!isTechnical(text)) return asSentence(text);
  return DEVICE_RULES.find(([pattern]) => pattern.test(text))?.[1] ?? fallback;
}

const STEP_WORDS: Record<string, string> = {
  'Starting localization': 'Finding out where the robot is',
  'Starting navigation': 'Getting the robot ready to drive',
  'Stopping navigation': 'Switching off driving',
  'Stopping localization': 'Switching off position tracking',
  'Starting bring-up…': 'Starting…',
  'Stopping the stack…': 'Switching off…',
  'Task started': 'Robot started',
  'Task completed': 'Capture finished',
  'Task failed': 'Capture failed',
  'Task failed — robot agent restarted': 'Capture stopped because the robot restarted',
  'Task stopped, return to start failed': "Capture stopped, but the robot couldn't return to the start",
  'Task cancelled at current position': 'Cancelled, the robot stayed where it was',
  'Returned to start, task cancelled': 'Cancelled, the robot is back at the start',
};

const QUALITY_STEPS: Rule[] = [
  [/^Image quality observed at /, 'Picture checked at '],
  [/^Image quality passed after retry at /, 'Picture is clear after another try at '],
  [/^Image quality passed at /, 'Picture is clear at '],
  [/^Image quality warning at /, 'Picture may be unclear at '],
];

/** A step the robot reports while it connects or captures. */
export function stepWords(raw: string): string {
  const label = plainDeviceText(raw);
  const known = STEP_WORDS[label.trim()];
  if (known) return known;
  const quality = QUALITY_STEPS.find(([pattern]) => pattern.test(label));
  return quality ? label.replace(quality[0], quality[1]) : label;
}

/** The line under a step that isn't a failure, or null when it only means something to a developer. */
export function stepNote(raw: string | null | undefined): string | null {
  const text = raw?.trim();
  if (!text) return null;
  if (/^Best of \d+ capture attempt/.test(text)) return 'The best picture was kept. Look at it before you rely on it.';
  if (/^navigation result|image checks|on the first capture|automatic recapture/i.test(text)) return null;
  if (/failed|couldn't|could not|error/i.test(text) && isTechnical(text)) return 'This part had a problem, but the capture went on.';
  return isTechnical(text) ? null : text;
}

/** Why a schedule didn't run. */
export function scheduleProblem(raw: string): string {
  const late = /processed this occurrence (\d+) minutes late/i.exec(raw);
  if (late) return `This run was skipped because SiteScope was ${late[1]} minutes late.`;
  if (/queued or active task/i.test(raw)) return 'This run was skipped because the robot was busy.';
  if (/capture point no longer exists/i.test(raw)) return 'A stop on this route was deleted. Edit the schedule and choose the stops again.';
  if (/not an owner or editor/i.test(raw)) return "This robot isn't allowed to work in this project. Ask the project owner to add it.";
  const unavailable = /^(The robot can't take an? .+? right now): (.+)$/.exec(raw);
  if (unavailable) return `${unavailable[1]}. ${deviceProblem(unavailable[2])}`;
  return isTechnical(raw) ? "This run didn't happen. Check the robot and the schedule." : raw;
}
