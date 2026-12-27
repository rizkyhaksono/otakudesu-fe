import Link from "next/link";
import { Check } from "lucide-react";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { MAX_GENRES, toggleGenre } from "@/lib/genres";
import { cn } from "@/lib/utils";

/**
 * Multi-select genre chips, shared by the anime, comic and movie listings.
 *
 * Plain links, so it works without JavaScript. Combinations run into the
 * millions and each one costs an upstream request, so they are neither
 * prefetched nor offered to crawlers.
 *
 * Folded by default: the full list pushes the results off a phone screen.
 */
export default function GenreFilter({
  genres,
  selected,
  href,
  t,
}: {
  genres: { slug: string; name: string }[];
  selected: string[];
  href: (selected: string[]) => string;
  t: Dictionary;
}) {
  if (!genres.length) return null;

  const names = genres.filter((genre) => selected.includes(genre.slug)).map((genre) => genre.name);
  const full = selected.length >= MAX_GENRES;
  const chip = "press flex items-center gap-1 px-3 py-1.5 font-mono text-xs uppercase";
  const on = "bg-primary text-primary-foreground font-semibold";
  const off = "bg-background hover:bg-accent";

  return (
    <details open={selected.length > 0}>
      <summary className="eyebrow hover:text-foreground w-fit cursor-pointer py-2">
        {t.pages.comicBrowse.genre}: {names.join(", ") || t.pages.comicBrowse.all} ({genres.length})
      </summary>
      <p className="text-muted-foreground text-xs">{t.common.genreHint.replace("{max}", String(MAX_GENRES))}</p>
      <div className="flex-hairline mt-1.5">
        <Link href={href([])} prefetch={false} scroll={false} className={cn(chip, selected.length ? off : on)}>
          {t.pages.comicBrowse.all}
        </Link>
        {genres.map((genre) => {
          const active = selected.includes(genre.slug);
          if (full && !active) {
            return (
              <span key={genre.slug} aria-disabled className={cn(chip, "bg-background text-muted-foreground/50")}>
                {genre.name}
              </span>
            );
          }
          const next = toggleGenre(selected, genre.slug);
          return (
            <Link
              key={genre.slug}
              href={href(next)}
              prefetch={false}
              scroll={false}
              rel={next.length > 1 ? "nofollow" : undefined}
              aria-current={active || undefined}
              className={cn(chip, active ? on : off)}
            >
              {active ? <Check className="size-3" aria-hidden /> : null}
              {genre.name}
            </Link>
          );
        })}
      </div>
    </details>
  );
}
