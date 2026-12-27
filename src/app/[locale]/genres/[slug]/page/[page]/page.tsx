import type { Metadata } from "next";
import { localeAlternates } from "@/lib/site";
import { notFound } from "next/navigation";
import { getAnimeByGenre, getGenres } from "@/services/anime";
import PageShell from "@/components/media/page-shell";
import { dictionaryFor } from "@/lib/i18n/server";
import PosterCard from "@/components/media/poster-card";
import PosterGrid from "@/components/media/poster-grid";
import Pager from "@/components/media/pager";
import EmptyState from "@/components/media/empty-state";
import GenreFilter from "@/components/media/genre-filter";
import { parseGenres } from "@/lib/genres";

export const revalidate = 1800;

/** `slug` is one genre or several joined by commas: `/genres/action,comedy/page/1`. */
type Props = { params: Promise<{ slug: string; page: string; locale: string }> };

const pretty = (genres: string[]) =>
  genres
    .map((slug) =>
      slug
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" "),
    )
    .join(", ");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, page, locale } = await params;
  const t = dictionaryFor(locale);
  const number = Number.parseInt(page, 10);
  const genres = parseGenres(decodeURIComponent(slug));
  const name = pretty(genres);
  const suffix = number > 1 ? ` — ${t.common.page} ${number}` : "";

  return {
    title: `${t.crumbs.anime} ${name}${suffix}`,
    description: `${t.crumbs.anime} · ${name}. ${t.pages.genres.description}`,
    alternates: { canonical: `/genres/${slug}/page/${number}`, languages: localeAlternates(`/genres/${slug}/page/${number}`) },
    // Genre combinations are endless; keep crawlers out of them.
    robots: number > 1 || genres.length > 1 ? { index: false, follow: genres.length < 2 } : undefined,
  };
}

export default async function GenrePagedPage({ params }: Props) {
  const { slug, page, locale } = await params;
  const t = dictionaryFor(locale);
  const number = Number.parseInt(page, 10);
  if (!Number.isInteger(number) || number < 1) notFound();

  const selected = parseGenres(decodeURIComponent(slug));
  const [data, genres] = await Promise.all([getAnimeByGenre(selected, number), getGenres()]);
  if (!data) notFound();

  const name = pretty(selected);

  return (
    <PageShell
      title={`${t.crumbs.genres} ${name}`}
      crumbs={[
        { label: t.crumbs.home, href: "/" },
        { label: t.crumbs.genres, href: "/genres" },
        { label: name, href: `/genres/${slug}` },
      ]}
      wide
    >
      <div className="mb-6">
        <GenreFilter
          genres={genres.flatMap(({ slug, name }) => (slug && name ? [{ slug, name }] : []))}
          selected={selected}
          href={(next) => (next.length ? `/genres/${next.join(",")}/page/1` : "/genres")}
          t={t}
        />
      </div>

      {data.anime.length ? (
        <PosterGrid>
          {data.anime.map((item, index) => (
            <PosterCard
              key={item.slug}
              href={`/anime/${item.slug}`}
              title={item.title ?? t.common.untitled}
              poster={item.poster}
              badge={item.episode_count ? `${item.episode_count} ${t.common.episodesShort}` : null}
              rating={item.rating}
              meta={item.studio}
              priority={index < 7}
            />
          ))}
        </PosterGrid>
      ) : (
        <EmptyState
          title={t.pages.genres.emptyInGenre}
          action={{ href: "/genres", label: t.pages.genres.otherGenres }}
        />
      )}

      {data.pagination ? (
        <Pager
          current={data.pagination.current_page}
          last={data.pagination.last_visible_page}
          href={(target) => `/genres/${slug}/page/${target}`}
        />
      ) : null}
    </PageShell>
  );
}
