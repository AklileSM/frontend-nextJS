'use client';

/** A small "?" that shows a short explanation while it is hovered or focused. Drawn at the
 *  page level, so a menu or dialog around it can't cut it off or fade it. */

import { useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { createPortal } from 'react-dom';

const WIDTH = 240;

export function InfoHint({ text }: { text: string }) {
  const [at, setAt] = useState<{ left: number; top: number; below: boolean } | null>(null);

  const show = (target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    const middle = box.left + box.width / 2;
    const below = box.top < 120;
    setAt({
      left: Math.max(8, Math.min(middle - WIDTH / 2, window.innerWidth - WIDTH - 8)),
      top: below ? box.bottom + 6 : box.top - 6,
      below,
    });
  };

  return (
    <span
      role="img"
      aria-label={text}
      tabIndex={0}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setAt(null)}
      onFocus={(event) => show(event.currentTarget)}
      onBlur={() => setAt(null)}
      // It sits inside checkbox labels: a click here must not tick the box.
      onClick={(event) => {
        event.preventDefault();
        show(event.currentTarget);
      }}
      className="inline-flex shrink-0 cursor-help text-ink-400 transition hover:text-ink-200"
    >
      <CircleHelp size={13} />
      {at
        ? createPortal(
            <span
              className="pointer-events-none fixed z-[1000] rounded-lg border border-base-700 bg-base-900 px-2.5 py-2 text-[12px] leading-relaxed text-ink-200 shadow-xl shadow-black/40"
              style={{ left: at.left, top: at.top, width: WIDTH, transform: at.below ? undefined : 'translateY(-100%)' }}
            >
              {text}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
