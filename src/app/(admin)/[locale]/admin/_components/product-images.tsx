import Image from "next/image";
import type { ProductImageView } from "@/modules/catalog";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { Locale } from "@/shared/i18n/config";
import { thumbKeyOf } from "@/shared/storage/storage";
import { ActionForm, FormButton } from "./action-form";
import { Field, Select } from "./admin-ui";
import { attachImageAction, moveImageAction, removeImageAction, updateImageAction } from "../_lib/image-actions";
import { MAX_UPLOAD_BYTES } from "@/shared/images/process-image";
import { ImageUploader } from "./image-uploader";

const VIEWS = ["front", "back", "detail", "gallery"] as const;

type Props = {
  productId: string;
  locale: Locale;
  dict: Dictionary;
  images: readonly ProductImageView[];
  colors: readonly { value: string; label: string }[];
  editable: boolean;
  /** A published product must keep at least one picture. */
  keepOne: boolean;
};

/** The product's pictures: add some, then say what each one shows, which colour it belongs to, and put them in order. */
export function ProductImages({ productId, locale, dict, images, colors, editable, keepOne }: Props) {
  const copy = dict.admin.images;
  const saving = dict.admin.changes.saving;
  const label = (index: number) => (index === 0 ? copy.primary : copy.position.replace("{n}", new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(index + 1)));
  const hidden = (id?: string) => (
    <>
      <input type="hidden" name="productId" value={productId} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
    </>
  );
  const small = "h-11 px-3 text-xs sm:h-9";

  return (
    <div className="space-y-5">
      <p className="max-w-prose text-sm text-muted">{copy.intro}</p>
      {editable ? (
        <ImageUploader
          productId={productId}
          locale={locale}
          maxBytes={MAX_UPLOAD_BYTES}
          attach={attachImageAction}
          copy={{ add: copy.add, addHint: copy.addHint, uploading: copy.uploading, uploaded: copy.uploaded, failedFile: copy.failedFile, reasons: copy.reasons, unavailable: copy.reasons.unavailable }}
        />
      ) : null}
      {images.length === 0 ? (
        <p className="text-sm text-muted">{copy.none}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {images.map((image, index) => {
            const name = label(index);
            const alt = image.alt.find((a) => a.locale === locale)?.text || image.alt.find((a) => a.locale === "fa")?.text || name;
            return (
              <li key={image.id} className="rounded-card border border-champagne-soft p-3">
                <div className="flex gap-3">
                  <Image src={`/media/${thumbKeyOf(image.storageKey)}`} alt={alt} width={96} height={96} unoptimized className="size-24 shrink-0 rounded-control bg-sand object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{name}</p>
                    <p className="text-xs text-muted">{copy.views[image.view as (typeof VIEWS)[number]] ?? image.view}</p>
                    {editable ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {index > 0 ? (
                          <ActionForm action={moveImageAction} locale={locale} keepFocus>
                            {hidden(image.id)}
                            <input type="hidden" name="direction" value="up" />
                            <FormButton label={copy.moveUp} srLabel={name} pendingLabel={saving} variant="secondary" className={small} />
                          </ActionForm>
                        ) : null}
                        {index < images.length - 1 ? (
                          <ActionForm action={moveImageAction} locale={locale} keepFocus>
                            {hidden(image.id)}
                            <input type="hidden" name="direction" value="down" />
                            <FormButton label={copy.moveDown} srLabel={name} pendingLabel={saving} variant="secondary" className={small} />
                          </ActionForm>
                        ) : null}
                        {!(keepOne && images.length === 1) ? (
                          <ActionForm action={removeImageAction} locale={locale}>
                            {hidden(image.id)}
                            <FormButton label={copy.remove} srLabel={name} pendingLabel={saving} variant="secondary" className={small} />
                          </ActionForm>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
                {editable ? (
                  <details className="group mt-3">
                    <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm text-wine underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                      <span aria-hidden="true" className="text-xs transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90">›</span>
                      {copy.edit}
                      <span className="sr-only"> {name}</span>
                    </summary>
                    <ActionForm action={updateImageAction} locale={locale} className="mt-3 space-y-3 rounded-control bg-ivory p-3">
                      {hidden(image.id)}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Select label={copy.view} name="view" defaultValue={image.view} options={VIEWS.map((v) => ({ value: v, label: copy.views[v] }))} />
                        {colors.length ? <Select label={copy.color} name="colorValueId" defaultValue={image.colorValueId ?? ""} options={[{ value: "", label: copy.anyColor }, ...colors]} /> : null}
                      </div>
                      <Field label={copy.altFa} name="altFa" defaultValue={image.alt.find((a) => a.locale === "fa")?.text} dir="rtl" maxLength={250} />
                      <Field label={copy.altEn} name="altEn" defaultValue={image.alt.find((a) => a.locale === "en")?.text} dir="ltr" maxLength={250} />
                      <FormButton label={copy.save} pendingLabel={saving} />
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
