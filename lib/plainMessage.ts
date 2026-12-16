/** Messages from the server and the robot, made fit for an ordinary reader: one that is already
 *  plain passes through, one with technical text in it (paths, device names, program output) is
 *  replaced. */

const TECHNICAL = new RegExp(
  [
    String.raw`(^|[\s'"(:])/[a-z][\w.-]*`, // a path or a topic: /dev/video4, /utlidar/cloud
    String.raw`\b(ROS|Errno|errno|Traceback|Exception|\w+Error|NoneType|HTTP|JSON|UUID|JWT|SQL|UVC|stderr|stdout)\b`,
    String.raw`\b(ffmpeg|baud|tty\w+|amcl|nav2|costmap|systemd|localhost|backend|daemon|agent|topics?|manifest|driver|payload_\w+)\b`,
    String.raw`\b[0-9a-f]{4}:[0-9a-f]{4}\b`, // a USB id
    String.raw`\b[0-9a-f]{8}-[0-9a-f]{4}-`, // a record id
    String.raw`[{}<>]|"[a-z_]+"|https?:|\blast line\b`,
  ].join('|'),
);

export function isTechnical(text: string): boolean {
  return TECHNICAL.test(text) || text.length > 240;
}

/** Capital first letter and a full stop. */
export function asSentence(text: string): string {
  const trimmed = text.trim();
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}${/[.!?…]$/.test(trimmed) ? '' : '.'}`;
}

const BY_STATUS: Record<number, string> = {
  401: 'Please sign in again.',
  403: "You don't have permission to do this.",
  404: "This couldn't be found. It may have been removed.",
  409: "This can't be done right now. Refresh the page and try again.",
  413: 'This file is too large.',
  422: "Some of the information isn't right. Check it and try again.",
  429: 'Too many tries. Wait a moment and try again.',
};

export const CANT_REACH_SITESCOPE = "Couldn't reach SiteScope. Check your internet connection and try again.";

/** What to show for a refused request. `detail` is what the server said, if anything. */
export function requestProblem(status: number, detail?: string | null): string {
  const text = detail?.replace(/pairing token/gi, (found) => (found[0] === 'P' ? 'Pairing code' : 'pairing code')).trim();
  if (text && !isTechnical(text) && !/\btoken\b/i.test(text)) return text;
  return BY_STATUS[status] ?? (status >= 500 ? "SiteScope isn't responding right now. Try again in a moment." : 'Something went wrong. Try again.');
}
