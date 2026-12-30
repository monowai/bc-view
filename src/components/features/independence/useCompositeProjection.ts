import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react"
import type {
  RetirementPlan,
  UserIndependenceSettings,
  CompositePhase,
  CompositeProjectionResult,
  CompositeScenarioComparison,
} from "types/independence"
import { useIndependencePlans } from "@hooks/useIndependencePlans"
import { currentAgeFromSettings } from "@lib/independence/age"
import { startFirstPhaseNowIfRetired } from "@lib/independence/phaseEdits"
import { landingPlan } from "@lib/independence/journeyPhases"
import {
  usePropertyChoice,
  type PropertyChoice,
} from "@components/features/independence/usePropertyChoice"
import {
  compositeRequest,
  journeyDisplayCurrency,
} from "@lib/independence/journeyRequest"
import {
  runCompositeProjection,
  runCompositeScenarios,
} from "@utils/api/client/independence"
import { throwIfFailed } from "@utils/api/client/request"

const DEBOUNCE_MS = 500
const SAVE_DEBOUNCE_MS = 1000

export interface UseCompositeProjectionResult {
  phases: CompositePhase[]
  setPhases: Dispatch<SetStateAction<CompositePhase[]>>
  displayCurrency: string
  setDisplayCurrency: (currency: string) => void
  excludedPlanIds: Set<string>
  toggleExclusion: (planId: string) => void
  /** Work scenario ID to use for composite projections. */
  compositeWorkScenarioId: string | undefined
  setCompositeWorkScenarioId: (id: string | undefined) => void
  /** Whether property may be sold for want of money, stored on the journey. */
  property: PropertyChoice
  /** Re-run the projection for the same request; see CompositeProjectionValue. */
  refreshProjection: () => void
  /**
   * Current age to display. Prefers the backend-echoed
   * `CompositeProjectionResult.currentAge` once a projection has landed
   * (svc-retire resolves it from the plan owner's settings, year + month
   * of birth aware — bc-view #1144); falls back to a local, month-aware
   * derivation for first paint before any projection response exists.
   */
  currentAge: number | undefined
  /** No stage could be laid out, as the owner's date of birth is not set. */
  needsBirthDate: boolean
  projection: CompositeProjectionResult | undefined
  scenarios: CompositeScenarioComparison | undefined
  isLoading: boolean
  /**
   * The hook has finished deciding what there is to show for this journey:
   * the config has been read off it, and either there are no stages to project
   * or a projection request has come back.
   *
   * Consumers need this to tell "no answer yet" from "asked and got nothing".
   * Without it the render between seeding and the fetch debounce looks
   * identical to a failed projection.
   */
  isSettled: boolean
  error: Error | null
}

/**
 * Build initial phases from plans, distributing ages evenly
 * from currentAge to lifeExpectancy across included plans.
 */
export function buildInitialPhases(
  plans: RetirementPlan[],
  excludedPlanIds: Set<string>,
  currentAge: number | undefined,
  lifeExpectancy: number | undefined,
): CompositePhase[] {
  const included = plans.filter((p) => !excludedPlanIds.has(p.id))
  if (included.length === 0 || currentAge === undefined) return []
  // One open-ended stage has no years to share out.
  if (included.length === 1) {
    return [{ planId: included[0].id, fromAge: currentAge, toAge: undefined }]
  }
  if (lifeExpectancy === undefined) return []

  const totalYears = lifeExpectancy - currentAge
  const yearsPerPhase = Math.floor(totalYears / included.length)
  const remainder = totalYears - yearsPerPhase * included.length

  return included.map((plan, i) => {
    const fromAge = currentAge + i * yearsPerPhase + Math.min(i, remainder)
    const isLast = i === included.length - 1
    const toAge = isLast
      ? lifeExpectancy
      : currentAge + (i + 1) * yearsPerPhase + Math.min(i + 1, remainder)
    return {
      planId: plan.id,
      fromAge,
      toAge: isLast ? undefined : toAge,
    }
  })
}

function parseSavedPhases(json: string | undefined): CompositePhase[] | null {
  if (!json) return null
  try {
    const parsed = JSON.parse(json)
    if (Array.isArray(parsed) && parsed.length > 0) return parsed
  } catch {
    // Invalid JSON
  }
  return null
}

function parseSavedExclusions(json: string | undefined): Set<string> | null {
  if (!json) return null
  try {
    const parsed = JSON.parse(json)
    if (Array.isArray(parsed)) return new Set(parsed)
  } catch {
    // Invalid JSON
  }
  return null
}

/**
 * Seeding latch value used when the user has no independence plan (journey)
 * at all — the composite still works, it just has nowhere to persist to.
 */
const NO_JOURNEY = "__no-journey__"

export function useCompositeProjection(
  plans: RetirementPlan[],
  settings: UserIndependenceSettings | undefined,
  /**
   * Id of the active independence plan ("journey") — the row that owns this
   * composite timeline, currency, exclusions and work scenario. Resolved by
   * the page from `?plan=` (see useActiveIndependencePlan). Composite config
   * is seeded from, and saved back to, that journey; demographics stay on
   * /settings.
   */
  activePlanId?: string,
): UseCompositeProjectionResult {
  // `plans` is already scoped to the active journey by the page, which is what
  // makes this resolve that journey's default rather than another's.
  const primaryPlan = landingPlan(plans)
  const defaultCurrency = journeyDisplayCurrency(undefined, primaryPlan)
  // Month-of-birth aware local derivation (settings first, plan as
  // fallback — plans don't carry monthOfBirth, only yearOfBirth). Used
  // only until a projection lands; see `currentAge` below. Memoized
  // (rather than a bare const) so the React Compiler can see a stable,
  // trackable dependency for `toggleExclusion` below — an inline call
  // chain through the currentAgeFromSettings helper otherwise reads as
  // opaque to the compiler's memoization-preservation check. `new Date()`
  // stays inside the memo callback (defaulted by currentAgeFromSettings)
  // rather than hoisted as its own dependency, since a fresh Date on every
  // render would defeat the memoization and re-trigger the same warning.
  const localCurrentAge = useMemo(
    () =>
      currentAgeFromSettings(settings) ?? currentAgeFromSettings(primaryPlan),
    [settings, primaryPlan],
  )
  const lifeExpectancy = settings?.lifeExpectancy

  const {
    plans: journeys,
    isLoading: journeysLoading,
    update: updateJourney,
  } = useIndependencePlans()
  // Memoized rather than a bare const for the same reason as
  // `localCurrentAge` above: an inline `.find()` reads as opaque to the
  // React Compiler's memoization-preservation check and costs the whole
  // hook its optimization (it stops treating the useState setters
  // `toggleExclusion` closes over as stable).
  const activeJourney = useMemo(
    () =>
      activePlanId
        ? journeys.find((journey) => journey.id === activePlanId)
        : undefined,
    [journeys, activePlanId],
  )
  const seedKey = activePlanId ?? NO_JOURNEY
  // Stages cannot be laid out until the owner's age is known, so a journey
  // seeded without it is seeded again once it is.
  const seedLatch =
    localCurrentAge === undefined ? `${seedKey} (no age)` : seedKey

  const saveNeverSell = useCallback(
    (neverSellIlliquid: boolean) =>
      updateJourney(seedKey, { neverSellIlliquid }),
    [seedKey, updateJourney],
  )
  const property = usePropertyChoice({
    owner: seedKey,
    stored: activeJourney?.neverSellIlliquid,
    save: activePlanId ? saveNeverSell : undefined,
  })
  const { neverSell } = property

  const [excludedPlanIds, setExcludedPlanIds] = useState<Set<string>>(new Set())
  const [phases, setPhases] = useState<CompositePhase[]>([])
  const [displayCurrency, setDisplayCurrency] = useState(defaultCurrency)
  const [compositeWorkScenarioId, setCompositeWorkScenarioId] = useState<
    string | undefined
  >(undefined)
  const [seededFor, setSeededFor] = useState<string | null>(null)
  const [projection, setProjection] = useState<
    CompositeProjectionResult | undefined
  >()
  const [scenarios, setScenarios] = useState<
    CompositeScenarioComparison | undefined
  >()
  const [isLoading, setIsLoading] = useState(false)
  // Whether a projection request has come back for the journey being shown.
  // "No projection and nothing loading" is ambiguous on its own — it is also
  // true in the gap between seeding the phases and the fetch debounce firing,
  // and reading that gap as failure put a failure notice on screen for a
  // request that had not been made yet.
  const [hasAttempted, setHasAttempted] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  // Bumped by `refreshProjection`. The fetch below keys off the request
  // (phases, currency, work scenario) and knows nothing of the plans' own
  // fields — a lever that edits a stage plan in place changes the answer
  // without changing the request, and has to say so.
  const [projectionRun, setProjectionRun] = useState(0)
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Initialize from the active journey or build defaults. Render-phase
  // run-once pattern: `seededFor` is the latch, so we perform the seeding
  // during render instead of in an effect, avoiding a cascading render.
  //
  // The latch is keyed by journey rather than a plain boolean: switching
  // journeys must re-seed from that journey's own saved composite, otherwise
  // the previous journey's timeline would linger on screen and — worse — be
  // saved straight over the one just selected. Waiting for the journeys
  // request to settle (`!journeysLoading`) keeps the seed deterministic when
  // settings resolve first.
  if (
    seededFor !== seedLatch &&
    plans.length > 0 &&
    settings &&
    !journeysLoading
  ) {
    const savedExclusions = parseSavedExclusions(activeJourney?.excludedPlanIds)
    const savedPhases = parseSavedPhases(activeJourney?.phases)
    const savedCurrency = activeJourney?.displayCurrency
    const savedWorkScenarioId = activeJourney?.workScenarioId

    // Set unconditionally — anything the journey doesn't carry has to reset
    // to its default, not inherit from whichever journey was shown before.
    setExcludedPlanIds(savedExclusions ?? new Set<string>())
    setDisplayCurrency(journeyDisplayCurrency(savedCurrency, primaryPlan))
    setCompositeWorkScenarioId(savedWorkScenarioId ?? undefined)

    // Validate saved phases — all planIds must still exist
    const planIds = new Set(plans.map((p) => p.id))
    if (
      savedPhases &&
      savedPhases.every((phase) => planIds.has(phase.planId))
    ) {
      setPhases(
        startFirstPhaseNowIfRetired(
          savedPhases,
          !!settings.retiredOn,
          localCurrentAge,
        ),
      )
    } else {
      const exclusions = savedExclusions ?? new Set<string>()
      const initial = buildInitialPhases(
        plans,
        exclusions,
        localCurrentAge,
        lifeExpectancy,
      )
      setPhases(initial)
    }

    setHasAttempted(false)
    setSeededFor(seedLatch)
  }

  // Save composite config to the active journey (debounced). Demographics
  // (yearOfBirth / lifeExpectancy / targetIndependenceAge) stay on /settings;
  // the composite belongs to the journey that owns it. With no journey there
  // is nowhere to persist to, so the composite stays session-local.
  useEffect(() => {
    if (seededFor !== seedLatch || phases.length === 0 || !activePlanId)
      return undefined

    if (saveTimer.current) clearTimeout(saveTimer.current)

    saveTimer.current = setTimeout(() => {
      updateJourney(activePlanId, {
        displayCurrency,
        phases: JSON.stringify(phases),
        excludedPlanIds: JSON.stringify(Array.from(excludedPlanIds)),
        workScenarioId: compositeWorkScenarioId,
      }).catch(() => {
        // Silent save failure — not critical
      })
    }, SAVE_DEBOUNCE_MS)

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [
    phases,
    displayCurrency,
    excludedPlanIds,
    compositeWorkScenarioId,
    seededFor,
    seedLatch,
    activePlanId,
    updateJourney,
  ])

  const toggleExclusion = useCallback(
    (planId: string) => {
      setExcludedPlanIds((prev) => {
        const next = new Set(prev)
        if (next.has(planId)) {
          next.delete(planId)
        } else {
          next.add(planId)
        }
        // Rebuild phases with new exclusions
        const rebuilt = buildInitialPhases(
          plans,
          next,
          localCurrentAge,
          lifeExpectancy,
        )
        setPhases(rebuilt)
        return next
      })
    },
    [plans, localCurrentAge, lifeExpectancy],
  )

  // Fetch projection when phases, currency or the property choice change (debounced)
  useEffect(() => {
    if (phases.length === 0) {
      return undefined
    }

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current)
    }

    debounceTimer.current = setTimeout(async () => {
      setIsLoading(true)
      setError(null)

      const request = compositeRequest(
        displayCurrency,
        phases,
        compositeWorkScenarioId,
        neverSell,
      )

      try {
        const [projRes, scenRes] = await Promise.all([
          runCompositeProjection(request),
          runCompositeScenarios(request),
        ])

        await throwIfFailed(projRes, `Projection failed (${projRes.status})`)

        const projData = await projRes.json()
        setProjection(projData.data)

        if (scenRes.ok) {
          const scenData = await scenRes.json()
          setScenarios(scenData.data)
        }
      } catch (err) {
        setError(
          err instanceof Error ? err : new Error("Failed to fetch projection"),
        )
        setProjection(undefined)
        setScenarios(undefined)
      } finally {
        setHasAttempted(true)
        setIsLoading(false)
      }
    }, DEBOUNCE_MS)

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current)
      }
    }
  }, [
    phases,
    displayCurrency,
    compositeWorkScenarioId,
    neverSell,
    projectionRun,
  ])

  const refreshProjection = useCallback((): void => {
    setProjectionRun((n) => n + 1)
  }, [])

  // Display age: the backend echo is authoritative once a projection has
  // landed (svc-retire resolves it from the plan owner's settings — bc-view
  // #1144); no further fallback beyond the local derivation, since callers
  // already null-guard the "no yearOfBirth anywhere" case.
  const currentAge = projection?.currentAge ?? localCurrentAge

  return {
    phases,
    setPhases,
    displayCurrency,
    setDisplayCurrency,
    excludedPlanIds,
    toggleExclusion,
    compositeWorkScenarioId,
    setCompositeWorkScenarioId,
    property,
    refreshProjection,
    currentAge,
    needsBirthDate:
      phases.length === 0 &&
      localCurrentAge === undefined &&
      plans.some((plan) => !excludedPlanIds.has(plan.id)),
    projection,
    scenarios,
    isLoading,
    isSettled: seededFor === seedLatch && (phases.length === 0 || hasAttempted),
    error,
  }
}
