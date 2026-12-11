import { getGameBySlug } from "@/features/game/queries";
import { canViewGame } from "@/features/game/access";
import { PLAYER_MESSAGE_SOURCE } from "@/features/game/player";
import { safeJsonLdStringify } from "@/features/game/seo";
import { getRomUrlWithBase } from "@/lib/assetUrls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The game page embeds this page in an iframe. Running EmulatorJS in its own document
// means that leaving the game (including in-app navigation) unloads the whole emulator:
// its audio, render loop and the ROM in memory go away with the iframe, and its window.EJS_*
// globals never leak into the next game.
//
// EmulatorJS is pinned to a fixed release instead of the moving "stable" alias, so an
// upstream release cannot change or break every game at once. To upgrade, test a game per
// core with the new version, then change EMULATORJS_VERSION.
const DEFAULT_EMULATORJS_VERSION = "4.2.3";

function getEmulatorJsDataPath() {
  const configured = (process.env.EMULATORJS_VERSION || "").trim();
  const version = /^\d+\.\d+\.\d+$/.test(configured) ? configured : DEFAULT_EMULATORJS_VERSION;
  return `https://cdn.emulatorjs.org/${version}/data/`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const BASE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  // Unpublished games are only visible to admins, so this page must never be cached.
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  // Only this site may embed the player.
  "Content-Security-Policy": "frame-ancestors 'self'",
  "X-Frame-Options": "SAMEORIGIN",
};

function notFoundResponse() {
  return new Response("Not found", {
    status: 404,
    headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });
}

function buildPlayerHtml({ title, romUrl, core, dataPath }) {
  const config = safeJsonLdStringify({
    romUrl,
    core,
    dataPath,
    loaderSrc: `${dataPath}loader.js`,
    messageSource: PLAYER_MESSAGE_SOURCE,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(title)}</title>
<style>
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }
#game { width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="game"></div>
<script>
(function () {
  var config = ${config};
  var reportedReady = false;

  // Lets the embedding page confirm this is the player and not an error page.
  window.__HEXTECH_PLAYER__ = true;

  function notify(type) {
    try {
      window.parent.postMessage({ source: config.messageSource, type: type }, window.location.origin);
    } catch (error) {
      // The parent is gone or cross-origin: nothing to report to.
    }
  }

  function reportReady() {
    if (reportedReady) return;
    reportedReady = true;
    notify("ready");
  }

  // Fallback for the EJS_ready callback: EmulatorJS renders its start screen into #game.
  function pollUntilReady() {
    if (reportedReady) return;
    var container = document.getElementById("game");
    if (container && (container.childElementCount > 0 || container.textContent.trim().length > 0)) {
      reportReady();
      return;
    }
    window.setTimeout(pollUntilReady, 250);
  }

  window.EJS_player = "#game";
  window.EJS_gameUrl = config.romUrl;
  window.EJS_core = config.core;
  window.EJS_pathtodata = config.dataPath;
  window.EJS_ready = reportReady;

  var script = document.createElement("script");
  script.src = config.loaderSrc;
  script.async = true;
  script.onload = function () {
    notify("script-loaded");
    pollUntilReady();
  };
  script.onerror = function () {
    notify("error");
  };
  document.body.appendChild(script);
})();
</script>
</body>
</html>`;
}

export async function GET(_request, { params }) {
  const slug = typeof params?.slug === "string" ? params.slug : "";
  if (!slug) return notFoundResponse();

  const game = await getGameBySlug(slug);
  if (!(await canViewGame(game)) || !game.game_url) return notFoundResponse();

  const romUrl = getRomUrlWithBase(game.game_url, process.env.NEXT_PUBLIC_ROM_BASE_URL);
  const core = game.categories?.[0]?.core ? String(game.categories[0].core) : "";

  const html = buildPlayerHtml({
    title: game.title || "Retro game",
    romUrl,
    core,
    dataPath: getEmulatorJsDataPath(),
  });

  return new Response(html, { status: 200, headers: BASE_HEADERS });
}
