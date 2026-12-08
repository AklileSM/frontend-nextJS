'use client';

import { useEffect, useRef } from 'react';

// Muted, looping clip of the robot driving down the hall toward the camera.
// Paused for visitors who ask for reduced motion.
export function HeroVideo({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      if (query.matches) video.pause();
      else video.play().catch(() => {});
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);

  return (
    <video
      ref={ref}
      src="/landing/robot-hall.mp4"
      poster="/landing/robot-hall-poster.jpg"
      width={720}
      height={900}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-label="The SiteScope robot driving down a hallway toward the camera"
      className={`block aspect-[4/5] w-full rounded-lg bg-base-900 object-cover ${className}`}
    />
  );
}
