import Link from "next/link";
import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { CampaignImage } from "./campaign-image";
import { ArrowIcon } from "./icons";

/**
 * The two main collections, side by side under the hero. The title sits at the physical left and the
 * photograph at the physical right in both directions; the photo's left edge fades into the card
 * ground, so the picture itself is never tinted.
 */
export function HomeCollections({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const { collections } = dict.home;
  const cards = [
    { slug: "women", copy: collections.women, dark: true, position: "object-[50%_9%]" },
    { slug: "children", copy: collections.children, dark: false, position: "object-[100%_8%]" },
  ] as const;

  return (
    <section aria-label={collections.label} className="bg-ivory pt-1">
      <ul className="grid gap-1 lg:grid-cols-2">
        {cards.map(({ slug, copy, dark, position }) => (
          <li key={slug} className="lg:rtl:last:-order-1">
            <Link
              href={`/${locale}/${slug}`}
              className={cn("art-frame relative block h-72 overflow-hidden sm:h-96 lg:h-[clamp(20rem,23vw,28rem)]", dark ? "bg-espresso-soft text-ivory" : "bg-sand text-espresso")}
            >
              <div className="absolute inset-y-0 w-[68%] [mask-image:linear-gradient(to_right,transparent,black_38%)] ltr:end-0 rtl:start-0">
                <div className="art-zoom absolute inset-0">
                  <CampaignImage slot={slug} alt="" label={dict.campaign.placeholder} sizes="(min-width: 1024px) 34vw, 68vw" imageClassName={position} />
                </div>
              </div>
              <div className="absolute inset-y-0 flex w-3/5 flex-col justify-center px-5 sm:px-12 ltr:start-0 ltr:items-start rtl:end-0 rtl:items-end">
                <h2 dir="ltr" lang="en" className="font-[family-name:var(--font-latin-display)] text-[1.75rem] leading-tight font-normal sm:text-[2rem] 2xl:text-[2.5rem]">
                  {copy.title}
                </h2>
                <p className="mt-3 text-sm sm:text-base">{copy.body}</p>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium">
                  {collections.cta}
                  <ArrowIcon />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
