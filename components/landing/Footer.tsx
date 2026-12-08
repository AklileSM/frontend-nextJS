import { ArrowRight } from 'lucide-react';
import { Logo } from './Logo';

const COPYRIGHT_YEAR = 2026;

const links = [
  { href: '/demo', label: 'Demo' },
  { href: '/login', label: 'Sign in' },
  { href: '/register', label: 'Get started' },
];

export function Footer() {
  return (
    <footer className="px-6 sm:px-10">
      <div className="mx-auto max-w-[1240px] py-32 lg:py-40">
        <h2 className="max-w-[640px] font-display text-[36px] font-semibold leading-[1.08] text-white sm:text-[48px]">
          Bring your next site walk into SiteScope
        </h2>
        <p className="mt-5 max-w-[520px] text-[17px] leading-[1.65] text-ink-300">
          Create an account to set up your first project, or watch the walkthrough first.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4">
          <a
            href="/register"
            className="group inline-flex items-center gap-2 rounded-md bg-amber-500 px-5 py-3 text-[15px] font-semibold text-base-950 transition-colors hover:bg-amber-400"
          >
            Get started
            <ArrowRight
              size={16}
              strokeWidth={2.2}
              className="transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </a>
          <a
            href="/demo"
            className="text-[15px] font-medium text-white transition-colors hover:text-amber-400"
          >
            Watch the demo
          </a>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1240px] flex-col gap-6 pb-12 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Logo />
          <p className="text-[14px] text-ink-300">
            © {COPYRIGHT_YEAR} S.M.A.R.T. Construction Research Group, NYU Abu Dhabi
          </p>
        </div>
        <nav className="flex gap-6">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-[14px] text-ink-300 transition-colors hover:text-white"
            >
              {l.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
