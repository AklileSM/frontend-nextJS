'use client';

/** Audio with its waveform: play, pause and click anywhere on the waveform to jump there.
 *  The waveform is drawn in the browser from the file itself (Web Audio), so it needs nothing
 *  on the server. Used on the robot-stop page and in the file details. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

type Props = { src: string; label?: string };

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AudioPlayer({ src, label }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPeaks(null);
    setFailed(false);
    (async () => {
      try {
        const response = await fetch(src);
        const data = await response.arrayBuffer();
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const decoded = await ctx.decodeAudioData(data);
        void ctx.close();
        const channel = decoded.getChannelData(0);
        const buckets = 240;
        const size = Math.max(1, Math.floor(channel.length / buckets));
        const result: number[] = [];
        for (let i = 0; i < buckets; i++) {
          let peak = 0;
          for (let j = i * size; j < Math.min(channel.length, (i + 1) * size); j++) peak = Math.max(peak, Math.abs(channel[j]));
          result.push(peak);
        }
        const max = Math.max(...result, 1e-6);
        if (!cancelled) setPeaks(result.map((p) => p / max));
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [src]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const width = canvas.clientWidth * window.devicePixelRatio;
    const height = canvas.clientHeight * window.devicePixelRatio;
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, width, height);
    const played = duration > 0 ? time / duration : 0;
    const bar = width / peaks.length;
    peaks.forEach((p, i) => {
      const h = Math.max(1, p * height * 0.9);
      g.fillStyle = i / peaks.length < played ? '#f59e0b' : '#5b6470';
      g.fillRect(i * bar, (height - h) / 2, Math.max(1, bar * 0.7), h);
    });
  }, [peaks, time, duration]);

  useEffect(() => { draw(); }, [draw]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  return (
    <div className="rounded-xl border border-base-800 bg-base-950/50 p-3">
      {label ? <p className="mb-2 truncate text-[12px] text-ink-300">{label}</p> : null}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-base-950 transition hover:bg-amber-400"
        >
          {playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
        </button>
        {failed ? (
          <p className="flex-1 text-[11px] text-ink-500">The waveform can&apos;t be drawn for this file; it still plays.</p>
        ) : (
          <canvas
            ref={canvasRef}
            data-testid="audio-waveform"
            className="h-12 min-w-0 flex-1 cursor-pointer"
            onClick={(e) => {
              const audio = audioRef.current;
              if (!audio || !duration) return;
              const rect = e.currentTarget.getBoundingClientRect();
              audio.currentTime = ((e.clientX - rect.left) / rect.width) * duration;
            }}
          />
        )}
        <span className="shrink-0 font-mono text-[11px] text-ink-400">{formatTime(time)} / {formatTime(duration)}</span>
      </div>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      >
        <track kind="captions" />
      </audio>
    </div>
  );
}
