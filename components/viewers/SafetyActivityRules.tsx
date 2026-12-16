'use client';

/**
 * Activities in the project's safety rulebook (BPMN 11 "Define safety rules: activities, required PPE,
 * example images"). Each activity names what a worker may be doing and the PPE it ADDS to the project's
 * baseline; it never removes a baseline rule, and a person whose activity the AI can't tell is held to the
 * baseline. With no activities, the check never asks what anyone is doing.
 *
 * Edits are kept as a draft and saved together (the rest of the rulebook saves on each click). Example
 * pictures are for people: they are shown here and are not sent to any AI model.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { plainSafetyError } from '@/lib/safetyWording';
import {
  addSafetyActivityExample,
  deleteSafetyActivityExample,
  listSafetyActivityExamples,
  type SafetyActivity,
  type SafetyActivityExample,
  type SafetyRules,
} from '@/services/api/safety';

const MAX_ACTIVITIES = 12;
const MAX_EXAMPLES = 4;

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function same(a: SafetyActivity[], b: SafetyActivity[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function SafetyActivityRules({ fileId, rules, disabled, onSave }: {
  fileId: string;
  rules: SafetyRules;
  disabled: boolean;
  onSave: (next: SafetyRules) => Promise<void>;
}) {
  const saved = useMemo(() => rules.activities ?? [], [rules.activities]);
  const [draft, setDraft] = useState<SafetyActivity[]>(saved);
  const [examples, setExamples] = useState<SafetyActivityExample[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);

  useEffect(() => setDraft(saved), [saved]);
  useEffect(() => {
    listSafetyActivityExamples(fileId).then(setExamples).catch(() => setExamples([]));
  }, [fileId]);

  const dirty = !same(draft, saved);
  const savedIds = new Set(saved.map((a) => a.id));
  const names = draft.map((a) => a.name.trim().toLowerCase());
  const problem = names.some((n) => !n) ? 'Every activity needs a name.'
    : new Set(names).size !== names.length ? 'Two activities have the same name.'
      : names.some((n) => n === 'other' || n === 'unclear') ? 'Please use another name than "Other" or "Unclear".'
        : '';

  const update = (id: string, patch: Partial<SafetyActivity>) =>
    setDraft((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await onSave({ ...rules, activities: draft.map((a) => ({ ...a, name: a.name.trim(), description: a.description.trim() })) });
      // pictures of a removed activity are deleted with it on the server
      setExamples((list) => list.filter((e) => draft.some((a) => a.id === e.activity_id)));
    } catch (e) {
      setError(plainSafetyError(e, 'Could not save the activities'));
    } finally {
      setBusy(false);
    }
  };

  const pickPicture = (activityId: string) => {
    uploadFor.current = activityId;
    fileInput.current?.click();
  };

  const upload = async (file: File | undefined) => {
    const activityId = uploadFor.current;
    if (!file || !activityId) return;
    setBusy(true);
    setError('');
    try {
      const added = await addSafetyActivityExample(fileId, activityId, file);
      setExamples((list) => [...list, added]);
    } catch (e) {
      setError(plainSafetyError(e, 'Could not add the picture'));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const removePicture = async (id: string) => {
    setBusy(true);
    try {
      await deleteSafetyActivityExample(id);
      setExamples((list) => list.filter((e) => e.id !== id));
    } catch (e) {
      setError(plainSafetyError(e, 'Could not remove the picture'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-base-800 pt-2">
      <div>
        <p className="text-[12px] font-medium text-white">Activities</p>
        <p className="text-[11px] leading-snug text-ink-300">
          Optional. Add work that needs extra protection, for example a hard hat when working at height. The rules
          above always apply to everyone.
        </p>
      </div>

      {draft.length ? (
        <ul className="space-y-2">
          {draft.map((a) => {
            const pics = examples.filter((e) => e.activity_id === a.id);
            const canAddPicture = savedIds.has(a.id) && !dirty && pics.length < MAX_EXAMPLES;
            return (
              <li key={a.id} className="space-y-1.5 rounded border border-base-800 bg-base-950/60 p-2">
                <div className="flex items-center gap-1.5">
                  <input value={a.name} maxLength={60} disabled={disabled || busy} placeholder="e.g. Working at height"
                    aria-label="Activity name" onChange={(e) => update(a.id, { name: e.target.value })}
                    className="min-w-0 flex-1 rounded border border-base-700 bg-base-950 px-1.5 py-0.5 text-[12px] text-white" />
                  <button type="button" disabled={disabled || busy} title="Remove this activity"
                    onClick={() => setDraft((list) => list.filter((x) => x.id !== a.id))}
                    className="rounded p-1 text-ink-300 hover:bg-base-800 hover:text-white disabled:opacity-50">
                    <Trash2 size={13} />
                  </button>
                </div>
                <input value={a.description} maxLength={200} disabled={disabled || busy}
                  placeholder="How to recognise it (optional), e.g. on a ladder or scaffold"
                  aria-label="Activity description" onChange={(e) => update(a.id, { description: e.target.value })}
                  className="w-full rounded border border-base-700 bg-base-950 px-1.5 py-0.5 text-[11px] text-ink-100" />
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-200">
                  <span className="text-ink-300">Also requires:</span>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={a.hard_hat} disabled={disabled || busy || rules.hard_hat}
                      onChange={(e) => update(a.id, { hard_hat: e.target.checked })} className="h-3 w-3 accent-amber-500" />
                    hard hat{rules.hard_hat ? ' (always required)' : ''}
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={a.vest} disabled={disabled || busy || rules.vest}
                      onChange={(e) => update(a.id, { vest: e.target.checked })} className="h-3 w-3 accent-amber-500" />
                    hi-vis{rules.vest ? ' (always required)' : ''}
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pics.map((e) => (
                    <span key={e.id} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={e.url} alt={`Example of ${a.name}`} className="h-12 w-12 rounded object-cover" />
                      <button type="button" disabled={disabled || busy} title="Remove this picture"
                        onClick={() => removePicture(e.id)}
                        className="absolute -right-1 -top-1 rounded-full bg-base-900 p-0.5 text-ink-200 hover:text-white">
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                  {pics.length < MAX_EXAMPLES ? (
                    <button type="button" disabled={disabled || busy || !canAddPicture} onClick={() => pickPicture(a.id)}
                      title={canAddPicture ? 'Add an example picture' : 'Save the activities first'}
                      className="inline-flex items-center gap-1 rounded border border-dashed border-base-600 px-1.5 py-1 text-[11px] text-ink-300 hover:text-white disabled:opacity-50">
                      <ImagePlus size={12} /> Example picture
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <input ref={fileInput} type="file" accept="image/*" className="hidden"
        onChange={(e) => upload(e.target.files?.[0])} />

      <div className="flex flex-wrap items-center gap-2">
        {draft.length < MAX_ACTIVITIES ? (
          <button type="button" disabled={disabled || busy}
            onClick={() => setDraft((list) => [...list, { id: newId(), name: '', description: '', hard_hat: false, vest: false }])}
            className="inline-flex items-center gap-1 rounded border border-base-700 px-2 py-0.5 text-[11px] text-white hover:border-ink-300 disabled:opacity-50">
            <Plus size={11} /> Add activity
          </button>
        ) : null}
        {dirty ? (
          <>
            <button type="button" disabled={disabled || busy || Boolean(problem)} onClick={save}
              className="rounded bg-amber-500 px-2 py-0.5 text-[11px] font-semibold text-base-950 hover:bg-amber-400 disabled:opacity-50">
              Save activities
            </button>
            <button type="button" disabled={busy} onClick={() => setDraft(saved)}
              className="text-[11px] text-ink-300 hover:text-white">
              Undo changes
            </button>
          </>
        ) : null}
      </div>
      {problem && dirty ? <p className="text-[11px] text-amber-200">{problem}</p> : null}
      {error ? <p className="text-[11px] text-red-200">{error}</p> : null}
    </div>
  );
}
