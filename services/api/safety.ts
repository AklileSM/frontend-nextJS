/** AI PPE safety check on 360° panoramas (backend `app/api/safety.py`).
 *  A run takes about a minute; start it, then poll `getSafetyCheck` until it is
 *  no longer `running`. Every non-compliant finding needs a person's review. */
import { apiFetch, getJson, parseApiError } from './core';

/** What a worker may be doing, and the PPE it adds to the project's baseline (never removes). */
export type SafetyActivity = {
  id: string;
  name: string;
  description: string;
  hard_hat: boolean;
  vest: boolean;
};

export type SafetyRules = {
  hard_hat: boolean;
  vest: boolean;
  show_hazards: boolean;
  /** Do red / orange coveralls with only a little reflective tape count as hi-vis on this project? */
  coloured_coveralls: 'ask' | 'yes' | 'no';
  /** Empty: the AI never asks what anyone is doing */
  activities?: SafetyActivity[];
};

/** An example picture of a rulebook activity, for people (not sent to any AI model). */
export type SafetyActivityExample = {
  id: string;
  activity_id: string;
  url: string;
  uploaded_by_username: string | null;
  created_at: string;
};

/** What the AI said. `dismissed_by_ai` = the second look said it is not a person;
 *  `not_judgeable` = head and body hidden or too small; `missed_by_ai` = a reviewer marked a person the AI missed. */
export type SafetyAiStatus = 'suspected' | 'uncertain' | 'compliant' | 'dismissed_by_ai' | 'hazard'
  | 'not_judgeable' | 'missed_by_ai';
/** Why a reviewer says the AI was wrong. */
export type SafetyReviewReason = 'not_a_person' | 'wrong_hard_hat' | 'wrong_vest' | 'duplicate' | 'other';
export type SafetyReviewStatus = 'open' | 'confirmed' | 'dismissed';

export type SafetyFinding = {
  id: string;
  kind: 'person' | 'hazard';
  ai_status: SafetyAiStatus;
  hard_hat: string | null;
  vest: string | null;
  hazard_type: string | null;
  description: string | null;
  reason: string | null;
  /** Viewer heading / elevation in degrees (0, 0 = centre of the panorama image). */
  lon: number;
  lat: number;
  size_deg: number;
  /** Box edge on the sphere as [lon, lat] pairs. */
  outline: [number, number][];
  evidence_url: string | null;
  review_status: SafetyReviewStatus | null;
  review_note: string | null;
  reviewed_by_username: string | null;
  reviewed_at: string | null;
  /** The review was made on an earlier run of the check on this panorama and kept. */
  review_carried_over: boolean;
  review_reason: SafetyReviewReason | 'missed' | null;
  annotation_id: string | null;
  /** The cloud master's opinion when this person was sent to it (backend services/safety_master.py). */
  second_opinion?: SafetySecondOpinion | null;
  /** What the AI says the person is doing (a rulebook activity), when the rulebook lists activities */
  activity?: string | null;
};

/** What the cloud second opinion said about one person, next to the local judge's result. */
export type SafetySecondOpinion = {
  model: string;
  sent_because: 'flagged' | 'uncertain' | 'spot_check';
  verdict: 'agrees' | 'disagrees' | 'caught_miss' | 'says_violation' | 'says_ok' | 'unclear' | 'no_answer';
  head?: string;
  clothing?: string;
  close_up?: string | null;
  hard_hat?: string;
  vest?: string;
  local: { status: string; hard_hat: string | null; vest: string | null };
};

export type SafetyCheck = {
  id: string;
  file_id: string;
  status: 'running' | 'done' | 'failed';
  model: string;
  rules: SafetyRules;
  views_total: number;
  views_done: number;
  views_unchecked: string[];
  error: string | null;
  seconds: number | null;
  started_at: string;
  finished_at: string | null;
  findings: SafetyFinding[];
};

async function sendJson<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await parseApiError(response));
  return response.json() as Promise<T>;
}

export function getLatestSafetyCheck(fileId: string): Promise<SafetyCheck | null> {
  return getJson<SafetyCheck | null>(`/safety/files/${encodeURIComponent(fileId)}/checks/latest`);
}

export function getSafetyCheck(checkId: string): Promise<SafetyCheck> {
  return getJson<SafetyCheck>(`/safety/checks/${encodeURIComponent(checkId)}`);
}

export function startSafetyCheck(fileId: string): Promise<SafetyCheck> {
  return sendJson<SafetyCheck>(`/safety/files/${encodeURIComponent(fileId)}/checks`, 'POST', {});
}

export function reviewSafetyFinding(
  findingId: string,
  reviewStatus: SafetyReviewStatus,
  note?: string,
  reason?: SafetyReviewReason | null,
): Promise<SafetyFinding> {
  return sendJson<SafetyFinding>(`/safety/findings/${encodeURIComponent(findingId)}`, 'PATCH', {
    review_status: reviewStatus,
    note: note || null,
    reason: reason || null,
  });
}

/** Mark a person the AI did not find (one click on the panorama). */
export function reportMissedPerson(checkId: string, lon: number, lat: number): Promise<SafetyFinding> {
  return sendJson<SafetyFinding>(`/safety/checks/${encodeURIComponent(checkId)}/missed`, 'POST', { lon, lat });
}

export async function deleteMissedPerson(findingId: string): Promise<void> {
  const response = await apiFetch(`/safety/findings/${encodeURIComponent(findingId)}/missed`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await parseApiError(response));
}

/** How often the AI was right on this project, from reviews only (one row per pipeline / model). */
export type SafetyAccuracy = {
  model: string;
  checks: number;
  people_found: number;
  reviewed: number;
  ai_right: number;
  ai_wrong: number;
  sent_to_person: number;
  missed_reported: number;
  wrong_reasons: Record<string, number>;
  /** Cloud second opinion: people it judged, agreements / disagreements with a local flag, misses it caught,
   * and, where they disagreed and a person reviewed it, who was right. */
  second_opinions?: number;
  master_agreed?: number;
  master_disagreed?: number;
  master_caught?: number;
  local_right?: number;
  master_right?: number;
};

export function getSafetyAccuracy(fileId: string): Promise<SafetyAccuracy[]> {
  return getJson<SafetyAccuracy[]>(`/safety/files/${encodeURIComponent(fileId)}/accuracy`);
}

export function getSafetyRulesForFile(fileId: string): Promise<SafetyRules> {
  return getJson<SafetyRules>(`/safety/files/${encodeURIComponent(fileId)}/rules`);
}

export function putSafetyRulesForFile(fileId: string, rules: SafetyRules): Promise<SafetyRules> {
  return sendJson<SafetyRules>(`/safety/files/${encodeURIComponent(fileId)}/rules`, 'PUT', rules);
}

export function listSafetyActivityExamples(fileId: string): Promise<SafetyActivityExample[]> {
  return getJson<SafetyActivityExample[]>(`/safety/files/${encodeURIComponent(fileId)}/examples`);
}

export async function addSafetyActivityExample(fileId: string, activityId: string, file: File): Promise<SafetyActivityExample> {
  const form = new FormData();
  form.append('file', file);
  const response = await apiFetch(
    `/safety/files/${encodeURIComponent(fileId)}/activities/${encodeURIComponent(activityId)}/examples`,
    { method: 'POST', body: form },
  );
  if (!response.ok) throw new Error(await parseApiError(response));
  return (await response.json()) as SafetyActivityExample;
}

export async function deleteSafetyActivityExample(exampleId: string): Promise<void> {
  const response = await apiFetch(`/safety/examples/${encodeURIComponent(exampleId)}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await parseApiError(response));
}
