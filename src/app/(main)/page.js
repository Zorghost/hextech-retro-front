import Hero from "@/components/Hero";
import ContinuePlaying from "@/components/ContinuePlaying";
import CategorySlider from "@/components/Sliders/CategorySlider";
import GameCategory from "@/components/GameCategory";
import ThemeCard from "@/components/ui/ThemeCard";
import { safeJsonLdStringify } from "@/features/game/seo";
import { getSiteUrl } from "@/lib/siteUrl";
import { getCachedHomepageSections } from "@/features/game/queries";

// Rendered per request (no database is available at build time), but the rails come from
// a short-lived data cache, so a visit does not cost a dozen database queries.
export const dynamic = "force-dynamic";


function dedupeRail(section, excludedIds) {
  if (!section) {
    return null;
  }

  const games = [];

  for (const game of section.games ?? []) {
    if (excludedIds.has(game.id)) {
      continue;
    }

    excludedIds.add(game.id);
    games.push(game);
  }

  return {
    ...section,
    games,
  };
}

export default async function Home() {
  const siteUrl = getSiteUrl();
  const {
    categories,
    discover: discoverSection,
    recentlyAdded: recentlyAddedSection,
    popularThisWeek: popularThisWeekSection,
    platformSpotlights,
    editorPicks: editorPicksSection,
  } = await getCachedHomepageSections();

  const seenGameIds = new Set();
  const recentlyAdded = dedupeRail(recentlyAddedSection, seenGameIds);
  const popularThisWeek = dedupeRail(popularThisWeekSection, seenGameIds);
  const editorPicks = dedupeRail(editorPicksSection, seenGameIds);
  const discover = dedupeRail(discoverSection, seenGameIds);

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Retro Hextech",
    alternateName: "TheNextGamePlatform",
    url: siteUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  // Games come first: the hero is compact, a returning visitor's own games follow it,
  // and the introduction text sits at the end of the page.
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(websiteJsonLd) }}
      />
      <Hero />
      <ContinuePlaying />
      {recentlyAdded?.games?.length ? <GameCategory category={recentlyAdded} /> : null}
      <CategorySlider categories={categories} />
      {popularThisWeek?.games?.length ? <GameCategory category={popularThisWeek} /> : null}
      {platformSpotlights.length ? (
        <section className="mb-6">
          <h2 className="font-display mb-4 text-slate-100">Platform spotlights</h2>
          <div className="space-y-2">
            {platformSpotlights.map((spotlight) => (
              spotlight?.games?.length ? <GameCategory key={spotlight.slug ?? spotlight.title} category={spotlight} /> : null
            ))}
          </div>
        </section>
      ) : null}
      {editorPicks?.games?.length ? <GameCategory category={editorPicks} /> : null}
      {discover?.games?.length ? <GameCategory category={discover} /> : null}
      <ThemeCard surfaceClassName="bg-main/60" className="mt-6" title="Play Classic Retro Games Online" titleClassName="md:text-xl">
        <p className="text-sm text-slate-300 md:text-base">
          Retro Hextech is a browser-based retro gaming library with playable classics across SNES, Nintendo 64,
          Sega Mega Drive, Atari, and more. Discover fan favorites, browse by platform, and launch games instantly
          with no download.
        </p>
      </ThemeCard>
    </>
  );
}
