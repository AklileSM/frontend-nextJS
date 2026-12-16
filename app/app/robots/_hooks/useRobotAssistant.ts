'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { sendRobotAssistantMessage } from '@/services/api/robotAssistant';
import { cancelRobotMission } from '@/services/api/robots';
import type {
  RobotAssistantAction,
  RobotAssistantDraft,
  RobotAssistantEvent,
  RobotAssistantState,
} from '@/services/api/robotAssistant';
import type { ApiRobotCommand, ApiRobotMission } from '@/types/api';
import type { AssistantPage } from '@/components/assistant/assistantPages';
import { friendlyError } from '../_lib/friendlyError';
import { isActiveMissionStatus } from '../_lib/missions';
import { parseUtcTimestamp } from '../_lib/robotMap';

export type AssistantMessage = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  /** A line from the app itself ("Now on project X"), never sent to the assistant. */
  note?: boolean;
};

type Options = {
  projectSlug: string;
  /** The project's name, for the note shown when the chat moves to another project. */
  projectName?: string;
  robotId: string;
  /** The app page the chat is open on, so the assistant knows where "here" is. */
  page?: AssistantPage;
  /** What that page shows when a message is sent: the room or day on screen. */
  getView?: () => { room?: string; date?: string };
  connected: boolean;
  /** The robot's latest connect/disconnect command, to tell when one the assistant asked for fails. */
  latestCommand: ApiRobotCommand | null;
  missions: ApiRobotMission[];
  onAction: (action: RobotAssistantAction) => void;
  /** The route or schedule being built in the chat, so the page can show it filling in. */
  onDraft: (draft: RobotAssistantDraft | null) => void;
  /** Called with every assistant reply; `voice` says whether the request came by voice. */
  onReply?: (reply: string, voice: boolean) => void;
};

/* The messages the backend answers without waiting for a model (robot_assistant.py: _STOP_RE,
 * _QUESTION_RE, _CANCEL_RE and the short-cancel rule). Kept as a subset of those, so a stop sent
 * ahead of a pending reply is answered at once on the server too. */
const STOP_RE = /\b(stop|halt|abort|freeze)\b/i;
const CANCEL_RE = /^\s*(cancel|never ?mind|forget (it|that)|start over)\b/i;
const QUESTION_RE =
  /^\s*(what|what's|whats|how|how's|why|when|where|who|which)\b|^\s*(is|are|do|does|did|can|could|should|would|will|was|were|has|have)\s+(it|this|that|there|you|i|we|they|he|she|the|a|an|my|your|our|any|anything|something)\b/i;

/** A stop or a short cancel: sent straight away, ahead of anything still waiting for a reply. */
export function isUrgentStop(text: string, awaiting?: string | null): boolean {
  // While a schedule name is asked for, "stop" may be the name.
  if (awaiting === 'name') return false;
  if (STOP_RE.test(text) && !QUESTION_RE.test(text)) return true;
  return CANCEL_RE.test(text) && text.trim().split(/\s+/).length <= 3;
}

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Replies that only change what's on screen. One overtaken by a stop is dropped, never followed. */
const NAVIGATION_ACTIONS = new Set<RobotAssistantAction['type']>(['open_tab', 'open_page', 'open_file']);

/**
 * Holds the assistant conversation for the whole app (components/assistant/AssistantProvider).
 * It lives above the pages rather than in the chat panel so the conversation survives closing the
 * panel and moving between pages, and so it can follow up by itself: when a capture it started
 * finishes, or a connect/disconnect it asked for completes, it says so.
 */
export function useRobotAssistant({
  projectSlug,
  projectName,
  robotId,
  page,
  getView,
  connected,
  latestCommand,
  missions,
  onAction,
  onDraft,
  onReply,
}: Options) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const viewRef = useRef(getView);
  viewRef.current = getView;
  const [sending, setSending] = useState(false);
  /* One request at a time; anything sent meanwhile waits its turn instead of being dropped. A stop
   * is the exception: it goes out at once, so up to two requests can be on their way. */
  const busy = useRef(false);
  const inFlight = useRef(0);
  /* Bumped by a stop or a new chat. A reply to a request sent before that is stale: its state and
   * draft would undo the stop, so they are dropped. */
  const epoch = useRef(0);
  const lastStopEpoch = useRef(0);
  const queue = useRef<Array<{ text: string; voice: boolean; history: AssistantMessage[] }>>([]);
  const messagesRef = useRef<AssistantMessage[]>([]);
  messagesRef.current = messages;
  const stateRef = useRef<RobotAssistantState | null>(null);
  const nextId = useRef(1);
  const lastVoice = useRef(false);
  /* Things the assistant started and will report on when they finish. */
  const watchedMissions = useRef(new Set<string>());
  const pendingConnection = useRef<'connect' | 'disconnect' | null>(null);
  const connectRequestedAt = useRef(0);
  const callbacks = useRef({ onAction, onDraft, onReply });
  callbacks.current = { onAction, onDraft, onReply };
  /* Turns before this index belong to an earlier project or robot: shown, but not sent. */
  const historyStart = useRef(0);
  const projectNameRef = useRef(projectName);
  projectNameRef.current = projectName;

  const push = useCallback((message: Omit<AssistantMessage, 'id'>) => {
    const id = nextId.current++;
    setMessages((current) => [...current, { ...message, id }]);
  }, []);

  /* Cancels a capture that a reply overtaken by a stop had started. The endpoint is the robots
   * page's own and leaves a capture that already finished or is already stopping as it is. */
  const cancelLate = useCallback(
    async (missionId: string, voice: boolean) => {
      try {
        const mission = await cancelRobotMission(missionId);
        if (isActiveMissionStatus(mission.status) || mission.status === 'cancelled') {
          const text = 'That capture is cancelled, since you said stop.';
          push({ role: 'assistant', text });
          callbacks.current.onReply?.(text, voice);
        }
        callbacks.current.onAction({ type: 'mission_cancelled', mission_id: missionId });
      } catch (err) {
        const text = `I couldn't cancel that capture: ${err instanceof Error ? err.message : 'unknown error'}. Use the Stop button.`;
        push({ role: 'assistant', text, error: true });
        callbacks.current.onReply?.(text, voice);
      }
    },
    [push],
  );

  // A new project or robot is a new conversation. What was said stays on screen, with a note, but
  // none of it is sent along: it was about another project's waypoints and schedules.
  useEffect(() => {
    epoch.current += 1;
    queue.current = [];
    stateRef.current = null;
    watchedMissions.current.clear();
    pendingConnection.current = null;
    callbacks.current.onDraft(null);
    if (messagesRef.current.length === 0) return;
    const where = [projectNameRef.current || projectSlug, robotId].filter(Boolean).join(', robot ');
    const note = { id: nextId.current++, role: 'assistant' as const, text: `Now on ${where}. Starting fresh.`, note: true };
    messagesRef.current = [...messagesRef.current, note];
    historyStart.current = messagesRef.current.length;
    setMessages((current) => [...current, note]);
  }, [projectSlug, robotId]);

  const post = useCallback(
    async (
      message: string,
      voice: boolean,
      extra: { event?: RobotAssistantEvent; missionId?: string; history?: AssistantMessage[] } = {},
    ) => {
      if (!projectSlug || !robotId) {
        push({ role: 'assistant', text: 'Pick a project and a robot first.', error: true });
        return;
      }
      const sentIn = epoch.current;
      inFlight.current += 1;
      busy.current = true;
      setSending(true);
      try {
        const response = await sendRobotAssistantMessage({
          project_slug: projectSlug,
          robot_id: robotId,
          message,
          state: stateRef.current,
          timezone: browserTimezone(),
          robot_connected: connected,
          voice,
          event: extra.event,
          mission_id: extra.missionId,
          history: (extra.history ?? [])
            .filter((turn) => !turn.error && !turn.note)
            .slice(-8)
            .map(({ role, text }) => ({ role, text })),
          page,
          view_room: viewRef.current?.().room,
          view_date: viewRef.current?.().date,
        });
        if (sentIn !== epoch.current) {
          // Overtaken by a new chat or another project: nothing of it belongs in the new one.
          if (lastStopEpoch.current <= sentIn) return;
          // Overtaken by a stop. What it did still shows and refreshes the page, but its state and
          // draft are dropped, and anything it set moving is stopped as well.
          if (response.reply) push({ role: 'assistant', text: `Before you said stop: ${response.reply}` });
          const action = response.action;
          // Changing what's on screen after a stop would only surprise; that part is dropped.
          if (action && !NAVIGATION_ACTIONS.has(action.type)) {
            callbacks.current.onAction(action);
            // The capture it started may have reached the server after the stop did. Cancel that
            // capture by its id, so a newer one asked for since the stop is left alone.
            if (action.type === 'mission_started' && action.mission_id) void cancelLate(action.mission_id, voice);
          }
          return;
        }
        stateRef.current = response.state;
        callbacks.current.onDraft(response.draft);
        if (response.reply) {
          push({ role: 'assistant', text: response.reply });
          callbacks.current.onReply?.(response.reply, voice);
        }
        const action = response.action;
        if (action) {
          if (action.type === 'mission_started' && action.mission_id) watchedMissions.current.add(action.mission_id);
          if (action.type === 'robot_connecting') {
            pendingConnection.current = 'connect';
            connectRequestedAt.current = Date.now();
          }
          if (action.type === 'robot_disconnecting') pendingConnection.current = 'disconnect';
          callbacks.current.onAction(action);
        }
      } catch (err) {
        if (sentIn !== epoch.current) return;
        const text = err instanceof Error ? err.message : 'Could not reach the assistant.';
        push({ role: 'assistant', text, error: true });
        callbacks.current.onReply?.(text, voice);
      } finally {
        inFlight.current -= 1;
        busy.current = inFlight.current > 0;
        setSending(inFlight.current > 0);
      }
    },
    [cancelLate, connected, page, projectSlug, push, robotId],
  );

  /* A stop goes out at once instead of waiting behind a reply that may take a while (a large model
   * can take several seconds). Messages still waiting were said before it, so they are dropped. */
  const sendStop = useCallback(
    async (text: string, voice: boolean, history: AssistantMessage[]) => {
      epoch.current += 1;
      lastStopEpoch.current = epoch.current;
      const dropped = queue.current.length;
      queue.current = [];
      if (dropped) {
        push({
          role: 'assistant',
          text: `I didn't send your ${dropped === 1 ? 'last message' : `last ${dropped} messages`} because you said stop.`,
        });
      }
      await post(text, voice, { history });
    },
    [post, push],
  );

  const drain = useCallback(async () => {
    while (!busy.current && queue.current.length) {
      const next = queue.current.shift()!;
      await post(next.text, next.voice, { history: next.history });
    }
  }, [post]);

  const send = useCallback(
    async (text: string, { voice = false }: { voice?: boolean } = {}) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      lastVoice.current = voice;
      const history = messagesRef.current.slice(historyStart.current);
      push({ role: 'user', text: trimmed });
      if (isUrgentStop(trimmed, stateRef.current?.awaiting)) {
        await sendStop(trimmed, voice, history);
        return;
      }
      queue.current.push({ text: trimmed, voice, history });
      await drain();
    },
    [drain, push, sendStop],
  );

  // Messages sent while a reply was on its way go out as soon as it lands.
  useEffect(() => {
    if (!sending && queue.current.length) void drain();
  }, [drain, sending]);

  /* Only a failure of the connect the assistant asked for counts, never an older one. The
   * allowance covers clock skew between this browser and the backend. */
  const connectFailure = (() => {
    if (!latestCommand || latestCommand.kind !== 'connect' || latestCommand.status !== 'failed') return null;
    const created = parseUtcTimestamp(latestCommand.created_at) ?? 0;
    if (created < connectRequestedAt.current - 30000) return null;
    return friendlyError(latestCommand.detail) ?? 'the connection attempt failed';
  })();

  // A connect or disconnect the assistant asked for: report when it lands (or fails). A waiting
  // "connect first, then go" also starts its capture from here.
  useEffect(() => {
    const pending = pendingConnection.current;
    if (!pending || sending) return;
    if (pending === 'connect' && connected) {
      pendingConnection.current = null;
      void post('', lastVoice.current, { event: 'robot_connected' });
    } else if (pending === 'connect' && connectFailure) {
      pendingConnection.current = null;
      void post(connectFailure, lastVoice.current, { event: 'robot_connect_failed' });
    } else if (pending === 'disconnect' && !connected) {
      pendingConnection.current = null;
      void post('', lastVoice.current, { event: 'robot_disconnected' });
    }
  }, [connectFailure, connected, post, sending]);

  // A capture the assistant started: report how it ended.
  useEffect(() => {
    if (sending || watchedMissions.current.size === 0) return;
    const finished = missions.find(
      (mission) => watchedMissions.current.has(mission.id) && !isActiveMissionStatus(mission.status),
    );
    if (!finished) return;
    watchedMissions.current.delete(finished.id);
    void post('', lastVoice.current, { event: 'mission_finished', missionId: finished.id });
  }, [missions, post, sending]);

  const reset = useCallback(() => {
    epoch.current += 1;
    stateRef.current = null;
    queue.current = [];
    historyStart.current = 0;
    setMessages([]);
    callbacks.current.onDraft(null);
  }, []);

  /** Nothing under way: no question open, nothing queued or on its way, nothing to report on. */
  const idle = useCallback(
    () => !stateRef.current && queue.current.length === 0 && inFlight.current === 0
      && watchedMissions.current.size === 0 && pendingConnection.current === null,
    [],
  );

  return { messages, sending, send, reset, idle };
}
