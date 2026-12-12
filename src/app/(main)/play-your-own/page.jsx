import PlayYourOwnGame from "@/components/PlayYourOwnGame";
import Breadcrumbs from "@/components/ui/Breadcrumbs";
import ThemeCard from "@/components/ui/ThemeCard";
import { LOCAL_SYSTEMS } from "@/features/game/localPlay";
import { getSiteUrl } from "@/lib/siteUrl";

// The shared header and sidebar read the database, which is not available at build time.
export const dynamic = "force-dynamic";

export function generateMetadata() {
  const canonical = `${getSiteUrl()}/play-your-own`;
  const title = "Play your own game";
  const description =
    "Open a retro game file from your own device and play it in your browser. The file stays on your device and is never uploaded.";

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { type: "website", url: canonical, title, description },
    twitter: { card: "summary", title, description },
  };
}

export default function Page() {
  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Play your own game" }]} />

      <div>
        <h1 className="font-display text-3xl md:text-4xl">Play your own game</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300 md:text-base">
          Choose a game file from your device and play it here. It runs entirely in your browser:
          the file is never uploaded to Retro Hextech.
        </p>
      </div>

      <PlayYourOwnGame />

      <div className="grid gap-4 md:grid-cols-2">
        <ThemeCard title="Good to know">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-slate-300">
            <li>Only play games you have the right to use, such as homebrew or your own backups.</li>
            <li>For disc games with a .cue and .bin file, put them together in one .zip first.</li>
            <li>Arcade games need the original .zip set with its file name unchanged.</li>
            <li>Saves are kept in this browser. Use the same file name to pick them up again.</li>
          </ul>
        </ThemeCard>

        <ThemeCard title="Supported systems">
          <ul className="grid gap-x-4 gap-y-2 text-sm text-slate-300 sm:grid-cols-2">
            {LOCAL_SYSTEMS.map((system) => (
              <li key={system.id}>{system.label}</li>
            ))}
          </ul>
        </ThemeCard>
      </div>
    </div>
  );
}
