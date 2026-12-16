import type { SafetyCheck, SafetyFinding } from '@/services/api/safety';

/** What one finding means for a report: the same rule as the safety dashboard
 *  (backend app/api/safety_dashboard.py, person_outcome). null = not a person. */
export type SafetyOutcome = 'violation' | 'compliant' | 'awaiting' | 'not_judgeable' | 'missed';

const NOT_A_PERSON = new Set(['not_a_person', 'duplicate']);

export function safetyOutcome(f: SafetyFinding): SafetyOutcome | null {
  if (f.kind !== 'person') return null;
  if (f.ai_status === 'missed_by_ai') return 'missed';
  if (f.review_status === 'confirmed') return 'violation';
  if (f.review_status === 'open') return 'awaiting';
  if (f.review_status === 'dismissed') {
    if (f.ai_status === 'dismissed_by_ai' || NOT_A_PERSON.has(f.review_reason ?? '')) return null;
    // Agreeing that a person can't be judged says nothing about their PPE: never compliant.
    return f.ai_status === 'not_judgeable' ? 'not_judgeable' : 'compliant';
  }
  if (f.ai_status === 'compliant') return 'compliant';
  if (f.ai_status === 'not_judgeable') return 'not_judgeable';
  if (f.ai_status === 'suspected' || f.ai_status === 'uncertain') return 'awaiting'; // an unreviewed flag is never clear
  return null;
}

export type SafetyReportViolation = {
  /** The finding's number, as the viewer's safety panel shows it (#n, 1-based over all findings). */
  index: number;
  missing: string;
  reviewer: string | null;
  reviewedAt: string | null;
  note: string | null;
  evidenceUrl: string | null;
};

export type SafetyReportSummary = {
  status: SafetyCheck['status'];
  checkedAt: string;
  people: number;
  compliant: number;
  violations: SafetyReportViolation[];
  awaiting: number;
  notJudgeable: number;
  missed: number;
  viewsUnchecked: number;
  /** Plain-language reasons this check cannot be read as "all clear". Empty when it can. */
  caveats: string[];
};

function missingPpe(f: SafetyFinding, check: SafetyCheck): string {
  const parts: string[] = [];
  if (check.rules.hard_hat && f.hard_hat === 'no') parts.push('no hard hat');
  if (check.rules.vest && f.vest === 'no') parts.push('no hi-vis vest');
  // A person the AI called compliant and a reviewer corrected: the reason says what was missing.
  if (f.review_reason === 'wrong_hard_hat' && !parts.includes('no hard hat')) parts.push('no hard hat');
  if (f.review_reason === 'wrong_vest' && !parts.includes('no hi-vis vest')) parts.push('no hi-vis vest');
  if (parts.length) return parts.join(', ');
  return f.review_note?.trim() ? 'PPE issue confirmed by a reviewer (see note)' : 'PPE issue confirmed by a reviewer';
}

export function summariseSafetyCheck(check: SafetyCheck): SafetyReportSummary {
  const s: SafetyReportSummary = {
    status: check.status,
    checkedAt: check.finished_at ?? check.started_at,
    people: 0,
    compliant: 0,
    violations: [],
    awaiting: 0,
    notJudgeable: 0,
    missed: 0,
    viewsUnchecked: check.views_unchecked.length,
    caveats: [],
  };
  check.findings.forEach((f, i) => {
    const outcome = safetyOutcome(f);
    if (!outcome) return;
    if (outcome !== 'missed') s.people += 1;
    if (outcome === 'compliant') s.compliant += 1;
    else if (outcome === 'awaiting') s.awaiting += 1;
    else if (outcome === 'not_judgeable') s.notJudgeable += 1;
    else if (outcome === 'missed') s.missed += 1;
    else if (outcome === 'violation') {
      s.violations.push({
        index: i + 1,
        missing: missingPpe(f, check) + (f.activity ? ` (activity: ${f.activity})` : ''),
        reviewer: f.reviewed_by_username,
        reviewedAt: f.reviewed_at,
        note: f.review_note,
        evidenceUrl: f.evidence_url,
      });
    }
  });
  if (check.status === 'running') s.caveats.push('The check was still running when this report was issued.');
  if (check.status === 'failed') s.caveats.push('The check did not finish, so its results are not complete.');
  if (s.awaiting) s.caveats.push(`${s.awaiting} flagged ${s.awaiting === 1 ? 'person has' : 'people have'} not been reviewed yet.`);
  if (s.notJudgeable) s.caveats.push(`${s.notJudgeable} ${s.notJudgeable === 1 ? 'person was' : 'people were'} too small or hidden to check.`);
  if (s.missed) s.caveats.push(`A reviewer marked ${s.missed} ${s.missed === 1 ? 'person' : 'people'} the AI did not find, so their hard hat and hi-vis were not checked.`);
  if (s.viewsUnchecked) s.caveats.push(`${s.viewsUnchecked} part${s.viewsUnchecked === 1 ? '' : 's'} of the panorama could not be checked.`);
  return s;
}
