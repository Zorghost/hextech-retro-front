import { getGameBySlug } from "@/features/game/queries";
import { canViewGame } from "@/features/game/access";
import { PLAYER_PAGE_HEADERS, buildPlayerHtml } from "@/features/game/playerPage";
import { getRomUrlWithBase } from "@/lib/assetUrls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The game page embeds this page in an iframe. Running EmulatorJS in its own document
// means that leaving the game (including in-app navigation) unloads the whole emulator:
// its audio, render loop and the ROM in memory go away with the iframe, and its window.EJS_*
// globals never leak into the next game.

function notFoundResponse() {
  return new Response("Not found", {
    status: 404,
    headers: { ...PLAYER_PAGE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(_request, { params }) {
  const { slug } = await params;
  if (!slug) return notFoundResponse();

  const game = await getGameBySlug(slug);
  if (!(await canViewGame(game)) || !game.game_url) return notFoundResponse();

  const html = buildPlayerHtml({
    title: game.title || "Retro game",
    romUrl: getRomUrlWithBase(game.game_url, process.env.NEXT_PUBLIC_ROM_BASE_URL),
    core: game.categories?.[0]?.core ? String(game.categories[0].core) : "",
  });

  return new Response(html, { status: 200, headers: PLAYER_PAGE_HEADERS });
}
