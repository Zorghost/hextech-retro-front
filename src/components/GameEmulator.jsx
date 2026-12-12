'use client'
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowsPointingOutIcon } from "@heroicons/react/24/outline";
import { PLAYER_MESSAGE_SOURCE } from "@/features/game/player";
import { recordRecentlyPlayed } from "@/features/game/recentlyPlayed";

// Time for the player page and the EmulatorJS loader script to arrive.
const PLAYER_LOAD_TIMEOUT_MS = 30000;
// Time for EmulatorJS to start once its loader script has run.
const EMULATOR_TIMEOUT_MS = 20000;

const MISSING_ROM_MESSAGE = "This ROM could not be loaded. The file may be missing or unavailable.";
const SCRIPT_ERROR_MESSAGE = "The emulator script failed to load. This is usually caused by a temporary network issue or an unsupported ROM format.";
const TIMEOUT_MESSAGE = "The emulator took too long to start this ROM. Please retry or try another browser.";
const PLAYER_ERROR_MESSAGE = "The game player could not be loaded. Please retry.";

function detectMobileEnvironment() {
  if (typeof navigator === "undefined") {
    return false;
  }

  return Boolean(
    navigator.maxTouchPoints > 0 ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  );
}

function detectLegacyBrowser() {
  if (typeof navigator === "undefined") {
    return false;
  }

  const ua = navigator.userAgent;
  return /MSIE|Trident|SamsungBrowser/i.test(ua) || !window?.matchMedia?.("(prefers-reduced-motion: no-preference)");
}

// Element fullscreen is missing on iPhone Safari (only <video> can go fullscreen there), so
// the button is only shown where the browser reports support.
function detectFullscreenSupport() {
  if (typeof document === "undefined") {
    return false;
  }

  return Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
}

// The emulator runs inside an iframe (see src/app/play/[slug]/route.js). When this component
// unmounts or the game changes, the iframe is removed and the browser tears down the whole
// emulator with it.
//
// recentGame ({ id, slug, title, image, categoryTitle }) is added to the visitor's
// "Continue playing" history once the emulator is ready. Leave it out to record nothing.
//
// localGame ({ file, core, name }) is a file from the visitor's device, for "Play your own
// game". It is handed to the iframe in the browser and never sent to the server.
export default function GameEmulator({ playerSrc, title, hasRom, recentGame = null, localGame = null }) {
  const [status, setStatus] = useState(hasRom ? "loading" : "error");
  const [errorMessage, setErrorMessage] = useState(hasRom ? "" : MISSING_ROM_MESSAGE);
  const [isMobile, setIsMobile] = useState(false);
  const [isLegacyBrowser, setIsLegacyBrowser] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const iframeRef = useRef(null);
  const timeoutRef = useRef(null);
  const statusRef = useRef(status);
  const recentGameRef = useRef(recentGame);

  const localGameRef = useRef(localGame);

  recentGameRef.current = recentGame;
  localGameRef.current = localGame;

  const clearTimeoutRef = useCallback(() => {
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const fail = useCallback((message) => {
    clearTimeoutRef();
    statusRef.current = "error";
    setStatus("error");
    setErrorMessage(message);
  }, [clearTimeoutRef]);

  const startTimeout = useCallback((delayMs, message) => {
    clearTimeoutRef();
    timeoutRef.current = window.setTimeout(() => {
      if (statusRef.current === "loading") {
        fail(message);
      }
    }, delayMs);
  }, [clearTimeoutRef, fail]);

  useEffect(() => {
    setIsMobile(detectMobileEnvironment());
    setIsLegacyBrowser(detectLegacyBrowser());
    setCanFullscreen(detectFullscreenSupport());
  }, []);

  useEffect(() => {
    if (!hasRom || !playerSrc) {
      fail(MISSING_ROM_MESSAGE);
      return undefined;
    }

    statusRef.current = "loading";
    setStatus("loading");
    setErrorMessage("");
    startTimeout(PLAYER_LOAD_TIMEOUT_MS, TIMEOUT_MESSAGE);

    const handleMessage = (event) => {
      // Only trust messages from our own player iframe.
      if (event.origin !== window.location.origin) return;
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (event.data?.source !== PLAYER_MESSAGE_SOURCE) return;
      if (statusRef.current !== "loading") return;

      if (event.data.type === "waiting-for-local-game") {
        if (!localGameRef.current) return;
        const { file, core, name } = localGameRef.current;
        event.source.postMessage(
          { source: PLAYER_MESSAGE_SOURCE, type: "load-local-game", file, core, name },
          window.location.origin,
        );
      } else if (event.data.type === "script-loaded") {
        startTimeout(EMULATOR_TIMEOUT_MS, TIMEOUT_MESSAGE);
      } else if (event.data.type === "ready") {
        clearTimeoutRef();
        statusRef.current = "ready";
        setStatus("ready");
        // Only games that actually started go into "Continue playing".
        recordRecentlyPlayed(recentGameRef.current);
      } else if (event.data.type === "error") {
        fail(SCRIPT_ERROR_MESSAGE);
      }
    };

    window.addEventListener("message", handleMessage);

    return () => {
      window.removeEventListener("message", handleMessage);
      clearTimeoutRef();
    };
  }, [hasRom, playerSrc, retryKey, startTimeout, clearTimeoutRef, fail]);

  // The player page sets this marker. If it is missing, the iframe loaded something else
  // (e.g. a 404 because the game was unpublished), so fail now instead of waiting.
  const handleIframeLoad = () => {
    try {
      if (!iframeRef.current?.contentWindow?.__HEXTECH_PLAYER__ && statusRef.current === "loading") {
        fail(PLAYER_ERROR_MESSAGE);
      }
    } catch {
      fail(PLAYER_ERROR_MESSAGE);
    }
  };

  const handleRetry = () => {
    clearTimeoutRef();
    setRetryKey((currentKey) => currentKey + 1);
  };

  // Fullscreens the iframe itself: the browser then sizes it to the whole screen and
  // EmulatorJS scales the game to fit. Esc (or the browser's own control) exits.
  const handleFullscreen = async () => {
    const frame = iframeRef.current;
    if (!frame) return;

    try {
      if (frame.requestFullscreen) {
        await frame.requestFullscreen();
      } else if (frame.webkitRequestFullscreen) {
        frame.webkitRequestFullscreen();
      }
    } catch {
      // The browser refused (e.g. a permissions policy): the game keeps playing inline.
    }

    // Hand keyboard focus to the game so controls work straight away.
    try {
      frame.contentWindow?.focus();
    } catch {
      // Nothing to focus.
    }
  };

  const showWarning = isMobile || isLegacyBrowser;
  const showToolbar = hasRom && Boolean(playerSrc) && canFullscreen;

  return (
    <div className="space-y-3">
      <div className="game-player-frame relative mx-auto overflow-hidden rounded-xl border border-accent-secondary bg-main">
        {status === "loading" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm" role="status">
            <div className="flex flex-col items-center gap-3 p-4 text-center text-slate-200">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-accent-secondary border-t-accent-light" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-base font-medium text-slate-100">Loading emulator…</p>
                <p className="text-sm text-slate-300">Preparing your game and controller mapping.</p>
              </div>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-slate-950/90 p-6 text-center" role="alert">
            <div className="max-w-md space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-300">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white">Game could not start</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">{errorMessage || "The ROM file may be missing, blocked, or incompatible with the current emulator setup."}</p>
              </div>
              {hasRom ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center justify-center rounded-full border border-accent bg-accent-secondary px-4 py-2 text-sm font-medium text-white transition hover:border-accent-light hover:bg-primary"
                  >
                    Retry load
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {showWarning && !errorMessage && status !== "ready" && (
          <div className="absolute right-3 top-3 z-30 max-w-[220px] rounded-lg border border-amber-500/40 bg-amber-950/80 px-3 py-2 text-left text-[11px] leading-5 text-amber-100">
            {isMobile
              ? "Touch controls appear automatically on mobile. Rotate to landscape for the best experience."
              : "Some older browsers may have trouble with emulator audio and input. Try a modern Chromium or Safari build."}
          </div>
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/30" style={{ zIndex: status === "loading" ? 1 : 0 }}>
          {hasRom && playerSrc ? (
            <iframe
              // A new key (other game or retry) replaces the iframe, which unloads the
              // previous emulator completely.
              key={`${playerSrc}#${retryKey}`}
              ref={iframeRef}
              src={playerSrc}
              title={title ? `${title} emulator` : "Game emulator"}
              onLoad={handleIframeLoad}
              allow="autoplay; fullscreen; gamepad"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : null}
        </div>
      </div>

      {showToolbar ? (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={handleFullscreen}
            disabled={status !== "ready"}
            className="inline-flex items-center gap-2 rounded-xl border border-accent bg-accent-secondary px-4 py-2 text-sm font-medium text-slate-50 transition hover:border-accent-light hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowsPointingOutIcon className="h-5 w-5 text-accent-light" aria-hidden="true" />
            Fullscreen
          </button>
          <span className="text-xs text-slate-400">Press Esc to exit fullscreen.</span>
        </div>
      ) : null}
    </div>
  );
}
