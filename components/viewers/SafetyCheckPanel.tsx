'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Crosshair, HardHat, Loader2, MapPin, ShieldAlert, X } from 'lucide-react';
import {
  deleteMissedPerson,
  getLatestSafetyCheck,
  getSafetyAccuracy,
  getSafetyCheck,
  getSafetyRulesForFile,
  putSafetyRulesForFile,
  reportMissedPerson,
  reviewSafetyFinding,
  startSafetyCheck,
  type SafetyAccuracy,
  type SafetyCheck,
  type SafetyFinding,
  type SafetyReviewReason,
  type SafetyReviewStatus,
  type SafetyRules,
  type SafetySecondOpinion,
} from '@/services/api/safety';
import { plainSafetyError, plainSafetyReason } from '@/lib/safetyWording';
import { SafetyActivityRules } from './SafetyActivityRules';

/** Colours shared with the overlay drawn on the panorama sphere. */
export const SAFETY_COLORS: Record<string, string> = {
  suspected: '#ef4444',
  uncertain: '#f59e0b',
  compliant: '#22c55e',
  dismissed_by_ai: '#94a3b8',
  not_judgeable: '#64748b',
  missed_by_ai: '#a855f7',
  hazard: '#3b82f6',
  confirmed: '#ef4444',
  dismissed: '#94a3b8',
};

const STATUS_LABEL: Record<string, string> = {
  suspected: 'Possible issue',
  uncertain: 'Not sure',
  compliant: 'Looks OK',
  dismissed_by_ai: 'Probably not a person',
  not_judgeable: 'Too hidden to check',
  missed_by_ai: 'Missed by the AI',
  hazard: 'Possible hazard',
};

const REASON_LABEL: Record<string, string> = {
  not_a_person: 'not a person',
  wrong_hard_hat: 'hard hat was wrong',
  wrong_vest: 'hi-vis was wrong',
  duplicate: 'same person twice',
  other: 'other',
  missed: 'missed',
};

/** What the second opinion said, in words, and the colour of its dot. */
const SECOND_OPINION: Record<SafetySecondOpinion['verdict'], [string, string]> = {
  agrees: ['agrees', '#22c55e'],
  disagrees: ['disagrees, please check', '#f59e0b'],
  caught_miss: ['found something missing', '#ef4444'],
  says_violation: ['something is missing', '#ef4444'],
  says_ok: ['nothing is missing', '#22c55e'],
  unclear: ['not sure', '#94a3b8'],
  no_answer: ['no answer', '#64748b'],
};

function secondOpinionText(so: SafetySecondOpinion): string {
  return `Second opinion: ${SECOND_OPINION[so.verdict]?.[0] ?? 'not sure'}`;
}

function SecondOpinionLine({ so }: { so: SafetySecondOpinion }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-ink-200">
      <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: SECOND_OPINION[so.verdict]?.[1] }} />
      {secondOpinionText(so)}
    </p>
  );
}

/** Statuses the AI did not flag: nobody has to review them (a reviewer may still check them). */
const NOT_FLAGGED = new Set(['compliant', 'not_judgeable', 'dismissed_by_ai', 'missed_by_ai']);

function ppeText(f: SafetyFinding): string {
  if (f.kind === 'hazard') return f.hazard_type || 'Hazard';
  const part = (name: string, v: string | null) =>
    `${name} ${v === 'yes' ? '✓' : v === 'no' ? '✗' : v === 'not visible' ? '(can\'t be seen)' : '(not clear)'}`;
  return `${part('Hard hat', f.hard_hat)} · ${part('Hi-vis', f.vest)}`;
}

export type Review = (status: SafetyReviewStatus, reason?: SafetyReviewReason | null) => void;

/** "Dismiss" with an optional reason why the AI was wrong (the reasons feed the accuracy numbers). */
export function DismissButton({ busy, onReview }: { busy: boolean; onReview: Review }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" disabled={busy} onClick={() => setOpen(true)}
        className="rounded border border-base-600 px-2 py-0.5 text-[11px] text-ink-200 hover:bg-base-800 disabled:opacity-50">
        Dismiss…
      </button>
    );
  }
  const choice = (label: string, reason: SafetyReviewReason | null) => (
    <button key={label} type="button" disabled={busy}
      onClick={() => { setOpen(false); onReview('dismissed', reason); }}
      className="rounded border border-base-600 px-1.5 py-0.5 text-[11px] text-ink-200 hover:bg-base-800 disabled:opacity-50">
      {label}
    </button>
  );
  return (
    <span className="flex w-full flex-wrap items-center gap-1 rounded border border-base-700 bg-base-950/60 p-1">
      <span className="text-[11px] text-ink-300">Why is the AI wrong?</span>
      {choice('Hard hat is on', 'wrong_hard_hat')}
      {choice('Hi-vis is on', 'wrong_vest')}
      {choice('Not a person', 'not_a_person')}
      {choice('Same person twice', 'duplicate')}
      {choice('Other / no reason', null)}
      <button type="button" onClick={() => setOpen(false)} className="px-1 text-[11px] text-ink-300 hover:text-white">
        cancel
      </button>
    </span>
  );
}

function ReviewChip({ f }: { f: SafetyFinding }) {
  if (f.review_status !== 'confirmed' && f.review_status !== 'dismissed') return null;
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[11px] ${
      f.review_status === 'confirmed' ? 'border-red-500/60 text-red-300' : 'border-base-600 text-ink-300'}`}>
      {f.review_status === 'confirmed' ? 'Confirmed' : 'Dismissed'} by {f.reviewed_by_username}
      {f.review_reason && f.review_reason !== 'missed' ? ` (${REASON_LABEL[f.review_reason] ?? f.review_reason})` : ''}
      {f.review_carried_over ? ' (in an earlier check)' : ''}
    </span>
  );
}

function FindingCard({ f, index, selected, busy, onSelect, onReview }: {
  f: SafetyFinding;
  index: number;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onReview: Review;
}) {
  const color = SAFETY_COLORS[f.ai_status];
  const reviewed = f.review_status === 'confirmed' || f.review_status === 'dismissed';
  const reason = plainSafetyReason(f);
  const why = reviewed ? reason?.replace(/ Please (?:check|look again|decide [^.]*)\.$/, '') : reason;
  return (
    <li
      className={`rounded-md border p-2 transition-colors ${
        selected ? 'border-amber-500/70 bg-base-800/60' : 'border-base-800 bg-base-950/40'
      }`}
      data-finding-id={f.id}
    >
      <div className="flex gap-2">
        {f.evidence_url ? (
          <button type="button" onClick={onSelect} className="shrink-0" title="Show in panorama">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.evidence_url} alt={`Person ${index}`}
              className="h-24 w-24 rounded border object-cover" style={{ borderColor: color }} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] text-ink-300">#{index}</span>
            <span className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-base-950" style={{ backgroundColor: color }}>
              {STATUS_LABEL[f.ai_status] ?? f.ai_status}
            </span>
            <ReviewChip f={f} />
          </div>
          <p className="text-[12px] text-white">{ppeText(f)}</p>
          {f.activity && <p className="text-[11px] text-ink-200">Seems to be: {f.activity}</p>}
          {f.description && <p className="text-[12px] text-ink-200">{f.description}</p>}
          {why && <p className="text-[11px] leading-snug text-ink-300">{why}</p>}
          {f.second_opinion && <SecondOpinionLine so={f.second_opinion} />}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button type="button" onClick={onSelect}
              className="inline-flex items-center gap-1 rounded border border-base-700 px-2 py-0.5 text-[11px] text-white hover:border-ink-300">
              <Crosshair size={11} /> Show
            </button>
            {f.review_status !== 'confirmed' && (
              <button type="button" disabled={busy} onClick={() => onReview('confirmed')}
                className="rounded border border-red-500/60 px-2 py-0.5 text-[11px] text-red-200 hover:bg-red-500/10 disabled:opacity-50">
                Confirm issue
              </button>
            )}
            {f.review_status !== 'dismissed' && <DismissButton busy={busy} onReview={onReview} />}
            {reviewed && (
              <button type="button" disabled={busy} onClick={() => onReview('open')}
                className="rounded px-2 py-0.5 text-[11px] text-ink-300 underline-offset-2 hover:underline disabled:opacity-50">
                Reopen
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** A person the AI passed, as a tile: ✓ the AI is right, ✗ it is wrong (and why). */
function PassedTile({ f, index, selected, busy, onSelect, onReview }: {
  f: SafetyFinding;
  index: number;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onReview: Review;
}) {
  const [wrong, setWrong] = useState(false);
  const verdict = f.review_status === 'dismissed' && !f.review_reason ? 'right'
    : f.review_status === 'confirmed' || f.review_reason ? 'wrong' : null;
  const pick = (status: SafetyReviewStatus, reason: SafetyReviewReason) => {
    setWrong(false);
    onReview(status, reason);
  };
  return (
    <li data-finding-id={f.id}
      className={`rounded-md border p-1 ${selected ? 'border-amber-500/70' : verdict === 'wrong' ? 'border-red-500/60'
        : verdict === 'right' ? 'border-emerald-600/60' : 'border-base-800'}`}>
      <button type="button" onClick={onSelect} className="block w-full" title="Show in panorama">
        {f.evidence_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.evidence_url} alt={`Person ${index}`} className="aspect-square w-full rounded object-cover" />
        ) : <div className="aspect-square w-full rounded bg-base-800" />}
      </button>
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="font-mono text-[10px] text-ink-300"
          title={[plainSafetyReason(f), f.second_opinion ? secondOpinionText(f.second_opinion) : null].filter(Boolean).join(' · ')}>
          #{index}{f.ai_status === 'not_judgeable' ? ' ?' : ''}
        </span>
        <span className="flex gap-1">
          <button type="button" disabled={busy} title="The AI is right about this person"
            onClick={() => (verdict === 'right' ? onReview('open') : onReview('dismissed', null))}
            className={`rounded p-0.5 ${verdict === 'right' ? 'bg-emerald-600 text-white' : 'text-emerald-400 hover:bg-base-800'}`}>
            <Check size={13} />
          </button>
          <button type="button" disabled={busy} title="The AI is wrong about this person"
            onClick={() => (verdict === 'wrong' ? onReview('open') : setWrong((v) => !v))}
            className={`rounded p-0.5 ${verdict === 'wrong' ? 'bg-red-600 text-white' : 'text-red-400 hover:bg-base-800'}`}>
            <X size={13} />
          </button>
        </span>
      </div>
      {wrong && (
        <div className="mt-1 flex flex-col gap-0.5">
          {[
            ['No hard hat', 'confirmed', 'wrong_hard_hat'],
            ['No hi-vis', 'confirmed', 'wrong_vest'],
            ['Not a person', 'dismissed', 'not_a_person'],
            ['Same person twice', 'dismissed', 'duplicate'],
          ].map(([label, status, reason]) => (
            <button key={label} type="button" disabled={busy}
              onClick={() => pick(status as SafetyReviewStatus, reason as SafetyReviewReason)}
              className="rounded border border-base-700 px-1 py-0.5 text-left text-[10px] text-ink-200 hover:bg-base-800">
              {label}
            </button>
          ))}
        </div>
      )}
      {verdict === 'wrong' && f.review_reason && (
        <p className="mt-0.5 text-[10px] text-red-300">{REASON_LABEL[f.review_reason]}</p>
      )}
    </li>
  );
}

function RuleToggle({ label, checked, disabled, onChange }: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-200">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 accent-amber-500" />
      {label}
    </label>
  );
}

function AccuracyLine({ rows, model }: { rows: SafetyAccuracy[]; model: string }) {
  const row = rows.find((r) => r.model === model);
  if (!row || (!row.reviewed && !row.missed_reported)) {
    return (
      <p className="text-[11px] text-ink-300">
        Nobody has reviewed the AI&apos;s results in this project yet. Use ✓ / ✗ on the people below.
      </p>
    );
  }
  const decided = row.ai_right + row.ai_wrong;
  if (!decided && !row.missed_reported) return null;
  return (
    <p className="text-[11px] text-ink-300">
      {decided ? (
        <>
          From your reviews in this project, the AI was right about{' '}
          <span className="text-white">{row.ai_right} of {decided} people ({Math.round((100 * row.ai_right) / decided)}%)</span>.
        </>
      ) : null}
      {row.missed_reported ? `${decided ? ' ' : ''}It missed ${row.missed_reported} ${row.missed_reported === 1 ? 'person' : 'people'}.` : ''}
    </p>
  );
}

type Props = {
  fileId: string;
  selectedId: string | null;
  onSelect: (finding: SafetyFinding) => void;
  /** Called whenever the check (and so the overlay) changes. */
  onCheckChange: (check: SafetyCheck | null) => void;
  /** Marking a missed person: the viewer turns clicks on the panorama into `missedClick`. */
  marking: boolean;
  onMarkingChange: (v: boolean) => void;
  missedClick: { lon: number; lat: number; key: number } | null;
};

export function SafetyCheckPanel({
  fileId, selectedId, onSelect, onCheckChange, marking, onMarkingChange, missedClick,
}: Props) {
  const [check, setCheck] = useState<SafetyCheck | null>(null);
  const [rules, setRules] = useState<SafetyRules | null>(null);
  const [accuracy, setAccuracy] = useState<SafetyAccuracy[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showPassed, setShowPassed] = useState(false);
  const [showAiDismissed, setShowAiDismissed] = useState(false);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkRef = useRef<SafetyCheck | null>(null);
  const lastClick = useRef<number | null>(null);

  const update = useCallback((c: SafetyCheck | null) => {
    checkRef.current = c;
    setCheck(c);
    onCheckChange(c);
  }, [onCheckChange]);

  const refreshAccuracy = useCallback(() => {
    getSafetyAccuracy(fileId).then(setAccuracy).catch(() => setAccuracy([]));
  }, [fileId]);

  const poll = useCallback((checkId: string) => {
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = setTimeout(async () => {
      try {
        const c = await getSafetyCheck(checkId);
        update(c);
        if (c.status === 'running') poll(checkId);
        else refreshAccuracy();
      } catch (e) {
        setError(plainSafetyError(e, 'Could not read the safety check'));
      }
    }, 2500);
  }, [update, refreshAccuracy]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([getLatestSafetyCheck(fileId), getSafetyRulesForFile(fileId)])
      .then(([c, r]) => {
        if (cancelled) return;
        update(c);
        setRules(r);
        if (c?.status === 'running') poll(c.id);
      })
      .catch((e) => !cancelled && setError(plainSafetyError(e, 'Could not load the safety check')))
      .finally(() => !cancelled && setLoading(false));
    refreshAccuracy();
    return () => {
      cancelled = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [fileId, poll, update, refreshAccuracy]);

  // A click on the panorama while marking: save it as a person the AI missed.
  useEffect(() => {
    const c = checkRef.current;
    if (!missedClick || !c || lastClick.current === missedClick.key) return;
    lastClick.current = missedClick.key;
    onMarkingChange(false);
    reportMissedPerson(c.id, missedClick.lon, missedClick.lat)
      .then((f) => {
        const cur = checkRef.current;
        if (cur) update({ ...cur, findings: [...cur.findings, f] });
        refreshAccuracy();
      })
      .catch((e) => setError(plainSafetyError(e, 'Could not save the missed person')));
  }, [missedClick, onMarkingChange, update, refreshAccuracy]);

  const run = async () => {
    setError('');
    try {
      const c = await startSafetyCheck(fileId);
      update(c);
      poll(c.id);
    } catch (e) {
      setError(plainSafetyError(e, 'Could not start the safety check'));
    }
  };

  const review = async (f: SafetyFinding, status: SafetyReviewStatus, reason?: SafetyReviewReason | null) => {
    if (!check) return;
    setBusyId(f.id);
    setError('');
    try {
      const updated = await reviewSafetyFinding(f.id, status, undefined, reason);
      const cur = checkRef.current ?? check;
      update({ ...cur, findings: cur.findings.map((x) => (x.id === f.id ? updated : x)) });
      refreshAccuracy();
    } catch (e) {
      setError(plainSafetyError(e, 'Could not save the review'));
    } finally {
      setBusyId(null);
    }
  };

  const removeMissed = async (f: SafetyFinding) => {
    setBusyId(f.id);
    try {
      await deleteMissedPerson(f.id);
      const cur = checkRef.current;
      if (cur) update({ ...cur, findings: cur.findings.filter((x) => x.id !== f.id) });
      refreshAccuracy();
    } catch (e) {
      setError(plainSafetyError(e, 'Could not remove the mark'));
    } finally {
      setBusyId(null);
    }
  };

  const saveRules = async (next: SafetyRules) => {
    setRules(next);
    try {
      setRules(await putSafetyRulesForFile(fileId, next));
    } catch (e) {
      setError(plainSafetyError(e, 'Could not save the rules'));
    }
  };
  // the activity list saves as a whole and reports its own errors
  const saveActivities = async (next: SafetyRules) => {
    setRules(await putSafetyRulesForFile(fileId, next));
  };

  const groups = useMemo(() => {
    const fs = check?.findings ?? [];
    const order = { suspected: 0, uncertain: 1 } as Record<string, number>;
    return {
      people: fs.filter((f) => f.ai_status === 'suspected' || f.ai_status === 'uncertain')
        .sort((a, b) => order[a.ai_status] - order[b.ai_status]),
      hazards: fs.filter((f) => f.ai_status === 'hazard'),
      aiDismissed: fs.filter((f) => f.ai_status === 'dismissed_by_ai'),
      passed: fs.filter((f) => f.ai_status === 'compliant' || f.ai_status === 'not_judgeable'),
      missed: fs.filter((f) => f.ai_status === 'missed_by_ai'),
    };
  }, [check]);
  const numberOf = useMemo(() => new Map((check?.findings ?? []).map((f, i) => [f.id, i + 1])), [check]);

  const running = check?.status === 'running';
  const detector = (check?.model ?? '').startsWith('detector');
  const unchecked = check?.views_unchecked.length ?? 0;
  const openCount = [...groups.people, ...groups.hazards].filter((f) => f.review_status === 'open').length;
  const passedChecked = groups.passed.filter((f) => f.review_status === 'confirmed' || f.review_status === 'dismissed').length;
  const notJudgeable = groups.passed.filter((f) => f.ai_status === 'not_judgeable').length;

  const renderList = (items: SafetyFinding[]) => (
    <ul className="space-y-2">
      {items.map((f) => (
        <FindingCard key={f.id} f={f} index={numberOf.get(f.id) ?? 0} selected={selectedId === f.id}
          busy={busyId === f.id} onSelect={() => onSelect(f)} onReview={(s, r) => review(f, s, r)} />
      ))}
    </ul>
  );

  return (
    <aside className="space-y-3 rounded-md border border-base-800 bg-base-900/50 p-4" aria-label="AI safety check">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-display text-[18px] text-white">
            <HardHat size={18} className="text-amber-500" /> Safety check
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-ink-300">
            Looks for people in this panorama and checks for a hard hat and hi-vis. The AI can be wrong, so a person
            confirms or dismisses everything it flags. Checking again keeps earlier reviews.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={run} disabled={loading || running}
          className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-[13px] font-semibold text-base-950 hover:bg-amber-400 disabled:opacity-60">
          {running ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
          {running ? 'Checking…' : check ? 'Check again' : 'Run safety check'}
        </button>
        <button type="button" onClick={() => setShowRules((v) => !v)}
          className="inline-flex items-center gap-1 text-[12px] text-ink-300 hover:text-white">
          {showRules ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Project rules
        </button>
      </div>

      {showRules && rules && (
        <div className="space-y-1.5 rounded-md border border-base-800 bg-base-950/40 p-2.5">
          <RuleToggle label="Hard hat required" checked={rules.hard_hat} disabled={running}
            onChange={(v) => saveRules({ ...rules, hard_hat: v })} />
          <RuleToggle label="Hi-vis vest or coveralls required" checked={rules.vest} disabled={running}
            onChange={(v) => saveRules({ ...rules, vest: v })} />
          <label className="flex flex-wrap items-center gap-2 text-[12px] text-ink-200">
            Red / orange coveralls with little reflective tape count as hi-vis?
            <select value={rules.coloured_coveralls ?? 'ask'} disabled={running || !rules.vest}
              onChange={(e) => saveRules({ ...rules, coloured_coveralls: e.target.value as SafetyRules['coloured_coveralls'] })}
              className="rounded border border-base-700 bg-base-950 px-1.5 py-0.5 text-[12px] text-white">
              <option value="ask">ask a person each time</option>
              <option value="yes">yes</option>
              <option value="no">no</option>
            </select>
          </label>
          {/* only the older check looks for hazards; the current one ignores this rule */}
          {check && !detector && (
            <RuleToggle label="Also look for hazards (often wrong)" checked={rules.show_hazards}
              disabled={running} onChange={(v) => saveRules({ ...rules, show_hazards: v })} />
          )}
          <SafetyActivityRules fileId={fileId} rules={rules} disabled={running} onSave={saveActivities} />
          <p className="text-[11px] text-ink-300">These rules are for the whole project and are used from the next check on.</p>
        </div>
      )}

      {error && <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1.5 text-[12px] text-red-200">{error}</p>}
      {loading && <p className="text-[12px] text-ink-300">Loading…</p>}

      {running && check && (
        <div className="space-y-1">
          <div className="h-1.5 overflow-hidden rounded bg-base-800">
            <div className="h-full bg-amber-500 transition-all"
              style={{ width: `${(100 * check.views_done) / Math.max(1, check.views_total)}%` }} />
          </div>
          <p className="text-[12px] text-ink-300">
            Finding people, then taking a close look at each one. This takes about a minute.
          </p>
        </div>
      )}

      {check?.status === 'failed' && (
        <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1.5 text-[12px] text-red-200">
          {plainSafetyError(check.error, 'The check did not finish')}
        </p>
      )}

      {check?.status === 'done' && (
        <div className="space-y-3">
          <div className="space-y-1 rounded-md border border-base-800 bg-base-950/40 p-2.5 text-[12px]">
            {unchecked ? (
              <p className="font-semibold text-red-300">Part of this panorama could not be checked. Please check it again.</p>
            ) : null}
            <p className="text-ink-200">
              {groups.people.length} to review · {groups.passed.length - notJudgeable} look OK
              {notJudgeable ? ` · ${notJudgeable} too small or hidden to check` : ''}
              {groups.hazards.length ? ` · ${groups.hazards.length} possible hazards` : ''}
            </p>
            {openCount || groups.people.length || !detector ? (
              <p className="text-[11px] text-ink-300">
                {detector ? '' : 'The same person can be listed twice. '}
                {openCount ? `${openCount} still waiting for a review.` : groups.people.length ? 'All reviewed.' : ''}
              </p>
            ) : null}
            <AccuracyLine rows={accuracy} model={check.model} />
          </div>

          {groups.people.length > 0 ? (
            <section className="space-y-2">
              <h4 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-300">People to review</h4>
              {renderList(groups.people)}
            </section>
          ) : (
            !unchecked && (
              <p className="text-[12px] text-ink-200">
                Nobody was flagged in this panorama. The AI can miss things, so this is not a sign-off.
              </p>
            )
          )}

          {groups.passed.length > 0 && (
            <section className="space-y-2">
              <button type="button" onClick={() => setShowPassed((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] text-ink-300 hover:text-white">
                {showPassed ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {groups.passed.length} people not flagged · {passedChecked} reviewed
              </button>
              {showPassed && (
                <>
                  <p className="text-[11px] text-ink-300">
                    Optional: press ✓ if the AI is right about a person, ✗ if it is wrong.
                    “?” means the person is too small or hidden to check.
                  </p>
                  <ul className="grid grid-cols-3 gap-1.5">
                    {groups.passed.map((f) => (
                      <PassedTile key={f.id} f={f} index={numberOf.get(f.id) ?? 0} selected={selectedId === f.id}
                        busy={busyId === f.id} onSelect={() => onSelect(f)} onReview={(s, r) => review(f, s, r)} />
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}

          <section className="space-y-1.5">
            <button type="button" onClick={() => onMarkingChange(!marking)}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[12px] ${marking
                ? 'border-purple-400 bg-purple-500/20 text-purple-100' : 'border-base-700 text-white hover:border-ink-300'}`}>
              <MapPin size={12} /> {marking ? 'Click the person in the panorama… (Esc to cancel)' : 'Mark a person the AI missed'}
            </button>
            {groups.missed.length > 0 && (
              <ul className="space-y-1">
                {groups.missed.map((f) => (
                  <li key={f.id} data-finding-id={f.id}
                    className="flex items-center justify-between gap-2 rounded border border-purple-500/40 px-2 py-1 text-[11px] text-ink-200">
                    <button type="button" onClick={() => onSelect(f)} className="hover:text-white">
                      #{numberOf.get(f.id)} missed person · {f.reviewed_by_username}
                    </button>
                    <button type="button" disabled={busyId === f.id} onClick={() => removeMissed(f)}
                      className="text-ink-300 hover:text-white">remove</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {groups.hazards.length > 0 && (
            <section className="space-y-2">
              <h4 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-300">
                Possible hazards (for review)
              </h4>
              {renderList(groups.hazards)}
            </section>
          )}

          {groups.aiDismissed.length > 0 && (
            <section className="space-y-2">
              <button type="button" onClick={() => setShowAiDismissed((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] text-ink-300 hover:text-white">
                {showAiDismissed ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {groups.aiDismissed.length} probably not a person
              </button>
              {showAiDismissed && renderList(groups.aiDismissed)}
            </section>
          )}

          <p className="text-[11px] text-ink-300">
            Confirmed issues become safety pins on this panorama and can go into a report.
          </p>
        </div>
      )}
    </aside>
  );
}

export { NOT_FLAGGED };
