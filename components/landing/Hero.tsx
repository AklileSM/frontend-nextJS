import { ArrowRight, Play } from 'lucide-react';
import { HeroVideo } from './HeroVideo';

export function Hero() {
  return (
    <section className="px-6 pb-28 pt-32 sm:px-10 lg:pb-36 lg:pt-40">
      <div className="mx-auto grid max-w-[1240px] items-center gap-16 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <h1 className="font-display text-[48px] font-semibold leading-[1.02] text-white sm:text-[64px] xl:text-[80px]">
            Site inspections that run themselves
          </h1>
          <p className="mt-8 max-w-[540px] text-[19px] leading-[1.6] text-ink-300">
            SiteScope sends a robot through the building on a schedule, files every capture by room
            and date, and turns what your team finds into a report.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
            <a
              href="/register"
              className="group inline-flex items-center gap-2 rounded-md bg-amber-500 px-6 py-3.5 text-[15px] font-semibold text-base-950 transition-colors hover:bg-amber-400"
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
              className="inline-flex items-center gap-2.5 text-[15px] font-medium text-white transition-colors hover:text-amber-400"
            >
              <Play size={15} strokeWidth={2.2} />
              Watch the demo
            </a>
          </div>

          <a href="#lab" className="group mt-16 flex flex-wrap items-center gap-x-6 gap-y-4">
            <span className="text-[14px] text-ink-300 transition-colors group-hover:text-white">
              Research by
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/landing/smart-white.png"
              alt="S.M.A.R.T. Construction Research Group"
              width={800}
              height={238}
              className="h-8 w-auto"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/landing/nyuad-white.png"
              alt="NYU Abu Dhabi"
              width={878}
              height={224}
              className="h-8 w-auto"
            />
          </a>
        </div>

        <div className="mx-auto w-full max-w-[460px] lg:col-span-5 lg:max-w-none">
          <HeroVideo />
        </div>
      </div>
    </section>
  );
}
