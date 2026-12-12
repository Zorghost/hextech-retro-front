import EmptyState from "@/components/ui/EmptyState";
import Breadcrumbs from "@/components/ui/Breadcrumbs";
import GameCard from "@/components/ui/GameCard";
import Pagination from "@/components/ui/Pagination";
import { getLatestPublishedGamesPage } from "@/features/game/queries";
import { parsePageParam } from "@/features/game/listing";
import { getSiteUrl } from "@/lib/siteUrl";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buildMetaDescription } from "@/features/game/seo";

export const dynamic = "force-dynamic";

function buildNewGamesHref(page) {
  return page > 1 ? `/new-games?page=${page}` : "/new-games";
}

export async function generateMetadata({ searchParams }) {
  const siteUrl = getSiteUrl();
  const { page: pageParam } = await searchParams;
  const page = parsePageParam(pageParam);
  const canonical = `${siteUrl}${buildNewGamesHref(page)}`;
  const title = page > 1 ? `New games (Page ${page})` : "New games";
  const description = buildMetaDescription(
    "Explore the newest retro games added to Retro Hextech.",
    ["Browse fresh browser-playable titles across SNES, N64, Sega, Atari, and handheld collections."]
  );

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    openGraph: {
      type: "website",
      url: canonical,
      title,
      description,
    },
  };
}

export default async function Page({ searchParams }) {
  const { page: pageParam } = await searchParams;
  const page = parsePageParam(pageParam);
  const { games, totalPages, currentPage } = await getLatestPublishedGamesPage(page);

  // Past the last page: go to the last one that exists.
  if (currentPage > 1 && currentPage > totalPages) {
    redirect(buildNewGamesHref(Math.max(1, totalPages)));
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "New games" }]} />

      <div>
        <h1 className="font-display text-3xl md:text-4xl">New games</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300 md:text-base">
          Browse the latest additions to the Retro Hextech library, newest first.
        </p>
      </div>

      {games.length === 0 ? (
        <EmptyState
          title="No new games yet"
          description="Once games are published, the newest ones will show up here."
          action={
            <Link
              href="/category"
              className="inline-flex items-center justify-center rounded-[24px] border border-accent px-5 py-3 text-base font-medium"
            >
              Browse categories
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {games.map((game) => (
            <GameCard key={game.id} game={game} showDescription={false} />
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          ariaLabel="New games pagination"
          getHref={buildNewGamesHref}
        />
      ) : null}
    </div>
  );
}
