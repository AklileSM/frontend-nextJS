import { ArrowUpRight } from 'lucide-react';

const GROUP_URL =
  'https://nyuad.nyu.edu/en/research/faculty-labs-and-projects/smart-construction-research-group.html';

const people = [
  {
    name: 'Borja García de Soto',
    role: 'Principal investigator',
    detail:
      'Associate Professor of Civil and Urban Engineering at NYU Abu Dhabi and Director of the S.M.A.R.T. Construction Research Group',
    href: 'https://nyuad.nyu.edu/en/academics/divisions/engineering/faculty/borja-garcia-de-soto.html',
  },
  {
    name: 'Aklile Mengiste',
    role: 'Research and development',
    detail: 'Junior Research Scientist at NYU Abu Dhabi',
  },
];

export function Lab() {
  return (
    <section id="lab" className="scroll-mt-20 bg-base-900 px-6 py-28 sm:px-10 lg:py-40">
      <div className="mx-auto max-w-[1240px]">
        <h2 className="max-w-[900px] font-display text-[36px] font-semibold leading-[1.08] text-white sm:text-[48px] lg:text-[56px]">
          Built by the S.M.A.R.T. Construction Research Group at NYU Abu Dhabi
        </h2>

        <div className="mt-12 flex flex-wrap items-center gap-x-14 gap-y-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/landing/smart-white.png"
            alt="S.M.A.R.T. Construction Research Group"
            width={800}
            height={238}
            loading="lazy"
            className="h-14 w-auto sm:h-16"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/landing/nyuad-white.png"
            alt="NYU Abu Dhabi"
            width={878}
            height={224}
            loading="lazy"
            className="h-14 w-auto sm:h-16"
          />
        </div>

        <figure className="mt-20">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/landing/robot-bay.webp"
            alt="The group's Unitree Go2-W robot, carrying the S.M.A.R.T. logo, parked in its bay"
            width={1800}
            height={1046}
            loading="lazy"
            decoding="async"
            className="block aspect-[16/9] w-full rounded-lg object-cover lg:aspect-[21/9]"
          />
          <figcaption className="mt-4 text-[15px] text-ink-300">
            The group’s Unitree Go2-W, which runs SiteScope missions
          </figcaption>
        </figure>

        <div className="mt-20 grid gap-16 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <p className="text-[20px] leading-[1.6] text-white">
              The group studies how automation and digital tools can improve the way construction
              projects are planned, built and managed. SiteScope is where that research meets a
              working site.
            </p>
            <a
              href={GROUP_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex items-center gap-1.5 text-[15px] font-medium text-amber-500 transition-colors hover:text-amber-400"
            >
              Visit the group’s page
              <ArrowUpRight size={16} strokeWidth={2.2} />
            </a>
          </div>

          <ul className="grid gap-12 sm:grid-cols-2 lg:col-span-6 lg:col-start-7">
            {people.map((p) => (
              <li key={p.name}>
                <p className="text-[15px] text-amber-500">{p.role}</p>
                <p className="mt-3 font-display text-[26px] font-semibold leading-[1.2] text-white">
                  {p.href ? (
                    <a
                      href={p.href}
                      target="_blank"
                      rel="noreferrer"
                      className="underline-offset-[6px] hover:underline"
                    >
                      {p.name}
                    </a>
                  ) : (
                    p.name
                  )}
                </p>
                <p className="mt-3 text-[16px] leading-[1.6] text-ink-300">{p.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
