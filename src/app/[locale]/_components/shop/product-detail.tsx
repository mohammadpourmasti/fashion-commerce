"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { MAX_LINE_QUANTITY, type StoredAddOutcome, type StoredCartLine } from "@/shared/cart/cart-lines";
import { localeMeta, type Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { cn } from "@/shared/lib/cn";
import { BagIcon, ShieldIcon, TruckIcon } from "../icons";
import { addFeedback } from "./add-feedback";
import { ProductArt } from "./product-art";
import { ProductGallery } from "./product-gallery";
import { priceText } from "./product-tile";
import type { ProductView, ShopCatalog } from "./shop-view";
import { useCart } from "./storage";
import { WishButton } from "./wish-button";

const option = "inline-flex min-h-11 cursor-pointer items-center justify-center border px-3 text-center text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-espresso";
const optionState = (on: boolean) => (on ? "border-espresso bg-espresso text-ivory" : "border-espresso/20 hover:border-espresso");

/**
 * Gallery beside colour, style, size and quantity choices, add to bag, details and common questions.
 * `catalog` is every product the shop sells: adding to the bag rewrites it and keeps only what the
 * catalogue confirms.
 */
export function ProductDetail({ product, catalog, locale, copy }: { product: ProductView; catalog: ShopCatalog; locale: Locale; copy: Dictionary["shop"] }) {
  const sizes = product.sizes;
  const [colorId, setColor] = useState(product.colors[0]!.id);
  const color = product.colors.find((c) => c.id === colorId) ?? product.colors[0]!;
  const [model, setModel] = useState(0);
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0]! : null);
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<"idle" | "choose-size" | StoredAddOutcome<StoredCartLine>>("idle");
  const [guideOpen, setGuideOpen] = useState(false);
  const { add } = useCart(catalog);
  // Unique per instance: Next.js can keep the previous product mounted but hidden.
  const group = useId();
  const name = product.name[locale];
  const number = new Intl.NumberFormat(localeMeta[locale].intl);
  const sizeLabel = (s: string) => (s === "one" ? copy.oneSize : s);

  const submit = () => {
    if (!size) return setStatus("choose-size");
    setStatus(add({ productId: product.id, color: color.id, size, model, quantity }));
  };

  const folds = [
    { title: copy.careTitle, body: copy.care },
    { title: copy.deliveryTitle, body: copy.deliveryNote },
    { title: copy.returnsTitle, body: copy.returnsNote },
  ];

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
      {/* The pictures stay in view while the information column scrolls. */}
      <div className="lg:sticky lg:top-24">
        <ProductGallery shape={product.shape} fill={color.hex} copy={copy} number={number} />
      </div>

      <div>
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-title leading-snug text-espresso">{name}</h1>
          <WishButton id={product.id} name={name} save={copy.save} unsave={copy.unsave} className="-mt-1 shrink-0" />
        </div>
        <p className="mt-2 text-lead font-medium">{priceText(locale, product.priceMinor)}</p>

        <ul className="mt-5 space-y-2 text-sm text-stone-ink">
          <li className="flex items-center gap-3"><TruckIcon width="18" height="18" />{copy.deliveryNote}</li>
          <li className="flex items-center gap-3"><ShieldIcon width="18" height="18" />{copy.returnsNote}</li>
        </ul>

        <fieldset className="mt-7">
          <legend className="text-sm font-medium">{copy.color}: <span className="font-normal text-stone-ink">{color.name[locale]}</span></legend>
          {/* One small picture per colour, ready to become that colour's photograph. */}
          <div className="mt-3 flex flex-wrap gap-2">
            {product.colors.map((c) => (
              <label key={c.id} className={cn("block w-14 cursor-pointer border has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-espresso", c.id === color.id ? "border-espresso" : "border-transparent")}>
                <input type="radio" name={`color-${group}`} className="sr-only" checked={c.id === color.id} onChange={() => { setColor(c.id); setStatus("idle"); }} aria-label={c.name[locale]} />
                <ProductArt shape={product.shape} fill={c.hex} className="aspect-[3/4] w-full" />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-medium">{copy.model}</legend>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {product.models.map((m, i) => (
              <label key={m.en} className={cn(option, optionState(i === model))}>
                <input type="radio" name={`model-${group}`} className="sr-only" checked={i === model} onChange={() => { setModel(i); setStatus("idle"); }} />
                {m[locale]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-medium">{copy.size}</legend>
          <a href={`#size-guide-${group}`} onClick={() => setGuideOpen(true)} className="mt-2 inline-block text-sm text-stone-ink underline underline-offset-4">{copy.sizeGuide}</a>
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-2">
            {sizes.map((s) => (
              <label key={s} className={cn(option, optionState(s === size))}>
                <input type="radio" name={`size-${group}`} className="sr-only" checked={s === size} onChange={() => { setSize(s); setStatus("idle"); }} />
                <span dir={s === "one" ? undefined : "ltr"}>{sizeLabel(s)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-7 flex gap-2">
          <div role="group" aria-label={copy.quantity} className="flex items-center border border-espresso/20">
            <button type="button" aria-label={copy.decrease} disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} className="size-12 text-xl disabled:opacity-30">−</button>
            <span className="w-6 text-center tabular-nums" aria-live="polite">{number.format(quantity)}</span>
            <button type="button" aria-label={copy.increase} disabled={quantity >= MAX_LINE_QUANTITY} onClick={() => setQuantity(quantity + 1)} className="size-12 text-xl disabled:opacity-30">+</button>
          </div>
          <button type="button" onClick={submit} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 bg-espresso px-4 text-sm font-medium text-ivory transition-colors hover:bg-espresso-soft">
            <BagIcon width="18" height="18" />
            {copy.addToBag}
          </button>
        </div>
        <div role="status" className="mt-3 min-h-7 text-sm">
          {status === "choose-size" ? <span className="text-danger">{copy.chooseSize}</span> : null}
          {typeof status === "object" ? (
            <span>
              {addFeedback(status, copy, { limit: MAX_LINE_QUANTITY, format: (n) => number.format(n) })}{" "}
              <Link href={`/${locale}/cart`} className="font-medium underline underline-offset-4">{copy.viewBag}</Link>
            </span>
          ) : null}
        </div>
        <p className="mt-2 text-xs text-stone-ink">{copy.demoNote}</p>

        <div className="mt-8 text-sm leading-relaxed text-stone-ink">
          <h2 className="sr-only">{copy.description}</h2>
          <p>{product.description[locale]}</p>
          <h2 className="mt-4 font-medium text-espresso">{copy.highlights}</h2>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            <li>{copy.materialLabel}: {product.material[locale]}</li>
            <li>{copy.styleLabel}: {product.models.map((m) => m[locale]).join(locale === "fa" ? "، " : ", ")}</li>
          </ul>
        </div>

        <div className="mt-8 border-t border-espresso/15">
          <Fold id={`size-guide-${group}`} title={copy.sizeGuide} open={guideOpen} onToggle={setGuideOpen}>
            <p>{copy.sizeGuideSoon}</p>
            <Link href={`/${locale}/info/size-guide`} className="mt-3 inline-block text-espresso underline underline-offset-4">{copy.sizeGuideHow}</Link>
          </Fold>
          {folds.map((f) => (
            <Fold key={f.title} title={f.title}>
              <p>{f.body}</p>
            </Fold>
          ))}
        </div>

        <h2 className="mt-10 text-sm font-medium">{copy.faqTitle}</h2>
        <div className="mt-3 border-t border-espresso/15">
          {copy.faq.map((item) => (
            <Fold key={item.q} title={item.q}>
              <p>{item.a}</p>
            </Fold>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A collapsible row with a plus that turns into a minus. */
function Fold({ id, title, open, onToggle, children }: { id?: string; title: string; open?: boolean; onToggle?: (open: boolean) => void; children: ReactNode }) {
  return (
    <details id={id} open={open} onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined} className="group scroll-mt-28 border-b border-espresso/15">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="text-lg leading-none">
          <span className="group-open:hidden">+</span>
          <span className="hidden group-open:inline">−</span>
        </span>
      </summary>
      <div className="pb-5 text-sm leading-relaxed text-stone-ink">{children}</div>
    </details>
  );
}
