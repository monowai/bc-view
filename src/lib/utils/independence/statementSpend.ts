import type { SpendSheetResponse, StatementProposal } from "types/independence"
import { roundMoney } from "@utils/money"

/**
 * A card statement's read set against the spend log, for review only: nothing
 * here is recorded. Lines count in the month they are dated in, so a statement
 * that crosses a month end fills two months in part. svc-retire takes this
 * over when imports are recorded (bc-domain SPEND_STATEMENT.md).
 */

/** The user's category for a merchant key; null takes it out of every category. */
export type MerchantChoices = Record<string, string | null>

export interface StatementMonth {
  /** `YYYY-MM` */
  month: string
  /** `YYYY-MM-DD`: the first and last line dated in the month. */
  firstDay: string
  lastDay: string
  /** Net spend read per category: debits less refunds. */
  read: Record<string, number>
  /** Net spend in no category. */
  unplaced: number
}

export interface StatementMerchant {
  merchantKey: string
  /** The business's name, else the first description printed for it. */
  name: string
  lines: number
  /** Lines with no date: in no month. */
  undated: number
  /** Net spend: debits less refunds. */
  amount: number
  category: string | null
}

export interface CategoryComparison {
  category: string
  /** What the user recorded; zero for a figure seeded or estimated from the budget. */
  typed: number
  read: number
  /** [read] less [typed]: the adjustment proposed. */
  difference: number
}

type Line = StatementProposal["cards"][number]["lines"][number]

const cents = (n: number): number => Math.round(roundMoney(n) * 100)

/** A line's spend in cents: a credit takes spend away. */
const spendCents = (line: Line): number =>
  (line.credit ? -1 : 1) * cents(line.amount ?? 0)

const categoryOf = (line: Line, choices: MerchantChoices): string | null =>
  line.merchantKey in choices
    ? choices[line.merchantKey]
    : (line.category ?? null)

const lines = (proposal: StatementProposal): Line[] =>
  proposal.cards.flatMap((card) => card.lines)

/** The months the statement's dated lines fall in, oldest first. */
export function statementMonths(
  proposal: StatementProposal,
  choices: MerchantChoices,
): StatementMonth[] {
  const months = new Map<
    string,
    { days: string[]; read: Map<string, number>; unplaced: number }
  >()
  for (const line of lines(proposal)) {
    if (!line.date) continue
    const key = line.date.slice(0, 7)
    const month = months.get(key) ?? {
      days: [] as string[],
      read: new Map(),
      unplaced: 0,
    }
    months.set(key, month)
    month.days.push(line.date)
    const category = categoryOf(line, choices)
    if (category === null) {
      month.unplaced += spendCents(line)
    } else {
      month.read.set(
        category,
        (month.read.get(category) ?? 0) + spendCents(line),
      )
    }
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, { days, read, unplaced }]) => {
      const sorted = [...days].sort()
      return {
        month,
        firstDay: sorted[0],
        lastDay: sorted[sorted.length - 1],
        read: Object.fromEntries(
          [...read.entries()].map(([category, c]) => [category, c / 100]),
        ),
        unplaced: unplaced / 100,
      }
    })
}

/** Each merchant once: unplaced first, then the largest spend. */
export function statementMerchants(
  proposal: StatementProposal,
  choices: MerchantChoices,
): StatementMerchant[] {
  const merchants = new Map<
    string,
    StatementMerchant & { amountCents: number }
  >()
  for (const line of lines(proposal)) {
    const merchant = merchants.get(line.merchantKey) ?? {
      merchantKey: line.merchantKey,
      name: line.merchant || line.description,
      lines: 0,
      undated: 0,
      amount: 0,
      amountCents: 0,
      category: categoryOf(line, choices),
    }
    merchants.set(line.merchantKey, merchant)
    merchant.lines += 1
    if (!line.date) merchant.undated += 1
    merchant.amountCents += spendCents(line)
  }
  return [...merchants.values()]
    .map(({ amountCents, ...merchant }) => ({
      ...merchant,
      amount: amountCents / 100,
    }))
    .sort(
      (a, b) =>
        Number(a.category !== null) - Number(b.category !== null) ||
        b.amount - a.amount,
    )
}

/**
 * Each category read in a month against what the user typed for it. A figure
 * svc-retire seeded or estimated from the budget was never typed, so counts
 * nothing. Null when the month's spend is kept in another currency than the
 * statement's [currency]: never compared 1:1.
 */
export function compareMonth(
  read: Record<string, number>,
  sheet: SpendSheetResponse,
  currency: string,
): CategoryComparison[] | null {
  if (sheet.currency !== currency) return null
  return Object.entries(read).map(([category, amount]) => {
    const row = sheet.rows.find((r) => r.categoryName === category)
    const typed = row && !row.seeded && !row.estimated ? (row.actual ?? 0) : 0
    return {
      category,
      typed,
      read: amount,
      difference: (cents(amount) - cents(typed)) / 100,
    }
  })
}
