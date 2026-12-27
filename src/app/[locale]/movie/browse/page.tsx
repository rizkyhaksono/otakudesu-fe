import Link from "next/link";
import type { Metadata } from "next";
import { localeAlternates } from "@/lib/site";
import { notFound } from "next/navigation";
import { getMovieGenres, listMovies, type MovieCategory } from "@/services/movie";
import PageShell from "@/components/media/page-shell";
import PosterCard from "@/components/media/poster-card";
import PosterGrid from "@/components/media/poster-grid";
import Pager from "@/components/media/pager";
import EmptyState from "@/components/media/empty-state";
import GenreFilter from "@/components/media/genre-filter";
import { parseGenres } from "@/lib/genres";
import { isBackendReachable } from "@/lib/api";
import BackendDown from "@/components/media/backend-down";
import { cn } from "@/lib/utils";
import { getDictionary } from "@/lib/i18n/server";
import type { Dictionary } from "@/lib/i18n/dictionaries";

export const revalidate = 3600;

/** The value is the URL contract; the label is looked up per locale. */
const CATEGORIES: { value: MovieCategory; key: keyof Dictionary["pages"]["movie"] }[] = [
  { value: "trending", key: "categoryTrending" },
  { value: "popular", key: "categoryPopularMovies" },
  { value: "top-rated", key: "categoryTopRatedMovies" },
  { value: "tv", key: "categoryPopularSeries" },
  { value: "tv-top-rated", key: "categoryTopRatedSeries" },
];

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string; page?: string; genre?: string | string[] }>;
};

function resolve(value: string | undefined, genres: string[]) {
  const active = CATEGORIES.find((entry) => entry.value === value) ?? CATEGORIES[0]!;
  // TMDB cannot filter its trending chart, so a genre moves that tab to popular movies.
  return genres.length && active.value === "trending" ? CATEGORIES[1]! : active;
}

const isSeries = (category: MovieCategory) => category.startsWith("tv");

function browseHref(category: MovieCategory, genres: string[], page = 1) {
  const params = new URLSearchParams({ category });
  if (genres.length) params.set("genre", genres.join(","));
  if (page > 1) params.set("page", String(page));
  return `/movie/browse?${params}`;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ t }, { category, page, genre }] = await Promise.all([getDictionary(params), searchParams]);
  const genres = parseGenres(genre);
  const active = resolve(category, genres);
  const label = t.pages.movie[active.key];
  const number = Number.parseInt(page ?? "1", 10) || 1;

  return {
    title: number > 1 ? `${label} — ${t.common.page} ${number}` : label,
    description: t.pages.movie.description,
    alternates: { canonical: `/movie/browse?category=${active.value}`, languages: localeAlternates(`/movie/browse?category=${active.value}`) },
    // Genre combinations are endless; keep crawlers out of them.
    robots: number > 1 || genres.length ? { index: false, follow: !genres.length } : undefined,
  };
}

export default async function MovieBrowsePage({ params, searchParams }: Props) {
  const [{ t }, { category, page, genre }] = await Promise.all([getDictionary(params), searchParams]);
  const selected = parseGenres(genre);
  const active = resolve(category, selected);
  const label = t.pages.movie[active.key];
  const number = Number.parseInt(page ?? "1", 10) || 1;
  if (number < 1) notFound();

  const [data, allGenres] = await Promise.all([
    listMovies(active.value, number, selected),
    getMovieGenres(),
  ]);
  const genres = (isSeries(active.value) ? allGenres.tv : allGenres.movie).map(({ id, name }) => ({
    slug: String(id),
    name,
  }));
  const empty = data.results.length === 0;
  const backendUp = empty ? await isBackendReachable() : true;

  return (
    <PageShell
      title={label}
      description={t.pages.movie.description}
      crumbs={[
        { label: t.crumbs.home, href: "/" },
        { label: t.crumbs.movie, href: "/movie" },
        { label, href: `/movie/browse?category=${active.value}` },
      ]}
      wide
    >
      <nav aria-label={t.pages.tv.categories} className="flex-hairline mb-3">
        {CATEGORIES.map((entry) => (
          <Link
            key={entry.value}
            // Movies and series have different genre ids, so the choice only survives within one of them.
            href={browseHref(entry.value, isSeries(entry.value) === isSeries(active.value) ? selected : [])}
            className={cn(
              "press px-3 py-1.5 font-mono text-xs uppercase",
              entry.value === active.value
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-background hover:bg-accent",
            )}
          >
            {t.pages.movie[entry.key]}
          </Link>
        ))}
      </nav>

      <div className="mb-6">
        <GenreFilter
          genres={genres}
          selected={selected}
          href={(next) => browseHref(active.value, next)}
          t={t}
        />
      </div>

      {empty && !backendUp ? <BackendDown /> : null}

      {empty && backendUp ? (
        <EmptyState
          title={selected.length ? t.pages.movie.noResults : t.pages.movie.emptyTitle}
          description={selected.length ? undefined : t.pages.movie.emptyBody}
          action={{ href: "/", label: t.pages.news.backHome }}
        />
      ) : null}

      {data.results.length ? (
        <>
          <PosterGrid>
            {data.results.map((item, index) => (
              <PosterCard
                key={`${item.media_type}-${item.id}`}
                href={item.media_type === "tv" ? `/movie/tv/${item.id}` : `/movie/${item.id}`}
                title={item.title ?? t.common.untitled}
                poster={item.poster}
                badge={item.media_type === "tv" ? t.crumbs.tv : t.crumbs.movie}
                rating={item.rating ? item.rating.toFixed(1) : null}
                meta={item.release_year ? String(item.release_year) : null}
                priority={index < 7}
              />
            ))}
          </PosterGrid>
          <Pager
            current={data.page}
            last={data.total_pages}
            href={(target) => browseHref(active.value, selected, target)}
          />
        </>
      ) : null}
    </PageShell>
  );
}
