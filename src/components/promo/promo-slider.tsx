"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { trackOnce } from "@/lib/analytics";
import { cn } from "@/lib/utils";

export type PromoSlide = {
  name: string;
  host: string;
  href: string;
  image: string;
  tagline: string;
};

const INTERVAL_MS = 3000;

/** Auto-advancing banner (3 s), paused while hovered or focused, and for reduced motion. */
export default function PromoSlider({
  slides,
  slot,
  intro,
  cta,
}: {
  slides: PromoSlide[];
  slot: string;
  intro: string;
  cta: string;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const section = useRef<HTMLElement>(null);
  const go = (step: number) => setIndex((i) => (i + step + slides.length) % slides.length);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % slides.length), INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  // Seen = at least half of the banner on screen; clicks alone give no click rate.
  const product = slides[index]?.name;
  useEffect(() => {
    if (!section.current || !product) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) trackOnce(`${slot}/${product}`, "promo-view", { product, slot });
      },
      { threshold: 0.5 },
    );
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [product, slot]);

  return (
    <section
      ref={section}
      aria-roledescription="carousel"
      aria-label={intro}
      className="flex border bg-card"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(event) => {
        touchX.current = event.touches[0]?.clientX ?? null;
        setPaused(true);
      }}
      onTouchEnd={(event) => {
        const start = touchX.current;
        const end = event.changedTouches[0]?.clientX;
        touchX.current = null;
        setPaused(false);
        if (start === null || end === undefined || Math.abs(end - start) < 40) return;
        go(end < start ? 1 : -1);
      }}
    >
      <div className="min-w-0 flex-1 overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {slides.map((slide, i) => (
            <a
              key={slide.href}
              href={slide.href}
              target="_blank"
              rel="sponsored noopener"
              aria-hidden={i !== index}
              tabIndex={i === index ? 0 : -1}
              data-umami-event="promo-click"
              data-umami-event-product={slide.name}
              data-umami-event-slot={slot}
              className="group flex w-full shrink-0 items-stretch"
            >
              <div className="relative aspect-video w-24 shrink-0 overflow-hidden border-r bg-muted sm:w-56">
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 224px, 128px"
                  className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 py-2 sm:gap-1.5 sm:px-4">
                <p className="truncate text-xs text-muted-foreground">{intro}</p>
                <p className="truncate font-display text-base leading-tight font-bold uppercase sm:text-xl">
                  {slide.name}
                </p>
                <p className="line-clamp-2 text-xs sm:text-sm">{slide.tagline}</p>
                <span className="hidden w-fit items-center gap-1 bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground group-hover:bg-primary/90 sm:inline-flex">
                  {cta} {slide.host}
                  <ArrowUpRight className="size-4" aria-hidden />
                </span>
              </div>
            </a>
          ))}
        </div>
      </div>

      {slides.length > 1 ? (
        <div className="flex shrink-0 flex-col items-center justify-center gap-1.5 border-l px-2 sm:px-3">
          <div className="flex">
            <button
              type="button"
              aria-label="Sebelumnya"
              onClick={() => go(-1)}
              className="flex size-8 items-center justify-center border hover:bg-accent"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Berikutnya"
              onClick={() => go(1)}
              className="-ml-px flex size-8 items-center justify-center border hover:bg-accent"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex gap-1">
            {slides.map((slide, i) => (
              <button
                key={slide.href}
                type="button"
                aria-label={slide.name}
                aria-current={i === index}
                onClick={() => setIndex(i)}
                className="flex h-4 items-center"
              >
                <span
                  className={cn(
                    "block h-1 w-4 transition-colors",
                    i === index ? "bg-primary" : "bg-foreground/25"
                  )}
                />
              </button>
            ))}
          </div>
          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {index + 1}/{slides.length}
          </span>
        </div>
      ) : null}
    </section>
  );
}
