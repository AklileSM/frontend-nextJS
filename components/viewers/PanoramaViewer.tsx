'use client';

import Link from 'next/link';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReportBuilder } from '@/components/reports/ReportBuilder';
import { useViewerContext } from './useViewerContext';
import { SafetyCheckPanel, SAFETY_COLORS } from './SafetyCheckPanel';
import type { ThreeEvent } from '@react-three/fiber';
import { backHrefFor, takeViewerFocus, type ViewerFocus } from '@/components/explorer/viewerContext';
import type { SafetyCheck, SafetyFinding } from '@/services/api/safety';
import { BackSide, SRGBColorSpace, TextureLoader, Vector3 } from 'three';

const OVERLAY_RADIUS = 490; // just inside the 500-unit panorama sphere
const CAMERA_DISTANCE = 20;

/** Heading/elevation (degrees, 0,0 = centre of the 2:1 image) to the point on the
 *  sphere where three.js' SphereGeometry UV-maps that image pixel. */
function lonLatToPoint(lon: number, lat: number, r = OVERLAY_RADIUS): [number, number, number] {
  const phi = (lon / 360 + 0.5) * 2 * Math.PI; // u = image column fraction
  const theta = (0.5 - lat / 180) * Math.PI; //  v = image row fraction (0 = top)
  return [-r * Math.cos(phi) * Math.sin(theta), r * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta)];
}

/** Inverse of lonLatToPoint: heading/elevation (degrees) of a point on the sphere. */
function pointToLonLat(x: number, y: number, z: number): { lon: number; lat: number } {
  const r = Math.hypot(x, y, z);
  const theta = Math.acos(Math.max(-1, Math.min(1, y / r)));
  let lon = (Math.atan2(z, -x) / (2 * Math.PI) - 0.5) * 360;
  lon = ((lon + 540) % 360) - 180;
  return { lon, lat: (0.5 - theta / Math.PI) * 180 };
}

/** The AI did not flag these: drawn thin, and only when "show compliant boxes" is on. */
const QUIET = new Set(['compliant', 'not_judgeable']);

function findingColor(f: SafetyFinding): string {
  if (f.review_status === 'confirmed') return SAFETY_COLORS.confirmed;
  if (f.review_status === 'dismissed') return SAFETY_COLORS.dismissed;
  return SAFETY_COLORS[f.ai_status] ?? '#ffffff';
}

/** Ring of `radiusDeg` degrees around a heading/elevation, as points on the overlay sphere. */
function ringPoints(lon: number, lat: number, radiusDeg: number, steps = 48): [number, number, number][] {
  const c = new Vector3(...lonLatToPoint(lon, lat, 1)).normalize();
  const helper = Math.abs(c.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const u = new Vector3().crossVectors(c, helper).normalize();
  const v = new Vector3().crossVectors(c, u).normalize();
  const r = (radiusDeg * Math.PI) / 180;
  const out: [number, number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * 2 * Math.PI;
    const p = c.clone().multiplyScalar(Math.cos(r))
      .add(u.clone().multiplyScalar(Math.sin(r) * Math.cos(t)))
      .add(v.clone().multiplyScalar(Math.sin(r) * Math.sin(t)))
      .multiplyScalar(OVERLAY_RADIUS);
    out.push([p.x, p.y, p.z]);
  }
  return out;
}

/** Short on-panorama label: what is missing, e.g. "vest ✗" or "hat ? · vest ✗". */
function badgeText(f: SafetyFinding): string {
  if (f.kind === 'hazard') return 'hazard';
  if (f.ai_status === 'dismissed_by_ai') return 'not a person?';
  if (f.ai_status === 'missed_by_ai') return 'missed';
  const parts: string[] = [];
  if (f.hard_hat !== 'yes') parts.push(`hat ${f.hard_hat === 'no' ? '✗' : '?'}`);
  if (f.vest !== 'yes') parts.push(`vest ${f.vest === 'no' ? '✗' : '?'}`);
  return parts.join(' · ') || 'check';
}

const SMALL_BOX_DEG = 8; // flagged boxes smaller than this also get a ring so they can't be missed

function SafetyOverlay({ findings, selectedId, showCompliant, onSelect }: {
  findings: SafetyFinding[];
  selectedId: string | null;
  showCompliant: boolean;
  onSelect: (f: SafetyFinding) => void;
}) {
  // Numbering follows the full list (same numbers as the panel); flagged boxes are drawn last, on top.
  const items = findings
    .map((f, i) => ({ f, n: i + 1 }))
    .filter(({ f }) => f.outline.length > 1 && (showCompliant || !QUIET.has(f.ai_status) || f.id === selectedId))
    .sort((a, b) => Number(!QUIET.has(a.f.ai_status)) - Number(!QUIET.has(b.f.ai_status))
      || Number(a.f.id === selectedId) - Number(b.f.id === selectedId));
  return (
    <>
      {items.map(({ f, n }, order) => {
        const pts = f.outline.map(([lo, la]) => lonLatToPoint(lo, la));
        const closed = [...pts, pts[0]];
        const selected = f.id === selectedId;
        const flagged = !QUIET.has(f.ai_status);
        // a person picked in the list is always drawn clearly, also when the AI passed them
        const emph = flagged || selected;
        const dashed = f.review_status === 'dismissed' || f.ai_status === 'dismissed_by_ai';
        const color = findingColor(f);
        const width = selected ? 6 : flagged ? 4 : 1.5;
        return (
          <group key={f.id} renderOrder={order}>
            {emph && (
              <Line points={closed} color="#000000" lineWidth={width + 4} transparent opacity={0.55}
                depthTest={false} renderOrder={order * 2} />
            )}
            <Line
              points={closed}
              color={color}
              lineWidth={width}
              dashed={dashed}
              dashSize={4}
              gapSize={3}
              transparent
              opacity={emph ? 1 : 0.55}
              depthTest={false}
              renderOrder={order * 2 + 1}
            />
            {emph && f.size_deg < SMALL_BOX_DEG && (
              <Line points={ringPoints(f.lon, f.lat, Math.max(5, f.size_deg))} color={color}
                lineWidth={selected ? 4 : 3} dashed dashSize={6} gapSize={4} transparent opacity={0.95}
                depthTest={false} renderOrder={order * 2 + 1} />
            )}
            {emph && (
              <Html position={pts[0]} zIndexRange={selected ? [40, 30] : [20, 0]} style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  onClick={() => onSelect(f)}
                  className="-translate-y-full whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[12px] font-bold text-base-950 shadow-lg"
                  style={{ backgroundColor: color, outline: selected ? '2px solid white' : '1px solid rgba(0,0,0,0.6)' }}
                  title="Show this finding in the list"
                >
                  #{n} {flagged ? badgeText(f) : f.ai_status === 'not_judgeable' ? 'not judgeable' : 'passed'}
                </button>
              </Html>
            )}
          </group>
        );
      })}
    </>
  );
}

/** Turns the orbit camera so the given heading/elevation is in the middle of the view. */
function CameraFocus({ target }: { target: { lon: number; lat: number; key: number } | null }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { update?: () => void } | null;
  useEffect(() => {
    if (!target) return;
    const dir = new Vector3(...lonLatToPoint(target.lon, target.lat, 1)).normalize();
    camera.position.copy(dir.multiplyScalar(-CAMERA_DISTANCE));
    camera.lookAt(0, 0, 0);
    controls?.update?.();
  }, [target, camera, controls]);
  return null;
}

function PanoramaSphere({ src, onLoad, onPick }: {
  src: string;
  onLoad: () => void;
  /** Called with the heading/elevation of a click (not a drag) on the panorama. */
  onPick?: (lon: number, lat: number) => void;
}) {
  const { gl } = useThree();
  const texture = useLoader(TextureLoader, src);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = gl.capabilities.getMaxAnisotropy();
  useEffect(() => { onLoad(); }, [onLoad]);
  return (
    <mesh
      onClick={onPick ? (e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return; // a drag to look around, not a click
        e.stopPropagation();
        const { lon, lat } = pointToLonLat(e.point.x, e.point.y, e.point.z);
        onPick(lon, lat);
      } : undefined}
    >
      <sphereGeometry args={[500, 60, 40]} />
      <meshBasicMaterial map={texture} side={BackSide} />
    </mesh>
  );
}

export function PanoramaViewer() {
  const { ctx, loading, fallbackHref } = useViewerContext();
  const [aiDescription, setAiDescription] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [sphereVisible, setSphereVisible] = useState(false);
  const [safetyCheck, setSafetyCheck] = useState<SafetyCheck | null>(null);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lon: number; lat: number; key: number } | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showCompliant, setShowCompliant] = useState(false);
  const [marking, setMarking] = useState(false);
  const [missedClick, setMissedClick] = useState<{ lon: number; lat: number; key: number } | null>(null);
  const markingRef = useRef(false);
  markingRef.current = marking;

  const selectFinding = useCallback((f: SafetyFinding) => {
    setSelectedFindingId(f.id);
    setFocus({ lon: f.lon, lat: f.lat, key: Date.now() });
    setShowOverlay(true);
    document.querySelector(`[data-finding-id="${f.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  // "Review in panorama" on the safety dashboard: turn to that person once the check has loaded.
  const pendingFocus = useRef<ViewerFocus | null>(null);
  const fileId = ctx?.file.id;
  useEffect(() => {
    if (!fileId) return;
    // the hint is taken once; a second run of this effect (React dev mode) must not drop it
    const hint = takeViewerFocus(fileId);
    if (hint) pendingFocus.current = hint;
    if (!pendingFocus.current) return;
    const timer = window.setTimeout(() => {   // no check loaded: still look at where the person was
      const want = pendingFocus.current;
      if (!want) return;
      pendingFocus.current = null;
      setFocus({ lon: want.lon, lat: want.lat, key: Date.now() });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [fileId]);
  useEffect(() => {
    const want = pendingFocus.current;
    if (!want || !safetyCheck) return;
    pendingFocus.current = null;
    const finding = safetyCheck.status === 'done' ? safetyCheck.findings.find((x) => x.id === want.findingId) : undefined;
    if (finding) selectFinding(finding);
    else setFocus({ lon: want.lon, lat: want.lat, key: Date.now() });
  }, [safetyCheck, selectFinding]);

  const overlayFindings = useMemo(
    () => (safetyCheck?.status === 'done' && showOverlay ? safetyCheck.findings : []),
    [safetyCheck, showOverlay],
  );

  const imageSrc = ctx?.file.full_src || ctx?.file.src || '';

  const backHref = useMemo(() => (ctx ? backHrefFor(ctx) : fallbackHref), [ctx, fallbackHref]);

  useEffect(() => {
    setSphereVisible(false);
  }, [imageSrc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (markingRef.current) setMarking(false); // Esc first cancels marking a missed person
      else window.history.back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (loading) return <div className="p-6 text-ink-300">Loading viewer…</div>;
  if (!ctx) return (
    <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
      <p className="text-[14px] text-ink-300">No file selected, open a file from the explorer.</p>
      <Link href={fallbackHref} className="rounded-md bg-amber-500 px-4 py-2 text-[13px] font-semibold text-base-950 hover:bg-amber-400">
        Back to Explorer
      </Link>
    </div>
  );

  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="space-y-4 rounded-md border border-base-800 bg-base-900/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[12px] tracking-[0.22em] text-amber-500">Panorama Viewer</p>
            <h1 className="mt-1.5 font-display text-[22px] font-semibold leading-tight tracking-[-0.015em] text-white sm:text-[26px]">{ctx.file.file_name}</h1>
          </div>
          <Link href={backHref} className="rounded-md border border-base-700 px-3 py-1.5 text-[13px] text-white">
            Back
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/app/viewer/static"
            className="rounded border border-base-700 px-2 py-1 text-[12px] text-white hover:border-ink-300"
          >
            Open in Static
          </Link>
          {safetyCheck?.status === 'done' && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className="rounded border border-base-700 px-2 py-1 text-[12px] text-white hover:border-ink-300"
            >
              {showOverlay ? 'Hide safety boxes' : 'Show safety boxes'}
            </button>
          )}
          {safetyCheck?.status === 'done' && showOverlay && (
            <button
              type="button"
              onClick={() => setShowCompliant((v) => !v)}
              className="rounded border border-base-700 px-2 py-1 text-[12px] text-white hover:border-ink-300"
            >
              {showCompliant ? 'Hide people who look OK' : 'Show people who look OK'}
            </button>
          )}
        </div>

        {/* isolation: the box labels' z-index stays inside this box (they floated over the page header) */}
        <div style={{ isolation: 'isolate' }} className={`relative h-[70vh] overflow-hidden rounded-md border bg-black/30 ${
          marking ? 'cursor-crosshair border-purple-400' : 'border-base-800'}`}>
          {marking && (
            <div className="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded bg-purple-600/90 px-3 py-1 text-[12px] font-semibold text-white">
              Click the person the AI missed · Esc to cancel
            </div>
          )}
          {!sphereVisible && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-300">
              Loading panorama image…
            </div>
          )}
          {imageSrc && (
            <Canvas camera={{ position: [0, 0, 20], fov: 70 }}>
              <Suspense fallback={null}>
                <PanoramaSphere src={imageSrc} onLoad={() => setSphereVisible(true)}
                  onPick={marking ? (lon, lat) => setMissedClick({ lon, lat, key: Date.now() }) : undefined} />
                <SafetyOverlay findings={overlayFindings} selectedId={selectedFindingId}
                  showCompliant={showCompliant} onSelect={selectFinding} />
              </Suspense>
              <OrbitControls makeDefault enablePan={true} enableZoom={false} enableDamping={true} dampingFactor={0.3} />
              <CameraFocus target={focus} />
            </Canvas>
          )}
        </div>

        {aiDescription && (
          <div className="rounded-md border border-base-800 bg-base-950/60 p-3 text-[13px] text-ink-200">
            <p className="mb-1 font-medium text-white">AI description</p>
            <p>{aiDescription}</p>
          </div>
        )}
      </section>

      <div className="space-y-4">
        <SafetyCheckPanel
          fileId={ctx.file.id}
          selectedId={selectedFindingId}
          onSelect={selectFinding}
          onCheckChange={setSafetyCheck}
          marking={marking}
          onMarkingChange={setMarking}
          missedClick={missedClick}
        />
        <ReportBuilder
          file={ctx.file}
          viewerKind="panorama"
          aiDescription={aiDescription}
          state={{ mode: 'panorama' }}
          safetyCheck={safetyCheck}
        />
      </div>
    </div>
  );
}
