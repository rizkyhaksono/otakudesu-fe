import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Search result pages add nothing to the index and burn crawl budget.
        disallow: ["/search", "/movie/search", "/bookmark", "/api/"],
      },
      {
        // AI training crawlers: about a third of all page requests in the NPM
        // logs, no search traffic in return. Search engines and AI search
        // bots (OAI-SearchBot, PerplexityBot) stay allowed.
        userAgent: ["GPTBot", "Bytespider", "meta-externalagent", "Amazonbot", "CCBot", "ClaudeBot", "Google-Extended"],
        disallow: "/",
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
