import Image from "next/image";
import type { MovieDetail } from "@/types/api";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { cn } from "@/lib/utils";

/**
 * Trailer plus the official services that carry the title in Indonesia.
 *
 * TMDB publishes one watch page per title rather than a link per service, so
 * the services are plain rows with a single link below them. Crediting
 * JustWatch is a condition of using this data.
 */
export default function WatchOptions({ detail, t }: { detail: MovieDetail; t: Dictionary }) {
  const copy = t.pages.movie;
  const offers = {
    subscription: copy.offerSubscription,
    free: copy.offerFree,
    ads: copy.offerAds,
    rent: copy.offerRent,
    buy: copy.offerBuy,
  };
  const trailerId = detail.trailer ? new URL(detail.trailer).searchParams.get("v") : null;
  const { link, providers } = detail.watch;

  return (
    <div>
      {detail.trailer && trailerId ? (
        <div className="mb-6">
          <div className="bg-muted relative aspect-video w-full border">
            <iframe
              src={`https://www.youtube.com/embed/${trailerId}?rel=0&playsinline=1`}
              title={`Trailer ${detail.title ?? ""}`}
              className="absolute inset-0 size-full"
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              loading="lazy"
              // YouTube refuses to play embeds that arrive without a Referer (error 153).
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          <a
            href={detail.trailer}
            target="_blank"
            data-umami-event="movie-trailer"
            data-umami-event-title={detail.title ?? ""}
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-primary mt-2 inline-block font-mono text-xs uppercase"
          >
            {t.common.openOnYoutube} <span aria-hidden>↗</span>
          </a>
        </div>
      ) : null}

      <section>
        <h2 className="eyebrow mb-2">{copy.watchTitle}</h2>
        {providers.length ? (
          <>
            <ul className={cn("grid-hairline", providers.length > 1 && "sm:grid-cols-2")}>
              {providers.map((provider) => (
                <li key={provider.id} className="flex items-center gap-3 p-3">
                  {provider.logo ? (
                    <Image src={provider.logo} alt="" width={40} height={40} className="size-10 border" />
                  ) : null}
                  <span className="min-w-0">
                    <span className="block text-sm font-medium break-words">{provider.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {provider.offers.map((offer) => offers[offer]).join(" · ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {link ? (
              <a
                href={link}
                target="_blank"
                data-umami-event="movie-watch"
                data-umami-event-title={detail.title ?? ""}
                rel="noopener noreferrer"
                className="press bg-foreground text-background hover:bg-primary hover:text-primary-foreground mt-3 inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                {copy.watchLink} <span aria-hidden>↗</span>
              </a>
            ) : null}
            <p className="text-muted-foreground mt-2 text-xs">{copy.watchCredit}</p>
          </>
        ) : (
          <p className="text-muted-foreground border p-4 text-sm">{copy.watchEmpty}</p>
        )}
      </section>
    </div>
  );
}
