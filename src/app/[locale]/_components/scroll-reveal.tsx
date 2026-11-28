"use client";

import { useEffect } from "react";

/**
 * Fallback for `.rise-in` in browsers without CSS scroll-driven animations (ADR-033).
 *
 * Where scroll-driven animations exist, CSS does the whole job and this does nothing. Elsewhere it
 * hides only the `.rise-in` blocks that start below the fold, then fades each one in as it
 * approaches the viewport. Content is never hidden without JavaScript, above the fold, under
 * `prefers-reduced-motion`, or when printing, and if an observer cannot run nothing is hidden.
 */
export function ScrollReveal() {
  useEffect(() => {
    if (CSS.supports("animation-timeline: view()")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window)) return;

    const targets = [...document.querySelectorAll<HTMLElement>(".rise-in")];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "in";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );

    for (const element of targets) {
      // Already visible on arrival: leave it alone, so nothing flashes.
      if (element.getBoundingClientRect().top < window.innerHeight * 0.92) continue;
      element.dataset.reveal = "pending";
      observer.observe(element);
    }

    const showAll = () => {
      for (const element of targets) element.dataset.reveal = "in";
    };
    window.addEventListener("beforeprint", showAll);

    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", showAll);
      for (const element of targets) delete element.dataset.reveal;
    };
  }, []);

  return null;
}
