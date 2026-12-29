import type { LeftOut } from "types/beancounter"
import type { ProjectionWarning, UnreachedSale } from "types/independence"
import { namesOf } from "@lib/leftOut"
import { VALUATION_NOT_KNOWN } from "./compositeOutlook"

/** What svc-retire says of the figures of a plan or a journey. */
export interface PlanCaveats {
  warnings?: string[]
  leftOut?: LeftOut[]
  unreachedSales?: UnreachedSale[]
}

const WARNING_TEXT: Record<ProjectionWarning, string> = {
  RENTAL_INCOME_UNAVAILABLE:
    "Rental income could not be fetched; the projection excludes it.",
  PENSION_CONFIGS_UNAVAILABLE:
    "Your pension settings could not be loaded, so this plan leaves them out.",
  NO_EXPENSES: "No expenses are recorded; the plan's monthly figure was used.",
  VALUATION_UNAVAILABLE: VALUATION_NOT_KNOWN,
  WORK_SCENARIO_MISSING:
    "No active work scenario; working income was taken from the plan.",
  SPEND_BUDGET_UNAVAILABLE:
    "Spending is not compared with a budget: there is none in the same currency.",
  SPEND_FX_UNAVAILABLE:
    "Spending is not compared with its budget: there is no exchange rate for it.",
}

/** For a code from a later svc-retire: it must not pass in silence. */
const GENERAL_WARNING =
  "Some of what this plan needs could not be loaded, so its figures may be wrong. Try again later."

/** These make no figure of the plan wrong, so only a report lists them. */
const REPORT_ONLY: string[] = [
  "NO_EXPENSES",
  "SPEND_BUDGET_UNAVAILABLE",
  "SPEND_FX_UNAVAILABLE",
] satisfies ProjectionWarning[]

const textsOf = (codes: string[]): string[] => [
  ...new Set(
    codes.map(
      (code) => WARNING_TEXT[code as ProjectionWarning] ?? GENERAL_WARNING,
    ),
  ),
]

function leftOutWarning(leftOut: LeftOut[] = []): string[] {
  if (leftOut.length === 0) return []
  const reason = leftOut.length === 1 ? "its value is" : "their values are"
  return [`Worked out without ${namesOf(leftOut)}, as ${reason} not known.`]
}

/** What the plan was worked out without: its figures may be wrong. */
export const planWarnings = ({
  warnings = [],
  leftOut,
}: PlanCaveats): string[] => [
  ...textsOf(warnings.filter((code) => !REPORT_ONLY.includes(code))),
  ...leftOutWarning(leftOut),
]

/** The planned sales that do not happen. */
export const saleNotes = ({ unreachedSales = [] }: PlanCaveats): string[] =>
  unreachedSales.map(
    ({ description, disposalAge }) =>
      `The planned sale of ${description || "a property"} at age ${disposalAge} does not happen: it is outside the years of the plan, or the home is already sold by then.`,
  )

/** All there is to say of a plan, as its report lists it. */
export const planNotes = (projection: PlanCaveats): string[] => [
  ...textsOf(projection.warnings ?? []),
  ...leftOutWarning(projection.leftOut),
  ...saleNotes(projection),
]
