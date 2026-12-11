import { getCachedCategoryMenu } from "@/features/game/queries"
import SideBarNav from "@/components/SideBarNav"

export default async function SideBar() {
  const categoryMenu = await getCachedCategoryMenu();

  // Sticky, with its own scrolling, so the menu stays reachable on long pages.
  return (
    <aside className="hidden w-64 shrink-0 p-4 lg:block">
      <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain">
        <SideBarNav categoryMenu={categoryMenu} />
      </div>
    </aside>
  )
}
