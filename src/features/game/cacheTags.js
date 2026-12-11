// Tag for every cached public query that lists games or game counts. The admin
// create/update/delete actions revalidate it, so changes show up immediately on the
// instance that handled the change.
//
// revalidateTag only clears the cache of the server instance that runs it. Other Cloud Run
// instances keep serving their copy until it expires, so keep this window short.
export const PUBLIC_GAMES_CACHE_TAG = "public-games";
export const PUBLIC_CACHE_REVALIDATE_SECONDS = 120;
