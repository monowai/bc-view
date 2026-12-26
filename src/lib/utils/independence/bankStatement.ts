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
  StatementAccount,
  StatementProposal,
} from "types/independence"
import type { MovedLine } from "@lib/independence/statementSpend"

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
  { cashAssetId }: StatementAccount,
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
        : matched.match === "NEW" || matched.match === "CHECK"
          ? undefined
          : matched.candidates[0]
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
  agreed: { picks: LinePicks; adjustment: number | null },
): AccountStatementCommitRequest | null {
  const lines = confirmedLines(moved, fresh, agreed.picks)
  const gap = fresh.balance.gap ?? 0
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
