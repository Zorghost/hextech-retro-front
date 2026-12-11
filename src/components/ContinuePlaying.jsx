"use client";

import { useEffect, useState } from "react";
import GameCard from "@/components/ui/GameCard";
import {
  RECENTLY_PLAYED_EVENT,
  clearRecentlyPlayed,
  readRecentlyPlayed,
} from "@/features/game/recentlyPlayed";

const VISIBLE_GAMES = 6;

// The games this visitor started most recently, from their browser's storage (written by
// GameEmulator). Renders nothing for first-time visitors, and nothing during server
// rendering: the history only exists in the browser.
export default function ContinuePlaying() {
  const [games, setGames] = useState([]);

  useEffect(() => {
    const refresh = () => setGames(readRecentlyPlayed().slice(0, VISIBLE_GAMES));

    refresh();
    // Same tab (after "Clear") and other tabs (a game started elsewhere).
    window.addEventListener(RECENTLY_PLAYED_EVENT, refresh);
    window.addEventListener("storage", refresh);

    return () => {
      window.removeEventListener(RECENTLY_PLAYED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (!games.length) {
    return null;
  }

  return (
    <section className="mb-4" aria-labelledby="continue-playing-heading">
      <div className="flex items-start justify-between gap-4">
        <h2 id="continue-playing-heading" className="mb-4 font-display">Continue playing</h2>
        <button
          type="button"
          onClick={clearRecentlyPlayed}
          className="text-sm font-medium text-slate-300 underline-offset-4 hover:text-white hover:underline"
          aria-label="Clear your continue playing history"
        >
          Clear
        </button>
      </div>

      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">
        {games.map((game) => (
          <GameCard key={game.slug} game={game} showDescription={false} className="h-full" />
        ))}
      </div>
    </section>
  );
}
