import Link from "next/link";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Container, Eyebrow, Heading } from "@/shared/ui";
import { CampaignImage } from "./campaign-image";
import { ArrowIcon } from "./icons";

/** Accessories and underwear: two wide photographs, each with a caption card overlapping its lower edge. */
export function HomeCompleteLook({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const { complete } = dict.home;
  const cards = [
    { slug: "accessories", slot: "editorial-accessories", position: "object-center", copy: complete.accessories },
    { slug: "underwear", slot: "editorial-underwear", position: "object-center", copy: complete.underwear },
  ] as const;
  return (
    <section aria-labelledby="complete-title" className="bg-sand">
      <Container className="py-12 sm:py-20">
        <div className="rise-in text-center">
          <Eyebrow className="text-stone-ink">{complete.eyebrow}</Eyebrow>
          <Heading id="complete-title" className="mt-3 text-espresso">
            {complete.title}
          </Heading>
        </div>
        <ul className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-8">
          {cards.map(({ slug, slot, position, copy }) => (
            <li key={slug}>
              <Link href={`/${locale}/${slug}`} className="art-frame block">
                <div className="relative aspect-[3/2] overflow-hidden bg-champagne-soft">
                  <div className="art-zoom absolute inset-0">
                    <CampaignImage slot={slot} alt="" label={dict.campaign.placeholder} sizes="(min-width: 1024px) 46vw, 92vw" imageClassName={position} />
                  </div>
                </div>
                <div className="relative mx-4 -mt-10 bg-ivory px-5 py-6 text-center shadow-[0_14px_30px_-18px_rgb(48_35_33/0.35)] sm:mx-12 sm:-mt-14">
                  <h3 className="font-display text-title text-espresso">{copy.title}</h3>
                  <p className="mt-2 text-sm text-stone-ink">{copy.body}</p>
                  <span className="mt-4 inline-flex items-center gap-2 border-b border-espresso pb-1 text-sm font-medium">
                    {complete.cta}
                    <ArrowIcon />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
