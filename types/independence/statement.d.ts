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
