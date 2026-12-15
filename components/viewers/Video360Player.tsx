'use client';

/** Plays a 360° (equirectangular) video inside a sphere you can look around in, like the
 *  panorama viewer does for 360 photos. Drag to look around, scroll to zoom, the bar below
 *  plays, pauses and scrubs. "Flat" shows the raw equirectangular frame instead.
 *
 *  Flexible payload data, part B. Used by the static viewer for files of shape `video360`. */

import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Compass, Maximize2, Pause, Play, RectangleHorizontal, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackSide, PerspectiveCamera, SRGBColorSpace, VideoTexture } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { ApiWalkthroughStop } from '@/types/api';
import { WalkthroughTimeline } from './WalkthroughTimeline';

function VideoSphere({ video }: { video: HTMLVideoElement }) {
  const texture = useMemo(() => {
    const t = new VideoTexture(video);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [video]);
  useEffect(() => {
    // A first frame, a seek while paused and a pause need telling, or the sphere stays black.
    const refresh = () => { texture.needsUpdate = true; };
    const events = ['loadeddata', 'seeked', 'pause'] as const;
    events.forEach((e) => video.addEventListener(e, refresh));
    if (video.readyState >= 2) refresh();
    return () => {
      events.forEach((e) => video.removeEventListener(e, refresh));
      texture.dispose();
    };
  }, [texture, video]);
  return (
    // Mirrored on x so the inside of the sphere reads left-to-right, as the camera saw it, and
    // turned a quarter so the view opens on the middle of the frame (the camera's front).
    <mesh scale={[-1, 1, 1]} rotation={[0, -Math.PI / 2, 0]}>
      <sphereGeometry args={[500, 64, 40]} />
      <meshBasicMaterial map={texture} side={BackSide} toneMapped={false} />
    </mesh>
  );
}

/** Zoom by narrowing the field of view, without rebuilding the scene (which would reset the view). */
function FieldOfView({ fov }: { fov: number }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (camera instanceof PerspectiveCamera) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, fov]);
  return null;
}

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function Video360Player({ src, fileName, stops = [] }: {
  src: string;
  fileName: string;
  /** A walkthrough video's stops: shown under the player, click to jump. */
  stops?: ApiWalkthroughStop[];
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [flat, setFlat] = useState(false);
  const [fov, setFov] = useState(75);

  // One video element, created here rather than rendered, so the sphere and the flat view
  // share it (and its play position).
  useEffect(() => {
    const v = document.createElement('video');
    v.src = src;
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    // Some recordings (browser-made WebM) don't say how long they are: then there's no scrub bar.
    const onReady = () => { setReady(true); setDuration(Number.isFinite(v.duration) ? v.duration : 0); };
    const onTime = () => setTime(v.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onError = () => setFailed(true);
    v.addEventListener('loadeddata', onReady);
    v.addEventListener('durationchange', onReady);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('error', onError);
    // Not put in the page: the sphere draws it. (A video hidden inside the page isn't decoded.)
    setVideo(v);
    setReady(false);
    setFailed(false);
    return () => {
      v.pause();
      v.removeEventListener('loadeddata', onReady);
      v.removeEventListener('durationchange', onReady);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('error', onError);
      v.removeAttribute('src');
      v.load();
      v.remove();
    };
  }, [src]);

  const toggle = useCallback(() => {
    if (!video) return;
    if (video.paused) void video.play().catch(() => setFailed(true));
    else video.pause();
  }, [video]);

  // Flat view shows the video element itself; leaving it takes the element out again.
  const flatHost = useCallback((node: HTMLDivElement | null) => {
    if (!video) return;
    if (node) {
      video.className = 'h-full w-full object-contain';
      node.appendChild(video);
    } else {
      // Taken out of the page again; the browser pauses a video that leaves it, so carry on.
      const wasPlaying = !video.paused;
      video.className = '';
      video.remove();
      if (wasPlaying) setTimeout(() => { void video.play().catch(() => {}); }, 0);
    }
  }, [video]);

  if (failed) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-md border border-base-800 bg-black/30 p-6 text-center">
        <p className="max-w-md text-[13px] text-ink-300">
          This browser can&apos;t play this 360° video. Download it to open it in a 360 player.
        </p>
        <a href={src} download={fileName} className="rounded-md border border-base-700 px-3.5 py-1.5 text-[13px] text-white hover:border-ink-400">
          Download {fileName}
        </a>
      </div>
    );
  }

  const button = 'flex h-8 w-8 items-center justify-center rounded-md text-white transition-colors hover:bg-base-800 disabled:opacity-40';

  return (
    <>
    <div
      ref={boxRef}
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === ' ') { e.preventDefault(); toggle(); } }}
      className="relative h-[70vh] overflow-hidden rounded-md border border-base-800 bg-black outline-none"
      aria-label={`360° video ${fileName}`}
    >
      {!ready && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-[13px] text-ink-300">
          Loading 360° video…
        </div>
      )}
      {video && (flat ? (
        <div key="flat" ref={flatHost} className="absolute inset-0" />
      ) : (
        <div
          key="sphere"
          className="absolute inset-0"
          onWheel={(e) => setFov((f) => Math.min(100, Math.max(30, f + Math.sign(e.deltaY) * 5)))}
        >
          <Canvas camera={{ position: [0, 0, 0.1], fov: 75 }}>
            <FieldOfView fov={fov} />
            <VideoSphere video={video} />
            <OrbitControls
              ref={controlsRef}
              enablePan={false}
              enableZoom={false}
              enableDamping
              dampingFactor={0.2}
              rotateSpeed={-0.35}
            />
          </Canvas>
        </div>
      ))}

      <div className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-2 rounded-md border border-base-700 bg-base-950/85 px-2 py-1.5 backdrop-blur-sm">
        <button type="button" onClick={toggle} disabled={!ready} className={button} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <span className="w-[78px] shrink-0 font-mono text-[11px] text-ink-300">
          {clock(time)}{duration > 0 ? ` / ${clock(duration)}` : ''}
        </span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={time}
          disabled={!ready || duration <= 0}
          onChange={(e) => { if (video) video.currentTime = Number(e.target.value); setTime(Number(e.target.value)); }}
          className="h-1 min-w-0 flex-1 accent-amber-500"
          aria-label="Position in the video"
        />
        <button
          type="button"
          onClick={() => { if (video) { video.muted = !video.muted; setMuted(video.muted); } }}
          className={button}
          aria-label={muted ? 'Sound on' : 'Sound off'}
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button
          type="button"
          onClick={() => { controlsRef.current?.reset(); setFov(75); }}
          disabled={flat}
          className={button}
          aria-label="Look ahead again"
          title="Look ahead again"
        >
          <Compass size={15} />
        </button>
        <button
          type="button"
          onClick={() => setFlat((f) => !f)}
          className={`${button} ${flat ? 'bg-amber-500/20 text-amber-300' : ''}`}
          aria-label={flat ? 'Look around' : 'Flat view'}
          title={flat ? 'Look around' : 'Flat view (the whole frame)'}
        >
          <RectangleHorizontal size={15} />
        </button>
        <button type="button" onClick={() => void boxRef.current?.requestFullscreen()} className={button} aria-label="Fullscreen">
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
    <WalkthroughTimeline
      stops={stops}
      time={time}
      duration={duration}
      onSeek={(t) => { if (video) video.currentTime = t; setTime(t); }}
    />
    </>
  );
}
