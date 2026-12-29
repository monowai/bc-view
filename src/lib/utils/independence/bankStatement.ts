import type {
  AccountStatementCommitRequest,
  AccountStatementPreview,
  AccountStatementPreviewRequest,
  ConfirmedStatementLine,
  LineCandidate,
  LinePreview,
} from "types/beancounter"
import type {
  BankLineKind,
  BankStatementProposal,
  LinePurpose,
  RecordedStatement,
  SpendSheetResponse,
  StatementAccount,
  StatementProposal,
} from "types/independence"
import { roundMoney } from "@utils/money"
import {
  compareMonth,
  manualChoices,
  type MovedLine,
  type StatementMonth,
  type StatementReview,
} from "@lib/independence/statementSpend"

const PURPOSES: Record<BankLineKind, LinePurpose> = {
  EXPENSE: "SPEND",
  REFUND: "SPEND",
  TRANSFER: "TRANSFER",
  SALARY: "SALARY",
  INCOME: "INCOME",
  // Placed by the user: in a category, or as another purpose.
  UNCLASSIFIED: "SPEND",
}

/** One account of a bank statement, reviewed as a card statement is, and the balance it closes at. */
export interface BankRead {
  proposal: StatementProposal
  closingBalance: number | null
}

/** Each account of the statement that has lines, in its order: a statement can cover several. */
export const bankReadsOf = (bank: BankStatementProposal): BankRead[] =>
  bank.accounts
    .filter((account) => account.lines.length > 0)
    .map((account) => ({
      closingBalance: account.closingBalance,
      proposal: {
        issuer: bank.issuer,
        statementDate: bank.statementDate,
        paymentDueDate: null,
        currency: account.currency,
        cards: [
          {
            lastFour: account.lastFour,
            accountNumber: account.accountNumber,
            subTotal: null,
            total: account.closingBalance,
            read: account.read,
            difference: account.difference,
            lines: account.lines.map(({ kind, ...line }) => ({
              ...line,
              purpose: PURPOSES[kind],
            })),
          },
        ],
      },
    }))

/** svc-data records one read of a statement once per account: [statement] is its file's hash, or its date. */
export const uploadIdOf = (
  statement: string | null,
  { cashAssetId }: Pick<StatementAccount, "cashAssetId">,
): string => `${statement}-${cashAssetId}`

/** The statement's lines to be matched against its cash account. */
export const previewRequest = (
  lines: MovedLine[],
  account: StatementAccount,
  currency: string,
  statementDate: string | null,
): AccountStatementPreviewRequest => ({
  portfolioId: account.portfolioId,
  cashAssetId: account.cashAssetId,
  currency,
  lines: lines.map(({ id, date, amount, credit, purpose }) => ({
    id,
    date,
    amount,
    credit,
    salary: purpose === "SALARY",
  })),
  ...(account.closingBalance !== null && {
    closingBalance: account.closingBalance,
  }),
  ...(statementDate && { closingDate: statementDate }),
})

/**
 * What the account gets back when the statement is recorded: spend entered by hand and withdrawn
 * from it, which the user says is this statement's own. svc-retire then withdraws that much less.
 * Null when the balance on the closing date may or may not hold that withdrawal: one with no date of its
 * own is somewhere in a month the statement ends within.
 */
export function replacedCash(
  months: StatementMonth[],
  sheets: SpendSheetResponse[],
  { manual }: StatementReview,
  counted: Record<string, Record<string, number>>,
  {
    portfolioId,
    cashAssetId,
    currency,
    closingDate,
    lines,
  }: AccountStatementPreviewRequest,
): number | null {
  // As svc-data takes it: the last line's date when the statement prints none.
  const closing =
    closingDate ??
    lines.reduce((last, l) => (l.date > last ? l.date : last), "")
  let total = 0
  for (const month of months) {
    const sheet = sheets.find((s) => s.month === month.month)
    if (!sheet) return null
    const { debit } = sheet
    if (debit?.portfolioId !== portfolioId || debit.cashAssetId !== cashAssetId)
      continue
    const compared = compareMonth(
      month.read,
      sheet,
      currency,
      manualChoices(month, manual),
      counted[month.month],
    )
    for (const c of compared ?? []) {
      if (c.manualWas === undefined) continue
      const paidOn = sheet.rows.find(
        (r) => r.categoryName === c.category,
      )?.paidOn
      if (paidOn && paidOn > closing) continue
      if (!paidOn && lastDayOf(month.month) > closing) return null
      total = roundMoney(total + c.manualWas - (c.manual ?? 0))
    }
  }
  return total
}

const lastDayOf = (month: string): string => {
  const [year, number] = month.split("-").map(Number)
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
}

/** The account once the statement is recorded, [replaced] being back in it, and what it is then short of the statement. */
export const balanceAfter = (
  { balance }: AccountStatementPreview,
  replaced: number,
): { after: number; gap: number | null } => ({
  after: roundMoney(balance.after + replaced),
  gap: balance.gap === null ? null : roundMoney(balance.gap - replaced),
})

/** The user's answer for a line that could be several entries: one of them, or none, so it is posted. */
export const POST_AS_NEW = "new"

/** Per line id, the [candidateKey] picked, or [POST_AS_NEW]. */
export type LinePicks = Record<string, string>

export const candidateKey = ({ payslip, trnId }: LineCandidate): string =>
  payslip ? `${payslip.batch}/${payslip.payDate}` : (trnId ?? "")

/** Whether the user has still to say what the line is. */
export const undecided = (
  { id, match, candidates }: LinePreview,
  picks: LinePicks,
): boolean => {
  if (match !== "CHOOSE" && match !== "CHECK") return false
  const pick = picks[id]
  if (pick === POST_AS_NEW) return false
  return match === "CHECK" || !candidates.some((c) => candidateKey(c) === pick)
}

/**
 * The lines to record in the account: each settles the entry it is, or is posted. One the
 * account already holds is left out, so recording again posts nothing twice. Null while the
 * user has a line to decide on.
 */
export function confirmedLines(
  lines: MovedLine[],
  preview: AccountStatementPreview,
  picks: LinePicks,
): ConfirmedStatementLine[] | null {
  const matches = new Map(preview.lines.map((l) => [l.id, l]))
  const confirmed: ConfirmedStatementLine[] = []
  for (const { id, date, amount, credit, description } of lines) {
    const matched = matches.get(id)
    if (!matched || undecided(matched, picks)) return null
    const entry =
      matched.match === "CHOOSE"
        ? matched.candidates.find((c) => candidateKey(c) === picks[id])
        : matched.match === "SETTLES"
          ? matched.candidates[0]
          : undefined
    if (matched.match === "RECORDED" || entry?.settled) continue
    confirmed.push({
      id,
      date,
      amount,
      credit,
      description,
      ...(entry?.payslip && { payslip: entry.payslip }),
      ...(!entry?.payslip && entry?.trnId && { trnId: entry.trnId }),
    })
  }
  return confirmed
}

/** Whether a confirmed line settles an entry waiting in the account; else it would be posted. */
const settlesEntry = (line: ConfirmedStatementLine): boolean =>
  Boolean(line.payslip ?? line.trnId)

/** The lines the account has, or will have, an entry of their own for: all but those that would be posted. */
export const ownEntries = (
  moved: MovedLine[],
  confirmed: ConfirmedStatementLine[],
): Set<string> => {
  const posted = new Set(
    confirmed.filter((l) => !settlesEntry(l)).map((l) => l.id),
  )
  return new Set(moved.map((l) => l.id).filter((id) => !posted.has(id)))
}

/**
 * What of the confirmed lines goes to the account: all of them when it has [everyLine] posted, else only what
 * settles an entry waiting there. Null when that is nothing.
 */
export function entriesToPost(
  request: AccountStatementCommitRequest,
  everyLine: boolean,
): AccountStatementCommitRequest | null {
  const posted = everyLine
    ? request
    : {
        ...request,
        lines: request.lines.filter(settlesEntry),
        adjustment: undefined,
      }
  return posted.lines.length > 0 || posted.adjustment ? posted : null
}

/**
 * What the lines are matched against. The balance of an account that has not [everyLine] posted replaces any
 * lines [recorded], the statement being continued, posted before, so they are matched as if gone, and
 * none are to come to the closing balance.
 */
export function matchedAgainst(
  request: AccountStatementPreviewRequest,
  everyLine: boolean,
  recorded: RecordedStatement | undefined,
): AccountStatementPreviewRequest {
  if (everyLine) return request
  const uploads = [recorded?.fileHash, recorded?.statementDate].filter(
    (id) => id != null,
  )
  return {
    ...request,
    closingBalance: undefined,
    replacedUploadIds: uploads.map((id) => uploadIdOf(id, request)),
  }
}

/** The balance the account is set to: as the user [typed] it, else as printed, else as [calculated]. */
export function closingOf(
  account: StatementAccount,
  typed: string | null,
  calculated: number | null,
): number | null {
  if (typed === null) return account.closingBalance ?? calculated
  const amount = typed.trim() === "" ? NaN : Number(typed)
  return Number.isFinite(amount) ? amount : null
}

/**
 * What to record in the account, from its state just now ([fresh]). An adjustment is posted only
 * as the user agreed to it: none when the account already comes to the statement. Null while the
 * user has a line to decide on, or the gap is no longer the one agreed.
 */
export function commitRequest(
  {
    portfolioId,
    cashAssetId,
    currency,
    closingDate,
  }: AccountStatementPreviewRequest,
  uploadId: string,
  moved: MovedLine[],
  fresh: AccountStatementPreview,
  agreed: {
    picks: LinePicks
    adjustment: number | null
    /** [replacedCash]; when that cannot be told, no adjustment is posted. */
    replaced: number | null
  },
): AccountStatementCommitRequest | null {
  const lines = confirmedLines(moved, fresh, agreed.picks)
  const gap =
    agreed.replaced === null
      ? 0
      : (balanceAfter(fresh, agreed.replaced).gap ?? 0)
  const adjustment = agreed.adjustment === null || gap === 0 ? 0 : gap
  if (!lines || (adjustment !== 0 && adjustment !== agreed.adjustment))
    return null
  return {
    portfolioId,
    cashAssetId,
    currency,
    uploadId,
    lines,
    ...(adjustment !== 0 && { adjustment }),
    closingDate,
  }
}

/**
 * What a statement comes to when its closing balance was not read: its opening balance with its lines,
 * else svc-data's balance of the account with them ([match]). That one can be relied on only when an
 * earlier statement of the account, of those in [recorded], gave a closing balance. Null when neither says.
 */
export function calculatedClosing(
  proposal: StatementProposal | null,
  cashAssetId: string,
  match: AccountStatementPreview | undefined,
  recorded: RecordedStatement[],
): number | null {
  if (!proposal) return null
  const read = proposal.cards[0]?.read ?? null
  if (read !== null) return read
  const date = proposal.statementDate
  const follows = recorded.some(
    ({ account, statementDate }) =>
      account?.cashAssetId === cashAssetId &&
      account.closingBalance !== null &&
      date !== null &&
      statementDate !== null &&
      statementDate < date,
  )
  return follows && match ? match.balance.after : null
}
