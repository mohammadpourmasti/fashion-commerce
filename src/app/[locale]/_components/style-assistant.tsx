"use client";

import { useId, useState } from "react";
import { ArrowIcon, CloseIcon, HangerIcon } from "./icons";

type Labels = { title: string; question: string; open: string; close: string; ask: string; soon: string };

/**
 * Floating entry point to the style assistant. The AI module does not exist yet, so asking only says
 * it is coming soon. The bubble starts closed so it never covers content uninvited.
 */
export function StyleAssistant({ labels }: { labels: Labels }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const panelId = useId();

  return (
    <div className="fixed end-4 bottom-4 z-30 flex flex-col items-end gap-3 sm:end-6 sm:bottom-6" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <div id={panelId} data-open={open} inert={!open} className="panel w-64 rounded-card bg-sand p-4 text-espresso shadow-[0_14px_36px_-14px_rgb(48_35_33/0.45)]">
        <p className="text-sm font-semibold">{labels.title}</p>
        <p className="mt-1 text-sm" role="status">
          {asked ? labels.soon : labels.question}
        </p>
        <div className="mt-2 flex justify-end">
          <button type="button" onClick={() => setAsked(true)} aria-label={labels.ask} className="inline-flex size-9 items-center justify-center rounded-full bg-espresso text-ivory hover:bg-espresso-soft">
            <ArrowIcon />
          </button>
        </div>
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? labels.close : labels.open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-14 items-center justify-center rounded-full bg-espresso text-ivory shadow-lg hover:bg-espresso-soft"
      >
        {open ? <CloseIcon /> : <HangerIcon width="28" height="28" />}
      </button>
    </div>
  );
}
