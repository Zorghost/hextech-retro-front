import { PLAYER_MESSAGE_SOURCE } from "@/features/game/player";
import { safeJsonLdStringify } from "@/features/game/seo";

// Server-side builder for the standalone page that runs EmulatorJS inside an iframe. Used by
// /play/[slug] (games from the library) and /play-your-own/player (a file the visitor picked).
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

export const PLAYER_PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  // Unpublished games are only visible to admins, so this page must never be cached.
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  // Only this site may embed the player.
  "Content-Security-Policy": "frame-ancestors 'self'",
  "X-Frame-Options": "SAMEORIGIN",
};

// Pass romUrl and core to start a library game straight away. Pass localCores instead (the
// cores a visitor may use) to make the page wait until the embedding page hands it a file.
export function buildPlayerHtml({ title, romUrl = "", core = "", localCores = null }) {
  const dataPath = getEmulatorJsDataPath();
  const config = safeJsonLdStringify({
    romUrl,
    core,
    localCores,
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

  // game is a ROM URL, or a File the visitor picked. EmulatorJS reads a File directly in the
  // browser: it is never sent anywhere, and never added to the EmulatorJS ROM cache.
  function startEmulator(game, core, gameName) {
    window.EJS_player = "#game";
    window.EJS_gameUrl = game;
    window.EJS_core = core;
    window.EJS_pathtodata = config.dataPath;
    window.EJS_ready = reportReady;
    if (gameName) window.EJS_gameName = gameName;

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
  }

  if (!config.localCores) {
    startEmulator(config.romUrl, config.core);
    return;
  }

  window.addEventListener("message", function handleLocalGame(event) {
    // Only accept a game from the page of this site that embeds the player.
    if (event.origin !== window.location.origin || event.source !== window.parent) return;

    var data = event.data;
    if (!data || data.source !== config.messageSource || data.type !== "load-local-game") return;
    if (!(data.file instanceof File) || config.localCores.indexOf(data.core) === -1) return;

    window.removeEventListener("message", handleLocalGame);
    startEmulator(data.file, data.core, String(data.name || ""));
  });
  notify("waiting-for-local-game");
})();
</script>
</body>
</html>`;
}
