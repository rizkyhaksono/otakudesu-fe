"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Loader2, MonitorPlay } from "lucide-react";
import type { EpisodeMirror } from "@/types/api";
import type { MuseMatch, SourceMirror } from "@/services/anime";
import { Button } from "@/components/ui/button";
import { track, trackOnce } from "@/lib/analytics";
import VideoPlayer, { type VideoSource } from "@/components/anime/video-player";

type Status = "idle" | "loading" | "ready" | "error";
type Resolved = { url: string; embeddable: boolean; video: VideoSource | null };
export type PlayerSource = ({ kind: "video" } & VideoSource) | { kind: "iframe"; url: string };

// Per-page-load cache of resolved mirror tokens (each costs an upstream call).
const resolvedCache: Record<string, Resolved> = {};

async function resolve(mirror: EpisodeMirror): Promise<Resolved | null> {
  const cached = resolvedCache[mirror.content];
  if (cached) return cached;
  try {
    const response = await fetch(`/api/mirror?content=${encodeURIComponent(mirror.content)}`, {
      cache: "force-cache",
    });
    const body = (await response.json()) as { data?: Partial<Resolved> };
    if (!body.data?.url) return null;
    const entry: Resolved = {
      url: body.data.url,
      embeddable: body.data.embeddable !== false,
      video: body.data.video ?? null,
    };
    resolvedCache[mirror.content] = entry;
    return entry;
  } catch {
    return null;
  }
}

/**
 * Episode player with a server switcher.
 *
 * Direct video files (MP4/HLS pulled from the mirror page by the backend) play
 * in our own `VideoPlayer`; the mirror's iframe is only used when it has no
 * direct file and allows embedding. Iframe-only hosts that refuse embedding
 * get an "open in a new tab" escape hatch instead of a blank frame.
 *
 * When a direct file fails to play, the next untried server is resolved
 * automatically. Server names are shown as "Server N", never the host.
 */
export default function EpisodePlayer({
  title,
  storageKey,
  seriesTitle,
  episodeNumber,
  initialSource,
  mirrors,
  muse,
}: {
  title: string;
  /** Key for the resume position, e.g. `slug/episode`. */
  storageKey: string;
  /** Series title and episode, used to look up backup servers on other sites. */
  seriesTitle: string;
  episodeNumber: number;
  initialSource?: PlayerSource | null;
  mirrors: EpisodeMirror[];
  /** Official licensed playlist, when one matches this series. */
  muse?: MuseMatch | null;
}) {
  // Group by quality so the switcher reads "480p: Server 1, 2, 3".
  const groups = useMemo(() => {
    const byQuality = new Map<string, EpisodeMirror[]>();
    for (const mirror of mirrors) {
      const key = mirror.quality ?? "auto";
      byQuality.set(key, [...(byQuality.get(key) ?? []), mirror]);
    }
    return [...byQuality.entries()].sort(
      (a, b) => Number.parseInt(a[0], 10) - Number.parseInt(b[0], 10),
    );
  }, [mirrors]);

  const [selected, setSelected] = useState<string | null>(null);
  const [source, setSource] = useState<PlayerSource | null>(initialSource ?? null);
  const [status, setStatus] = useState<Status>(initialSource ? "ready" : "idle");
  const [blocked, setBlocked] = useState<string | null>(null);
  const tried = useRef(new Set<string>());

  const run = useRef(0);

  // Backup servers from other anime sites, fetched in the background. The
  // promise lets the fallback loop wait for them when everything else failed.
  const [extras, setExtras] = useState<SourceMirror[]>([]);
  const extrasReady = useRef<Promise<SourceMirror[]>>(Promise.resolve([]));
  useEffect(() => {
    let alive = true;
    const pending = fetch(
      `/api/sources?title=${encodeURIComponent(seriesTitle)}&episode=${episodeNumber}`,
    )
      .then((response) => response.json() as Promise<{ data?: { mirrors?: SourceMirror[] } }>)
      .then((body) => body.data?.mirrors ?? [])
      .catch(() => [] as SourceMirror[]);
    extrasReady.current = pending;
    void pending.then((list) => {
      if (alive) setExtras(list);
    });
    return () => {
      alive = false;
    };
  }, [seriesTitle, episodeNumber]);

  const extraKey = (extra: SourceMirror) => extra.video?.url ?? extra.embed ?? "";
  const applyExtra = (extra: SourceMirror) => {
    tried.current.add(extraKey(extra));
    setSelected(extraKey(extra));
    setBlocked(null);
    setSource(extra.video ? { kind: "video", ...extra.video } : { kind: "iframe", url: extra.embed! });
    setStatus("ready");
  };

  /*
   * Play `first`, and when it cannot play (resolve failed, host refuses
   * embedding, or the file errors later) keep going through every untried
   * server, best quality first. Only when all are exhausted does the user see
   * an error or the "open in a new tab" fallback.
   */
  const play = useCallback(
    async (first: EpisodeMirror | null) => {
      const id = ++run.current;
      const rest = mirrors
        .filter((mirror) => mirror !== first && !tried.current.has(mirror.content))
        .sort((a, b) => Number.parseInt(b.quality ?? "0", 10) - Number.parseInt(a.quality ?? "0", 10));
      const queue = first ? [first, ...rest] : rest;

      setBlocked(null);
      setStatus("loading");
      let lastBlocked: string | null = null;

      for (const mirror of queue) {
        tried.current.add(mirror.content);
        setSelected(mirror.content);
        const entry = await resolve(mirror);
        if (id !== run.current) return; // the user picked something else meanwhile
        if (entry?.video) {
          setSource({ kind: "video", ...entry.video });
          setStatus("ready");
          return;
        }
        if (entry?.embeddable) {
          setSource({ kind: "iframe", url: entry.url });
          setStatus("ready");
          return;
        }
        if (entry) lastBlocked ??= entry.url;
      }

      // Every otakudesu server failed: fall back to the other sites.
      const backups = await extrasReady.current;
      if (id !== run.current) return;
      const backup = backups.find((extra) => !tried.current.has(extraKey(extra)));
      if (backup) {
        applyExtra(backup);
        return;
      }

      setSource(null);
      trackOnce(storageKey, "anime-unavailable", { episode: title, slug: storageKey });
      setBlocked(lastBlocked);
      setStatus(lastBlocked ? "ready" : "error");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applyExtra only touches setters and refs
    [mirrors, storageKey, title],
  );

  // A manual pick retries that server even if it was tried before.
  const pick = (mirror: EpisodeMirror) => {
    track("anime-server-pick", { slug: storageKey, quality: mirror.quality, server: "main" });
    tried.current.delete(mirror.content);
    void play(mirror);
  };

  const onVideoError = useCallback(() => {
    track("anime-server-error", { slug: storageKey });
    void play(null);
  }, [play, storageKey]);

  // The page found nothing playable among its first few servers: keep
  // searching the rest in the browser instead of showing an empty frame.
  useEffect(() => {
    if (initialSource) return;
    const id = window.setTimeout(() => void play(null), 0);
    return () => window.clearTimeout(id);
  }, [initialSource, play]);

  return (
    <div>
      <div className="relative aspect-video w-full border bg-black">
        {source?.kind === "video" ? (
          <VideoPlayer
            key={source.url}
            source={source}
            title={title}
            storageKey={storageKey}
            onError={onVideoError}
          />
        ) : null}

        {source?.kind === "iframe" ? (
          <iframe
            key={source.url}
            src={source.url}
            title={title}
            className="absolute inset-0 size-full"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer"
            // Playback inside another site's frame is invisible to us; loading is the closest signal.
            onLoad={() => trackOnce(storageKey, "anime-embed", { episode: title, slug: storageKey })}
          />
        ) : null}

        {status === "loading" ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <Loader2 className="size-6 animate-spin text-white" aria-hidden />
            <span className="sr-only">Memuat server…</span>
          </div>
        ) : null}

        {status === "error" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 p-6 text-center">
            <AlertTriangle className="size-6 text-white" aria-hidden />
            <p className="text-sm text-white">Semua server gagal dimuat.</p>
            <p className="text-xs text-white/70">Coba lagi nanti, atau pilih server di bawah.</p>
          </div>
        ) : null}

        {blocked ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <ExternalLink className="size-6 text-white/70" aria-hidden />
            <p className="text-sm text-white">Tidak ada server yang bisa diputar di sini.</p>
            <p className="max-w-sm text-xs text-white/70">
              Buka di tab baru, atau pilih server lain di bawah.
            </p>
            <a
              href={blocked}
              target="_blank"
              rel="noopener noreferrer"
              className="press bg-foreground text-background hover:bg-primary hover:text-primary-foreground inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
            >
              <ExternalLink className="size-4" aria-hidden />
              Buka di tab baru
            </a>
          </div>
        ) : null}

        {status === "idle" && !source && !blocked ? (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
            Pilih server di bawah untuk mulai menonton.
          </div>
        ) : null}
      </div>

      {muse ? (
        <div className="mt-3 border">
          <p className="eyebrow flex items-center gap-1.5 border-b px-3 py-2">
            <MonitorPlay className="size-3.5" aria-hidden />
            Sumber resmi
          </p>
          <div className="flex flex-wrap items-center gap-2 p-2">
            <Button
              size="sm"
              variant={source?.kind === "iframe" && source.url === muse.url ? "default" : "outline"}
              className="press h-7 font-mono text-xs"
              onClick={() => {
                track("anime-official-playlist", { slug: storageKey });
                setSelected(null);
                setBlocked(null);
                setSource({ kind: "iframe", url: muse.url });
                setStatus("ready");
              }}
            >
              Playlist resmi
            </Button>
            <span className="text-muted-foreground text-xs">
              Berlisensi, berisi seluruh seri (bukan per episode).
            </span>
          </div>
        </div>
      ) : null}

      {groups.length || extras.length ? (
        <div className="mt-3 border">
          <p className="eyebrow flex items-center gap-1.5 border-b px-3 py-2">
            <MonitorPlay className="size-3.5" aria-hidden />
            Pilih server
          </p>

          <div className="divide-y">
            {groups.map(([quality, list]) => (
              <div key={quality} className="flex flex-wrap items-center gap-1.5 p-2">
                <span className="text-muted-foreground w-12 shrink-0 font-mono text-xs tabular-nums">
                  {quality}
                </span>
                {list.map((mirror, index) => (
                  <Button
                    key={mirror.content}
                    size="sm"
                    variant={selected === mirror.content ? "default" : "outline"}
                    onClick={() => pick(mirror)}
                    className="press h-7 font-mono text-xs"
                  >
                    Server {index + 1}
                  </Button>
                ))}
              </div>
            ))}
            {extras.length ? (
              <div className="flex flex-wrap items-center gap-1.5 p-2">
                <span className="text-muted-foreground shrink-0 pr-1 font-mono text-xs">Cadangan</span>
                {extras.map((extra, index) => (
                  <Button
                    key={extraKey(extra)}
                    size="sm"
                    variant={selected === extraKey(extra) ? "default" : "outline"}
                    onClick={() => {
                      track("anime-server-pick", {
                        slug: storageKey,
                        quality: extra.quality,
                        server: "backup",
                      });
                      run.current++;
                      applyExtra(extra);
                    }}
                    className="press h-7 font-mono text-xs"
                    title={extra.quality}
                  >
                    Server {index + 1}
                    {extra.quality !== "auto" ? ` · ${extra.quality}` : ""}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
