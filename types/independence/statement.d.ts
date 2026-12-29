// ============ Card statement read (svc-agent POST /agent/statement) ============

/** One transaction on a card, as svc-agent read it. Nothing is recorded. */
export interface StatementLine {
  /** `YYYY-MM-DD`; null when the printed date could not be placed. */
  date: string | null
  printedDate?: string | null
  description: string
  /** In the statement's currency, never negative: [credit] says which way. */
  amount: number | null
  /** Money in: a refund or reversal, which takes spend away, or a bank account's pay or income. */
  credit: boolean
  foreignCurrency?: string | null
  foreignAmount?: number | null
  /** The description without references or country: the same merchant, the same key. */
  merchantKey: string
  /** The business's name as the model knows it; null when it does not. */
  merchant?: string | null
  /** One of the categories sent with the read; null when unplaced. */
  category?: string | null
  /** What a bank account's line is for, as suggested; a card's lines are all spend. */
  purpose?: LinePurpose
  /** The bank's own words name it as a credit card payment. */
  paysCard?: boolean
}

/** What a statement line is. Only SPEND takes a category; the others are a bank account's, and count in no budget. */
export type LinePurpose = "SPEND" | "TRANSFER" | "SALARY" | "INCOME"

/** What svc-agent takes a bank line's money to be for; UNCLASSIFIED when nothing printed says. */
export type BankLineKind =
  "EXPENSE" | "REFUND" | "TRANSFER" | "SALARY" | "INCOME" | "UNCLASSIFIED"

export type BankStatementLine = Omit<StatementLine, "purpose"> & {
  kind: BankLineKind
}

export interface BankStatementAccount {
  lastFour: string | null
  /** The whole number, when the statement prints it. */
  accountNumber?: string | null
  currency: string | null
  /** The printed closing balance; negative when overdrawn. */
  closingBalance: number | null
  /** The closing balance the lines come to; null when no opening balance is printed. */
  read: number | null
  /** [read] less [closingBalance]: 0 when they agree, null when either is missing. */
  difference: number | null
  lines: BankStatementLine[]
}

/** A bank account statement's read (svc-agent POST /agent/reads/bank-statement). */
export interface BankStatementProposal {
  issuer: string | null
  statementDate: string | null
  accounts: BankStatementAccount[]
}

export interface StatementCard {
  lastFour: string | null
  /** A bank account's whole number, when its statement prints it. */
  accountNumber?: string | null
  /** The card's printed total of new transactions; null when not printed. */
  subTotal: number | null
  /** The card's printed closing balance; absent for a recorded statement continued. */
  total?: number | null
  /** The closing balance the card comes to as read; null when it prints no previous balance. */
  read?: number | null
  /** [read] less [total]: 0 when they agree, null when not printed to check. */
  difference?: number | null
  lines: StatementLine[]
}

export interface StatementProposal {
  issuer: string | null
  /** `YYYY-MM-DD` */
  statementDate: string | null
  paymentDueDate: string | null
  /** ISO 4217 of the amounts charged. */
  currency: string | null
  cards: StatementCard[]
  /** A card's transactions so far, before its statement is made: [statementDate] is the day they run to. */
  unbilled?: boolean
}

/** A category sent with the read, for the model to place lines in. */
export interface StatementCategory {
  name: string
  description?: string
}

// ============ Card statement record (svc-retire POST /spend/statements) ============

/** One reviewed line: spend in the statement's currency, a refund negative. */
export interface StatementRecordLine {
  lastFour: string | null
  /** `YYYY-MM-DD` */
  date: string
  description: string
  amount: number
  /** The read's merchant key, kept so a recorded statement can be continued. */
  merchantKey: string
  /** Both null when the line is unplaced. */
  categoryLabelId: string | null
  categoryName: string | null
  /** Counts nowhere, such as a charge the user did not make. */
  ignored: boolean
  /** The user checked the line; svc-retire refuses it for unplaced spend. */
  confirmed: boolean
  purpose: LinePurpose
  /** The cash account has an entry of its own for the line: the statement's expenses entry leaves it out. */
  ownEntry?: boolean
}

/** How one account's statements are recorded in it (svc-retire GET /spend/statements/accounts). */
export interface StatementAccountSetting {
  cashAssetId: string
  /** Each line is posted; else a statement's closing balance and one expenses entry. */
  everyLine: boolean
  /** Its recorded statements, and those of them with no closing balance. */
  statements: number
  withoutBalance: number
}

/** What a change of that did: closing balances put in place of entries removed, and statements left alone. */
export interface StatementAccountChanged {
  statements: number
  removed: number
  withoutBalance: number
}

/** The cash account a bank statement is of, and the balance it closes at: as printed, or as the user gave it. */
export interface StatementAccount {
  portfolioId: string
  cashAssetId: string
  closingBalance: number | null
}

/** What a statement is of: a card's charges, or a bank account's movements. */
export type StatementKind = "CARD" | "BANK"

export interface StatementRecordRequest {
  kind: StatementKind
  issuer: string | null
  statementDate: string | null
  currency: string
  lines: StatementRecordLine[]
  /** The recorded statement this review continues; without it svc-retire refuses one already recorded. */
  statementId?: string
  /** The SHA-256 of the file read: svc-retire refuses a file recorded before. */
  fileHash?: string
  /** What each manual figure was, where the statement adds card spend to its category; unsaid is kept. */
  manual?: ManualSpendChoice[]
  /** The account a bank statement is of; svc-retire refuses one on a card's. */
  account?: StatementAccount
  /** A card's transactions so far: its statement takes their place once recorded. */
  unbilled?: boolean
}

/**
 * What a manual figure was, now card spend comes in for its category. KEEP: spend off the
 * card. REPLACE: the card spend itself, so it goes. COVER: in part the card spend, so the
 * card spend added comes out of it, never below nothing.
 */
export type ManualChoice = "KEEP" | "REPLACE" | "COVER"

export interface ManualSpendChoice {
  month: string
  categoryLabelId: string
  choice: ManualChoice
}

/**
 * Lines recorded, lines skipped as recorded before, and the months whose card spend changed.
 * [counted] says whether the spend placed counts now.
 */
export interface StatementRecordResponse {
  recorded: number
  updated: number
  skipped: number
  months: string[]
  /** The statement's lines still to confirm. */
  unconfirmed: number
  counted: boolean
}

/** How a statement line was recorded before; not [recorded] when it is new. */
export interface StatementLineRecord {
  recorded: boolean
  categoryLabelId: string | null
  categoryName: string | null
  ignored: boolean
  confirmed: boolean
  /** A bank line that pays a card whose statement is recorded: counting it too would double the spend. */
  paysCard?: boolean
  purpose?: LinePurpose
  /** What the user confirmed a line like this new one to be, on a statement recorded before. */
  remembered?: { categoryName: string | null; purpose: LinePurpose } | null
  /** Its spend is in a month's card total now. */
  counted: boolean
  /** An unbilled line that a recorded statement already has: recording leaves it out. */
  billed?: boolean
}

/** One record per line asked about, and the recorded statement the one asked about already is. */
export interface StatementLineRecords {
  data: StatementLineRecord[]
  statementId?: string | null
  /** The recorded bank lines, counted as spend, that pay the card statement asked about. */
  paidBy?: CardSpendLine[]
}

/**
 * A statement the user recorded: the lines it printed, the total of those counted,
 * and the months they fall in. It is [counted] once no line is [unconfirmed], or while [unbilled].
 */
export interface RecordedStatement {
  id: string
  kind: StatementKind
  issuer: string | null
  statementDate: string | null
  currency: string
  createdAt: string
  lines: number
  total: number
  months: string[]
  /** The SHA-256 of the file it was read from; none for a statement recorded before hashes were kept. */
  fileHash?: string | null
  /** Its lines still to confirm. */
  unconfirmed: number
  counted: boolean
  /** Manual spend its recording took off, by the user's choice: what deleting it can give back. */
  manualTaken: number
  /** The last digits of a bank statement's account, or an unbilled card's, when printed. */
  lastFour?: string | null
  /** A card's transactions before its statement: those placed in a category count already. */
  unbilled?: boolean
  /** The account a bank statement is of. */
  account?: StatementAccount | null
}

/** A recorded statement's lines, to continue its review (svc-retire GET /spend/statements/{id}). */
export interface RecordedStatementLines {
  issuer: string | null
  statementDate: string | null
  currency: string
  lines: Array<CardSpendLine & { merchantKey: string }>
  account?: StatementAccount | null
  unbilled?: boolean
}

/** A statement line as printed. */
export interface CardSpendLine {
  lastFour: string | null
  /** `YYYY-MM-DD` */
  date: string
  description: string
  /** Spend: a refund is negative. */
  amount: number
  /** Its statement's; null once that is deleted and its spend kept, absent before svc-retire sends it. */
  kind?: StatementKind | null
  issuer?: string | null
}

/** The lines on one card or bank account, oldest first. */
export interface CardSpendAccount {
  kind: StatementKind | null
  issuer: string | null
  lastFour: string | null
  total: number
  data: CardSpendLine[]
}

/** A month's counted statement lines in one category, oldest first (svc-retire GET /spend/statements/lines). */
export interface CardSpendLines {
  /** The category's card total for the month. */
  total: number
  data: CardSpendLine[]
  /** The same lines by account, the most spent first; absent before svc-retire sends it. */
  accounts?: CardSpendAccount[]
}

/** What deleting a statement took out of the totals: lines no other statement holds. */
export interface StatementDeleteResponse {
  lines: number
  months: string[]
}
