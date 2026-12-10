import type { SceneMatch, SceneSearchResult } from "@/types/api";

/**
 * Direct browser -> trace.moe search.
 *
 * Exception to "no fetching in client components": trace.moe's free tier is
 * counted per IP (quota 100, one search at a time). Proxied through our
 * server, every visitor shares the VPS's quota and two people searching at
 * once get 429. From the browser each visitor uses their own. trace.moe
 * allows CORS from our origin; our server route stays as the fallback.
 */

const API = "https://api.trace.moe/search?anilistInfo";

type RawMatch = {
  anilist?: { id?: number; title?: { native?: string; romaji?: string; english?: string } };
  episode?: number | string;
  from?: number;
  to?: number;
  similarity?: number;
  video?: string;
  image?: string;
};

/** "busy" = 429 (someone else searching / too fast), "quota" = 402 (monthly limit). */
export class TraceMoeError extends Error {
  constructor(readonly kind: "busy" | "quota" | "invalid" | "failed") {
    super(kind);
  }
}

export function kindOf(status: number): TraceMoeError["kind"] {
  if (status === 429) return "busy";
  if (status === 402) return "quota";
  if (status === 400 || status === 413 || status === 415) return "invalid";
  return "failed";
}

function mapMatch(raw: RawMatch): SceneMatch | null {
  if (typeof raw.similarity !== "number") return null;
  const title = raw.anilist?.title;
  return {
    similarity: raw.similarity,
    anilistId: raw.anilist?.id ?? null,
    title: title?.english || title?.romaji || "Unknown",
    titleNative: title?.native || null,
    episode: raw.episode !== undefined && raw.episode !== null ? String(raw.episode) : null,
    from: raw.from ?? 0,
    to: raw.to ?? 0,
    preview: raw.video || null,
    image: raw.image || null,
  };
}

export async function searchTraceMoe(input: { url: string } | { file: File }): Promise<SceneSearchResult> {
  const response =
    "url" in input
      ? await fetch(`${API}&url=${encodeURIComponent(input.url)}`, { signal: AbortSignal.timeout(30_000) })
      : await fetch(API, {
          method: "POST",
          body: input.file,
          headers: { "Content-Type": input.file.type },
          signal: AbortSignal.timeout(30_000),
        });

  if (!response.ok) throw new TraceMoeError(kindOf(response.status));
  const raw = (await response.json()) as { error?: string; result?: RawMatch[] };
  if (raw.error) throw new TraceMoeError("invalid");

  const remaining = Number(response.headers.get("x-ratelimit-remaining"));
  return {
    matches: (raw.result ?? [])
      .map(mapMatch)
      .filter((match): match is SceneMatch => match !== null)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 10),
    quotaRemaining: Number.isFinite(remaining) ? remaining : null,
  };
}
