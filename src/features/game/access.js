import { auth } from "@/app/auth";
import { isAdminSession } from "@/features/admin/auth";

// Unpublished ("Private") games are hidden from visitors but stay viewable by admins,
// so they can be tested before publishing. Used by both the game page and its player.
export async function canViewGame(game) {
  if (!game) return false;
  if (game.published) return true;
  return isAdminSession(await auth());
}
