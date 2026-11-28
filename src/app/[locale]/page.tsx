import Link from "next/link";
import { localeMeta } from "@/shared/i18n/config";
import { getDictionary, getLocale } from "@/shared/i18n/server";
import { Container, Eyebrow, Heading } from "@/shared/ui";
import { CampaignHero, type HeroSlide } from "./_components/campaign-hero";
import { CampaignImage } from "./_components/campaign-image";
import { HomeBenefits } from "./_components/home-benefits";
import { HomeBestsellers } from "./_components/home-bestsellers";
import { HomeCollections } from "./_components/home-collections";
import { HomeCompleteLook } from "./_components/home-complete-look";
import { HangerIcon } from "./_components/icons";
import { StyleAssistant } from "./_components/style-assistant";
import { ScrollReveal } from "./_components/scroll-reveal";

export default async function HomePage() {
  const [locale, dict] = await Promise.all([getLocale(), getDictionary()]);
  const number = new Intl.NumberFormat(localeMeta[locale].intl, { minimumIntegerDigits: 2 });
  const { hero, story, experience, closing } = dict.home;
  const placeholder = dict.campaign.placeholder;

  // Women and kids: subjects in the left third with heads near the top edge, so anchor left and top
  // (phones show a narrow window of the wide photo; wide screens only trim vertically).
  // Accessories: the bag sits right of centre, so phones frame the bag and scarf; the trim is vertical.
  const heroPosition = { one: "object-[12%_0%]", two: "object-[10%_30%]", three: "object-[80%_40%]" } as const;
  // Phones: the wide kids and accessories photos fill only the top band of the tall stage (the text
  // sits on the ivory fade below), so cover-fitting shows most of the photo instead of a tall slice.
  // The children photo has no open side for the copy, so on wide screens it keeps to the physical left
  // 62% (below the header) and fades into the ground, which keeps both children whole.
  const heroBand = {
    one: undefined,
    two: "max-lg:bottom-auto max-lg:h-[24rem] lg:top-20 lg:w-[62%] lg:ltr:end-auto lg:rtl:start-auto lg:[mask-image:linear-gradient(to_right,black_78%,transparent)]",
    three: "max-lg:bottom-auto max-lg:h-[24rem]",
  } as const;
  const slides: HeroSlide[] = [
    { id: "one", copy: hero.one, slot: "hero-1", href: `/${locale}/women` },
    { id: "two", copy: hero.two, slot: "hero-2", href: `/${locale}/children` },
    { id: "three", copy: hero.three, slot: "hero-3", href: `/${locale}/accessories` },
  ].map(({ id, copy, slot, href }, i) => ({
    id,
    eyebrow: copy.eyebrow,
    title: copy.title,
    lead: copy.lead,
    cta: copy.cta,
    href,
    media: (
      <CampaignImage
        slot={slot as "hero-1" | "hero-2" | "hero-3"}
        alt={copy.alt}
        label={placeholder}
        sizes="(min-width: 1024px) 100vw, 360vw"
        priority={i === 0}
        className={heroBand[id as keyof typeof heroBand]}
        imageClassName={heroPosition[id as keyof typeof heroPosition]}
      />
    ),
  }));

  const pillars = [experience.stylist, experience.boutique, experience.care];
  const points = [story.pointOne, story.pointTwo, story.pointThree];

  return (
    <>
      <ScrollReveal />
      <CampaignHero
        slides={slides}
        labels={{
          region: hero.label,
          slide: hero.slide,
          of: hero.of,
          previous: hero.previous,
          next: hero.next,
          pause: hero.pause,
          play: hero.play,
        }}
      />


      <HomeCollections locale={locale} dict={dict} />
      <HomeBenefits dict={dict} />
      <HomeBestsellers locale={locale} dict={dict} />
      <HomeCompleteLook locale={locale} dict={dict} />

      {/* Brand story: the atelier photograph runs to the edge, with the text beside it. */}
      <section id="house" aria-labelledby="house-title" className="scroll-mt-20 bg-ivory">
        <div className="grid lg:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden bg-champagne-soft lg:aspect-auto lg:min-h-[34rem]">
            <CampaignImage slot="story" alt={story.alt} label={placeholder} sizes="(min-width: 1024px) 50vw, 100vw" imageClassName="object-[45%_center]" />
          </div>
          <div className="rise-in flex flex-col items-center justify-center px-6 py-14 text-center sm:px-14">
            <Eyebrow>{story.eyebrow}</Eyebrow>
            <Heading id="house-title" className="mt-4 text-espresso">
              {story.title}
            </Heading>
            <p className="mt-6 max-w-prose text-lead text-espresso">{story.body}</p>
            <p className="mt-4 max-w-prose text-stone-ink">{story.bodyMore}</p>
            <ul className="mt-10 grid w-full max-w-xl divide-y divide-champagne border-y border-champagne sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {points.map((point) => (
                <li key={point} className="px-3 py-4 text-sm font-medium">
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* In-store and online pillars. */}
      <section id="experience" aria-labelledby="experience-title" className="scroll-mt-20 border-y border-espresso/10 bg-sand">
        <Container className="py-14 sm:py-20">
          <div className="rise-in text-center">
            <Eyebrow>{experience.eyebrow}</Eyebrow>
            <Heading id="experience-title" className="mt-3 text-espresso">
              {experience.title}
            </Heading>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-3 sm:gap-5">
            {pillars.map((pillar, i) => (
              <li key={pillar.title} className="bg-ivory px-6 py-8 text-center">
                <span className="mx-auto flex size-10 items-center justify-center rounded-full border border-champagne text-sm">{number.format(i + 1)}</span>
                <h3 className="mt-4 font-display text-title text-espresso">{pillar.title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-stone-ink">{pillar.body}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Closing call to action. */}
      <section aria-labelledby="closing-title" className="bg-ivory">
        <Container className="rise-in py-14 text-center sm:py-20">
          <HangerIcon width="36" height="36" className="mx-auto text-champagne" />
          <Heading id="closing-title" className="mt-4 text-espresso">
            {closing.title}
          </Heading>
          <p className="mx-auto mt-4 max-w-md text-lead text-stone-ink">{closing.body}</p>
          <div className="mt-8 flex justify-center">
            <Link href={`/${locale}/women`} className="inline-flex h-12 items-center justify-center gap-3 rounded-hairline bg-espresso px-8 text-sm font-medium whitespace-nowrap text-ivory transition-colors duration-300 hover:bg-espresso-soft">
              {closing.cta}
            </Link>
          </div>
        </Container>
      </section>

      <StyleAssistant labels={dict.home.assistant} />
    </>
  );
}
