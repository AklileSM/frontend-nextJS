/** Project safety dashboard and alert counts (backend `app/api/safety_dashboard.py`).
 *  Numbers come from the latest finished check of each panorama. Compliance counts only people a
 *  reviewer or the AI decided; everything undecided is reported apart and marks a room incomplete. */
import type { ApiMediaFile } from '@/types/api';
import { getJson } from './core';
import type { SafetyAccuracy } from './safety';

export type SafetyCounts = {
  panoramas_checked: number;
  people: number;
  compliant: number;
  violations: number;
  awaiting_review: number;
  not_judgeable: number;
  missed_by_ai: number;
  views_unchecked: number;
  checks_failed: number;
  checks_running: number;
  /** compliant / (compliant + violations); null when nobody is decided yet */
  compliance: number | null;
  incomplete: boolean;
};

export type RoomSafety = SafetyCounts & {
  room_id: string;
  room_name: string;
  room_slug: string;
  last_capture_date: string | null;
};

export type DateSafety = SafetyCounts & { capture_date: string };

export type AwaitingFinding = {
  finding_id: string;
  check_id: string;
  ai_status: 'suspected' | 'uncertain';
  hard_hat: string | null;
  vest: string | null;
  reason: string | null;
  evidence_url: string | null;
  /** Where the person is in the panorama (degrees), to turn the viewer to them */
  lon: number;
  lat: number;
  /** What the AI says the person is doing, when the rulebook lists activities */
  activity: string | null;
  room_name: string;
  room_slug: string;
  capture_date: string;
  checked_at: string;
  file: ApiMediaFile;
};

export type SafetySummary = {
  project_id: string;
  project_slug: string;
  totals: SafetyCounts;
  rooms: RoomSafety[];
  by_date: DateSafety[];
  awaiting: AwaitingFinding[];
  accuracy: SafetyAccuracy[];
};

/** PPE compliance per room for one robot trip (BPMN 11 "Close mission and compute PPE compliance
 *  per room"). Computed when asked: the last stops are still being checked when the trip ends. */
export type MissionSafety = {
  mission_id: string;
  status: string;
  /** The schedule's name, when a schedule started the trip */
  name: string | null;
  capture_date: string;
  started_at: string | null;
  finished_at: string | null;
  trip_over: boolean;
  panoramas: number;
  panoramas_without_check: number;
  totals: SafetyCounts;
  rooms: RoomSafety[];
  /** Trip over, every check done, nothing awaiting or undecided */
  final: boolean;
};

export function getMissionSafety(projectId: string): Promise<MissionSafety[]> {
  return getJson<MissionSafety[]>(`/safety/projects/${encodeURIComponent(projectId)}/missions`);
}

export type SafetyAlerts = {
  project_id: string;
  /** People awaiting a reviewer (flagged or uncertain) */
  awaiting_review: number;
  /** Of those, how many the AI flagged as missing PPE */
  suspected: number;
  latest_at: string | null;
};

export function getSafetySummary(projectId: string): Promise<SafetySummary> {
  return getJson<SafetySummary>(`/safety/projects/${encodeURIComponent(projectId)}/summary`);
}

export function getSafetyAlerts(projectId: string): Promise<SafetyAlerts> {
  return getJson<SafetyAlerts>(`/safety/projects/${encodeURIComponent(projectId)}/alerts`);
}
