'use client';

/** "What to capture": one dropdown with everything the robot's payloads can make, the 360 image and
 *  3D scan included. Built from the payloads' manifests, so a new device shows up by itself. What
 *  can't be captured now is listed last, with the reason behind the "?". Chosen payloads that have
 *  settings get a short line below, opened with "Change". */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { InfoHint } from '@/components/ui/InfoHint';
import type { ApiRobotPayload, ApiRobotPayloadSetting, ApiRobotSummary } from '@/types/api';
import {
  activeSettings,
  captureChoices,
  defaultSelection,
  extraPayloadsOf,
  selectionProblems,
  settingSummary,
  type CaptureChoice,
  type PayloadSelection,
  type SettingValue,
} from '../_lib/payloadOrder';
import { formatCaptureOutputs, joinWords, type CaptureOutput } from '../_lib/missions';
import { deviceProblem } from '../_lib/robotWords';

type Props = {
  robot: ApiRobotSummary | null;
  captureOutputs: CaptureOutput[];
  extraPayloads: PayloadSelection[];
  onChange: (captureOutputs: CaptureOutput[], extraPayloads: PayloadSelection[]) => void;
};

/** The list gets a search box once it is longer than this. */
const SEARCH_FROM = 9;

/** "Video" -> "video", but "CO2 reading" stays. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function SettingInput({
  setting,
  value,
  onChange,
}: {
  setting: ApiRobotPayloadSetting;
  value: SettingValue | undefined;
  onChange: (value: SettingValue | '') => void;
}) {
  const id = useId(); // Two payloads can have a setting with the same key.
  const label = (
    <span className="text-[12px] text-ink-300">
      {setting.label}
      {setting.unit ? <span className="text-ink-400"> ({setting.unit})</span> : null}
      {!setting.has_default ? <span className="text-amber-300"> *</span> : null}
    </span>
  );
  if (setting.type === 'boolean') {
    return (
      <label className="flex items-center gap-2" title={setting.help ?? undefined}>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 rounded border-base-700 bg-base-950 text-amber-500"
        />
        {label}
      </label>
    );
  }
  const common = 'mt-1 w-full rounded-lg border border-base-700 bg-base-950 px-2 py-1.5 text-[13px] text-white outline-none focus:border-amber-500';
  return (
    <label htmlFor={id} className="block" title={setting.help ?? undefined}>
      {label}
      {setting.type === 'enum' ? (
        <select id={id} value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value)} className={common}>
          {!setting.has_default ? <option value="">Choose…</option> : null}
          {(setting.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={setting.type === 'string' ? 'text' : 'number'}
          inputMode={setting.type === 'string' ? undefined : 'decimal'}
          min={setting.min ?? undefined}
          max={setting.max ?? undefined}
          step={setting.step ?? (setting.type === 'integer' ? 1 : 'any')}
          value={value === undefined ? '' : String(value)}
          placeholder={setting.has_default ? undefined : 'required'}
          onChange={(e) => {
            const raw = e.target.value;
            if (setting.type === 'string' || raw === '') onChange(raw);
            else onChange(Number(raw));
          }}
          className={common}
        />
      )}
      {setting.help ? <span className="mt-0.5 block text-[11px] text-ink-400">{setting.help}</span> : null}
    </label>
  );
}

export function PayloadPicker({ robot, captureOutputs, extraPayloads, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [openSettings, setOpenSettings] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const choices = useMemo(() => captureChoices(robot), [robot]);
  const catalog = useMemo(() => extraPayloadsOf(robot), [robot]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const isChosen = (choice: CaptureChoice) => (
    choice.builtIn
      ? captureOutputs.includes(choice.builtIn)
      : extraPayloads.some((p) => p.id === choice.payloadId && p.outputs.includes(choice.outputId))
  );

  const updatePayload = (id: string, next: PayloadSelection | null) => {
    const rest = extraPayloads.filter((p) => p.id !== id);
    const order = (p: PayloadSelection) => catalog.findIndex((c) => c.id === p.id);
    onChange(captureOutputs, next ? [...rest, next].sort((a, b) => order(a) - order(b)) : rest);
  };

  const toggle = (choice: CaptureChoice) => {
    const { builtIn, payloadId, outputId } = choice;
    if (builtIn) {
      onChange(
        captureOutputs.includes(builtIn) ? captureOutputs.filter((o) => o !== builtIn) : [...captureOutputs, builtIn],
        extraPayloads,
      );
      return;
    }
    const payload = catalog.find((p) => p.id === payloadId);
    const current = extraPayloads.find((p) => p.id === payloadId);
    if (!payload) return;
    const wanted = current?.outputs.includes(outputId)
      ? current.outputs.filter((o) => o !== outputId)
      : payload.outputs.map((o) => o.id).filter((o) => o === outputId || current?.outputs.includes(o));
    updatePayload(payloadId, wanted.length ? { ...(current ?? defaultSelection(payload)), outputs: wanted } : null);
  };

  const summary = [
    ...(captureOutputs.length ? [formatCaptureOutputs(captureOutputs)] : []),
    ...extraPayloads.map((selection) => {
      const made = choices.filter((c) => c.payloadId === selection.id && !c.builtIn && selection.outputs.includes(c.outputId));
      const name = made[0]?.device ?? selection.id.replace(/_/g, ' ');
      return made.length ? `${joinWords(made.map((c, i) => (i ? lowerFirst(c.label) : c.label)))} from ${name}` : name;
    }),
  ].join(' + ');

  const words = query.trim().toLowerCase();
  const shown = words ? choices.filter((c) => `${c.label} ${c.device}`.toLowerCase().includes(words)) : choices;
  const ready = shown.filter((c) => !c.reason);
  const notReady = shown.filter((c) => c.reason);

  const row = (choice: CaptureChoice) => {
    const chosen = isChosen(choice);
    // Something unavailable that a saved schedule already orders can still be unticked.
    const locked = Boolean(choice.reason) && !chosen;
    return (
      <label
        key={choice.key}
        className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition ${
          locked ? 'cursor-not-allowed text-ink-400' : 'cursor-pointer text-ink-100 hover:bg-base-800'
        }`}
      >
        <input
          type="checkbox"
          checked={chosen}
          disabled={locked}
          onChange={() => toggle(choice)}
          className="h-4 w-4 shrink-0 rounded border-base-700 bg-base-950 text-amber-500 disabled:opacity-60"
        />
        <span className="min-w-0 flex-1 truncate">
          {choice.label}
          {!choice.hasViewer ? <span className="text-[11px] text-ink-400"> (download only)</span> : null}
        </span>
        <span className="max-w-[50%] truncate text-[12px] text-ink-400" title={choice.device}>{choice.device}</span>
        {choice.reason ? <InfoHint text={choice.reason} /> : null}
      </label>
    );
  };

  return (
    <div className="space-y-2">
      <div
        ref={root}
        className="relative"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open) return;
          event.nativeEvent.stopImmediatePropagation(); // Close the list, not the dialog around it.
          setOpen(false);
        }}
      >
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setOpen((current) => !current);
          }}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-base-700 bg-base-950 px-3 py-2.5 text-left text-[14px] transition hover:border-ink-400 disabled:opacity-70"
          aria-expanded={open}
        >
          <span className={`line-clamp-2 min-w-0 ${summary ? 'text-white' : 'text-ink-400'}`} title={summary || undefined}>
            {summary || 'Choose what to capture'}
          </span>
          <ChevronDown size={15} className={`shrink-0 text-ink-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open ? (
          <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-xl border border-base-700 bg-base-900 p-2 shadow-xl shadow-black/40">
            {choices.length >= SEARCH_FROM ? (
              <label className="mb-1 flex items-center gap-2 rounded-lg border border-base-700 bg-base-950 px-2.5 py-1.5 text-ink-400 focus-within:border-amber-500">
                <Search size={13} className="shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search data or device"
                  aria-label="Search data or device"
                  className="w-full bg-transparent text-[13px] text-white outline-none placeholder:text-ink-400"
                  autoFocus
                />
              </label>
            ) : null}
            <div className="max-h-64 overflow-y-auto">
              {ready.map(row)}
              {notReady.length ? (
                <p className="px-2.5 pb-1 pt-2 text-[11px] text-ink-400">Not available right now</p>
              ) : null}
              {notReady.map(row)}
              {!shown.length ? <p className="px-2.5 py-2 text-[13px] text-ink-400">Nothing matches.</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      {extraPayloads.map((selection) => {
        const payload = catalog.find((p) => p.id === selection.id);
        if (!payload) {
          // A saved order may name a payload whose driver has since been removed from the robot.
          return (
            <div key={selection.id} className="flex items-center gap-3 rounded-xl border border-amber-700/40 bg-amber-500/5 px-3 py-2.5 text-[12px]">
              <span className="text-amber-200">{selection.id.replace(/_/g, ' ')} is no longer on the robot.</span>
              <button
                type="button"
                onClick={() => updatePayload(selection.id, null)}
                className="ml-auto rounded-md border border-base-700 px-2 py-1 text-ink-200 transition hover:border-ink-400 hover:text-white"
              >
                Remove
              </button>
            </div>
          );
        }
        const settings = activeSettings(payload, selection);
        const problems = selectionProblems(payload, selection);
        const note = selection.outputs.some((o) => !payload.outputs.find((x) => x.id === o)?.has_viewer)
          ? payload.download_only_note
          : null;
        if (!settings.length && !problems.length && !note && payload.available) return null;
        const expanded = openSettings === payload.id || problems.length > 0;
        return (
          <div key={payload.id} className="rounded-xl border border-base-800 bg-base-950 px-3 py-2.5 text-[12px]">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-ink-100">{payload.name}</p>
                {!payload.available ? (
                  <p className="mt-0.5 flex items-center gap-1.5 text-amber-200">
                    Not available right now <InfoHint text={deviceProblem(payload.reason, 'Not available on the robot right now.')} />
                  </p>
                ) : null}
                {settings.length && !expanded ? (
                  <p className="mt-0.5 text-ink-400">
                    {settings.map((s) => settingSummary(s, selection.settings[s.key])).join(' · ')}
                  </p>
                ) : null}
              </div>
              {settings.length && !problems.length ? (
                <button
                  type="button"
                  onClick={() => setOpenSettings(expanded ? null : payload.id)}
                  aria-expanded={expanded}
                  className="shrink-0 text-ink-300 underline decoration-dotted underline-offset-2 transition hover:text-white"
                >
                  {expanded ? 'Done' : 'Change'}
                </button>
              ) : null}
            </div>
            {expanded && settings.length ? (
              <div className="mt-2 space-y-2">
                {settings.map((setting) => (
                  <SettingInput
                    key={setting.key}
                    setting={setting}
                    value={selection.settings[setting.key]}
                    onChange={(next) => {
                      const values = { ...selection.settings };
                      if (next === '') delete values[setting.key];
                      else values[setting.key] = next;
                      setOpenSettings(payload.id); // Stay open while the last problem is being fixed.
                      updatePayload(payload.id, { ...selection, settings: values });
                    }}
                  />
                ))}
              </div>
            ) : null}
            {note ? <p className="mt-1.5 text-[11px] leading-relaxed text-ink-400">{note}</p> : null}
            {problems.map((problem) => (
              <p key={problem} className="mt-1.5 text-[11px] text-amber-300">{problem}</p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** True when every chosen extra payload is complete. */
export function extrasReady(payloads: ApiRobotPayload[], value: PayloadSelection[]): boolean {
  return value.every((selection) => {
    const payload = payloads.find((p) => p.id === selection.id);
    return payload ? payload.available && selectionProblems(payload, selection).length === 0 : false;
  });
}
