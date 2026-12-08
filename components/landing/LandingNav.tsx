'use client';

import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';

const links = [
  { href: '#product', label: 'Product' },
  { href: '#robot', label: 'Robot' },
  { href: '#lab', label: 'Lab' },
  { href: '/demo', label: 'Demo' },
];

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-200 ${
        scrolled || open ? 'bg-base-950' : 'bg-transparent'
      }`}
    >
      <nav className="mx-auto flex max-w-[1240px] items-center justify-between px-6 py-4 sm:px-10">
        <Logo />

        <div className="hidden items-center gap-9 md:flex">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-[15px] text-ink-300 transition-colors hover:text-white"
            >
              {l.label}
            </a>
          ))}
        </div>

        <div className="hidden items-center gap-6 md:flex">
          <a
            href="/login"
            className="text-[15px] text-ink-300 transition-colors hover:text-white"
          >
            Sign in
          </a>
          <a
            href="/register"
            className="rounded-md bg-amber-500 px-4 py-2 text-[15px] font-semibold text-base-950 transition-colors hover:bg-amber-400"
          >
            Get started
          </a>
        </div>

        <button
          type="button"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center text-white md:hidden"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </nav>

      {open && (
        <div className="bg-base-950 px-6 pb-6 sm:px-10 md:hidden">
          <div className="flex flex-col">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="py-3 text-[16px] text-ink-300 hover:text-white"
              >
                {l.label}
              </a>
            ))}
            <a
              href="/login"
              onClick={() => setOpen(false)}
              className="py-3 text-[16px] text-ink-300 hover:text-white"
            >
              Sign in
            </a>
            <a
              href="/register"
              onClick={() => setOpen(false)}
              className="mt-3 rounded-md bg-amber-500 px-4 py-3 text-center text-[15px] font-semibold text-base-950"
            >
              Get started
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
