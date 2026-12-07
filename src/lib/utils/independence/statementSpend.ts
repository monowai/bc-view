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

/** What the user made of a read: a category per merchant, and the lines left out. */
export interface StatementReview {
  choices: MerchantChoices
  /** [lineId]s of lines that count nowhere, such as a fraudulent charge. */
  ignored: ReadonlySet<string>
}

/** A line's identity within one read: its card's place and its own. */
export const lineId = (card: number, line: number): string => `${card}:${line}`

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

export interface ReviewLine {
  id: string
  date: string | null
  /** The business's name, else what was printed. */
  name: string
  description: string
  merchantKey: string
  /** Spend: a refund is negative. */
  amount: number
  lastFour: string | null
}

/** The lines in one category, unplaced, or ignored. */
export interface ReviewGroup {
  key: string
  label: string
  /** Null for the unplaced and ignored groups. */
  category: string | null
  ignored: boolean
  lines: ReviewLine[]
  /** Net spend of the group's lines; the ignored group's counts in no other total. */
  total: number
}

export interface CategoryComparison {
  category: string
  /** The month's budget for the category; null when there is none. */
  budget: number | null
  /** What the user recorded; zero for a figure seeded or estimated from the budget. */
  typed: number
  read: number
  /** [read] less [typed]: the adjustment proposed. */
  difference: number
}

type Line = StatementProposal["cards"][number]["lines"][number]

interface Entry {
  id: string
  line: Line
  lastFour: string | null
}

const cents = (n: number): number => Math.round(roundMoney(n) * 100)

/** A line's spend in cents: a credit takes spend away. */
const spendCents = (line: Line): number =>
  (line.credit ? -1 : 1) * cents(line.amount ?? 0)

const categoryOf = (line: Line, choices: MerchantChoices): string | null =>
  line.merchantKey in choices
    ? choices[line.merchantKey]
    : (line.category ?? null)

const entries = (proposal: StatementProposal): Entry[] =>
  proposal.cards.flatMap((card, c) =>
    card.lines.map((line, l) => ({
      id: lineId(c, l),
      line,
      lastFour: card.lastFour,
    })),
  )

/** The months the statement's dated lines fall in, oldest first; ignored lines count nowhere. */
export function statementMonths(
  proposal: StatementProposal,
  review: StatementReview,
): StatementMonth[] {
  const months = new Map<
    string,
    { days: string[]; read: Map<string, number>; unplaced: number }
  >()
  for (const { id, line } of entries(proposal)) {
    if (!line.date || review.ignored.has(id)) continue
    const key = line.date.slice(0, 7)
    const month = months.get(key) ?? {
      days: [] as string[],
      read: new Map(),
      unplaced: 0,
    }
    months.set(key, month)
    month.days.push(line.date)
    const category = categoryOf(line, review.choices)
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

const UNPLACED = "unplaced"
const IGNORED = "ignored"

/**
 * The lines grouped to be checked: unplaced first, then each category in
 * [order] (the user's), then any other, then the ignored. A group keeps its
 * place whatever moves in or out of it, and its lines are in date order,
 * undated last. Empty groups are left out.
 */
export function statementGroups(
  proposal: StatementProposal,
  review: StatementReview,
  order: string[],
): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup & { cents: number }>()
  const groupOf = (
    key: string,
    category: string | null,
  ): ReviewGroup & { cents: number } => {
    const group = groups.get(key) ?? {
      key,
      label:
        key === UNPLACED ? "Not placed" : key === IGNORED ? "Ignored" : key,
      category,
      ignored: key === IGNORED,
      lines: [],
      total: 0,
      cents: 0,
    }
    groups.set(key, group)
    return group
  }
  for (const { id, line, lastFour } of entries(proposal)) {
    const ignored = review.ignored.has(id)
    const category = ignored ? null : categoryOf(line, review.choices)
    const group = groupOf(ignored ? IGNORED : (category ?? UNPLACED), category)
    group.lines.push({
      id,
      date: line.date,
      name: line.merchant || line.description,
      description: line.description,
      merchantKey: line.merchantKey,
      amount: spendCents(line) / 100,
      lastFour,
    })
    group.cents += spendCents(line)
  }
  const rank = (key: string): number =>
    key === UNPLACED
      ? -1
      : key === IGNORED
        ? Number.MAX_SAFE_INTEGER
        : order.includes(key)
          ? order.indexOf(key)
          : order.length
  return [...groups.values()]
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))
    .map(({ cents: total, lines, ...group }) => ({
      ...group,
      // Stable: equal dates keep the statement's order.
      lines: [...lines].sort(
        (a, b) =>
          Number(a.date === null) - Number(b.date === null) ||
          (a.date ?? "").localeCompare(b.date ?? ""),
      ),
      total: total / 100,
    }))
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
      budget: row?.budget ?? null,
      typed,
      read: amount,
      difference: (cents(amount) - cents(typed)) / 100,
    }
  })
}

/**
 * A month's totals: the budget of every category in its [sheet], read or not,
 * and the spend read and difference of the categories read.
 */
export function comparisonTotal(
  comparisons: CategoryComparison[],
  sheet: SpendSheetResponse,
): Pick<CategoryComparison, "read" | "difference"> & { budget: number } {
  const sum = <T>(items: T[], pick: (item: T) => number): number =>
    items.reduce((total, item) => total + cents(pick(item)), 0) / 100
  return {
    budget: sum(sheet.rows, (row) => row.budget ?? 0),
    read: sum(comparisons, (c) => c.read),
    difference: sum(comparisons, (c) => c.difference),
  }
}
