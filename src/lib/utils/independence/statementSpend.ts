import type {
  CategoryLabel,
  LinePurpose,
  ManualChoice,
  RecordedStatementLines,
  SpendSheetResponse,
  SpendSheetRow,
  StatementCard,
  StatementKind,
  StatementCategory,
  StatementProposal,
  StatementLineRecord,
  StatementRecordRequest,
} from "types/independence"
import { roundMoney } from "@utils/money"

/**
 * A statement's read set against the spend log, for review only: nothing
 * here is recorded. Lines count in the month they are dated in, so a statement
 * that crosses a month end fills two months in part. svc-retire takes this
 * over when imports are recorded (bc-domain SPEND_STATEMENT.md).
 */

/** The user's category for a merchant key; null takes it out of every category. */
export type MerchantChoices = Record<string, string | null>

/** What the user made of a read: a category per merchant, the lines left out, and those checked. */
export interface StatementReview {
  choices: MerchantChoices
  /** What a merchant's lines are, where the user or an earlier recording says other than the read. */
  purposes: Record<string, LinePurpose>
  /** [lineId]s of lines that count nowhere, such as a fraudulent charge. */
  ignored: ReadonlySet<string>
  /** [lineId]s of lines the user confirmed in the category, or as the purpose, they have now. */
  confirmed: ReadonlySet<string>
  /** [lineId]s of bank lines that pay a card whose statement is recorded. */
  cardsPaid: ReadonlySet<string>
  /** What each manual figure was, by [manualKey]; one unsaid is kept. */
  manual: Record<string, ManualChoice>
}

/** A category's identity within one month, to say what its manual figure was. */
export const manualKey = (month: string, category: string): string =>
  `${month}${MANUAL_KEY_SEPARATOR}${category}`

const MANUAL_KEY_SEPARATOR = "|"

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
  /** Lines read without an amount: dated in the month, counted in no total. */
  unread: number
}

export interface ReviewLine {
  id: string
  /** Money in, on a bank account; a refund on a card. */
  credit: boolean
  date: string | null
  /** The business's name, else what was printed. */
  name: string
  description: string
  merchantKey: string
  /** Spend: a refund is negative. Null when the reader found no amount. */
  amount: number | null
  lastFour: string | null
  /** Null when it cannot be confirmed: unplaced, ignored, or never recorded for want of a date or amount. */
  confirmed: boolean | null
  /** A card payment, and whether a statement of that card is recorded. Absent for any other line. */
  paysCard?: "RECORDED" | "UNRECORDED"
}

/** The lines in one category, of one purpose other than spend, unplaced, or ignored. */
export interface ReviewGroup {
  key: string
  kind: "category" | "purpose" | "unplaced" | "ignored"
  purpose: LinePurpose
  label: string
  /** Null for every group but a category's. */
  category: string | null
  lines: ReviewLine[]
  /** Net spend of the group's lines, money in negative; only a category's counts in another total. */
  total: number
  /** Lines not yet confirmed. An unplaced line is one until it is placed or ignored. */
  toConfirm: number
  /** [lineId]s of the lines that can be confirmed, done or not; none when unplaced or ignored. */
  confirmable: string[]
}

export interface CategoryComparison {
  category: string
  /** The month's budget for the category; null when there is none. */
  budget: number | null
  /**
   * Spend entered by hand (not on a card), as it stands once the user's choice is
   * applied; null when none was.
   */
  manual: number | null
  /** The manual figure before the user's choice changed it; absent while it stands. */
  manualWas?: number
  /**
   * The card total once the statement is recorded: what other statements brought in,
   * plus this statement's spend as the review places it.
   */
  card: number
  /** [manual] plus [card]: the category's actual. */
  total: number
  /** [budget] less [total]; null when there is no budget. */
  left: number | null
  /** Recording adds card spend to a category with a manual figure: the user says what that figure was. */
  choosable: boolean
  /**
   * Covering part of the manual figure means something: the card spend is less than it.
   * At or above it, covering leaves nothing, as replacing does.
   */
  coverable: boolean
  /** What the manual figure was, in effect: covering it all reads as replacing it. */
  choice: ManualChoice
}

/**
 * The categories a statement is read into: every row of the month's spend form
 * in its order, the labels and then those only the budget holds (a custom
 * category lives on its expense rows, not as a label). A label's description
 * goes with its name, to help the reader place a merchant.
 */
export function statementCategories(
  sheet: SpendSheetResponse,
  labels: CategoryLabel[],
): StatementCategory[] {
  const described = new Map(labels.map((l) => [l.name, l.description]))
  return sheet.rows.map(({ categoryName: name }) => {
    const description = described.get(name)
    return description ? { name, description } : { name }
  })
}

type Line = StatementProposal["cards"][number]["lines"][number]

interface Entry {
  id: string
  line: Line
  lastFour: string | null
}

const cents = (n: number): number => Math.round(roundMoney(n) * 100)

/** A line's spend in cents: a credit takes spend away. Null when no amount was read. */
const spendCents = (line: Line): number | null =>
  line.amount === null ? null : (line.credit ? -1 : 1) * cents(line.amount)

/** The date and spend in cents a line is recorded with; null when it lacks either. */
const datedSpend = (line: Line): { date: string; spend: number } | null => {
  const spend = spendCents(line)
  return line.date === null || spend === null
    ? null
    : { date: line.date, spend }
}

const categoryOf = (line: Line, choices: MerchantChoices): string | null =>
  Object.hasOwn(choices, line.merchantKey)
    ? choices[line.merchantKey]
    : (line.category ?? null)

const purposeOf = (
  line: Line,
  { purposes }: Pick<StatementReview, "purposes">,
): LinePurpose =>
  Object.hasOwn(purposes, line.merchantKey)
    ? purposes[line.merchantKey]
    : (line.purpose ?? "SPEND")

/** Whether a line left as a transfer pays a card, and one with a recorded statement. */
const cardPaymentOf = (
  id: string,
  line: Line,
  purpose: LinePurpose,
  { cardsPaid }: Pick<StatementReview, "cardsPaid">,
): ReviewLine["paysCard"] => {
  if (purpose !== "TRANSFER") return undefined
  if (cardsPaid.has(id)) return "RECORDED"
  return line.paysCard ? "UNRECORDED" : undefined
}

const entries = (proposal: StatementProposal): Entry[] =>
  proposal.cards.flatMap((card, c) =>
    card.lines.map((line, l) => ({
      id: lineId(c, l),
      line,
      lastFour: card.lastFour,
    })),
  )

/** A card that does not come to its printed total: a line was misread, missed or added. */
export type UnbalancedCard = StatementCard & {
  read: number
  total: number
  difference: number
}

/** The cards svc-agent found a difference on; one with no total to check is not among them. */
export const unbalancedCards = (
  proposal: StatementProposal,
): UnbalancedCard[] =>
  proposal.cards.filter((card): card is UnbalancedCard =>
    Boolean(card.difference),
  )

/** The months the statement's dated spend falls in, newest first; ignored lines count nowhere. */
export function statementMonths(
  proposal: StatementProposal,
  review: StatementReview,
): StatementMonth[] {
  const months = new Map<
    string,
    {
      days: string[]
      read: Map<string, number>
      unplaced: number
      unread: number
    }
  >()
  for (const { id, line } of entries(proposal)) {
    if (!line.date || review.ignored.has(id)) continue
    if (purposeOf(line, review) !== "SPEND") continue
    const key = line.date.slice(0, 7)
    const month = months.get(key) ?? {
      days: [] as string[],
      read: new Map(),
      unplaced: 0,
      unread: 0,
    }
    months.set(key, month)
    month.days.push(line.date)
    const spend = spendCents(line)
    const category = categoryOf(line, review.choices)
    if (spend === null) {
      month.unread += 1
    } else if (category === null) {
      month.unplaced += spend
    } else {
      month.read.set(category, (month.read.get(category) ?? 0) + spend)
    }
  }
  return [...months.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, { days, read, unplaced, unread }]) => {
      days.sort()
      return {
        month,
        firstDay: days[0],
        lastDay: days[days.length - 1],
        read: Object.fromEntries(
          [...read.entries()].map(([category, c]) => [category, c / 100]),
        ),
        unplaced: unplaced / 100,
        unread,
      }
    })
}

/** What the user calls each purpose other than spend. */
export const PURPOSE_LABELS: Record<Exclude<LinePurpose, "SPEND">, string> = {
  SALARY: "Salary",
  INCOME: "Other income",
  TRANSFER: "Transfer or card payment",
}

/** What a line can be other than spend: only money in is pay or income. */
export const purposesOf = (
  credit: boolean,
): Array<Exclude<LinePurpose, "SPEND">> =>
  credit ? ["SALARY", "INCOME", "TRANSFER"] : ["TRANSFER"]

const UNPLACED = "unplaced"
const IGNORED = "ignored"
const LABELS: Record<string, string> = {
  [UNPLACED]: "Not placed",
  [IGNORED]: "Ignored",
}

/** Whether a line has a place, so can be confirmed: a category, or a purpose other than spend. */
const isPlaced = (category: string | null, purpose: LinePurpose): boolean =>
  category !== null || purpose !== "SPEND"

/**
 * The lines grouped to be checked: unplaced first, then each category in
 * [order] (the user's), then any other, then lines that are not spend, then the ignored. A group keeps its
 * place whatever moves in or out of it, and its lines are in date order,
 * undated last. Empty groups are left out.
 */
export function statementGroups(
  proposal: StatementProposal,
  review: StatementReview,
  order: string[],
): ReviewGroup[] {
  const groups = new Map<
    string,
    {
      category: string | null
      purpose: LinePurpose
      lines: ReviewLine[]
      cents: number
      toConfirm: number
    }
  >()
  for (const { id, line, lastFour } of entries(proposal)) {
    const ignored = review.ignored.has(id)
    const purpose = ignored ? "SPEND" : purposeOf(line, review)
    const category =
      ignored || purpose !== "SPEND" ? null : categoryOf(line, review.choices)
    // A category's key is prefixed, so no name can take a reserved group's.
    const key = ignored
      ? IGNORED
      : purpose !== "SPEND"
        ? `purpose:${purpose}`
        : category === null
          ? UNPLACED
          : `category:${category}`
    const group = groups.get(key) ?? {
      category,
      purpose,
      lines: [],
      cents: 0,
      toConfirm: 0,
    }
    groups.set(key, group)
    const spend = spendCents(line)
    const open = !ignored && datedSpend(line) !== null
    const confirmed =
      open && isPlaced(category, purpose) ? review.confirmed.has(id) : null
    if (open && !confirmed) group.toConfirm += 1
    group.lines.push({
      id,
      credit: line.credit,
      date: line.date,
      name: line.merchant || line.description,
      description: line.description,
      merchantKey: line.merchantKey,
      amount: spend === null ? null : spend / 100,
      lastFour,
      confirmed,
      paysCard: open ? cardPaymentOf(id, line, purpose, review) : undefined,
    })
    group.cents += spend ?? 0
  }
  const ranks = new Map(order.map((name, i) => [name, i]))
  const rank = (
    key: string,
    { category, purpose }: { category: string | null; purpose: LinePurpose },
  ): number => {
    if (key === UNPLACED) return -1
    if (key === IGNORED) return Number.MAX_SAFE_INTEGER
    if (purpose !== "SPEND") return order.length + 1
    return ranks.get(category ?? "") ?? order.length
  }
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => rank(a, ga) - rank(b, gb) || a.localeCompare(b))
    .map(([key, { category, purpose, lines, cents: total, toConfirm }]) => {
      // Stable: equal dates keep the statement's order.
      const sorted = [...lines].sort(
        (a, b) =>
          Number(a.date === null) - Number(b.date === null) ||
          (a.date ?? "").localeCompare(b.date ?? ""),
      )
      return {
        key,
        kind:
          key === UNPLACED || key === IGNORED
            ? key
            : purpose === "SPEND"
              ? "category"
              : "purpose",
        purpose,
        label:
          purpose === "SPEND"
            ? (category ?? LABELS[key])
            : PURPOSE_LABELS[purpose],
        category,
        lines: sorted,
        total: total / 100,
        toConfirm,
        confirmable: sorted
          .filter((l) => l.confirmed !== null)
          .map((l) => l.id),
      }
    })
}

/** The lines left to confirm across the [groups]: the statement counts once there are none. */
export const linesToConfirm = (groups: ReviewGroup[]): number =>
  groups.reduce((sum, group) => sum + group.toConfirm, 0)

/** The review with the lines [ids] confirmed, or not. */
export function confirmLines(
  review: StatementReview,
  ids: string[],
  confirmed: boolean,
): StatementReview {
  const next = new Set(review.confirmed)
  for (const id of ids) {
    if (confirmed) next.add(id)
    else next.delete(id)
  }
  return { ...review, confirmed: next }
}

/**
 * The review with a merchant's every line moved to [category], or made other than spend by
 * [purpose]. The user chose it, so each is confirmed there; one left unplaced, or ignored, is not.
 */
export function placeMerchant(
  proposal: StatementProposal,
  review: StatementReview,
  merchantKey: string,
  category: string | null,
  purpose: LinePurpose = "SPEND",
): StatementReview {
  const moved = entries(proposal)
    .filter(({ line }) => line.merchantKey === merchantKey)
    .map(({ id }) => id)
  return {
    ...confirmLines(
      review,
      moved.filter((id) => !review.ignored.has(id)),
      isPlaced(category, purpose),
    ),
    choices: { ...review.choices, [merchantKey]: category },
    purposes: { ...review.purposes, [merchantKey]: purpose },
  }
}

/** The review with a line ignored, or restored and to be confirmed. */
export function toggleIgnored(
  review: StatementReview,
  id: string,
): StatementReview {
  const ignored = new Set(review.ignored)
  if (!ignored.delete(id)) ignored.add(id)
  return { ...confirmLines(review, [id], false), ignored }
}

/**
 * Each category read in a month as recording the statement would leave it: the spend entered
 * by hand once the user's [choices] apply, the card total with the statement's spend in it
 * ([counted] is what of it the card total already holds, per category), the actual, and what
 * of the budget is left. A choice applies only where the recording adds card spend, and
 * covers by what it adds, as svc-retire applies it. Matched
 * by name: the reader is given the user's categories by name and answers with one, so a
 * name is all a read can carry. Null when the month's spend is kept in another currency than the
 * statement's [currency]: never compared 1:1.
 */
export function compareMonth(
  read: Record<string, number>,
  sheet: SpendSheetResponse,
  currency: string,
  choices: Record<string, ManualChoice> = {},
  counted: Record<string, number> = {},
): CategoryComparison[] | null {
  if (sheet.currency !== currency) return null
  return Object.keys(read).map((category) => {
    const row = sheet.rows.find((r) => r.categoryName === category)
    const added = cents(read[category]) - cents(counted[category] ?? 0)
    const card = (cents(row?.cardTotal ?? 0) + added) / 100
    const typed = row?.typed ?? null
    const choosable = (typed ?? 0) > 0 && added > 0
    const coverable = choosable && added < cents(typed ?? 0)
    const said = choosable ? (choices[category] ?? "KEEP") : "KEEP"
    const choice = said === "COVER" && !coverable ? "REPLACE" : said
    const manual = choosable
      ? manualAfter(typed ?? 0, added / 100, choice)
      : typed
    const budget = row?.budget ?? null
    const total = (cents(manual ?? 0) + cents(card)) / 100
    return {
      category,
      budget,
      manual,
      ...(typed !== null &&
        cents(manual ?? 0) !== cents(typed) && { manualWas: typed }),
      card,
      total,
      left: budget === null ? null : (cents(budget) - cents(total)) / 100,
      choosable,
      coverable,
      choice,
    }
  })
}

/**
 * A manual figure once the card spend a recording [added] lands on it, as svc-retire
 * applies the [choice]: kept, replaced by the card spend, or covered in part by it.
 */
function manualAfter(
  typed: number,
  added: number,
  choice: ManualChoice,
): number {
  if (choice === "REPLACE") return 0
  if (choice === "COVER") return Math.max(0, cents(typed) - cents(added)) / 100
  return typed
}

/** What the user said each manual figure of [month] was, by category; one unsaid is left out. */
export const manualChoices = (
  { month, read }: StatementMonth,
  manual: StatementReview["manual"],
): Record<string, ManualChoice> =>
  Object.fromEntries(
    Object.keys(read).flatMap((category) => {
      const choice = manual[manualKey(month, category)]
      return choice ? [[category, choice]] : []
    }),
  )

/**
 * A month's totals over the categories read, and apart from them the budget of
 * every category in its [sheet], read or not.
 */
export function comparisonTotal(
  comparisons: CategoryComparison[],
  sheet: SpendSheetResponse,
): {
  budget: number
  manual: number
  card: number
  total: number
  left: number
  monthBudget: number
} {
  const sum = <T>(items: T[], pick: (item: T) => number): number =>
    items.reduce((total, item) => total + cents(pick(item)), 0) / 100
  const budget = sum(comparisons, (c) => c.budget ?? 0)
  const total = sum(comparisons, (c) => c.total)
  return {
    budget,
    manual: sum(comparisons, (c) => c.manual ?? 0),
    card: sum(comparisons, (c) => c.card),
    total,
    left: (cents(budget) - cents(total)) / 100,
    monthBudget: sum(sheet.rows, (row) => row.budget ?? 0),
  }
}

/**
 * Per month (`YYYY-MM`) and category, the spend of a statement's lines that svc-retire
 * already counts in its card totals, as it says in how they were recorded ([records], one per
 * recordable line in order).
 */
export function countedCard(
  proposal: StatementProposal,
  records: StatementLineRecord[],
): Record<string, Record<string, number>> {
  const counted: Record<string, Record<string, number>> = {}
  const kept = recordable(proposal).flatMap((entry, i) => {
    const record = records[i]
    return record?.counted && record.categoryName
      ? [{ ...entry, category: record.categoryName }]
      : []
  })
  for (const { date, spend, category } of kept) {
    const month = (counted[date.slice(0, 7)] ??= {})
    month[category] = (cents(month[category] ?? 0) + spend) / 100
  }
  return counted
}

/**
 * An unbilled read whose file does not say its currency, or the card of every line. Its statement
 * knows a line by its card, so without one the same spend would count twice.
 */
export const lacksCard = (proposal: StatementProposal): boolean =>
  Boolean(proposal.unbilled) &&
  (!proposal.currency || proposal.cards.some((card) => !card.lastFour))

/** [proposal] with what its file does not say, as the user gave it. */
export const withCard = (
  proposal: StatementProposal,
  { lastFour, currency }: { lastFour: string; currency: string },
): StatementProposal => ({
  ...proposal,
  currency: proposal.currency || currency,
  cards: proposal.cards.map((card) => ({
    ...card,
    lastFour: card.lastFour || lastFour,
  })),
})

/**
 * An unbilled read without the lines a recorded statement already has, as its [records] say (one per
 * recordable line in order), and the records of the lines left.
 */
export function withoutBilled(
  proposal: StatementProposal,
  records: StatementLineRecord[],
): { proposal: StatementProposal; records: StatementLineRecord[] } {
  const billed = new Set(
    recordable(proposal)
      .filter((_, i) => records[i]?.billed)
      .map(({ id }) => id),
  )
  if (billed.size === 0) return { proposal, records }
  return {
    proposal: {
      ...proposal,
      cards: proposal.cards.map((card, c) => ({
        ...card,
        lines: card.lines.filter((_, l) => !billed.has(lineId(c, l))),
      })),
    },
    records: records.filter((r) => !r.billed),
  }
}

/** The read's lines that can be recorded (dated, with an amount), each with its spend in cents. */
const recordable = (
  proposal: StatementProposal,
): Array<Entry & { date: string; spend: number }> =>
  entries(proposal).flatMap((entry) => {
    const dated = datedSpend(entry.line)
    return dated ? [{ ...entry, ...dated }] : []
  })

/** A line of the statement that moved the account, as the user reviewed it. */
export interface MovedLine {
  id: string
  /** `YYYY-MM-DD` */
  date: string
  /** Never negative: [credit] says which way. */
  amount: number
  credit: boolean
  description: string
  purpose: LinePurpose
}

/** The lines that moved a bank account: dated, with an amount, and not ignored. */
export const movedLines = (
  proposal: StatementProposal,
  review: StatementReview,
): MovedLine[] =>
  recordable(proposal)
    .filter(({ id, spend }) => spend !== 0 && !review.ignored.has(id))
    .map(({ id, line, date, spend }) => ({
      id,
      date,
      amount: Math.abs(spend) / 100,
      credit: line.credit,
      description: line.description,
      purpose: purposeOf(line, review),
    }))

/**
 * A read's review started from how its lines were recorded before ([records], one per
 * recordable line in order): each recorded merchant in the category or purpose it was recorded with,
 * the lines recorded as ignored, and those confirmed in the category the review puts them in.
 * Recording again then changes only what the user changes. What each manual figure was
 * starts unsaid: svc-retire applied it once, as the card spend it covered came in. A
 * category no longer among the user's [categories] leaves its lines unplaced, to be placed
 * again. A new bank line that pays a card whose statement is recorded starts as a transfer, and
 * any other new line as what the user chose for one like it before, if anything. A new line is still
 * to confirm, but for a card payment: that is a fact, unless the read or an earlier choice has it as spend.
 */
export function recordedReview(
  proposal: StatementProposal,
  records: StatementLineRecord[],
  categories: string[],
): StatementReview {
  const choices: MerchantChoices = {}
  const purposes: Record<string, LinePurpose> = {}
  const ignored = new Set<string>()
  const lines = recordable(proposal)
  // Remembered choices first: how a merchant's other lines were recorded, or a card payment, wins.
  // A review holds one purpose per merchant, so one whose lines differ, paid and paying, takes none.
  const wanted = new Map<string, Set<LinePurpose>>()
  lines.forEach(({ line }, i) => {
    const purpose = records[i]?.remembered?.purpose ?? line.purpose ?? "SPEND"
    wanted.set(
      line.merchantKey,
      (wanted.get(line.merchantKey) ?? new Set()).add(purpose),
    )
  })
  lines.forEach(({ line: { merchantKey } }, i) => {
    const remembered = records[i]?.remembered
    if (!remembered || wanted.get(merchantKey)?.size !== 1) return
    const { categoryName, purpose } = remembered
    if (purpose !== "SPEND") {
      purposes[merchantKey] = purpose
    } else if (categoryName !== null && categories.includes(categoryName)) {
      purposes[merchantKey] = purpose
      choices[merchantKey] = categoryName
    }
  })
  lines.forEach((entry, i) => {
    const record = records[i]
    if (!record?.recorded) {
      if (record?.paysCard) purposes[entry.line.merchantKey] = "TRANSFER"
      return
    }
    purposes[entry.line.merchantKey] = record.purpose ?? "SPEND"
    choices[entry.line.merchantKey] =
      categories.find((name) => name === record.categoryName) ?? null
    if (record.ignored) ignored.add(entry.id)
  })
  const cardsPaid = new Set(
    lines.filter((_, i) => records[i]?.paysCard).map(({ id }) => id),
  )
  const confirmed = new Set(
    lines
      .filter(({ line, id }, i) => {
        const record = records[i]
        if (record?.recorded)
          return (
            record.confirmed &&
            !ignored.has(id) &&
            record.categoryName === choices[line.merchantKey]
          )
        const purpose = purposeOf(line, { purposes })
        return (
          cardPaymentOf(id, line, purpose, { cardsPaid }) !== undefined &&
          !line.category &&
          record?.remembered?.purpose !== "SPEND"
        )
      })
      .map(({ id }) => id),
  )
  return { choices, purposes, ignored, confirmed, cardsPaid, manual: {} }
}

/**
 * The read as the user reviewed it, to be recorded: every line with a date and
 * an amount, its spend signed, the id of its category on the month's form
 * [rows] (unplaced when the category is not there), ignored lines marked so
 * they are skipped next time. A line without a date or an amount cannot be
 * placed in a month: it is counted in [unrecordable]. Only a read whose
 * currency is known can be recorded. The cash account has an entry of its own for the lines in [ownEntries].
 */
export function statementRecord(
  proposal: StatementProposal & { currency: string },
  review: StatementReview,
  rows: SpendSheetRow[],
  kind: StatementKind = "CARD",
  ownEntries: ReadonlySet<string> = new Set(),
): { request: StatementRecordRequest; unrecordable: number } {
  const ids = new Map(rows.map((r) => [r.categoryName, r.categoryLabelId]))
  const lines = recordable(proposal).map(
    ({ id, line, lastFour, date, spend }) => {
      const purpose = purposeOf(line, review)
      const name = purpose === "SPEND" ? categoryOf(line, review.choices) : null
      const categoryLabelId = (name !== null && ids.get(name)) || null
      return {
        lastFour,
        date,
        description: line.description,
        amount: spend / 100,
        merchantKey: line.merchantKey,
        categoryLabelId,
        categoryName: categoryLabelId === null ? null : name,
        ignored: review.ignored.has(id),
        confirmed:
          isPlaced(categoryLabelId, purpose) && review.confirmed.has(id),
        purpose,
        ...(ownEntries.has(id) && { ownEntry: true }),
      }
    },
  )
  return {
    request: {
      kind,
      issuer: proposal.issuer,
      statementDate: proposal.statementDate,
      currency: proposal.currency,
      unbilled: proposal.unbilled,
      lines,
      manual: Object.entries(review.manual).flatMap(([key, choice]) => {
        const [month, category] = key.split(MANUAL_KEY_SEPARATOR)
        const categoryLabelId = ids.get(category)
        return choice !== "KEEP" && categoryLabelId
          ? [{ month, categoryLabelId, choice }]
          : []
      }),
    },
    unrecordable: entries(proposal).length - lines.length,
  }
}

/**
 * A recorded statement as a read, to continue its review: its lines grouped by card in
 * the order the cards first appear, each with its spend as an amount and a refund marked
 * a credit. Its categories come from how the lines were recorded, not from the read.
 */
export function proposalOf(
  recorded: RecordedStatementLines,
): StatementProposal {
  const cards = new Map<string | null, StatementProposal["cards"][number]>()
  for (const {
    lastFour,
    date,
    description,
    amount,
    merchantKey,
  } of recorded.lines) {
    const card = cards.get(lastFour) ?? { lastFour, subTotal: null, lines: [] }
    cards.set(lastFour, card)
    card.lines.push({
      date,
      description,
      amount: Math.abs(amount),
      credit: amount < 0,
      merchantKey,
      merchant: null,
      category: null,
    })
  }
  return {
    issuer: recorded.issuer,
    statementDate: recorded.statementDate,
    paymentDueDate: null,
    currency: recorded.currency,
    cards: [...cards.values()],
    unbilled: recorded.unbilled,
  }
}
