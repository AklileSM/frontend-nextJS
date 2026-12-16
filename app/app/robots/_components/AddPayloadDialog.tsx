'use client';

/** "Add payload": set up a device plugged into the robot without logging in to the robot.
 *
 *  The robot looks for devices, the person picks one and says what comes out of it, the robot takes
 *  one trial capture, and saving makes it orderable at once. Every step is done and checked by
 *  the robot (robot/payload_setup.py). */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, FolderOpen, Gauge, Loader2, Plus, Radio, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Modal';
import {
  BAUD_RATES,
  CATEGORY_LABELS,
  FILE_CATEGORIES,
  StepCancelled,
  USES,
  cleanEntry,
  entryProblem,
  makesImages,
  runSetupStep,
  serialName,
  slug,
  type DeviceEntry,
  type FoundTopic,
  type ListenResult,
  type Reading,
  type ReadingUse,
  type SaveResult,
  type ScanResult,
  type TestResult,
  type TopicEntry,
} from '../_lib/payloadSetup';

const INPUT =
  'mt-1 w-full rounded-lg border border-base-700 bg-base-950 px-2 py-1.5 text-[13px] text-white outline-none focus:border-amber-500';
const SMALL_BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-base-700 px-2.5 py-1 text-[12px] text-ink-200 transition hover:border-base-600 disabled:opacity-50';

type Props = {
  robotId: string;
  projectId: string;
  /** A device added here before, to change it; null to add a new one. */
  changeId: string | null;
  onClose: () => void;
  onSaved: () => void;
};

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-[12px] text-ink-300">{label}</span>
      {children}
      {hint ? <span className="mt-0.5 block text-[11px] text-ink-500">{hint}</span> : null}
    </label>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12px] text-amber-200">
      <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}

function UseSelect({ value, onChange }: { value: ReadingUse | undefined; onChange: (value: ReadingUse) => void }) {
  return (
    <Field label="Keep the">
      <select value={value ?? 'average'} onChange={(e) => onChange(e.target.value as ReadingUse)} className={INPUT}>
        {USES.map((use) => <option key={use} value={use}>{use}</option>)}
      </select>
    </Field>
  );
}

/* ------------------------------------------------------------------ choosing */

function FoundRow({ icon, title, detail, onPick, disabled }: {
  icon: ReactNode; title: string; detail: string; onPick: () => void; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-xl border border-base-800 bg-base-950 px-3 py-2.5 text-left transition hover:border-amber-500/50 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="text-ink-400">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] text-white">{title}</span>
        <span className="block break-words text-[11px] text-ink-500">{detail}</span>
      </span>
    </button>
  );
}

function ChooseDevice({ found, onPick }: { found: ScanResult; onPick: (entry: DeviceEntry) => void }) {
  return (
    <div className="space-y-4">
      <section>
        <h3 className="mb-1.5 text-[12px] font-medium text-ink-300">Cameras</h3>
        <div className="space-y-2">
          {found.cameras.map((camera) => (
            <FoundRow
              key={camera.path}
              icon={<Camera size={16} />}
              title={camera.name}
              detail={camera.pick ? 'USB camera: photos and video' : "The robot can't tell this camera apart from another one like it. Unplug the other one."}
              disabled={!camera.pick}
              onPick={() => onPick({ driver: 'usb_camera', name: camera.name, ...camera.pick })}
            />
          ))}
          {!found.cameras.length ? <p className="text-[12px] text-ink-500">No USB camera found. The 360 camera is already set up, so it isn&apos;t listed.</p> : null}
        </div>
      </section>
      <section>
        <h3 className="mb-1.5 text-[12px] font-medium text-ink-300">Sensors on a USB or serial cable</h3>
        <div className="space-y-2">
          {found.serial.map((item) => (
            <FoundRow
              key={item.port}
              icon={<Gauge size={16} />}
              title={serialName(item.port)}
              detail="Prints its readings as text"
              onPick={() => onPick({ driver: 'serial_sensor', name: '', port: item.port, baud: 9600, readings: [] })}
            />
          ))}
          {found.serial.length ? (
            <p className="text-[11px] text-ink-500">Pick only the sensor you plugged in: the robot&apos;s own parts can be in this list too.</p>
          ) : <p className="text-[12px] text-ink-500">No serial device found.</p>}
        </div>
      </section>
      <section>
        <h3 className="mb-1.5 text-[12px] font-medium text-ink-300">Other ways a device can connect</h3>
        <div className="space-y-2">
          <FoundRow
            icon={<Radio size={16} />}
            title="It publishes on ROS"
            detail={found.topics_problem ?? `${found.topics.length} topic${found.topics.length === 1 ? '' : 's'} on the robot now`}
            disabled={!found.topics.length}
            onPick={() => onPick({ driver: 'ros_topic', name: '', topics: [] })}
          />
          <FoundRow
            icon={<FolderOpen size={16} />}
            title="It saves files in a folder on the robot"
            detail="New files are collected at each stop"
            onPick={() => onPick({ driver: 'watched_folder', name: '', folder: '', files: [{ pattern: '*', category: 'download only', label: '' }] })}
          />
        </div>
      </section>
      <p className="text-[12px] text-ink-500">
        Can&apos;t see it? Plug it in, switch it on and press Look again. A device that only works with its maker&apos;s own
        software needs that software on the robot first.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ details per kind of device */

type EditorProps = { entry: DeviceEntry; onChange: (next: DeviceEntry) => void };

function SerialEditor({ entry, onChange, onListen, listening }: EditorProps & {
  onListen: (port: string, baud: number) => Promise<ListenResult | null>;
  listening: boolean;
}) {
  const [heard, setHeard] = useState<ListenResult | null>(null);
  const readings = entry.readings ?? [];
  const setReadings = (next: Reading[]) => onChange({ ...entry, readings: next });
  const sameSource = (a: Reading, b: { field?: string; column?: number }) => a.field === b.field && a.column === b.column;
  const sourceOf = (item: { field?: string; column?: number }) =>
    item.field ? `“${item.field}”` : item.column ? `value ${item.column} on the line` : 'the first number on the line';

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <div className="w-40">
          <Field label="Speed (baud)">
            <select value={entry.baud ?? 9600} onChange={(e) => onChange({ ...entry, baud: Number(e.target.value) })} className={INPUT}>
              {BAUD_RATES.map((rate) => <option key={rate} value={rate}>{rate}</option>)}
            </select>
          </Field>
        </div>
        <button
          type="button"
          disabled={listening}
          onClick={() => void onListen(entry.port ?? '', entry.baud ?? 9600).then((result) => result && setHeard(result))}
          className={`${SMALL_BUTTON} mb-0.5 py-1.5`}
        >
          {listening ? <Loader2 size={13} className="animate-spin" /> : <Radio size={13} />} Listen to it
        </button>
      </div>
      <p className="text-[11px] text-ink-500">The speed is in the sensor&apos;s manual; 9600 and 115200 are the most common.</p>
      {heard ? (
        heard.lines.length ? (
          <div>
            <p className="text-[12px] text-ink-300">It sent:</p>
            <pre className="mt-1 max-h-24 overflow-auto rounded-lg border border-base-800 bg-base-950 px-3 py-2 font-mono text-[11px] text-ink-200">{heard.lines.join('\n')}</pre>
            {heard.suggestions.length ? (
              <div className="mt-2">
                <p className="text-[12px] text-ink-300">Which of these do you want to keep?</p>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">
                  {heard.suggestions.map((item) => (
                    <label key={item.field ?? item.column} className="flex items-center gap-2 text-[12px] text-ink-200">
                      <input
                        type="checkbox"
                        checked={readings.some((r) => sameSource(r, item))}
                        onChange={(e) =>
                          setReadings(
                            e.target.checked
                              ? [...readings, { measurement: slug(item.field ?? ''), unit: '', use: 'average', ...(item.field ? { field: item.field } : { column: item.column }) }]
                              : readings.filter((r) => !sameSource(r, item)),
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-base-700 bg-base-950 text-amber-500"
                      />
                      {item.field ?? `Value ${item.column}`} <span className="text-ink-500">(now {item.example})</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : <Problem text="There are no numbers in that. If it looks like nonsense, try another speed." />}
          </div>
        ) : <Problem text="It sent nothing. Try another speed. A sensor that waits to be asked can't be set up here yet." />
      ) : null}
      {readings.map((reading, index) => {
        const update = (change: Partial<Reading>) => setReadings(readings.map((r, i) => (i === index ? { ...r, ...change } : r)));
        return (
          <div key={reading.field ?? reading.column ?? index} className="rounded-xl border border-base-800 bg-base-950/60 p-3">
            <p className="mb-1 text-[12px] text-ink-400">Reading from {sourceOf(reading)}</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Name"><input value={reading.measurement} onChange={(e) => update({ measurement: e.target.value })} placeholder="co2" className={INPUT} /></Field>
              <Field label="Unit"><input value={reading.unit ?? ''} onChange={(e) => update({ unit: e.target.value })} placeholder="ppm" className={INPUT} /></Field>
              <UseSelect value={reading.use} onChange={(use) => update({ use })} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TopicEditor({ entry, onChange, topics }: EditorProps & { topics: FoundTopic[] }) {
  const [filter, setFilter] = useState('');
  const chosen = entry.topics ?? [];
  const setTopics = (next: TopicEntry[]) => onChange({ ...entry, topics: next });
  const known = new Map(topics.map((t) => [t.topic, t]));
  // A saved device may use a topic that nothing publishes right now: it stays in the list.
  const all = [...topics, ...chosen.filter((c) => !known.has(c.topic)).map((c) => ({ topic: c.topic, type: 'not published now', categories: [c.category] }))];
  const shown = all.filter((t) => `${t.topic} ${t.type}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-3">
      <Field label="Topics">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search topics" className={INPUT} />
      </Field>
      <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-base-800 bg-base-950 p-2">
        {shown.map((topic) => (
          <label key={topic.topic} className="flex items-center gap-2 text-[12px] text-ink-200">
            <input
              type="checkbox"
              checked={chosen.some((c) => c.topic === topic.topic)}
              onChange={(e) =>
                setTopics(
                  e.target.checked
                    ? [...chosen, { topic: topic.topic, category: topic.categories[0], ...(topic.categories[0] === 'measurements' ? { field: (topic as FoundTopic).fields?.[0] } : {}) }]
                    : chosen.filter((c) => c.topic !== topic.topic),
                )
              }
              className="h-3.5 w-3.5 rounded border-base-700 bg-base-950 text-amber-500"
            />
            <span className="break-all">{topic.topic}</span> <span className="ml-auto shrink-0 text-[11px] text-ink-500">{topic.type.split('/').pop()}</span>
          </label>
        ))}
        {!shown.length ? <p className="text-[12px] text-ink-500">No topic fits.</p> : null}
      </div>
      {chosen.map((item) => {
        const update = (change: Partial<TopicEntry>) => setTopics(chosen.map((c) => (c.topic === item.topic ? { ...c, ...change } : c)));
        const info = known.get(item.topic);
        const categories = info?.categories ?? [item.category];
        return (
          <div key={item.topic} className="rounded-xl border border-base-800 bg-base-950/60 p-3">
            <p className="mb-1 break-all text-[12px] text-ink-400">{item.topic}</p>
            <div className="grid grid-cols-2 gap-2">
              <Field label="What is it?">
                <select
                  value={item.category}
                  onChange={(e) =>
                    // Each kind has its own fields, so start clean.
                    setTopics(chosen.map((c) => (c.topic === item.topic
                      ? { topic: c.topic, category: e.target.value, ...(e.target.value === 'measurements' ? { field: info?.fields?.[0] } : {}) }
                      : c)))
                  }
                  className={INPUT}
                >
                  {categories.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
                </select>
              </Field>
              {item.category === 'measurements' ? (
                <>
                  <Field label="Name"><input value={item.measurement ?? ''} onChange={(e) => update({ measurement: e.target.value })} placeholder="sound_level" className={INPUT} /></Field>
                  <Field label="Number in the message">
                    {info?.fields?.length ? (
                      <select value={item.field ?? ''} onChange={(e) => update({ field: e.target.value })} className={INPUT}>
                        {[...new Set([...(item.field ? [item.field] : []), ...info.fields])].map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    ) : <input value={item.field ?? ''} onChange={(e) => update({ field: e.target.value })} placeholder="data" className={INPUT} />}
                  </Field>
                  <Field label="Unit"><input value={item.unit ?? ''} onChange={(e) => update({ unit: e.target.value })} placeholder="dB" className={INPUT} /></Field>
                  <UseSelect value={item.use} onChange={(use) => update({ use })} />
                </>
              ) : (
                <Field label="Call it"><input value={item.label ?? ''} onChange={(e) => update({ label: e.target.value })} placeholder="acoustic image" className={INPUT} /></Field>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FolderEditor({ entry, onChange, found }: EditorProps & { found: ScanResult }) {
  const files = entry.files ?? [];
  const setFiles = (next: NonNullable<DeviceEntry['files']>) => onChange({ ...entry, files: next });
  const suggested = found.new_folders_in ? `${found.new_folders_in}/${slug(entry.name) || 'my_device'}` : null;
  return (
    <div className="space-y-3">
      <Field label="Folder it saves to" hint={`It must be inside ${found.folder_roots.join(' or ')}. Set the device's own program to save there.`}>
        <input list="payload-folders" value={entry.folder ?? ''} onChange={(e) => onChange({ ...entry, folder: e.target.value })} placeholder={suggested ?? found.folders[0] ?? ''} className={INPUT} />
        <datalist id="payload-folders">{found.folders.map((folder) => <option key={folder} value={folder} />)}</datalist>
      </Field>
      {!entry.folder && suggested ? (
        <button type="button" onClick={() => onChange({ ...entry, folder: suggested })} className={SMALL_BUTTON}>
          <Plus size={13} /> <span className="break-all">Use a new folder: {suggested}</span>
        </button>
      ) : null}
      <p className="text-[12px] text-ink-300">Which files, and what are they? The first line that fits a file is used.</p>
      {files.map((rule, index) => {
        const update = (change: Partial<(typeof files)[number]>) => setFiles(files.map((f, i) => (i === index ? { ...f, ...change } : f)));
        return (
          <div key={index} className="grid grid-cols-[1fr_1.3fr_1.5fr_auto] items-end gap-2">
            <Field label="Files"><input value={rule.pattern} onChange={(e) => update({ pattern: e.target.value })} placeholder="*.png" className={INPUT} /></Field>
            <Field label="What are they?">
              <select value={rule.category} onChange={(e) => update({ category: e.target.value })} className={INPUT}>
                {FILE_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </Field>
            <Field label="Call them"><input value={rule.label ?? ''} onChange={(e) => update({ label: e.target.value })} placeholder="radar picture" className={INPUT} /></Field>
            <button type="button" aria-label="Remove this line" disabled={files.length === 1} onClick={() => setFiles(files.filter((_, i) => i !== index))} className="mb-1.5 text-ink-500 hover:text-red-300 disabled:opacity-30"><Trash2 size={14} /></button>
          </div>
        );
      })}
      {files.length < 8 ? (
        // New lines go first: "*" at the end catches the rest.
        <button type="button" onClick={() => setFiles([{ pattern: '*.', category: 'image', label: '' }, ...files])} className={SMALL_BUTTON}><Plus size={13} /> Another kind of file</button>
      ) : null}
    </div>
  );
}

function MountEditor({ entry, onChange }: EditorProps) {
  const mount = entry.mount;
  const set = (key: keyof NonNullable<DeviceEntry['mount']>, raw: string) =>
    mount && onChange({ ...entry, mount: { ...mount, [key]: raw === '' ? Number.NaN : Number(raw) } });
  return (
    <div className="rounded-xl border border-base-800 bg-base-950/60 p-3">
      <label className="flex items-center gap-2 text-[12px] text-ink-200">
        <input
          type="checkbox"
          checked={!!mount}
          onChange={(e) => onChange({ ...entry, mount: e.target.checked ? { yaw_deg: 0, pitch_deg: 0, hfov_deg: 60, vfov_deg: 45 } : undefined })}
          className="h-3.5 w-3.5 rounded border-base-700 bg-base-950 text-amber-500"
        />
        Lay its pictures over the 360 photo
      </label>
      {mount ? (
        <>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {([['hfov_deg', 'View width (°)'], ['vfov_deg', 'View height (°)'], ['yaw_deg', 'Turned left (°)'], ['pitch_deg', 'Tilted up (°)']] as const).map(([key, label]) => (
              <Field key={key} label={label}>
                <input type="number" value={Number.isFinite(mount[key]) ? mount[key] : ''} onChange={(e) => set(key, e.target.value)} className={INPUT} />
              </Field>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-ink-500">The view is in the device&apos;s data sheet. Turn and tilt are measured from the 360 camera&apos;s front; use minus for right and down.</p>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ the trial capture */

function TestClip({ clip, label }: { clip: { type: string; data: string }; label: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    // A blob address, because Safari doesn't play videos from a data: address.
    const bytes = Uint8Array.from(atob(clip.data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: clip.type }));
    element.src = url;
    return () => {
      element.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [clip]);
  return <video ref={video} controls muted playsInline preload="auto" aria-label={label} className="mb-1 max-h-56 rounded-lg border border-base-800" />;
}

function TestOutcome({ result }: { result: TestResult }) {
  return (
    <section aria-label="Test result" className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
      <p className="flex items-center gap-2 text-[13px] text-emerald-200"><CheckCircle2 size={15} /> The capture worked. Check that it looks right:</p>
      {result.measurements.length ? (
        <ul className="text-[13px] text-white">
          {result.measurements.map((m) => <li key={m.name}>{m.name.replace(/_/g, ' ')}: {m.value.toLocaleString(undefined, { maximumFractionDigits: 3 })} {m.unit ?? ''}</li>)}
        </ul>
      ) : null}
      {result.files.map((file, index) => (
        <figure key={index} className="text-[12px] text-ink-300">
          {file.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a one-off picture from the robot, never stored
            <img src={`data:${file.preview.type};base64,${file.preview.data}`} alt={file.label} className="mb-1 max-h-56 rounded-lg border border-base-800" />
          ) : null}
          {file.clip ? <TestClip clip={file.clip} label={file.label} /> : null}
          <figcaption>{file.label}: {file.file} ({file.size_bytes >= 1e6 ? `${(file.size_bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size_bytes / 1e3))} KB`})</figcaption>
        </figure>
      ))}
      {result.warnings.map((warning) => <Problem key={warning} text={warning} />)}
      <p className="text-[11px] text-ink-500">Only a test: nothing was stored.</p>
    </section>
  );
}

/* ------------------------------------------------------------------ the dialog */

export function AddPayloadDialog({ robotId, projectId, changeId, onClose, onSaved }: Props) {
  const [found, setFound] = useState<ScanResult | null>(null);
  const [entry, setEntry] = useState<DeviceEntry | null>(null);
  const [working, setWorking] = useState<'scan' | 'listen' | 'test' | 'save' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tested, setTested] = useState<TestResult | null>(null);
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(
    async <T,>(action: 'scan' | 'listen' | 'test' | 'save', params: Record<string, unknown>): Promise<T | null> => {
      const controller = new AbortController();
      abort.current = controller;
      setWorking(action);
      setProblem(null);
      try {
        return await runSetupStep<T>(robotId, projectId, action, params, controller.signal);
      } catch (err) {
        if (!(err instanceof StepCancelled) && !controller.signal.aborted) {
          setProblem(err instanceof Error ? err.message : "The robot couldn't do this.");
        }
        return null;
      } finally {
        if (abort.current === controller) {
          abort.current = null;
          setWorking(null);
        }
      }
    },
    [projectId, robotId],
  );

  const look = useCallback(async () => {
    const result = await run<ScanResult>('scan', {});
    if (!result) return;
    setFound(result);
    if (changeId) {
      const saved = result.devices.find((d) => d.id === changeId);
      if (saved) setEntry(saved);
      else setProblem("The robot doesn't have this device any more.");
    }
  }, [changeId, run]);

  useEffect(() => {
    // Wait a tick: React's development mode mounts twice, and the robot takes one step at a time.
    const timer = setTimeout(() => void look(), 0);
    return () => {
      clearTimeout(timer);
      abort.current?.abort();
    };
  }, [look]);

  const change = (next: DeviceEntry) => {
    setEntry(next);
    setTested(null);
    setProblem(null);
  };

  const save = async () => {
    if (!entry) return;
    const result = await run<SaveResult>('save', { device: cleanEntry(entry) });
    if (!result) return;
    if (result.connected) toast.success(`${entry.name.trim()} is ready to order.`);
    else toast.warning(`${entry.name.trim()} is saved, but it isn't ready: ${result.detail ?? 'not connected'}`, { duration: 10000 });
    onSaved();
  };

  const incomplete = entry ? entryProblem(entry) : null;
  const testHint =
    entry?.driver === 'watched_folder' ? 'After you press Test, make the device save a file: the robot waits up to a minute for it.'
    : entry?.driver === 'usb_camera' ? 'Takes one photo and 3 seconds of video.'
    : 'Takes one capture without moving the robot.';

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      busy={working === 'save'}
      busyMessage="Saving on the robot…"
      title={changeId ? 'Change payload' : 'Add payload'}
      subtitle={entry ? testHint : 'Plug the device into the robot first.'}
      footer={
        entry ? (
          <>
            {!changeId ? (
              <button type="button" disabled={!!working} onClick={() => { setEntry(null); setTested(null); setProblem(null); }} className={`${SMALL_BUTTON} mr-auto py-1.5`}>
                <ArrowLeft size={13} /> Back
              </button>
            ) : null}
            {working === 'test' ? (
              <button type="button" onClick={() => abort.current?.abort()} className={`${SMALL_BUTTON} py-1.5`}><Loader2 size={13} className="animate-spin" /> Stop the test</button>
            ) : (
              <button
                type="button"
                disabled={!!working || !!incomplete}
                onClick={() => void run<TestResult>('test', { device: cleanEntry(entry) }).then(setTested)}
                className={`rounded-md px-3.5 py-1.5 text-[13px] font-semibold transition disabled:opacity-50 ${tested ? 'border border-base-700 text-ink-200 hover:border-base-600' : 'bg-amber-500 text-base-950 hover:bg-amber-400'}`}
              >
                {tested ? 'Test again' : 'Test'}
              </button>
            )}
            <button
              type="button"
              disabled={!!working || !!incomplete}
              onClick={() => void save()}
              className={`rounded-md px-3.5 py-1.5 text-[13px] font-semibold transition disabled:opacity-50 ${tested ? 'bg-amber-500 text-base-950 hover:bg-amber-400' : 'border border-base-700 text-ink-200 hover:border-base-600'}`}
            >
              {tested ? 'Save' : 'Save without testing'}
            </button>
          </>
        ) : (
          <button type="button" disabled={!!working} onClick={() => void look()} className={`${SMALL_BUTTON} py-1.5`}>
            {working === 'scan' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Look again
          </button>
        )
      }
    >
      <div className="space-y-4">
        {problem ? <Problem text={problem} /> : null}
        {!entry && working === 'scan' ? (
          <p className="flex items-center gap-2 text-[13px] text-ink-300"><Loader2 size={15} className="animate-spin text-amber-400" /> The robot is looking for devices…</p>
        ) : null}
        {!entry && found && !changeId && working !== 'scan' ? <ChooseDevice found={found} onPick={change} /> : null}
        {entry && found ? (
          <fieldset disabled={working === 'test'} className="space-y-4">
            <Field label="Name" hint="What people will see when they order it, and what the assistant calls it.">
              <input value={entry.name} maxLength={60} onChange={(e) => change({ ...entry, name: e.target.value })} placeholder="Gas sensor" className={INPUT} />
            </Field>
            {entry.driver === 'serial_sensor' ? (
              <SerialEditor entry={entry} onChange={change} listening={working === 'listen'} onListen={(port, baud) => run<ListenResult>('listen', { port, baud })} />
            ) : null}
            {entry.driver === 'ros_topic' ? <TopicEditor entry={entry} onChange={change} topics={found.topics} /> : null}
            {entry.driver === 'watched_folder' ? <FolderEditor entry={entry} onChange={change} found={found} /> : null}
            {makesImages(entry) ? <MountEditor entry={entry} onChange={change} /> : null}
          </fieldset>
        ) : null}
        {working === 'test' ? (
          <p className="flex items-center gap-2 text-[13px] text-ink-300"><Loader2 size={15} className="animate-spin text-amber-400" /> The robot is trying it…</p>
        ) : null}
        {tested ? <TestOutcome result={tested} /> : null}
        {entry && incomplete && !working ? <p className="text-[12px] text-ink-500">{incomplete}</p> : null}
      </div>
    </Modal>
  );
}
