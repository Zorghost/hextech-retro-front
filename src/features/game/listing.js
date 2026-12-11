// Shared by the paginated public listings (category pages, new games).

export const LISTING_PAGE_SIZE = 20;

export const CATEGORY_SORTS = {
  az: { label: "A–Z" },
  newest: { label: "Newest" },
};

export const DEFAULT_CATEGORY_SORT = "az";

function toSingle(value) {
  return Array.isArray(value) ? value[0] : value;
}

// "?page=" as a positive integer. Anything else ("-1", "abc", "2.5", missing) means page 1,
// so a hand-edited URL can never send a negative offset to the database.
export function parsePageParam(value) {
  const raw = toSingle(value);
  const text = typeof raw === "string" ? raw.trim() : "";

  if (!/^\d+$/.test(text)) {
    return 1;
  }

  const page = Number.parseInt(text, 10);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export function parseCategorySort(value) {
  const raw = toSingle(value);
  return typeof raw === "string" && Object.hasOwn(CATEGORY_SORTS, raw) ? raw : DEFAULT_CATEGORY_SORT;
}

// Category page URL. The default sort and page 1 are left out, so the plain URL stays the
// canonical one.
export function buildCategoryHref(slug, { page = 1, sort = DEFAULT_CATEGORY_SORT } = {}) {
  const params = new URLSearchParams();

  if (sort !== DEFAULT_CATEGORY_SORT) params.set("sort", sort);
  if (page > 1) params.set("page", String(page));

  const query = params.toString();
  return `/category/${encodeURIComponent(slug)}${query ? `?${query}` : ""}`;
}
