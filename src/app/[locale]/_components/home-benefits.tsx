import type { Dictionary } from "@/shared/i18n/dictionaries";
import { Container } from "@/shared/ui";
import { GiftIcon, HeadsetIcon, ShieldIcon, TruckIcon } from "./icons";

/** Slim service strip: four items divided by hairlines. */
export function HomeBenefits({ dict }: { dict: Dictionary }) {
  const { benefits } = dict.home;
  const items = [
    { Icon: HeadsetIcon, ...benefits.support },
    { Icon: ShieldIcon, ...benefits.payment },
    { Icon: TruckIcon, ...benefits.shipping },
    { Icon: GiftIcon, ...benefits.packaging },
  ];
  return (
    <section aria-label={benefits.label} className="border-b border-espresso/10 bg-ivory">
      <Container>
        <ul className="grid grid-cols-2 gap-y-5 py-6 lg:grid-cols-4 lg:divide-x lg:divide-espresso/20">
          {items.map(({ Icon, title, body }) => (
            <li key={title} className="flex items-center justify-center gap-3 px-2 rtl:flex-row-reverse">
              <Icon width="30" height="30" className="shrink-0" />
              <p className="text-center text-sm leading-snug">
                <span className="block font-medium">{title}</span>
                <span className="mt-1 block text-xs text-stone-ink">{body}</span>
              </p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
