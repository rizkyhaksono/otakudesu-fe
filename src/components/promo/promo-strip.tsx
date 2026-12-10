import { ExternalLink } from "lucide-react";
import { getDictionary } from "@/lib/i18n/server";

// The owner's own products (house ads, no ad network, no third-party script).
const PRODUCTS = [
  { name: "Web AI", href: "https://ai.zenhosta.com/" },
  { name: "S Project", href: "https://cepatselesai.com/" },
] as const;

/** Strip under every player: "these are my products, give them a try". */
export default async function PromoStrip({
  params,
  slot,
}: {
  params: Promise<{ locale: string }>;
  slot: string;
}) {
  const { t } = await getDictionary(params);

  return (
    <aside className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border p-3 text-sm">
      <span className="text-muted-foreground border px-1.5 font-mono text-[10px] uppercase">{t.promo.label}</span>
      <span>{t.promo.intro}</span>
      {PRODUCTS.map((p) => (
        <a
          key={p.name}
          href={`${p.href}?utm_source=otakudesu&utm_medium=house_ad&utm_campaign=${slot}`}
          target="_blank"
          rel="sponsored noopener"
          data-umami-event="promo-click"
          data-umami-event-product={p.name}
          data-umami-event-slot={slot}
          className="press text-primary inline-flex items-center gap-1 font-semibold hover:underline"
        >
          {p.name}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      ))}
    </aside>
  );
}
