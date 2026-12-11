import Link from "next/link";
import { getPublicAssetUrl } from "@/lib/assetUrls";

// Homepage hero. Static (no carousel, no autoplay) and compact, so the first games are
// visible without scrolling, and it holds the page's only <h1>.
export default function Hero() {
  const slideImage = getPublicAssetUrl("/slide/slide-1.png");

  return (
    <section
      className="mb-6 overflow-hidden rounded-lg border border-accent-secondary bg-main bg-no-repeat px-6 py-8 md:px-12 md:py-12 lg:px-16"
      style={{
        // The artwork sits on the right; the gradient keeps the text readable where they
        // overlap on narrow screens.
        backgroundImage: `linear-gradient(90deg, rgba(3, 19, 34, 0.96) 0%, rgba(3, 19, 34, 0.8) 50%, rgba(3, 19, 34, 0) 80%), url(${slideImage})`,
        backgroundSize: "100% 100%, contain",
        backgroundPosition: "left center, right center",
      }}
    >
      <div className="max-w-2xl">
        <p className="mb-2 text-sm uppercase text-accent-light">Free retro games</p>
        <h1 className="mb-4 font-display text-2xl md:text-4xl lg:text-5xl">
          PLAY RETRO GAMES FOR FREE
        </h1>
        <p className="mb-6 max-w-[418px] text-slate-200">
          Relive the classics! Dive into our collection of retro games and play them in your
          browser, with nothing to download.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/search?q=mario"
            className="rounded-xl border border-yellow-400 bg-accent-gradient px-6 py-3 text-sm font-medium uppercase text-slate-950"
          >
            Play Mario
          </Link>
          <Link
            href="/new-games"
            className="rounded-xl border border-accent bg-main/70 px-6 py-3 text-sm font-medium uppercase text-slate-50 transition hover:border-accent-light hover:bg-primary"
          >
            View new games
          </Link>
        </div>
      </div>
    </section>
  );
}
