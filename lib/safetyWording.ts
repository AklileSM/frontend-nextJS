/**
 * Plain words for what the safety check stored. The backend keeps the AI's own technical note on every
 * finding (for tests and for measuring the AI); people on site see only what these functions return.
 * A note that isn't recognised is never shown as it is: the text is built from the result instead.
 */
type Result = {
  kind?: string;
  ai_status: string;
  hard_hat: string | null;
  vest: string | null;
  reason: string | null;
};

const HEADWEAR: Record<string, string> = {
  turban: 'Looks like a turban, not a hard hat.',
  'cap or beanie': 'Looks like a cap, not a hard hat.',
  hood: 'Looks like a hood, not a hard hat.',
  'bare head': 'No hard hat: the head looks bare.',
};

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Why a person was flagged or could not be checked, or null when there is nothing to add. */
export function plainSafetyReason(f: Result): string | null {
  const r = f.reason ?? '';
  if (f.kind === 'hazard') return 'This may be a hazard. The AI is often wrong about these, so please check.';
  if (f.ai_status === 'missed_by_ai' || f.ai_status === 'compliant' || !r) return null;

  const earlier = r.match(/^This run's AI says (compliant|not a person|not judgeable), but (.+?) confirmed an issue/);
  if (earlier) {
    const now = { compliant: 'the latest check found nothing missing', 'not a person': 'the latest check saw no person here' }[
      earlier[1]] ?? 'the latest check could not tell';
    return `${earlier[2]} confirmed an issue here before, but ${now}. Please look again.`;
  }
  const kept = r.match(/^Not detected in this run; kept because (.+) confirmed it/);
  if (kept) return `The latest check didn't find this person. Kept because ${kept[1]} confirmed an issue here before.`;

  if (f.ai_status === 'dismissed_by_ai') return 'On a closer look, this is probably not a person.';
  if (r.startsWith('too small to judge')) return 'Too small in the picture to check.';
  if (r.startsWith('head and upper body hidden')) return 'Too hidden or cut off to check.';

  // what an activity on the project's list adds for this person
  const doing = r.match(/\(((?:hard hat|hi-vis)(?: and hi-vis)?) required for ([^()]+)\)/);
  const extra = doing ? ` ${sentence(doing[1])} needed for: ${doing[2]}.` : '';

  if (f.ai_status === 'suspected') {
    const out: string[] = [];
    if (f.hard_hat === 'no') {
      const head = r.match(/(?:head: |no hard hat \()(turban|cap or beanie|hood|bare head)/);
      out.push(head ? HEADWEAR[head[1]] : 'No hard hat seen.');
    }
    if (f.vest === 'no') {
      out.push(r.includes('coloured coveralls do not count')
        ? 'Coloured coveralls, which don\'t count as hi-vis on this project.' : 'No hi-vis seen.');
    }
    return out.length ? out.join(' ') + extra : `Something may be missing. Please check.${extra}`;
  }

  if (f.ai_status === 'not_judgeable') return 'Too small or hidden to check.';

  // "uncertain": a person has to look
  const noVest = f.vest === 'no' ? ' No hi-vis seen.' : '';
  const ask = (why: string) => `${why}${noVest}${extra} Please check.`;
  if (r.includes('not sure this is a person')) return 'This may not be a person. Please check.';
  if (r.includes('no valid answer')) return 'The AI could not check this person. Please check.';
  if (r.startsWith('coloured coveralls with little reflective tape')) {
    return `Coloured coveralls with little reflective tape.${extra} Please decide whether they count as hi-vis here.`;
  }
  const activity = r.match(/could not tell what this person is doing; (.+?) (?:is|are) required for (.+?) - a person/);
  if (activity) return `It isn't clear what this person is doing. ${sentence(activity[1])} needed for: ${activity[2]}. Please check.`;
  if (r.startsWith('seen from behind')) return ask('Seen from behind, where a cap and a hard hat look alike.');
  if (r.includes('too dark to judge')) return ask('The head is too dark to see clearly.');
  if (r.includes('two AIs disagree') || r.includes('second look disagreed')) return ask('The AI gave two different answers.');
  if (r.includes('head not visible')) return ask('The head can\'t be seen.');
  if (r.startsWith('AI could not tell (person small')) return ask('Too small, cut off or hidden to be sure.');
  if (r.startsWith('whole person:')) return ask('It isn\'t clear whether this is a hard hat.');
  const unclear = [['hard hat', f.hard_hat], ['hi-vis', f.vest]]
    .filter(([, v]) => v === 'unclear' || v === 'not visible').map(([name]) => name);
  return ask(unclear.length ? `${sentence(unclear.join(' and '))} can't be seen clearly.` : 'The AI wasn\'t sure.');
}

/** An error a person can act on. Anything that reads like a system message becomes `fallback`. */
export function plainSafetyError(error: unknown, fallback: string): string {
  const text = (error instanceof Error ? error.message : typeof error === 'string' ? error : '').trim();
  const technical = /https?:|fetch|json|\b[45]\d\d\b|[A-Za-z]+_[A-Za-z_]+|error|exception|traceback|[{}<>\[\]]|\w\.\w|vision worker|server|storage|\d:\d/i;
  return text && text.length <= 160 && !technical.test(text) ? text : `${fallback}. Please try again, or tell your administrator.`;
}
