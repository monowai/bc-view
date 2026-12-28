import type { LeftOut } from "types/beancounter"
import type { CompositeProjectionResult } from "types/independence"
import { namesOf } from "@lib/leftOut"
import type { CompositeAnswers } from "./compositeAnswers"

/**
 * Whether a phased plan holds together, in the two forms the UI needs.
 *
 * Extracted so the tab-bar badge and the Summary header can't drift apart:
 * they are the same claim about the same projection, and two copies of
 * "sustainable to age N" would eventually disagree.
 *
 * This is the only affordability statement a composite can honestly make.
 * `CompositeProjectionResult` returns no sustainable-spend figure, so there is
 * nothing to scale the phase breakdowns against — what it does know is whether
 * the money lasts, and until when.
 */
export interface CompositeOutlook {
  sustainable: boolean
  /** Age the money lasts to, or the age it runs out. Null when unknowable. */
  age: number | null
  /** Terse, for a badge. */
  badge: string
  /** A sentence, explaining in plan vocabulary. */
  statement: string
  /**
   * The answer at display size, in the reader's own words.
   *
   * The page leads with this, so it says "your money" rather than "your
   * phases" — someone learning to manage a plan should not have to know what
   * a phase is to read the verdict. {@link statement} stays the second line.
   */
  headline: string
}

/** What a plan page says in place of figures that leave out what is held. */
export const VALUATION_NOT_KNOWN =
  "The value of something you hold is not known, so this plan cannot be relied on. Set its price, then try again."

/** Whether svc-retire worked this out without the value of what is held. */
export const lacksValuation = (projection: { warnings?: string[] }): boolean =>
  !!projection.warnings?.includes("VALUATION_UNAVAILABLE")

/** What the figures of a plan were worked out without; null when all counts. */
export function leftOutWarning({
  leftOut = [],
}: {
  leftOut?: LeftOut[]
}): string | null {
  if (leftOut.length === 0) return null
  const reason = leftOut.length === 1 ? "its value is" : "their values are"
  return `Worked out without ${namesOf(leftOut)}, as ${reason} not known.`
}

/** Null while there is no projection, or it leaves out what is held. */
export function compositeOutlook(
  projection: CompositeProjectionResult | undefined,
): CompositeOutlook | null {
  if (!projection || lacksValuation(projection)) return null

  if (projection.isSustainable) {
    const rows = projection.yearlyProjections
    const age = rows?.[rows.length - 1]?.age ?? null
    return {
      sustainable: true,
      age,
      badge: `Sustainable to age ${age ?? "?"}`,
      statement:
        age != null
          ? `Your phases hold together — the money lasts to age ${age}.`
          : "Your phases hold together.",
      headline:
        age != null
          ? `Your money lasts to age ${age}.`
          : "Your money lasts the whole plan.",
    }
  }

  const age = projection.depletionAge ?? null
  return {
    sustainable: false,
    age,
    badge: `Savings deplete at age ${age ?? "?"}`,
    statement:
      age != null
        ? `These phases run out of money at age ${age}.`
        : "These phases run out of money before the end of the plan.",
    headline:
      age != null
        ? `Your money runs out at age ${age}.`
        : "Your money runs out before the plan ends.",
  }
}

/**
 * What the balance does after the verdict, in the sentences that follow
 * {@link CompositeOutlook.statement}: whether it falls back under the target
 * after reaching it, and whether the plan sells the property. Null when
 * neither happens.
 *
 * The target is 25× yearly spending, which is a figure for funding a long
 * retirement. Late in a plan that still lasts, sitting under it is the
 * spend-down doing its job: fewer years are left to fund. The same crossing in
 * a plan that runs out is where the slide starts, which makes it the earliest
 * age to watch.
 *
 * A property sale is always named. svc-retire sells it when the liquid
 * balance runs low, so a plan that lasts may only last because the owner
 * moves, and that is theirs to agree to.
 */
export function trajectoryStatement(
  outlook: CompositeOutlook,
  {
    dipBelowAge,
    recoveryAge,
    liquidationAge,
  }: Pick<CompositeAnswers, "dipBelowAge" | "recoveryAge"> & {
    liquidationAge?: number
  },
): string | null {
  const sale = liquidationAge ?? null
  if (dipBelowAge != null && recoveryAge != null) {
    return sale != null && sale > dipBelowAge && sale <= recoveryAge
      ? `Your balance dips under the target at age ${dipBelowAge}; your property sells at ${sale}, and the balance is back above it by ${recoveryAge}.`
      : `Your balance dips under the target at age ${dipBelowAge} and is back above it by ${recoveryAge}.`
  }
  const dip =
    dipBelowAge == null
      ? null
      : outlook.sustainable
        ? `From age ${dipBelowAge} your balance sits below the target. That's expected this late on — there are fewer years left to fund, and the money still lasts.`
        : `The slide starts at age ${dipBelowAge}, when your balance falls back below the target.`
  const sold =
    sale == null
      ? null
      : outlook.sustainable
        ? `The plan sells your property at age ${sale} to keep it going.`
        : `Even selling your property at ${sale} doesn't stop it running out.`
  return [dip, sold].filter((s) => s != null).join(" ") || null
}
