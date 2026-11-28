import Image from "next/image";
import { cn } from "@/shared/lib/cn";
import { campaignImageSrc, placeholderLabelsVisible, type CampaignSlot, type EditorialSlot } from "./campaign-media";

/**
 * Fills its (relative, sized) parent with the campaign photo for a slot. Without a photo it shows a
 * placeholder: labelled outside production, a plain neutral frame in production. A placeholder is
 * never product photography and never carries product data.
 */
export function CampaignImage({
  slot,
  alt,
  label,
  sizes,
  priority,
  className,
  imageClassName,
}: {
  slot: CampaignSlot | EditorialSlot;
  /** Describes the real photo once it exists. */
  alt: string;
  /** Localized "Campaign image placeholder"; only rendered outside production. */
  label: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
}) {
  const src = campaignImageSrc(slot);

  if (src) {
    return (
      <div className={cn("absolute inset-0 overflow-hidden", className)}>
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={cn("object-cover", imageClassName)} />
      </div>
    );
  }

  const labelled = placeholderLabelsVisible();
  return (
    <div
      className={cn("absolute inset-0 overflow-hidden bg-linear-to-b from-sand to-champagne-soft", className)}
      {...(labelled ? { role: "img", "aria-label": `${label}: ${slot}` } : { "aria-hidden": true })}
    >
      {labelled ? (
        <div className="absolute inset-3 flex flex-col items-center justify-center gap-1 border border-dashed border-champagne text-center text-xs text-stone-ink">
          <span>{label}</span>
          <span dir="ltr" className="font-medium text-espresso">
            {slot}
          </span>
        </div>
      ) : null}
    </div>
  );
}
