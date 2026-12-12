// "Play your own game": the visitor picks a file on their device and it runs in their
// browser. Nothing is uploaded, so none of this touches the database or storage.

export const LOCAL_PLAYER_PATH = "/play-your-own/player";

// EmulatorJS holds the whole file in memory, so a bigger file would crash the tab. The
// largest supported games (CD images) are about 700 MB.
export const MAX_LOCAL_GAME_BYTES = 1024 * 1024 * 1024;

// EmulatorJS unpacks these itself, so they can hold a game for any system.
const ARCHIVE_EXTENSIONS = [".zip", ".7z"];

// PSP is left out on purpose: its core needs EJS_threads and cross-origin isolation.
export const LOCAL_SYSTEMS = [
  { id: "nes", label: "Nintendo (NES)", core: "nes", extensions: [".nes"] },
  { id: "snes", label: "Super Nintendo (SNES)", core: "snes", extensions: [".sfc", ".smc"] },
  { id: "n64", label: "Nintendo 64", core: "n64", extensions: [".n64", ".z64", ".v64"] },
  { id: "gb", label: "Game Boy / Game Boy Color", core: "gb", extensions: [".gb", ".gbc"] },
  { id: "gba", label: "Game Boy Advance", core: "gba", extensions: [".gba"] },
  { id: "nds", label: "Nintendo DS", core: "desmume", extensions: [".nds"] },
  { id: "mega-drive", label: "Sega Mega Drive / Genesis", core: "segaMD", extensions: [".md", ".gen", ".bin"] },
  { id: "master-system", label: "Sega Master System", core: "segaMS", extensions: [".sms"] },
  { id: "game-gear", label: "Sega Game Gear", core: "segaGG", extensions: [".gg"] },
  { id: "saturn", label: "Sega Saturn", core: "segaSaturn", extensions: [".chd", ".iso"] },
  { id: "playstation", label: "PlayStation", core: "psx", extensions: [".chd", ".pbp", ".iso", ".bin"] },
  { id: "pc-engine", label: "PC Engine / TurboGrafx-16", core: "pce", extensions: [".pce", ".sgx"] },
  { id: "atari-2600", label: "Atari 2600", core: "atari2600", extensions: [".a26", ".bin"] },
  { id: "arcade", label: "Arcade (FinalBurn Neo)", core: "arcade", extensions: [] },
  { id: "mame-2003", label: "Arcade (MAME 2003)", core: "mame2003", extensions: [] },
];

export const LOCAL_CORES = LOCAL_SYSTEMS.map((system) => system.core);

export const LOCAL_GAME_EXTENSIONS = [
  ...new Set([...ARCHIVE_EXTENSIONS, ...LOCAL_SYSTEMS.flatMap((system) => system.extensions)]),
];

function getExtension(filename) {
  const match = /\.[^.]+$/.exec(String(filename ?? ""));
  return match ? match[0].toLowerCase() : "";
}

// Every system that could run this file. One result means the extension settles it; several
// (archives, .bin, disc images) mean the visitor has to choose; none means unsupported.
export function getSystemsForFile(filename) {
  const extension = getExtension(filename);
  if (ARCHIVE_EXTENSIONS.includes(extension)) return LOCAL_SYSTEMS;
  return LOCAL_SYSTEMS.filter((system) => system.extensions.includes(extension));
}

export function getLocalGameName(filename) {
  return String(filename ?? "").replace(/\.[^.]+$/, "").trim() || "Your game";
}

// EmulatorJS treats the file name like a URL and cuts it at "#" or "?", which would lose the
// extension it uses to recognise the game.
export function toEmulatorSafeFile(file) {
  const safeName = file.name.replace(/[#?%:/\\]/g, "_");
  return safeName === file.name ? file : new File([file], safeName, { type: file.type });
}
