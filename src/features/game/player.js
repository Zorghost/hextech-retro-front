// Shared between the player page (/play/[slug]) and the GameEmulator component that
// embeds it, so both sides agree on the message format.
export const PLAYER_MESSAGE_SOURCE = "hextech-player";

export function getPlayerPath(slug) {
  return `/play/${encodeURIComponent(slug)}`;
}
