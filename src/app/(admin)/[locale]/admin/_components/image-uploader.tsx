"use client";

import { useRef, useState, useTransition } from "react";
import { cn } from "@/shared/lib/cn";
import type { ChangeState } from "../_lib/change-state";

type Copy = {
  add: string;
  addHint: string;
  uploading: string;
  uploaded: string;
  failedFile: string;
  reasons: Readonly<Record<string, string>>;
  unavailable: string;
};

/**
 * Chooses pictures and sends them one at a time to /api/admin/media, then attaches each uploaded
 * picture to the product. Every file gets its own line saying what happened, in words. Pictures
 * larger than the server's limit are refused here first, so a large file is not sent for nothing.
 */
export function ImageUploader({
  productId,
  locale,
  maxBytes,
  attach,
  copy,
  disabled,
}: {
  productId: string;
  locale: string;
  maxBytes: number;
  attach: (form: FormData) => Promise<ChangeState>;
  copy: Copy;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<{ id: number; text: string; failed: boolean }[]>([]);
  const [busy, start] = useTransition();
  const counter = useRef(0);

  const say = (text: string, failed = false, id = ++counter.current) => {
    setLines((current) => [...current.filter((l) => l.id !== id), { id, text, failed }]);
    return id;
  };

  const upload = async (file: File) => {
    const fill = (template: string, extra: Record<string, string> = {}) => Object.entries({ name: file.name, ...extra }).reduce((text, [k, v]) => text.replace(`{${k}}`, v), template);
    const id = say(fill(copy.uploading));
    if (file.size > maxBytes) return say(fill(copy.failedFile, { reason: copy.reasons.too_large ?? "" }), true, id);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/admin/media", { method: "POST", body });
      const answer = (await response.json().catch(() => ({}))) as { assetId?: string; code?: string };
      if (!response.ok || !answer.assetId) return say(fill(copy.failedFile, { reason: copy.reasons[answer.code ?? "unavailable"] ?? copy.unavailable }), true, id);
      const form = new FormData();
      form.set("productId", productId);
      form.set("assetId", answer.assetId);
      form.set("locale", locale);
      const attached = await attach(form);
      if (!attached?.ok) return say(fill(copy.failedFile, { reason: attached ? attached.problems.join(" ") : copy.unavailable }), true, id);
      say(fill(copy.uploaded), false, id);
    } catch {
      say(fill(copy.failedFile, { reason: copy.unavailable }), true, id);
    }
  };

  return (
    <div>
      <label className={cn("block text-sm font-medium", disabled && "opacity-50")}>
        {copy.add}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple
          disabled={disabled || busy}
          className="mt-1.5 block w-full rounded-control border border-stone bg-white px-3 py-2 text-sm file:me-3 file:rounded-control file:border-0 file:bg-wine file:px-4 file:py-2 file:text-sm file:font-medium file:text-ivory"
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])];
            if (files.length === 0) return;
            setLines([]);
            start(async () => {
              for (const file of files) await upload(file); // one after another, so the order is kept
              if (input.current) input.current.value = "";
            });
          }}
        />
        <span className="mt-1 block text-xs font-normal text-muted">{copy.addHint}</span>
      </label>
      <ul className="mt-3 space-y-1 text-sm" aria-live="polite">
        {lines.map((line) => (
          <li key={line.id} dir="auto" className={line.failed ? "text-danger" : "text-espresso"}>
            {line.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
