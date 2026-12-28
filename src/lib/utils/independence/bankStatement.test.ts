import type { AccountStatementPreview, LinePreview } from "types/beancounter"
import type {
  BankLineKind,
  BankStatementLine,
  BankStatementProposal,
  StatementLineRecord,
  StatementProposal,
} from "types/independence"
import {
  bankReadsOf,
  commitRequest,
  confirmedLines,
  POST_AS_NEW,
  replacedCash,
  uploadIdOf,
} from "./bankStatement"
import {
  confirmLines,
  manualKey,
  linesToConfirm,
  type MovedLine,
  movedLines,
  placeMerchant,
  recordedReview,
  statementGroups,
  statementMonths,
  statementRecord,
  type StatementReview,
  toggleIgnored,
} from "./statementSpend"
import { makeSpendSheet, makeSpendSheetRow } from "@test-fixtures/independence"

const NEW: StatementReview = {
  choices: {},
  purposes: {},
  ignored: new Set(),
  confirmed: new Set(),
  cardsPaid: new Set(),
  manual: {},
}
const rows = [
  makeSpendSheetRow({ categoryLabelId: "food", categoryName: "Food" }),
  makeSpendSheetRow({ categoryLabelId: "rent", categoryName: "Rent" }),
]

const line = (
  merchantKey: string,
  amount: number,
  kind: BankLineKind,
  category: string | null = null,
): BankStatementLine => ({
  date: "2026-11-04",
  description: merchantKey,
  merchantKey,
  amount,
  credit: kind === "SALARY",
  kind,
  category,
})

const bank: BankStatementProposal = {
  issuer: "Example Bank",
  statementDate: "2026-11-30",
  accounts: [
    {
      lastFour: "0001",
      currency: "SGD",
      closingBalance: 1500,
      read: 1500,
      difference: 0,
      lines: [
        line("GROCER", 40, "EXPENSE", "Food"),
        line("PAY", 900, "SALARY"),
        line("CARDS PAYMENT", 120, "TRANSFER"),
        line("FAST", 300, "UNCLASSIFIED"),
      ],
    },
  ],
}

const [read] = bankReadsOf(bank)
if (!read.proposal.currency) throw new Error("the statement should be read")
const proposal = { ...read.proposal, currency: read.proposal.currency }

describe("a bank statement's review", () => {
  it("counts only its spend, and asks for a transfer to be placed", () => {
    const groups = statementGroups(proposal, NEW, ["Food", "Rent"])

    expect(groups.map((g) => [g.label, g.total])).toEqual([
      ["Not placed", 300],
      ["Food", 40],
      ["Salary", -900],
      ["Transfer or card payment", 120],
    ])
    expect(linesToConfirm(groups)).toBe(4)
    expect(groups[0].confirmable).toEqual([])
    expect(statementMonths(proposal, NEW)).toMatchObject([
      { read: { Food: 40 }, unplaced: 300 },
    ])
  })

  it("records a placed transfer as spend, and pay with its purpose and no category", () => {
    const placed = placeMerchant(proposal, NEW, "FAST", "Rent")
    const review = confirmLines(placed, ["0:0", "0:1", "0:2", "0:3"], true)

    const { request } = statementRecord(proposal, review, rows, "BANK")

    expect(request.kind).toBe("BANK")
    expect(
      request.lines.map((l) => [
        l.purpose,
        l.categoryName,
        l.amount,
        l.confirmed,
      ]),
    ).toEqual([
      ["SPEND", "Food", 40, true],
      ["SALARY", null, -900, true],
      ["TRANSFER", null, 120, true],
      ["SPEND", "Rent", 300, true],
    ])
  })

  it("starts from each line's recorded purpose, and a payment of a recorded card as a transfer", () => {
    const record = (
      more: Partial<StatementLineRecord>,
    ): StatementLineRecord => ({
      recorded: true,
      categoryLabelId: null,
      categoryName: null,
      ignored: false,
      confirmed: false,
      counted: false,
      ...more,
    })
    const review = recordedReview(
      proposal,
      [
        record({ recorded: false, paysCard: true }),
        record({ purpose: "INCOME", confirmed: true }),
        record({ purpose: "SPEND" }),
        record({ purpose: "TRANSFER", confirmed: true }),
      ],
      ["Food", "Rent"],
    )

    const { request } = statementRecord(proposal, review, rows, "BANK")

    // The first reads as food: its amount may only happen to be what a card came to.
    expect(request.lines.map((l) => [l.purpose, l.confirmed])).toEqual([
      ["TRANSFER", false],
      ["INCOME", true],
      ["SPEND", false],
      ["TRANSFER", true],
    ])
  })

  describe("with a card payment", () => {
    const unknown: StatementLineRecord = {
      recorded: false,
      categoryLabelId: null,
      categoryName: null,
      ignored: false,
      confirmed: false,
      counted: false,
    }
    const named = { ...line("CARD BILL", 120, "TRANSFER"), paysCard: true }
    const started = (
      read: BankStatementLine,
      record?: Partial<StatementLineRecord>,
    ): { review: StatementReview; read: StatementProposal } => {
      const [{ proposal: of }] = bankReadsOf({
        ...bank,
        accounts: [{ ...bank.accounts[0], lines: [read] }],
      })
      return {
        read: of,
        review: recordedReview(of, record ? [{ ...unknown, ...record }] : [], [
          "Food",
          "Rent",
        ]),
      }
    }
    const shown = ({ read, review }: ReturnType<typeof started>): unknown[] => {
      const [group] = statementGroups(read, review, ["Food", "Rent"])
      const [only] = group.lines
      return [group.purpose, only.confirmed, only.paysCard]
    }

    it("has nothing to confirm when the card's statement is recorded", () => {
      expect(
        shown(started(line("GIRO", 120, "UNCLASSIFIED"), { paysCard: true })),
      ).toEqual(["TRANSFER", true, "RECORDED"])
    })

    it("has nothing to confirm when the bank names it, and knows no statement of the card", () => {
      expect(shown(started(named, {}))).toEqual([
        "TRANSFER",
        true,
        "UNRECORDED",
      ])
      expect(shown(started(named))).toEqual(["TRANSFER", true, "UNRECORDED"])
    })

    it("says nothing of a card payment without a date, which is never looked up or recorded", () => {
      expect(shown(started({ ...named, date: null }))).toEqual([
        "TRANSFER",
        null,
        undefined,
      ])
    })

    it("still asks about a transfer only the reader takes for one", () => {
      expect(shown(started(line("WALLET", 120, "TRANSFER"), {}))).toEqual([
        "TRANSFER",
        false,
        undefined,
      ])
    })

    it("still asks when the user made one like it spend before", () => {
      const remembered = { categoryName: "Rent", purpose: "SPEND" as const }

      expect(shown(started(named, { remembered }))).toEqual([
        "SPEND",
        false,
        undefined,
      ])
      expect(shown(started(named, { remembered, paysCard: true }))).toEqual([
        "TRANSFER",
        false,
        "RECORDED",
      ])
    })

    it("stays as the user left it on a statement continued", () => {
      expect(
        shown(
          started(named, {
            recorded: true,
            purpose: "TRANSFER",
            paysCard: true,
          }),
        ),
      ).toEqual(["TRANSFER", false, "RECORDED"])
    })

    it("asks again, and is no card payment, once the user makes it spend", () => {
      const { read, review } = started(named)

      expect(
        shown({
          read,
          review: placeMerchant(read, review, "CARD BILL", "Food"),
        }),
      ).toEqual(["SPEND", false, undefined])
    })
  })

  it("moves the account by every line but the ignored", () => {
    const moved = movedLines(proposal, toggleIgnored(NEW, "0:0"))

    expect(moved.map((l) => [l.id, l.amount, l.credit, l.purpose])).toEqual([
      ["0:1", 900, true, "SALARY"],
      ["0:2", 120, false, "TRANSFER"],
      ["0:3", 300, false, "SPEND"],
    ])
  })

  it("is one read per account with lines, each with its own balance", () => {
    const [account] = bank.accounts
    const second = { ...account, lastFour: null, closingBalance: 7 }
    const empty = { ...account, lastFour: "0003", lines: [] }

    const reads = bankReadsOf({ ...bank, accounts: [account, empty, second] })

    expect(
      reads.map((r) => [r.proposal.cards[0].lastFour, r.closingBalance]),
    ).toEqual([
      ["0001", 1500],
      [null, 7],
    ])
  })

  it("is recorded in svc-data once per account", () => {
    const to = (cashAssetId: string): string =>
      uploadIdOf("hash", {
        portfolioId: "p",
        cashAssetId,
        closingBalance: null,
      })

    expect(to("bank1")).toBe(to("bank1"))
    expect(to("bank1")).not.toBe(to("bank2"))
  })
})

describe("confirmedLines", () => {
  const moved: MovedLine[] = [
    {
      id: "a",
      date: "2026-11-04",
      amount: 900,
      credit: true,
      description: "PAY",
      purpose: "SALARY",
    },
  ]
  const slip = {
    payslip: { batch: "b", payDate: "2026-11-03" },
    trnId: null,
    date: "2026-11-03",
    amount: 900,
    settled: false,
  }
  const trn = { trnId: "t1", date: "2026-11-04", amount: 900, settled: false }
  const preview = (
    match: LinePreview["match"],
    candidates: LinePreview["candidates"] = [],
  ): AccountStatementPreview => ({
    lines: [{ id: "a", match, candidates }],
    balance: { recorded: 0, after: 0, closing: null, gap: null },
  })
  const posted = {
    id: "a",
    date: "2026-11-04",
    amount: 900,
    credit: true,
    description: "PAY",
  }

  it("posts a new line, settles the entry a line is, and leaves out one already held", () => {
    expect(confirmedLines(moved, preview("NEW"), {})).toEqual([posted])
    expect(confirmedLines(moved, preview("SETTLES", [slip]), {})).toEqual([
      { ...posted, payslip: slip.payslip },
    ])
    expect(confirmedLines(moved, preview("SETTLES", [trn]), {})).toEqual([
      { ...posted, trnId: "t1" },
    ])
    expect(
      confirmedLines(
        moved,
        preview("RECORDED", [{ ...trn, settled: true }]),
        {},
      ),
    ).toEqual([])
  })

  it("waits for the user where a line could be several entries", () => {
    const held = { ...trn, trnId: "t2", settled: true }
    const choose = preview("CHOOSE", [slip, trn, held])

    expect(confirmedLines(moved, choose, {})).toBeNull()
    expect(confirmedLines(moved, choose, { a: "gone" })).toBeNull()
    expect(confirmedLines(moved, choose, { a: "t1" })).toEqual([
      { ...posted, trnId: "t1" },
    ])
    expect(confirmedLines(moved, choose, { a: "t2" })).toEqual([])
    expect(confirmedLines(moved, choose, { a: POST_AS_NEW })).toEqual([posted])
  })

  it("waits for a payslip of another net to be corrected, unless the pay is not it", () => {
    const check = preview("CHECK", [slip])

    expect(confirmedLines(moved, check, {})).toBeNull()
    expect(confirmedLines(moved, check, { a: "b/2026-11-03" })).toBeNull()
    expect(confirmedLines(moved, check, { a: POST_AS_NEW })).toEqual([posted])
  })
})

describe("commitRequest", () => {
  const shown = {
    portfolioId: "p1",
    cashAssetId: "bank1",
    currency: "SGD",
    lines: [],
    closingDate: "2026-11-30",
  }
  const off = (gap: number | null): AccountStatementPreview => ({
    lines: [],
    balance: { recorded: 0, after: 0, closing: null, gap },
  })
  const adjusted = (
    gap: number | null,
    adjustment: number | null,
    replaced: number | null = 0,
  ): number | undefined | null => {
    const request = commitRequest(shown, "u", [], off(gap), {
      picks: {},
      adjustment,
      replaced,
    })
    return request && request.adjustment
  }

  it("posts an adjustment only when the user agreed to it, and only the amount agreed", () => {
    expect(adjusted(40, null)).toBeUndefined()
    expect(adjusted(40, 40)).toBe(40)
    expect(adjusted(55, 40)).toBeNull()
  })

  it("posts none once the account comes to the statement", () => {
    expect(adjusted(0, 40)).toBeUndefined()
    expect(adjusted(null, null)).toBeUndefined()
  })

  it("leaves out of the adjustment what recording puts back in the account", () => {
    expect(adjusted(50, 40, 10)).toBe(40)
    expect(adjusted(50, 50, 50)).toBeUndefined()
    expect(adjusted(50, 50, null)).toBeUndefined()
  })
})

describe("replacedCash", () => {
  const replaced = (
    given: {
      choice?: "KEEP" | "REPLACE" | "COVER"
      paidOn?: string
      closing?: string
      from?: string
      read?: number
    } = {},
  ): number | null =>
    replacedCash(
      [
        {
          month: "2026-11",
          firstDay: "2026-11-02",
          lastDay: "2026-11-02",
          read: { Housing: given.read ?? 80 },
          unplaced: 0,
          unread: 0,
        },
      ],
      [
        makeSpendSheet({
          month: "2026-11",
          currency: "SGD",
          rows: [
            makeSpendSheetRow({
              categoryName: "Housing",
              typed: 80,
              paidOn: given.paidOn ?? null,
            }),
          ],
          debit: {
            portfolioId: "p1",
            cashAssetId: given.from ?? "bank1",
            amount: 80,
            currency: "SGD",
          },
        }),
      ],
      {
        ...NEW,
        manual: {
          [manualKey("2026-11", "Housing")]: given.choice ?? "REPLACE",
        },
      },
      {},
      {
        portfolioId: "p1",
        cashAssetId: "bank1",
        currency: "SGD",
        lines: [
          {
            id: "0:0",
            date: "2026-11-02",
            amount: 80,
            credit: false,
            salary: false,
          },
        ],
        closingDate: given.closing ?? "2026-11-30",
      },
    )

  it("is the hand-entered spend the statement replaces, all or in part", () => {
    expect(replaced()).toBe(80)
    expect(replaced({ choice: "COVER", read: 30 })).toBe(30)
    expect(replaced({ choice: "KEEP" })).toBe(0)
  })

  it("is nothing when it was withdrawn elsewhere, or after the statement closed", () => {
    expect(replaced({ from: "bank2" })).toBe(0)
    expect(replaced({ paidOn: "2026-11-20", closing: "2026-11-15" })).toBe(0)
  })

  it("cannot be told when an undated withdrawal is in a month the statement ends within", () => {
    expect(replaced({ closing: "2026-11-15" })).toBeNull()
    expect(replaced({ paidOn: "2026-11-05", closing: "2026-11-15" })).toBe(80)
    expect(replaced({ choice: "KEEP", closing: "2026-11-15" })).toBe(0)
  })
})
