// ============ Card statement read (svc-agent POST /agent/statement) ============

/** One transaction on a card, as svc-agent read it. Nothing is recorded. */
export interface StatementLine {
  /** `YYYY-MM-DD`; null when the printed date could not be placed. */
  date: string | null
  printedDate?: string | null
  description: string
  /** In the statement's currency, never negative: [credit] says which way. */
  amount: number | null
  /** A refund or reversal: it takes spend away. */
  credit: boolean
  foreignCurrency?: string | null
  foreignAmount?: number | null
  /** The description without references or country: the same merchant, the same key. */
  merchantKey: string
  /** The business's name as the model knows it; null when it does not. */
  merchant?: string | null
  /** One of the categories sent with the read; null when unplaced. */
  category?: string | null
}

export interface StatementCard {
  lastFour: string | null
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
  /** The user checked the line; svc-retire refuses it for an unplaced one. */
  confirmed: boolean
}

/** What a statement is of: a card's charges, or a bank account's movements. */
export type StatementKind = "CARD" | "BANK"

export interface StatementRecordRequest {
  /** svc-retire takes CARD when not sent; the reader reads card statements only. */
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
 * The statement's spend counts once none is [unconfirmed].
 */
export interface StatementRecordResponse {
  recorded: number
  updated: number
  skipped: number
  months: string[]
  /** The statement's lines still to confirm. */
  unconfirmed: number
}

/** How a statement line was recorded before; not [recorded] when it is new. */
export interface StatementLineRecord {
  recorded: boolean
  categoryLabelId: string | null
  categoryName: string | null
  ignored: boolean
  confirmed: boolean
}

/** One record per line asked about, and the recorded statement the one asked about already is. */
export interface StatementLineRecords {
  data: StatementLineRecord[]
  statementId?: string | null
}

/**
 * A statement the user recorded: the lines it printed, the total of those counted,
 * and the months they fall in. It is [counted] once no line is [unconfirmed].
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
}

/** A recorded statement's lines, to continue its review (svc-retire GET /spend/statements/{id}). */
export interface RecordedStatementLines {
  issuer: string | null
  statementDate: string | null
  currency: string
  lines: Array<CardSpendLine & { merchantKey: string }>
}

/** A statement line as printed. */
export interface CardSpendLine {
  lastFour: string | null
  /** `YYYY-MM-DD` */
  date: string
  description: string
  /** Spend: a refund is negative. */
  amount: number
}

/** A month's counted card lines in one category, oldest first (svc-retire GET /spend/statements/lines). */
export interface CardSpendLines {
  /** The category's card total for the month. */
  total: number
  data: CardSpendLine[]
}

/** What deleting a statement took out of the totals: lines no other statement holds. */
export interface StatementDeleteResponse {
  lines: number
  months: string[]
}
