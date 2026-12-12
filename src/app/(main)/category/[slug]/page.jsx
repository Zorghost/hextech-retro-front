import { getCategoryBySlug, getGamesByCategory } from "@/features/game/queries";
import { getSiteUrl } from "@/lib/siteUrl";
import Link from "next/link";
import EmptyState from "@/components/ui/EmptyState";
import Breadcrumbs from "@/components/ui/Breadcrumbs";
import Pagination from "@/components/ui/Pagination";
import GameCard from "@/components/ui/GameCard";
import { notFound, redirect } from "next/navigation";
import Script from "next/script";
import { buildBreadcrumbJsonLd, buildMetaDescription, safeJsonLdStringify } from "@/features/game/seo";
import {
  CATEGORY_SORTS,
  DEFAULT_CATEGORY_SORT,
  buildCategoryHref,
  parseCategorySort,
  parsePageParam,
} from "@/features/game/listing";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }) {
  const siteUrl = getSiteUrl();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = parsePageParam(query.page);
  const sort = parseCategorySort(query.sort);
  const category = await getCategoryBySlug(slug);

  const titleBase = category?.title || slug;
  const title = page > 1 ? `${titleBase} (Page ${page})` : titleBase;
  const countSuffix = category?.title
    ? `Browse browser-playable games from the ${category.title} collection.`
    : "Browse browser-playable games from this retro collection.";
  const description = category?.core
    ? buildMetaDescription(
        `Browse ${titleBase} retro games on Retro Hextech.`,
        [
          `Compare platform collections and launch browser-playable classics from the ${category.core} core.`,
          countSuffix,
        ]
      )
    : buildMetaDescription(
        `Browse ${titleBase} retro games on Retro Hextech.`,
        ["Compare platform collections and launch browser-playable classics from the matching category.", countSuffix]
      );

  // Only the default (A–Z) ordering is indexed; other sorts list the same games, so they
  // point search engines at the plain category URL instead.
  const isDefaultSort = sort === DEFAULT_CATEGORY_SORT;
  const canonical = `${siteUrl}${buildCategoryHref(slug, { page: isDefaultSort ? page : 1 })}`;

  return {
    title,
    description,
    ...(isDefaultSort ? {} : { robots: { index: false, follow: true } }),
    alternates: {
      canonical,
    },
    openGraph: {
      type: "website",
      url: canonical,
      title,
      description,
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

function SortControl({ slug, currentSort }) {
  return (
    <nav aria-label="Sort games" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-slate-400">Sort:</span>
      {Object.entries(CATEGORY_SORTS).map(([value, { label }]) => {
        const active = value === currentSort;

        return (
          <Link
            key={value}
            href={buildCategoryHref(slug, { sort: value })}
            aria-current={active ? "true" : undefined}
            className={`rounded-full border px-3 py-1.5 font-medium transition ${
              active
                ? "border-accent bg-accent-secondary text-slate-50"
                : "border-accent-secondary text-slate-300 hover:border-accent hover:bg-primary hover:text-white"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export default async function Page({ params, searchParams }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const page = parsePageParam(query.page);
  const sort = parseCategorySort(query.sort);
  const category = await getCategoryBySlug(slug);

  if (!category) {
    notFound();
  }

  const { games, totalPages, totalCount, currentPage } = await getGamesByCategory(slug, page, { sort });

  // A page past the end (an old link after games were removed, or a typed URL) goes to the
  // last page that exists instead of claiming the category is empty.
  if (currentPage > 1 && currentPage > totalPages) {
    redirect(buildCategoryHref(slug, { page: Math.max(1, totalPages), sort }));
  }

  const categorySubtitle = category.core
    ? `Core: ${category.core}. ${totalCount} games in this collection.`
    : `${totalCount} games in this collection. Browse ${category.title} retro games and jump into browser-playable classics.`;
  const collectionHighlights = games.slice(0, 3).map((game) => game.title).filter(Boolean);
  const siteUrl = getSiteUrl();
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Home", href: "/" },
    { name: "Categories", href: "/category" },
    { name: category.title, href: buildCategoryHref(slug, { page: currentPage }) },
  ], siteUrl);

  return (
    <div className="space-y-6">
      <Script
        id="category-breadcrumb-jsonld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(breadcrumbLd) }}
      />
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Categories", href: "/category" }, { label: category.title }]} />

      <div>
        <h1 className="font-display text-3xl md:text-4xl">{category.title}</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300 md:text-base">{categorySubtitle}</p>
        {collectionHighlights.length ? (
          <p className="mt-3 max-w-3xl text-sm text-slate-400 md:text-base">
            Featured titles here include {collectionHighlights.join(", ")}. Use this page to compare the collection, spot familiar names, and start playing quickly.
          </p>
        ) : null}
      </div>

      {totalCount > 1 ? <SortControl slug={slug} currentSort={sort} /> : null}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {games.length === 0 ? (
          <div className="col-span-full">
            <EmptyState
              title="No games in this category"
              description="Try another category, or check back later."
              action={
                <Link
                  href="/category"
                  className="inline-flex items-center justify-center rounded-[24px] border border-accent px-5 py-3 text-base font-medium"
                >
                  Browse categories
                </Link>
              }
            />
          </div>
        ) : (
          games.map((game) => (
            <GameCard key={game.id} game={game} showDescription={false} />
          ))
        )}
      </div>

      {totalPages > 1 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          ariaLabel="Category pagination"
          getHref={(pageNumber) => buildCategoryHref(slug, { page: pageNumber, sort })}
        />
      )}
    </div>
  )
}
