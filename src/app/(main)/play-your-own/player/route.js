import { LOCAL_CORES } from "@/features/game/localPlay";
import { PLAYER_PAGE_HEADERS, buildPlayerHtml } from "@/features/game/playerPage";

export const runtime = "nodejs";
// EMULATORJS_VERSION is read at request time, as on /play/[slug].
export const dynamic = "force-dynamic";

// The iframe behind "Play your own game". It receives the visitor's file from the embedding
// page with postMessage, so the file stays in the browser and never reaches this server.
export function GET() {
  return new Response(buildPlayerHtml({ title: "Play your own game", localCores: LOCAL_CORES }), {
    status: 200,
    headers: PLAYER_PAGE_HEADERS,
  });
}
