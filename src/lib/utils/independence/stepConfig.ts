import { WizardFormData } from "types/independence"
import { wizardMessages } from "./messages"

/**
 * Centralized wizard step configuration.
 * Single source of truth for step order, names, and field mappings.
 */

export interface WizardStep {
  id: number
  name: string
  /**
   * Stable url token for `?step=` deep links. Independent of `name`, which is
   * user-facing copy and translatable — a link in the wild must not break
   * because a label was reworded.
   */
  slug: string
  /**
   * Font Awesome icon class (without the leading `fas`) used by
   * WizardProgress so the step indicator stays recognisable on narrow
   * mobile widths where the digit-and-label combination collapsed to an
   * unhelpful "1, 2, 3...".
   */
  icon: string
  fields: (keyof WizardFormData)[]
}

export const WIZARD_STEPS: WizardStep[] = [
  {
    id: 1,
    slug: "personal",
    name: wizardMessages.steps.personalInfo.name,
    icon: "fa-user",
    fields: ["planName", "expensesCurrency", "country", "narrative"],
  },
  // A "Wealth" step sat here. Wealth is defined by the journey, not the stage
  // — AllocationResolver reads `journey.excludedPortfolioIds ?: plan.…`, so the
  // per-stage column it wrote is a legacy fallback that no stage created since
  // svc-retire#265 can ever reach. The step was read-only, and its own copy
  // sent you to a "Net Worth tab" that #1194 replaced. Everything else it held
  // — the retirement-account callout and create form — duplicates the Accounts
  // page, which is where it already told you to go.
  {
    id: 2,
    slug: "assumptions",
    name: wizardMessages.steps.assumptions.name,
    icon: "fa-sliders-h",
    fields: [
      "targetBalance",
      "assumptionsInherited",
      "cashReturnRate",
      "equityReturnRate",
      "housingReturnRate",
      "inflationRate",
      "cashAllocation",
      "equityAllocation",
      "housingAllocation",
    ],
  },
  {
    id: 3,
    slug: "income",
    name: wizardMessages.steps.income.name,
    icon: "fa-hand-holding-usd",
    fields: ["pensionMonthly", "socialSecurityMonthly", "otherIncomeMonthly"],
  },
  {
    id: 4,
    slug: "expenses",
    name: wizardMessages.steps.expenses.name,
    icon: "fa-basket-shopping",
    fields: ["expenses"],
  },
  {
    id: 5,
    slug: "life-events",
    name: wizardMessages.steps.lifeEvents.name,
    icon: "fa-calendar-day",
    fields: ["lifeEvents"],
  },
]

export const TOTAL_STEPS = WIZARD_STEPS.length

/**
 * Get fields for a specific step (1-indexed).
 */
export const getStepFields = (stepNumber: number): (keyof WizardFormData)[] => {
  const step = WIZARD_STEPS.find((s) => s.id === stepNumber)
  return step?.fields ?? []
}

/**
 * Resolve a `?step=` token to its step id. Returns undefined for anything
 * unrecognised so callers fall back to step 1 rather than landing nowhere.
 */
export const stepIdForSlug = (slug: string | undefined): number | undefined => {
  if (typeof slug !== "string") return undefined
  const normalised = slug.trim().toLowerCase()
  return WIZARD_STEPS.find((step) => step.slug === normalised)?.id
}
