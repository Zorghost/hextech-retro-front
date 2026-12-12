import Image from "next/image"
import Link from "next/link"
import Search from "@/components/Search"
import MobileNav from "@/components/MobileNav"
import { Cog8ToothIcon, PlayCircleIcon } from "@heroicons/react/24/outline"
import { getSearchDiscoveryData } from "@/features/game/queries"
import { auth } from "@/app/auth"
import { isAdminSession } from "@/features/admin/auth"

// The dashboard link is only for admins: visitors would just land on a login page.
// A failure to read the session must never break the public site, so it hides the link.
async function getIsAdmin() {
  try {
    return isAdminSession(await auth());
  } catch {
    return false;
  }
}

export default async function Header() {
  const [searchDiscovery, isAdmin] = await Promise.all([
    getSearchDiscoveryData({
      suggestionLimit: 8,
      platformLimit: 6,
      featuredLimit: 4,
    }),
    getIsAdmin(),
  ]);

  return ( 
    <header className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-3 md:h-14 md:flex-nowrap md:gap-4 md:py-0">
      <Link href="/" className="flex items-center gap-2">
        <Image src="/logo.svg" alt="Retro Hextech home" width={116.56} height={33.8} loading="eager"/>
      </Link>

      <div className="order-3 w-full md:order-none md:w-auto md:flex-1">
        <div className="flex items-center gap-2 md:mx-auto md:max-w-4xl md:gap-3">
          <div className="min-w-0 flex-1">
            <Search {...searchDiscovery} />
          </div>
          {/* Icon only on phones, where the search bar needs the room. */}
          <Link
            href="/play-your-own"
            aria-label="Play your own game"
            title="Play your own game"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-yellow-400 bg-accent-gradient px-2.5 text-sm font-semibold text-slate-950 transition hover:opacity-90 sm:px-4"
          >
            <PlayCircleIcon className="h-5 w-5" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">Play your own game</span>
          </Link>
        </div>
      </div>

      <nav className="ml-auto flex items-center gap-3 md:gap-6" aria-label="Site">
        {isAdmin ? (
          <Link href="/dashboard" aria-label="Open dashboard" className="hidden md:inline-flex">
            <Cog8ToothIcon className="w-6 h-6" aria-hidden="true"/>
          </Link>
        ) : null}

        <MobileNav showDashboard={isAdmin} />
      </nav>


    </header>
  )
}
