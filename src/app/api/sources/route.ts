import { NextResponse } from "next/server";
import { getEpisodeSources } from "@/services/anime";

export const revalidate = 3600;

/** Client-side proxy for extra servers from other anime sites (backend URL stays server-only). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const title = params.get("title")?.slice(0, 200);
  const episode = Number(params.get("episode"));

  if (!title || !Number.isInteger(episode) || episode < 0) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const data = await getEpisodeSources(title, episode).catch(() => null);
  return NextResponse.json(
    { data: data ?? { mirrors: [] } },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200" } },
  );
}
