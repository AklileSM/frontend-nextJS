import type {
  ApiPayloadSchedules,
  ApiPayloadSetupAccess,
  ApiPayloadSetupAction,
  ApiPayloadSetupStep,
} from '@/types/api';
import { getJson } from './core';

const base = (robotId: string) => `/robots/${encodeURIComponent(robotId)}/payload-setup`;
const inProject = (projectId: string) => `project_id=${encodeURIComponent(projectId)}`;

export function getPayloadSetupAccess(robotId: string, projectId: string): Promise<ApiPayloadSetupAccess> {
  return getJson<ApiPayloadSetupAccess>(`${base(robotId)}?${inProject(projectId)}`);
}

export function startPayloadSetupStep(
  robotId: string,
  projectId: string,
  action: ApiPayloadSetupAction,
  params: Record<string, unknown>,
): Promise<ApiPayloadSetupStep> {
  return getJson<ApiPayloadSetupStep>(base(robotId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, action, params }),
  });
}

export function getPayloadSetupStep(robotId: string, projectId: string, stepId: string): Promise<ApiPayloadSetupStep> {
  return getJson<ApiPayloadSetupStep>(`${base(robotId)}/${encodeURIComponent(stepId)}?${inProject(projectId)}`);
}

export function cancelPayloadSetupStep(robotId: string, projectId: string, stepId: string): Promise<ApiPayloadSetupStep> {
  return getJson<ApiPayloadSetupStep>(
    `${base(robotId)}/${encodeURIComponent(stepId)}/cancel?${inProject(projectId)}`,
    { method: 'POST' },
  );
}

export function listSchedulesWithPayload(robotId: string, payloadId: string): Promise<ApiPayloadSchedules> {
  return getJson<ApiPayloadSchedules>(
    `/robots/${encodeURIComponent(robotId)}/payloads/${encodeURIComponent(payloadId)}/schedules`,
  );
}
