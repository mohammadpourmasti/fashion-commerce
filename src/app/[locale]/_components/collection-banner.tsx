import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { Eyebrow, Heading } from "@/shared/ui";
import { CampaignImage } from "./campaign-image";
import type { CampaignSlot } from "./campaign-media";
import { collectionBody, collectionName, type CollectionSlug } from "./categories";

/**
 * Where each photograph leaves room for the copy. The side is physical, not logical: it follows the
 * picture, which is never mirrored, so it is the same in Persian and English.
 */
const banners: Record<CollectionSlug, { slot: CampaignSlot; side: "left" | "right"; tone: "light" | "dark"; position: string }> = {
  // Woman in the left third, open stone wall on the right.
  women: { slot: "banner-women", side: "right", tone: "light", position: "object-[16%_0%] lg:object-[50%_4%]" },
  // Children in the left third; the copy sits over the open wall on the right.
  children: { slot: "hero-2", side: "right", tone: "dark", position: "object-[10%_20%] lg:object-[50%_4%]" },
  // Bag right of centre; the copy sits over the flowers and satin on the left.
  accessories: { slot: "hero-3", side: "left", tone: "dark", position: "object-[66%_50%] lg:object-[50%_24%]" },
  // Mannequin in the left third, plain wall on the right.
  underwear: { slot: "banner-underwear", side: "right", tone: "light", position: "object-[20%_0%] lg:object-[50%_22%]" },
};

/** A full-width collection photograph with the title and introduction set on it. */
export function CollectionBanner({ slug, dict }: { slug: CollectionSlug; dict: Dictionary }) {
  const { slot, side, tone, position } = banners[slug];
  const dark = tone === "dark";
  return (
    <section aria-labelledby="collection-title" className="relative isolate h-[28rem] overflow-hidden bg-sand sm:h-[30rem] lg:h-[clamp(24rem,34vw,33rem)]">
      <div className="absolute inset-0 -z-10">
        <CampaignImage slot={slot} alt={collectionName(dict, slug)} label={dict.campaign.placeholder} sizes="100vw" imageClassName={position} priority />
      </div>
      {/* A soft wash behind the copy keeps it readable: from below on phones, from its side on wide screens. */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 -z-10 bg-linear-to-t to-50% lg:to-55%",
          dark ? "from-espresso/90 via-espresso/60 via-30% to-transparent" : "from-ivory via-ivory/85 via-28% to-transparent",
          side === "right" ? "lg:bg-linear-to-l" : "lg:bg-linear-to-r",
        )}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 flex flex-col items-center px-6 pb-8 text-center lg:top-0 lg:w-[42%] lg:justify-center lg:pb-0",
          side === "right" ? "lg:left-auto lg:right-0" : "lg:left-0 lg:right-auto",
          dark ? "text-ivory" : "text-espresso",
        )}
      >
        <Eyebrow className={dark ? "text-ivory" : "text-espresso"}>{dict.categoryPage.eyebrow}</Eyebrow>
        <Heading as="h1" id="collection-title" level="display" className={cn("mt-3", dark ? "text-ivory" : "text-espresso")}>
          {collectionName(dict, slug)}
        </Heading>
        <span className="mt-4 h-px w-16 bg-champagne lg:mt-5" aria-hidden="true" />
        <p className={cn("mt-4 max-w-md text-lead lg:mt-5", dark ? "text-ivory" : "text-espresso")}>{collectionBody(dict, slug)}</p>
      </div>
    </section>
  );
}
