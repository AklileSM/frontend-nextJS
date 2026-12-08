import { Screenshot } from './Screenshot';

function SectionIntro({ title, body }: { title: string; body: string }) {
  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-10">
      <h2 className="font-display text-[36px] font-semibold leading-[1.08] text-white sm:text-[48px] lg:col-span-6">
        {title}
      </h2>
      <p className="max-w-[520px] text-[18px] leading-[1.6] text-ink-300 lg:col-span-5 lg:col-start-8">
        {body}
      </p>
    </div>
  );
}

export function Features() {
  return (
    <div id="product" className="scroll-mt-24 px-6 sm:px-10">
      <div className="mx-auto max-w-[1240px] space-y-36 pb-36 lg:space-y-48 lg:pb-48">
        {/* Robot missions */}
        <section id="robot" className="scroll-mt-28">
          <SectionIntro
            title="Plan the route once, then let it run"
            body="Pick capture points on the site map and set a schedule. The robot drives the route, takes a 360° photo at each stop, checks it and uploads it while you watch on the live map."
          />
          <div className="mt-14">
            <Screenshot
              src="/landing/live-map.webp"
              alt="The SiteScope live map, showing the robot and its capture points on a scan of the floor"
              width={2200}
              height={748}
            />
          </div>
        </section>

        {/* Compare */}
        <section id="compare" className="grid scroll-mt-28 gap-14 lg:grid-cols-12 lg:items-center lg:gap-10">
          <div className="lg:col-span-5">
            <h2 className="font-display text-[36px] font-semibold leading-[1.08] text-white sm:text-[48px]">
              See what changed between two visits
            </h2>
            <p className="mt-6 text-[18px] leading-[1.6] text-ink-300">
              Open the same room on two dates with the views locked together, add notes to each
              side, and export the pair to a PDF.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:col-span-6 lg:col-start-7">
            {[
              { src: '/landing/room2-oct.webp', date: '9 October 2024', alt: 'Room 2 on 9 October 2024, with the ceiling open and a scaffold tower in place' },
              { src: '/landing/room2-dec.webp', date: '4 December 2024', alt: 'Room 2 on 4 December 2024, with the ceiling closed and desks installed' },
            ].map((shot) => (
              <figure key={shot.src}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shot.src}
                  alt={shot.alt}
                  width={828}
                  height={1560}
                  loading="lazy"
                  decoding="async"
                  className="block aspect-[3/4] w-full rounded-lg object-cover"
                />
                <figcaption className="mt-4 text-[15px] text-ink-300">
                  <span className="text-white">Room 2</span>, {shot.date}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Viewer and report */}
        <section id="report" className="scroll-mt-28">
          <SectionIntro
            title="Pin the problem and publish the report"
            body="Drop a pin on a capture, let AI describe the scene, flag safety, quality or schedule issues and publish a PDF, all from one screen. Photos, 360° images, video, point clouds and PDFs each open in their own viewer."
          />
          <div className="mt-14">
            <Screenshot
              src="/landing/viewer-ai.webp"
              alt="A 360° photo of Room 6 with an annotation pin, next to the report builder with a safety concern ticked"
              width={2200}
              height={1059}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
