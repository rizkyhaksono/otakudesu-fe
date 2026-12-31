import { getDictionary } from "@/lib/i18n/server";
import PromoSlider from "@/components/promo/promo-slider";

// The owner's own products (house ads, no ad network, no third-party script).
// Previews are screenshots of each site's landing page, in public/promo/.
const PRODUCTS = [
  { key: "zenhosta", name: "AI Zenhosta", host: "ai.zenhosta.com", href: "https://ai.zenhosta.com/", image: "/promo/ai-zenhosta.jpg" },
  // Hidden until the product is ready; uncomment to show it again.
  // { key: "cepatselesai", name: "Cepat Selesai", host: "cepatselesai.com", href: "https://cepatselesai.com/", image: "/promo/cepatselesai.jpg" },
] as const;

/** Banner slider under every player and on the home page: the owner's own products. */
export default async function PromoStrip({
  params,
  slot,
  className = "mt-3",
}: {
  params: Promise<{ locale: string }>;
  slot: string;
  className?: string;
}) {
  const { t } = await getDictionary(params);

  return (
    <div className={className}>
      <PromoSlider
        slot={slot}
        intro={t.promo.intro}
        cta={t.promo.cta}
        slides={PRODUCTS.map((p) => ({
          name: p.name,
          host: p.host,
          image: p.image,
          tagline: t.promo[p.key],
          href: `${p.href}?utm_source=otakudesu&utm_medium=house_ad&utm_campaign=${slot}`,
        }))}
      />
    </div>
  );
}
