'use client';

import { useEffect } from 'react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[SiteScope] app error boundary', {
      message: error.message,
      digest: error.digest,
      stack: error.stack,
    });
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-base-950 px-6 text-white">
      <section className="w-full max-w-[520px] rounded-lg border border-base-800 bg-base-900/60 p-8 shadow-2xl">
        <p className="font-mono text-[12px] uppercase tracking-[0.22em] text-amber-500">
          Something went wrong
        </p>
        <h1 className="mt-4 font-display text-[36px] font-semibold tracking-[-0.018em]">
          This page couldn&apos;t be shown.
        </h1>
        <p className="mt-4 text-[14px] leading-6 text-ink-200">
          Try again. If it keeps happening, go back to your projects or tell the person who manages SiteScope.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 rounded-md bg-amber-500 px-4 py-2.5 text-[14px] font-semibold text-base-950 transition-colors hover:bg-amber-400"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
