import { useUser } from "@auth0/nextjs-auth0/client"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useRef } from "react"
import { useUserPreferences } from "@contexts/UserPreferencesContext"
import { useMilestones } from "@contexts/MilestonesContext"
import useSwr from "swr"
import { portfoliosKey, simpleFetcher } from "@utils/api/fetchHelper"
import { Portfolio } from "types/beancounter"
import { useRegistration } from "@contexts/RegistrationContext"
import MilestoneBadge from "@components/features/milestones/MilestoneBadge"
import { MilestoneTier } from "@utils/milestones/types"
import MarketingLanding from "@components/features/landing/MarketingLanding"
import HomeNextStep from "@components/features/home/HomeNextStep"
import { shouldRouteToOnboarding } from "@lib/onboarding/shouldRouteToOnboarding"

const capitalize = (str: string): string =>
  str ? str.charAt(0).toUpperCase() + str.slice(1) : ""

function RecentMilestones(): React.ReactElement | null {
  const { milestones, mode } = useMilestones()
  if (mode === "OFF") return null
  const earned = milestones
    .filter((s) => s.earnedTier !== null)
    .sort(
      (a, b) =>
        (b.earnedAt ?? "").localeCompare(a.earnedAt ?? "") ||
        (b.earnedTier ?? 0) - (a.earnedTier ?? 0),
    )
    .slice(0, 3)
  if (earned.length === 0) return null
  return (
    <div className="mt-8">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-600">
          Recent Milestones
        </h3>
        <Link
          href="/milestones"
          className="text-xs text-blue-600 hover:text-blue-700"
        >
          View all
        </Link>
      </div>
      <div className="flex gap-4 justify-center">
        {earned.map((s) => (
          <Link
            key={s.definition.id}
            href="/milestones"
            className="flex flex-col items-center gap-1 hover:opacity-80 transition-opacity"
          >
            <MilestoneBadge
              definition={s.definition}
              tier={s.earnedTier as MilestoneTier}
            />
            <span className="text-xs text-gray-600 text-center max-w-[80px] truncate">
              {s.definition.title}
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}

export default function Home(): React.ReactElement {
  // Auth0 v4 surfaces 401 from /auth/profile as `error` rather than a clean
  // `user: undefined` — treat any error here as "unauthenticated" and let the
  // marketing branch render.
  const { user, isLoading } = useUser()
  const { preferences, isLoading: prefsLoading } = useUserPreferences()
  const router = useRouter()

  // Get registration state from context
  const { isChecking, isRegistered, isNewlyRegistered, isOnboardingComplete } =
    useRegistration()

  // Pre-fetch portfolios so they're cached for subsequent pages
  const { data: portfoliosData, error: portfoliosError } = useSwr<{
    data: Portfolio[]
  }>(
    // Only fetch portfolios once registered
    isRegistered ? portfoliosKey : null,
    simpleFetcher(portfoliosKey),
  )

  // A brand-new account has nowhere to go from here, so send it into the
  // wizard once. `portfolioCount === undefined` means the portfolios request
  // is still in flight — "not loaded" is not "none", so we wait rather than
  // redirect a user who turns out to own portfolios. The ref latches so a
  // later revalidation can't re-fire the replace while the route transition
  // is still settling; the decision itself lives in a pure helper.
  const portfolioCount = portfoliosData?.data?.length
  const routedToOnboarding = useRef(false)
  useEffect(() => {
    if (routedToOnboarding.current) return
    if (portfolioCount === undefined) return
    if (
      !shouldRouteToOnboarding({
        isNewlyRegistered,
        portfolioCount,
        onboardingComplete: isOnboardingComplete,
      })
    )
      return
    routedToOnboarding.current = true
    router.replace("/onboarding")
  }, [isNewlyRegistered, isOnboardingComplete, portfolioCount, router])

  // For authed users we wait for onboarding state (and portfolios when not yet
  // marked complete) before rendering. Unauth visitors render the marketing
  // landing immediately.
  const checkingOnboarding =
    !!user &&
    !isOnboardingComplete &&
    (isChecking ||
      prefsLoading ||
      !isRegistered ||
      portfoliosData === undefined)

  const displayName = preferences?.preferredName
    ? preferences.preferredName
    : user?.nickname
      ? capitalize(user.nickname)
      : user?.name || ""

  if (isLoading || checkingOnboarding)
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )

  // Logged-out visitors get the marketing landing; everything below is the
  // signed-in page: what to do next, then recent milestones.
  if (!user) return <MarketingLanding />

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pt-8 pb-10 sm:px-6 lg:px-8">
      <HomeNextStep
        portfolioCount={portfolioCount}
        portfoliosFailed={Boolean(portfoliosError) && !portfoliosData}
        greeting={displayName ? `Welcome back, ${displayName}` : "Welcome back"}
      />
      <RecentMilestones />
    </div>
  )
}
