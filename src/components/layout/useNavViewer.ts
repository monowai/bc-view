import { usePermissions } from "@hooks/usePermissions"
import { usePortfolioList } from "@hooks/usePortfolios"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import {
  deriveZenModeFromPreferences,
  zenSolePortfolio,
} from "@lib/user/zenMode"
import { placeSectionsFor, type NavSection, type NavViewer } from "./headerMenu"

/** Who is looking, and the lists of places they are offered. */
export function useNavViewer(): { viewer: NavViewer; places: NavSection[] } {
  const { admin: isAdmin, canUseAi: canRunAi } = usePermissions()
  const { portfolios } = usePortfolioList()
  const { preferences } = useUserPreferences()
  // Zen mode (single portfolio) drops portfolio-list nav entries — nothing to
  // browse. Shared helper so it tracks the rest of bc-view's zen behaviour.
  const zenMode = deriveZenModeFromPreferences(portfolios.length, preferences)
  const places = placeSectionsFor(
    zenSolePortfolio(portfolios, preferences)?.code ?? null,
    zenMode,
  )
  return { viewer: { isAdmin, canRunAi }, places }
}
