"use client";

import { useRef, useState } from "react";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import GameEmulator from "@/components/GameEmulator";
import {
  LOCAL_GAME_EXTENSIONS,
  LOCAL_PLAYER_PATH,
  MAX_LOCAL_GAME_BYTES,
  getLocalGameName,
  getSystemsForFile,
  toEmulatorSafeFile,
} from "@/features/game/localPlay";

function formatFileSize(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getFileError(file) {
  if (!getSystemsForFile(file.name).length) {
    return `“${file.name}” is not a supported game file. Supported types: ${LOCAL_GAME_EXTENSIONS.join(", ")}.`;
  }
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_LOCAL_GAME_BYTES) return `“${file.name}” is too large. The limit is 1 GB.`;
  return "";
}

export default function PlayYourOwnGame() {
  const [file, setFile] = useState(null);
  const [systemId, setSystemId] = useState("");
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [localGame, setLocalGame] = useState(null);
  const inputRef = useRef(null);

  const systems = file ? getSystemsForFile(file.name) : [];
  const system = systems.find((candidate) => candidate.id === systemId) ?? null;

  const selectFile = (nextFile) => {
    if (!nextFile) return;

    const fileError = getFileError(nextFile);
    const candidates = fileError ? [] : getSystemsForFile(nextFile.name);

    setError(fileError);
    setFile(fileError ? null : nextFile);
    setSystemId(candidates.length === 1 ? candidates[0].id : "");
  };

  const handleInputChange = (event) => {
    selectFile(event.target.files?.[0]);
    // Lets the visitor pick the same file again after an error.
    event.target.value = "";
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  };

  const handlePlay = async (event) => {
    event.preventDefault();
    if (!file || !system) return;

    // A folder, or a file that was moved or deleted since it was picked, cannot be read.
    // EmulatorJS would wait for it forever, so check first.
    try {
      await file.slice(0, 1).arrayBuffer();
    } catch {
      setError(`“${file.name}” could not be read. Please choose it again.`);
      setFile(null);
      return;
    }

    setLocalGame({
      file: toEmulatorSafeFile(file),
      core: system.core,
      name: getLocalGameName(file.name),
      systemLabel: system.label,
    });
  };

  const handleReset = () => {
    setLocalGame(null);
    setFile(null);
    setSystemId("");
    setError("");
  };

  if (localGame) {
    return (
      <section className="space-y-4 rounded-[28px] border border-accent-secondary bg-main/60 p-3 sm:p-6" aria-label="Game player">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.2em] text-accent-light">{localGame.systemLabel}</p>
            <h2 className="break-words font-display text-lg md:text-xl">{localGame.name}</h2>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-accent px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-accent-light hover:bg-primary"
          >
            Choose another game
          </button>
        </div>
        <GameEmulator playerSrc={LOCAL_PLAYER_PATH} title={localGame.name} hasRom localGame={localGame} />
      </section>
    );
  }

  return (
    <form onSubmit={handlePlay} className="space-y-4 rounded-[28px] border border-accent-secondary bg-main/60 p-4 sm:p-6">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-10 text-center transition ${
          isDragging ? "border-accent-light bg-accent-secondary" : "border-accent bg-main"
        }`}
      >
        <ArrowUpTrayIcon className="h-10 w-10 text-accent-light" aria-hidden="true" />
        <p className="max-w-full break-words text-sm text-slate-200 md:text-base" aria-live="polite">
          {file ? (
            <>
              <strong>{file.name}</strong> ({formatFileSize(file.size)})
            </>
          ) : (
            "Drop a game file here, or choose one from your device."
          )}
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="rounded-xl border border-accent bg-accent-secondary px-5 py-2.5 text-sm font-medium text-slate-50 transition hover:border-accent-light hover:bg-primary"
        >
          {file ? "Choose a different file" : "Choose file"}
        </button>
        {/* No accept attribute: phones do not know extensions such as .sfc and would grey
            those files out. The type is checked after picking instead. */}
        <input
          ref={inputRef}
          type="file"
          onChange={handleInputChange}
          className="hidden"
          aria-label="Game file"
        />
      </div>

      {error ? (
        <p role="alert" className="break-words rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          {error}
        </p>
      ) : null}

      {file ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="local-game-system" className="mb-2 block text-xs uppercase tracking-[0.2em] text-accent-light">
              System
            </label>
            <select
              id="local-game-system"
              value={systemId}
              onChange={(event) => setSystemId(event.target.value)}
              required
              className="h-11 w-full rounded-xl border border-accent-secondary bg-main px-3 text-sm text-white"
            >
              {systems.length > 1 ? <option value="">Choose the system this game is for</option> : null}
              {systems.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={!system}
            className="h-11 rounded-xl border border-yellow-400 bg-accent-gradient px-8 text-sm font-medium uppercase text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Play
          </button>
        </div>
      ) : null}
    </form>
  );
}
