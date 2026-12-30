"use client";

import Script from "next/script";
import { flushEvents, UMAMI_DOMAIN, UMAMI_ID, UMAMI_URL, visitorId } from "@/lib/analytics";
import { useStoredValue } from "@/hooks/use-storage";
import { useI18n } from "@/lib/i18n/client";

/**
 * Pageviews, web vitals, errors and events come from the tracker; replays and
 * heatmaps from the recorder, sampled and masked by the settings in Umami.
 *
 * Rendered after mount because the visitor id must be on the script tag for the
 * first pageview to carry it, and the id only exists in the browser.
 */
export default function Umami() {
  const { locale } = useI18n();
  const [visitor, mounted] = useStoredValue(visitorId, "");
  if (!UMAMI_ID || !mounted) return null;

  return (
    <>
      <Script
        src={`${UMAMI_URL}/script.js`}
        data-website-id={UMAMI_ID}
        data-domains={UMAMI_DOMAIN}
        data-distinct-id={visitor || undefined}
        data-performance="true"
        data-errors="true"
        strategy="afterInteractive"
        onLoad={() => {
          window.umami?.identify({
            ...(visitor ? { id: visitor } : {}),
            locale,
            theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
          });
          flushEvents();
        }}
      />
      {/* The recorder has no domain filter of its own: it needs a live tracker session. */}
      <Script src={`${UMAMI_URL}/recorder.js`} data-website-id={UMAMI_ID} strategy="lazyOnload" />
    </>
  );
}
