'use client';

/** Order rows for payloads beyond the camera and LiDAR, built from their manifests: one row
 *  per payload with its outputs and a settings form, greyed out when it isn't available
 *  (the reason is behind the "?"), and the "kept for download" note when SiteScope can't display an output. */

import { InfoHint } from '@/components/ui/InfoHint';
import type { ApiRobotPayload, ApiRobotPayloadSetting } from '@/types/api';
import {
  activeSettings,
  defaultSelection,
  selectionProblems,
  type PayloadSelection,
  type SettingValue,
} from '../_lib/payloadOrder';

type Props = {
  payloads: ApiRobotPayload[];
  value: PayloadSelection[];
  onChange: (next: PayloadSelection[]) => void;
  /** Chosen payloads that are unavailable now can still be unticked (e.g. on a saved schedule). */
  compact?: boolean;
};

function SettingInput({
  setting,
  value,
  onChange,
}: {
  setting: ApiRobotPayloadSetting;
  value: SettingValue | undefined;
  onChange: (value: SettingValue | '') => void;
}) {
  const id = `payload-setting-${setting.key}`;
  const label = (
    <span className="text-[12px] text-ink-300">
      {setting.label}
      {setting.unit ? <span className="text-ink-500"> ({setting.unit})</span> : null}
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
      {setting.help ? <span className="mt-0.5 block text-[11px] text-ink-500">{setting.help}</span> : null}
    </label>
  );
}

export function PayloadPicker({ payloads, value, onChange }: Props) {
  // A saved order may name a payload whose driver has since been removed from the robot.
  const gone = value.filter((v) => !payloads.some((p) => p.id === v.id));
  if (!payloads.length && !gone.length) return null;

  const update = (id: string, next: PayloadSelection | null) => {
    const rest = value.filter((v) => v.id !== id);
    onChange(next ? [...rest, next].sort((a, b) => payloads.findIndex((p) => p.id === a.id) - payloads.findIndex((p) => p.id === b.id)) : rest);
  };

  return (
    <div className="mt-3 space-y-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-500">Other payloads</p>
      {payloads.map((payload) => {
        const selection = value.find((v) => v.id === payload.id) ?? null;
        const unavailable = !payload.available;
        const problems = selection ? selectionProblems(payload, selection) : [];
        return (
          <div
            key={payload.id}
            className={`rounded-xl border px-3 py-2.5 ${
              selection ? 'border-amber-500/40 bg-amber-500/5' : 'border-base-800 bg-base-950'
            } ${unavailable && !selection ? 'opacity-60' : ''}`}
          >
            <label className={`flex items-center gap-3 text-[13px] ${unavailable && !selection ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
              <input
                type="checkbox"
                checked={!!selection}
                disabled={unavailable && !selection}
                onChange={() => update(payload.id, selection ? null : defaultSelection(payload))}
                className="h-4 w-4 rounded border-base-700 bg-base-950 text-amber-500 disabled:opacity-60"
              />
              <span className="text-white">{payload.name}</span>
              {unavailable ? (
                <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-ink-500">
                  unavailable <InfoHint text={payload.reason || 'Not available on the robot right now.'} />
                </span>
              ) : null}
            </label>
            {selection ? (
              <div className="mt-2 space-y-2 pl-7">
                {payload.outputs.length > 1 ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {payload.outputs.map((output) => (
                      <label key={output.id} className="flex items-center gap-2 text-[12px] text-ink-200">
                        <input
                          type="checkbox"
                          checked={selection.outputs.includes(output.id)}
                          onChange={() => {
                            const outputs = selection.outputs.includes(output.id)
                              ? selection.outputs.filter((o) => o !== output.id)
                              : payload.outputs.map((o) => o.id).filter((o) => o === output.id || selection.outputs.includes(o));
                            update(payload.id, { ...selection, outputs });
                          }}
                          className="h-3.5 w-3.5 rounded border-base-700 bg-base-950 text-amber-500"
                        />
                        {output.label}
                        {!output.has_viewer ? <span className="text-[11px] text-ink-500">(download only)</span> : null}
                      </label>
                    ))}
                  </div>
                ) : null}
                {activeSettings(payload, selection).map((setting) => (
                  <SettingInput
                    key={setting.key}
                    setting={setting}
                    value={selection.settings[setting.key]}
                    onChange={(next) => {
                      const settings = { ...selection.settings };
                      if (next === '') delete settings[setting.key];
                      else settings[setting.key] = next;
                      update(payload.id, { ...selection, settings });
                    }}
                  />
                ))}
                {payload.download_only_note && selection.outputs.some((o) => !payload.outputs.find((x) => x.id === o)?.has_viewer) ? (
                  <p className="text-[11px] leading-relaxed text-ink-400">{payload.download_only_note}</p>
                ) : null}
                {problems.map((problem) => (
                  <p key={problem} className="text-[11px] text-amber-300">{problem}</p>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
      {gone.map((selection) => (
        <div key={selection.id} className="flex items-center gap-3 rounded-xl border border-amber-700/40 bg-amber-500/5 px-3 py-2.5 text-[12px]">
          <span className="text-amber-200">
            {selection.id.replace(/_/g, ' ')} is no longer on the robot.
          </span>
          <button
            type="button"
            onClick={() => onChange(value.filter((v) => v.id !== selection.id))}
            className="ml-auto rounded-md border border-base-700 px-2 py-1 text-ink-200 transition hover:border-ink-400 hover:text-white"
          >
            Remove
          </button>
        </div>
      ))}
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
