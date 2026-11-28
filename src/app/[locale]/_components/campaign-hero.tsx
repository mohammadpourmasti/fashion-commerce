"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type ReactNode, type TouchEvent } from "react";
import { cn } from "@/shared/lib/cn";
import { ArrowIcon, ChevronIcon } from "./icons";

/**
 * Campaign hero carousel (ADR-033). Three slides cross-fade; a thin progress bar both shows and
 * drives the timing (its CSS animation ends -> next slide), so there is no timer in JavaScript.
 *
 * Loading: only the first slide's image is mounted (and prioritised) at first. The next slide is
 * mounted shortly after the page has loaded, and each slide mounts its neighbours when it becomes
 * active, so an image is always on screen well before it is needed and the other full-size images
 * are not fetched up front. Any interaction with the hero mounts them all.
 *
 * Accessibility: manual previous, next and per-slide controls; a pause button (WCAG 2.2.2);
 * auto-advance stops on hover, on keyboard focus, while the tab is hidden and for
 * `prefers-reduced-motion`; inactive slides are `inert` and hidden from assistive technology.
 */

export type HeroSlide = {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  cta: string;
  href: string;
  /** The campaign image (server-rendered), filling a relative box. */
  media: ReactNode;
};

export type HeroLabels = {
  region: string;
  slide: string;
  of: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
};

const SLIDE_MS = 7000;

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    (notify) => {
      document.addEventListener("visibilitychange", notify);
      return () => document.removeEventListener("visibilitychange", notify);
    },
    () => document.hidden,
    () => false,
  );
}

export function CampaignHero({ slides, labels }: { slides: readonly HeroSlide[]; labels: HeroLabels }) {
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [seen, setSeen] = useState<readonly number[]>([0]);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const hidden = usePageHidden();

  const total = slides.length;
  const autoplay = !reduced;
  const playing = autoplay && !userPaused && !hovered && !focused && !hidden;

  const mount = useCallback(
    (indexes: readonly number[]) => setSeen((current) => (indexes.every((i) => current.includes(i)) ? current : [...new Set([...current, ...indexes])])),
    [],
  );
  const warmAll = useCallback(() => mount(Array.from({ length: total }, (_, i) => i)), [mount, total]);

  // After the page has loaded and gone idle, fetch the second slide's image.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => mount([1 % total]), 1500);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (timer) clearTimeout(timer);
    };
  }, [mount, total]);

  const go = useCallback(
    (to: number) => {
      const target = ((to % total) + total) % total;
      setIndex(target);
      mount([target, (target + 1) % total, (target - 1 + total) % total]);
    },
    [mount, total],
  );
  const next = useCallback(() => go(index + 1), [go, index]);
  const previous = useCallback(() => go(index - 1), [go, index]);

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    if (event.target.matches(":focus-visible")) setFocused(true);
  };
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  };
  const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
    if (touchStart === null) return;
    const delta = event.changedTouches[0]!.clientX - touchStart;
    setTouchStart(null);
    if (Math.abs(delta) < 48) return;
    // Swiping toward the inline end goes forward in LTR and backward in RTL, like turning a page.
    const rtl = document.documentElement.dir === "rtl";
    const forward = rtl ? delta > 0 : delta < 0;
    if (forward) next();
    else previous();
  };

  const count = (n: number) => `${labels.slide} ${n} ${labels.of} ${total}`;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={labels.region}
      className="relative bg-ivory"
      onMouseEnter={() => {
        setHovered(true);
        warmAll();
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => {
        warmAll();
        onFocus(event);
      }}
      onBlur={onBlur}
      onTouchStart={(event) => {
        warmAll();
        setTouchStart(event.touches[0]!.clientX);
      }}
      onTouchEnd={onTouchEnd}
    >
      {/* One stage on every screen size: the photograph fills it and runs under the translucent
          header. The text sits over a soft ivory gradient at the bottom on phones and, from lg, is
          centred in the open physical right side of the photograph. */}
      <div className="relative -mt-[4.0625rem] h-[100svh] max-h-[46rem] min-h-[34rem] overflow-hidden sm:-mt-[5.0625rem] lg:h-[40vw] lg:max-h-[44rem] lg:min-h-[35rem]">
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className="hero-media absolute inset-0 bg-sand"
            data-active={i === index}
            aria-hidden={i !== index}
            inert={i !== index}
          >
            <div className="hero-zoom absolute inset-0 max-lg:top-16 max-lg:sm:top-20">{seen.includes(i) ? slide.media : null}</div>
          </div>
        ))}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-linear-to-t from-ivory/95 from-12% via-ivory/80 via-60% to-transparent lg:hidden" />
        <div className="pointer-events-none absolute inset-y-0 hidden w-3/5 bg-linear-to-l from-ivory/85 via-ivory/45 to-transparent ltr:end-0 rtl:start-0 lg:block" />

        <div className="absolute inset-0 z-10 mx-auto flex w-full max-w-page flex-col justify-end px-4 pb-20 sm:px-8 lg:justify-center lg:px-20 lg:pt-20 lg:pb-0">
          <div className="grid text-center lg:w-[34rem] lg:max-w-[46%] lg:ltr:ms-auto lg:rtl:me-auto" aria-live={playing ? "off" : "polite"}>
            {slides.map((slide, i) => {
              const Title = i === 0 ? "h1" : "h2";
              return (
                <div
                  key={slide.id}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={count(i + 1)}
                  className="hero-text col-start-1 row-start-1"
                  data-active={i === index}
                  inert={i !== index}
                >
                  {/* A Latin eyebrow keeps its spaced capitals even on the Persian page. */}
                  <p
                    dir="auto"
                    className="eyebrow text-espresso"
                    {...(/^[ -~]+$/.test(slide.eyebrow) ? { lang: "en", style: { letterSpacing: "0.35em", textTransform: "uppercase" as const } } : {})}
                  >
                    {slide.eyebrow}
                  </p>
                  <Title className="mt-3 font-display text-display font-light tracking-display text-balance text-espresso max-lg:text-[2.125rem] sm:mt-5 sm:max-lg:text-[3rem]">
                    {slide.title}
                  </Title>
                  <p className="mx-auto mt-3 max-w-prose text-base text-espresso-soft sm:mt-5 sm:text-lead">{slide.lead}</p>
                  <div className="mt-5 sm:mt-8">
                    <Link
                      href={slide.href}
                      className="inline-flex h-12 items-center justify-center gap-3 rounded-hairline bg-espresso px-7 text-sm font-medium whitespace-nowrap text-ivory transition-colors duration-300 hover:bg-espresso-soft sm:h-13 sm:px-8"
                    >
                      {slide.cta}
                      <ArrowIcon />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Previous and next: at the physical left edge on wide screens (phones swipe). */}
        <div className="absolute top-1/2 z-20 hidden -translate-y-1/2 items-center ltr:start-2 rtl:end-2 lg:flex">
          <button type="button" onClick={previous} aria-label={labels.previous} className="inline-flex size-11 items-center justify-center text-ivory drop-shadow-[0_0_6px_rgb(48_35_33/0.7)] hover:text-champagne-soft">
            <ChevronIcon className="rotate-180" width="30" height="30" />
          </button>
          <button type="button" onClick={next} aria-label={labels.next} className="inline-flex size-11 items-center justify-center text-ivory drop-shadow-[0_0_6px_rgb(48_35_33/0.7)] hover:text-champagne-soft">
            <ChevronIcon width="30" height="30" />
          </button>
        </div>

        {/* Slide dots: a column at the physical right edge on wide screens, a row on phones. */}
        <div
          role="group"
          aria-label={labels.region}
          className="absolute inset-x-0 bottom-2 z-20 flex justify-center lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:-translate-y-1/2 lg:flex-col lg:ltr:end-3 lg:rtl:start-3"
        >
          {slides.map((slide, i) => {
            const active = i === index;
            return (
              <button
                key={slide.id}
                type="button"
                aria-label={count(i + 1)}
                aria-current={active ? "true" : undefined}
                onClick={() => go(i)}
                className="group inline-flex size-8 items-center justify-center"
              >
                <span className={cn("block size-2 rounded-full transition-colors", active ? "bg-espresso" : "bg-espresso/25 group-hover:bg-espresso/50")} />
              </button>
            );
          })}
        </div>

        {/* Counter, timing bar (it drives auto-advance) and the pause control. */}
        <div className="absolute bottom-10 z-20 flex items-center gap-3 rounded-control bg-ivory/60 px-3 text-espresso rtl:flex-row-reverse max-lg:inset-x-0 max-lg:mx-auto max-lg:w-fit lg:bottom-6 lg:ltr:start-6 lg:rtl:end-6">
          <span dir="ltr" className="text-sm tabular-nums" aria-hidden="true">
            {index + 1} / {total}
          </span>
          <span className="relative block h-px w-10 overflow-hidden bg-espresso/20" aria-hidden="true">
            <span
              key={index}
              className={cn("absolute inset-0 block bg-espresso", autoplay && "hero-progress")}
              style={{ "--hero-duration": `${SLIDE_MS}ms`, animationPlayState: playing ? "running" : "paused" } as CSSProperties}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget && autoplay) next();
              }}
            />
          </span>
          {autoplay ? (
            <button
              type="button"
              onClick={() => setUserPaused((value) => !value)}
              aria-label={userPaused ? labels.play : labels.pause}
              aria-pressed={userPaused}
              className="inline-flex size-9 items-center justify-center hover:text-stone-ink"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                {userPaused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
