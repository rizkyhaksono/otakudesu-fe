import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { getNewsPage } from "@/services/news";
import Pager from "@/components/media/pager";
import PageShell from "@/components/media/page-shell";
import EmptyState from "@/components/media/empty-state";
import JsonLd from "@/components/seo/json-ld";
import { absoluteUrl, localeAlternates } from "@/lib/site";
import { formatNewsDate } from "@/lib/date";
import { getDictionary } from "@/lib/i18n/server";

export const revalidate = 1800;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
};

const pageOf = (raw?: string) => Math.min(Math.max(Math.trunc(Number(raw)) || 1, 1), 500);
const pageHref = (page: number) => (page > 1 ? `/berita?page=${page}` : "/berita");

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ t }, { page }] = await Promise.all([getDictionary(params), searchParams]);
  const current = pageOf(page);
  const path = pageHref(current);

  return {
    title: current > 1 ? `${t.pages.news.title} · Halaman ${current}` : t.pages.news.title,
    description: t.pages.news.description,
    alternates: { canonical: path, languages: localeAlternates(path) },
  };
}

export default async function BeritaPage({ params, searchParams }: Props) {
  const [{ t }, { page }] = await Promise.all([getDictionary(params), searchParams]);
  const current = pageOf(page);
  const data = await getNewsPage(current).catch(() => null);
  const items = data?.items ?? [];
  const last = data ? Math.max(1, Math.ceil(data.total / data.per_page)) : 1;

  return (
    <PageShell
      title={t.pages.news.title}
      description={t.pages.news.description}
      crumbs={[
        { label: t.crumbs.home, href: "/" },
        { label: t.crumbs.news, href: "/berita" },
      ]}
      wide
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Berita anime terbaru",
          url: absoluteUrl(pageHref(current)),
          hasPart: items.slice(0, 30).map((item) => ({
            "@type": "NewsArticle",
            headline: item.title,
            url: item.link,
            datePublished: item.published_at ?? undefined,
          })),
        }}
      />

      {items.length ? (
        <ul className="grid-hairline md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/berita/${item.id}`}
                className="hover:bg-accent group flex h-full flex-col gap-2 p-4 transition-colors"
              >
                <span className="text-muted-foreground flex items-center gap-2 font-mono text-[0.65rem] uppercase">
                  {item.category ? <span className="text-primary">{item.category}</span> : null}
                  {item.published_at ? (
                    <time dateTime={item.published_at}>
                      {formatNewsDate(item.published_at)}
                    </time>
                  ) : null}
                </span>

                <span className="group-hover:text-primary flex items-start gap-2 font-semibold text-balance">
                  {item.title}
                  <ArrowRight
                    className="text-muted-foreground mt-1 size-3.5 shrink-0 transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>

                {item.summary ? (
                  <span className="text-muted-foreground line-clamp-2 text-sm">{item.summary}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {items.length ? (
        <Pager current={current} last={last} href={pageHref} />
      ) : (
        <EmptyState
          title={t.pages.news.emptyTitle}
          description={t.pages.news.emptyBody}
          action={{ href: "/", label: t.pages.news.backHome }}
        />
      )}
    </PageShell>
  );
}
