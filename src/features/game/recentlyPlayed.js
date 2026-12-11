// "Continue playing" history, kept in the visitor's browser (localStorage): there are no
// visitor accounts. Client-side only; every function is safe to call when storage is
// unavailable (private mode, blocked storage, server rendering) and then does nothing.

const STORAGE_KEY = "hextech:recently-played";
const MAX_ENTRIES = 12;
export const RECENTLY_PLAYED_EVENT = "hextech:recently-played-change";

function getStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isValidEntry(entry) {
  return Boolean(entry)
    && typeof entry.slug === "string"
    && entry.slug.length > 0
    && typeof entry.title === "string";
}

export function readRecentlyPlayed() {
  const storage = getStorage();
  if (!storage) return [];

  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isValidEntry).slice(0, MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

function writeRecentlyPlayed(entries) {
  const storage = getStorage();
  if (!storage) return;

  try {
    if (entries.length) {
      storage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } else {
      storage.removeItem(STORAGE_KEY);
    }
    window.dispatchEvent(new Event(RECENTLY_PLAYED_EVENT));
  } catch {
    // Storage full or blocked: the history is a convenience, so fail silently.
  }
}

// Moves the game to the front of the history (adding it if new).
export function recordRecentlyPlayed(game) {
  if (!isValidEntry(game)) return;

  const entry = {
    id: game.id ?? game.slug,
    slug: game.slug,
    title: game.title,
    image: game.image ?? null,
    categoryTitle: game.categoryTitle ?? null,
    playedAt: Date.now(),
  };

  const others = readRecentlyPlayed().filter((item) => item.slug !== entry.slug);
  writeRecentlyPlayed([entry, ...others].slice(0, MAX_ENTRIES));
}

export function clearRecentlyPlayed() {
  writeRecentlyPlayed([]);
}
