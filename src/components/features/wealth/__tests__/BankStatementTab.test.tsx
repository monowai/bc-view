import React from "react"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import StatementTab from "../StatementTab"
import { shortDate } from "../statementFormat"
import type { AccountStatementPreview } from "types/beancounter"
import type { BankStatementProposal } from "types/independence"
import { makePortfolio } from "@test-fixtures/beancounter"
import { makeSpendSheet, makeSpendSheetRow } from "@test-fixtures/independence"

const mockHash = "f".repeat(64)
jest.mock("@lib/fileHash", () => ({
  fileHash: () => Promise.resolve(mockHash),
}))
jest.mock("@components/features/independence/PayslipEditor", () => ({
  __esModule: true,
  default: ({
    bankPaid,
    onClose,
  }: {
    bankPaid: { net: string; date: string }
    onClose: () => void
  }) => (
    <button onClick={onClose}>
      Save payslip of {bankPaid.net} on {bankPaid.date}
    </button>
  ),
}))

const bankAccounts = [
  { id: "bank1", name: "Everyday", currency: "SGD" },
  { id: "bank2", name: "Overseas", currency: "USD" },
]

const line = (
  description: string,
  amount: number,
  kind: BankStatementProposal["accounts"][number]["lines"][number]["kind"],
  category: string | null = null,
): BankStatementProposal["accounts"][number]["lines"][number] => ({
  date: "2026-11-04",
  description,
  merchantKey: description,
  amount,
  credit: kind === "SALARY",
  kind,
  category,
})

const statement: BankStatementProposal = {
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
        line("FAST", 300, "UNCLASSIFIED"),
      ],
    },
  ],
}

const ok = (body: unknown, status = 200): Promise<unknown> =>
  Promise.resolve({ ok: true, status, json: () => Promise.resolve(body) })
const fail = (message: string): Promise<unknown> =>
  Promise.resolve({
    ok: false,
    status: 400,
    text: () => Promise.resolve(JSON.stringify({ message })),
    json: () => Promise.resolve({ message }),
  })

const payslip = {
  payslip: { batch: "b", payDate: "2026-11-03" },
  date: "2026-11-03",
  amount: 900,
  settled: false,
}
const settles = { id: "0:1", match: "SETTLES" as const, candidates: [payslip] }
const isNew = (id: string): AccountStatementPreview["lines"][number] => ({
  id,
  match: "NEW",
  candidates: [],
})
const balanced = { recorded: 940, after: 1500, closing: 1500, gap: 0 }

/** The statement as svc-retire kept it: spend positive, money in negative. */
const recorded = {
  issuer: "Example Bank",
  statementDate: "2026-11-30",
  currency: "SGD",
  account: { portfolioId: "p1", cashAssetId: "bank1", closingBalance: 1500 },
  lines: [
    ["GROCER", 40],
    ["PAY", -900],
    ["FAST", 300],
  ].map(([description, amount]) => ({
    lastFour: "0001",
    date: "2026-11-04",
    description,
    merchantKey: description,
    amount,
  })),
}

const unrecorded = {
  recorded: false,
  categoryLabelId: null,
  categoryName: null,
  ignored: false,
  confirmed: false,
}
/** No line recorded before; the last one's payee was confirmed as Rent on another statement. */
const rentRemembered = {
  data: [
    unrecorded,
    unrecorded,
    {
      ...unrecorded,
      remembered: { categoryName: "Rent", purpose: "SPEND" },
    },
  ],
}

let preview: () => AccountStatementPreview
/** What svc-data's answer on the account waits on. */
let previewHeld: Promise<void>
let previewFails: boolean
let recordAnswer: () => Promise<unknown>
/** What posting the lines says to check. */
let warnings: string[]
let lookup: { data: unknown[]; paidBy?: unknown[]; statementId?: string }
/** What the lookup of lines recorded before waits on. */
let lookupHeld: Promise<void>
let statementRead: BankStatementProposal
let listed: unknown[]
let foodTyped: number | null
/** The accounts whose statements post every line; svc-retire lists those with a statement or a choice. */
let settings: unknown[]
/** The numbers kept, by account; null when they cannot be read. */
let numbers: Record<string, string> | null
let calls: Array<{ url: string; body: any }>

beforeEach(() => {
  calls = []
  warnings = []
  numbers = {}
  statementRead = statement
  listed = []
  foodTyped = null
  settings = [
    { cashAssetId: "bank1", everyLine: true, statements: 0, withoutBalance: 0 },
  ]
  lookup = { data: [] }
  lookupHeld = Promise.resolve()
  previewHeld = Promise.resolve()
  previewFails = false
  preview = () => ({
    lines: [isNew("0:0"), settles, isNew("0:2")],
    balance: balanced,
  })
  recordAnswer = () =>
    ok({
      recorded: 3,
      updated: 0,
      skipped: 0,
      months: ["2026-11"],
      unconfirmed: 0,
    })
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST" || init?.method === "PUT")
      calls.push({
        url,
        body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
      })
    if (url === "/api/assets/account-numbers")
      return numbers ? ok({ data: numbers }) : fail("Down")
    if (url === "/api/independence/categories")
      return ok({
        data: [{ id: "food", ownerId: "u", name: "Food", sortOrder: 1 }],
      })
    if (url === "/api/agent/bank-statement")
      return ok({ id: "r1", status: "PENDING" }, 202)
    if (url === "/api/agent/reads/r1") return ok(statementRead)
    if (url === "/api/independence/spend/statements")
      return init?.method === "POST" ? recordAnswer() : ok({ data: listed })
    if (url === "/api/independence/spend/statements/accounts")
      return ok({ data: settings })
    if (url === "/api/independence/spend/statements/accounts/bank1")
      return ok({ statements: 2, removed: 31, withoutBalance: 1 })
    if (url === "/api/independence/spend/statements/recorded")
      return lookupHeld.then(() => ok(lookup))
    if (url === "/api/cash/statements/preview")
      return previewHeld.then(() =>
        previewFails ? fail("Ruled out by svc-data") : ok({ data: preview() }),
      )
    if (url === "/api/cash/statements/commit")
      return ok({ data: { posted: [], settled: [], warnings } })
    const month = /spend\/(\d{4}-\d{2})\/sheet$/.exec(url)?.[1]
    if (month)
      return ok(
        makeSpendSheet({
          month,
          currency: "SGD",
          rows: ["Food", "Rent"].map((name) =>
            makeSpendSheetRow({
              categoryLabelId: name.toLowerCase(),
              categoryName: name,
              actual: null,
              typed: name === "Food" ? foodTyped : null,
            }),
          ),
          debit: {
            portfolioId: "p1",
            cashAssetId: "bank1",
            amount: foodTyped ?? 0,
            currency: "SGD",
          },
        }),
      )
    if (url.includes("/positions")) return ok({ data: [] })
    if (url === "/api/portfolios?inactive=true")
      return ok({
        data: [makePortfolio({ id: "p1", code: "MAIN", name: "Main" })],
      })
    if (url === "/api/independence/spend/statements/s1") return ok(recorded)
    return ok({ data: [] })
  }) as unknown as typeof fetch
})

const to = (url: string): any[] =>
  calls.filter((c) => c.url === url).map((c) => c.body)
const button = (name: string | RegExp): HTMLElement =>
  screen.getByRole("button", { name })

/** Reads the statement; svc-agent answers the second time it is asked. */
const read = async (): Promise<void> => {
  jest.useFakeTimers()
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StatementTab accounts={bankAccounts} />
    </SWRConfig>,
  )
  fireEvent.click(screen.getByRole("radio", { name: "Bank account" }))
  fireEvent.change(screen.getByLabelText("Bank statement"), {
    target: {
      files: [new File(["%PDF-"], "bank.pdf", { type: "application/pdf" })],
    },
  })
  await waitFor(() => expect(button("Read statement")).toBeEnabled())
  fireEvent.click(button("Read statement"))
  await act(() => jest.advanceTimersByTimeAsync(2500))
}
const review = async (): Promise<void> => {
  await read()
  await screen.findByLabelText("Account")
}
afterEach(() => jest.useRealTimers())

/** Chooses the account, once it is known who holds it. */
const chooseAccount = (id = "bank1"): Promise<void> =>
  act(async () => {
    fireEvent.change(screen.getByLabelText("Account"), {
      target: { value: id },
    })
    await jest.advanceTimersByTimeAsync(0)
  })
/** Something for an answer to wait on, and what lets it go. */
const hold = (): [Promise<void>, () => Promise<void>] => {
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  return [
    held,
    () =>
      act(async () => {
        release()
        await jest.advanceTimersByTimeAsync(0)
      }),
  ]
}
/** Holds the lookup of lines recorded before until the function returned is called. */
const holdLookup = (): (() => Promise<void>) => {
  const [held, release] = hold()
  lookupHeld = held
  return release
}
const confirmAll = (): void => {
  fireEvent.change(screen.getByLabelText("Category for FAST"), {
    target: { value: "Rent" },
  })
  // Choosing Rent confirmed it.
  for (const group of ["Food", "Salary"])
    fireEvent.click(button(`Confirm ${group}`))
}

describe("StatementTab, of a bank account", () => {
  it("asks for the account first, of those in the statement's currency, then shows the lines", async () => {
    await review()

    expect(screen.getByText("Choose the account")).toBeVisible()
    expect(screen.queryByRole("option", { name: "Overseas (USD)" })).toBeNull()
    expect(screen.queryByRole("region", { name: "Transactions" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Save progress" })).toBeNull()

    await chooseAccount()

    expect(screen.getByRole("region", { name: "Transactions" })).toBeVisible()
    await waitFor(() => expect(button("Save progress")).toBeEnabled())
  })

  it("takes the currency from the account when none was read, and what is known of the lines then", async () => {
    const [account] = statement.accounts
    statementRead = {
      ...statement,
      accounts: [{ ...account, currency: null }],
    }
    lookup = rentRemembered
    await review()
    expect(screen.getByRole("option", { name: "Overseas (USD)" })).toBeVisible()

    await chooseAccount()

    expect(await screen.findByLabelText("Category for FAST")).toHaveValue(
      "Rent",
    )
    await waitFor(() => expect(button("Save progress")).toBeEnabled())
    fireEvent.click(button("Save progress"))
    await screen.findByRole("status")
    expect(to("/api/independence/spend/statements")).toMatchObject([
      { currency: "SGD", account: { cashAssetId: "bank1" } },
    ])
  })

  it("says so when an account chosen for a statement of unknown currency has it recorded", async () => {
    const [account] = statement.accounts
    statementRead = { ...statement, accounts: [{ ...account, currency: null }] }
    lookup = { data: [], statementId: "s1" }
    await review()

    await chooseAccount()

    expect(
      await screen.findByText(/This statement is already recorded/),
    ).toBeVisible()
    expect(screen.queryByRole("region", { name: "Transactions" })).toBeNull()
  })

  describe("whose currency was not read", () => {
    beforeEach(() => {
      const [account] = statement.accounts
      statementRead = {
        ...statement,
        accounts: [{ ...account, currency: null }],
      }
    })

    it("hides the lines while an account of another currency is looked up, and keeps the last one chosen", async () => {
      await review()
      await chooseAccount()
      await screen.findByRole("region", { name: "Transactions" })
      const release = holdLookup()

      await chooseAccount("bank2")

      expect(screen.queryByRole("region", { name: "Transactions" })).toBeNull()
      expect(screen.queryByRole("button", { name: "Save progress" })).toBeNull()

      await chooseAccount()
      await release()

      expect(screen.queryByText("Opening…")).toBeNull()
      fireEvent.click(button("Save progress"))
      await screen.findByRole("status")
      expect(to("/api/independence/spend/statements")).toMatchObject([
        { currency: "SGD", account: { cashAssetId: "bank1" } },
      ])
    })

    it("matches the lines against the account only once its currency is taken", async () => {
      await review()
      const release = holdLookup()
      await chooseAccount()
      await act(() => jest.advanceTimersByTimeAsync(0))

      expect(to("/api/cash/statements/preview")).toEqual([])

      await release()

      await waitFor(() =>
        expect(to("/api/cash/statements/preview")).toMatchObject([
          { currency: "SGD", cashAssetId: "bank1" },
        ]),
      )
    })

    it("stops opening when the user goes back before the lookup answers", async () => {
      await review()
      const release = holdLookup()
      await chooseAccount()
      expect(screen.getByText("Opening…")).toBeVisible()

      fireEvent.click(button("Back"))
      await release()

      expect(screen.queryByText("Opening…")).toBeNull()
      expect(screen.queryByLabelText("Account")).toBeNull()
    })
  })

  it("saves progress with the account, posting nothing to it", async () => {
    await review()
    await chooseAccount()
    await waitFor(() => expect(button("Save progress")).toBeEnabled())

    fireEvent.click(button("Save progress"))

    await screen.findByRole("status")
    expect(to("/api/independence/spend/statements")).toMatchObject([
      {
        kind: "BANK",
        account: {
          portfolioId: "p1",
          cashAssetId: "bank1",
          closingBalance: 1500,
        },
      },
    ])
    expect(to("/api/cash/statements/commit")).toEqual([])
  })

  describe("whose number is printed", () => {
    const NUMBER = "/api/assets/bank1/account-number"
    const record = async (): Promise<void> => {
      statementRead = {
        ...statement,
        accounts: [
          { ...statement.accounts[0], accountNumber: "000-123400-01" },
        ],
      }
      await review()
      await chooseAccount()
      await waitFor(() => expect(button("Save progress")).toBeEnabled())
      expect(to(NUMBER)).toEqual([])
      fireEvent.click(button("Save progress"))
      await waitFor(() =>
        expect(to("/api/independence/spend/statements")).toHaveLength(1),
      )
      await act(() => jest.advanceTimersByTimeAsync(0))
    }

    it("keeps it with an account that has none, once recorded, and sends it nowhere else", async () => {
      await record()

      expect(to(NUMBER)).toEqual([{ accountNumber: "000-123400-01" }])
      const others = calls.filter((c) => c.url !== NUMBER)
      expect(JSON.stringify(others)).not.toContain("000-123400-01")
    })

    it("never replaces one the account has", async () => {
      numbers = { bank1: "000-999999-9" }
      await record()

      expect(to(NUMBER)).toEqual([])
    })

    it("keeps none when it is not known what the account has", async () => {
      numbers = null
      await record()

      expect(to(NUMBER)).toEqual([])
    })
  })

  it("posts the lines and settles the payslip once every line is confirmed, then records the spend", async () => {
    await review()
    await chooseAccount()
    confirmAll()
    expect(
      await screen.findByText(
        new RegExp(`Settles the payslip of ${shortDate("2026-11-03")}`),
      ),
    ).toBeVisible()
    await waitFor(() => expect(button("Record statement")).toBeEnabled())

    fireEvent.click(button("Record statement"))

    await screen.findByRole("status")
    const [commit] = to("/api/cash/statements/commit")
    expect(commit).toMatchObject({
      uploadId: `${mockHash}-bank1`,
      currency: "SGD",
    })
    expect(commit.adjustment).toBeUndefined()
    expect(commit.lines).toMatchObject([
      { id: "0:0", amount: 40, credit: false },
      { id: "0:1", credit: true, payslip: { batch: "b" } },
      { id: "0:2", amount: 300, credit: false },
    ])
    const order = calls.map((c) => c.url)
    expect(order.lastIndexOf("/api/independence/spend/statements")).toBe(
      order.length - 1,
    )
  })

  it("says what settling the lines left in doubt, after the statement is recorded", async () => {
    warnings = ["Trade t1 may already have cash legs; no cash was changed"]
    await review()
    await chooseAccount()
    confirmAll()
    await waitFor(() => expect(button("Record statement")).toBeEnabled())
    fireEvent.click(button("Record statement"))

    expect(await screen.findByText(warnings[0])).toBeVisible()
    expect(await screen.findByText(/^Recorded 3 new lines/)).toBeVisible()

    fireEvent.click(button("Done"))
    expect(screen.queryByText(warnings[0])).not.toBeInTheDocument()
  })

  it("posts nothing twice when recording is tried again after the lines were posted", async () => {
    recordAnswer = () => fail("svc-retire is away")
    await review()
    await chooseAccount()
    confirmAll()
    await waitFor(() => expect(button("Record statement")).toBeEnabled())
    fireEvent.click(button("Record statement"))
    expect(await screen.findByText("svc-retire is away")).toBeVisible()

    preview = () => ({
      lines: ["0:0", "0:1", "0:2"].map((id) => ({
        id,
        match: "RECORDED",
        candidates: [{ ...payslip, settled: true }],
      })),
      balance: balanced,
    })
    recordAnswer = () =>
      ok({ recorded: 3, updated: 0, skipped: 0, months: [], unconfirmed: 0 })
    fireEvent.click(button("Record statement"))

    await screen.findByRole("status")
    expect(to("/api/cash/statements/commit")).toHaveLength(1)
  })

  it("holds back while a payslip has another net, until it is corrected", async () => {
    preview = () => ({
      lines: [isNew("0:0"), { ...settles, match: "CHECK" }, isNew("0:2")],
      balance: balanced,
    })
    await review()
    await chooseAccount()
    confirmAll()
    fireEvent.click(
      await screen.findByRole("button", { name: "Correct payslip" }),
    )
    expect(button("Record statement")).toBeDisabled()

    preview = () => ({
      lines: [isNew("0:0"), settles, isNew("0:2")],
      balance: balanced,
    })
    fireEvent.click(button("Save payslip of SGD 900.00 on 2026-11-04"))

    await waitFor(() => expect(button("Record statement")).toBeEnabled())
  })

  it("shows a balance that is off, and posts an adjustment only when asked", async () => {
    preview = () => ({
      lines: [isNew("0:0"), settles, isNew("0:2")],
      balance: { recorded: 900, after: 1460, closing: 1500, gap: 40 },
    })
    await review()
    await chooseAccount()
    confirmAll()
    const adjust = await screen.findByLabelText(
      "Post an adjustment of SGD 40.00",
    )
    expect(adjust).not.toBeChecked()
    expect(screen.getByText(/SGD 40.00 short of the statement/)).toBeVisible()

    fireEvent.click(adjust)
    await waitFor(() => expect(button("Record statement")).toBeEnabled())
    fireEvent.click(button("Record statement"))

    await screen.findByRole("status")
    expect(to("/api/cash/statements/commit")[0].adjustment).toBe(40)
  })

  it("says a missing line would not show when no closing balance was read", async () => {
    const [account] = statement.accounts
    statementRead = {
      ...statement,
      accounts: [{ ...account, closingBalance: null, difference: null }],
    }
    preview = () => ({
      lines: [isNew("0:0"), settles, isNew("0:2")],
      balance: { recorded: 900, after: 1460, closing: null, gap: null },
    })
    await review()
    await chooseAccount()

    expect(await screen.findByText(/No closing balance was read/)).toBeVisible()
    expect(to("/api/cash/statements/preview")[0]).not.toHaveProperty(
      "closingBalance",
    )
  })

  it("asks for no adjustment of hand-entered spend the statement replaces", async () => {
    foodTyped = 40
    preview = () => ({
      lines: [isNew("0:0"), settles, isNew("0:2")],
      balance: { recorded: 900, after: 1460, closing: 1500, gap: 40 },
    })
    await review()
    await chooseAccount()
    expect(
      await screen.findByLabelText("Post an adjustment of SGD 40.00"),
    ).toBeVisible()

    fireEvent.change(screen.getByDisplayValue(/keep both/), {
      target: { value: "REPLACE" },
    })

    expect(
      await screen.findByText("The account comes to the statement."),
    ).toBeVisible()
    expect(screen.queryByLabelText(/Post an adjustment/)).toBeNull()
  })

  it("starts a transfer in the category the user chose for one like it before", async () => {
    lookup = rentRemembered

    await review()
    await chooseAccount()

    expect(screen.getByLabelText("Category for FAST")).toHaveValue("Rent")
    expect(screen.getByLabelText("Category for GROCER")).toHaveValue("Food")
    expect(button("Confirm Rent")).toBeVisible()
  })

  it("continues where the review was left: its account, each line's purpose, what is confirmed", async () => {
    const kept = {
      recorded: true,
      categoryLabelId: null,
      categoryName: null,
      ignored: false,
      confirmed: true,
    }
    lookup = {
      data: [
        { ...kept, categoryLabelId: "food", categoryName: "Food" },
        { ...kept, purpose: "SALARY" },
        { ...kept, purpose: "TRANSFER", confirmed: false },
      ],
    }
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab
          accounts={bankAccounts}
          initialStatement={{ id: "s1", kind: "BANK" }}
        />
      </SWRConfig>,
    )

    expect(await screen.findByText(/1 line left to confirm/)).toBeVisible()
    expect(screen.getByLabelText("Account")).toHaveValue("bank1")
    expect(screen.getByLabelText("Account")).toBeDisabled()
    fireEvent.click(button("Confirm Transfer or card payment"))
    await waitFor(() => expect(button("Record statement")).toBeEnabled())
    expect(to("/api/cash/statements/preview")[0].lines).toMatchObject([
      { amount: 40, credit: false, salary: false },
      { amount: 900, credit: true, salary: true },
      { amount: 300, credit: false, salary: false },
    ])
  })

  describe("covering several accounts", () => {
    const [first] = statement.accounts
    beforeEach(() => {
      statementRead = {
        ...statement,
        accounts: [first, { ...first, lastFour: null, closingBalance: 7 }],
      }
    })
    const saveFirst = async (): Promise<void> => {
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Review Account ending 0001",
        }),
      )
      await screen.findByLabelText("Account")
      await chooseAccount()
      await waitFor(() => expect(button("Save progress")).toBeEnabled())
      fireEvent.click(button("Save progress"))
      await screen.findByRole("status")
    }

    it("records one, then offers the rest without reading the file again", async () => {
      await read()
      await saveFirst()

      expect(screen.queryByRole("button", { name: /0001/ })).toBeNull()
      fireEvent.click(button("Review Account 2"))
      await screen.findByLabelText("Account")
      expect(screen.getByLabelText("Account")).toHaveValue("")
      await chooseAccount()
      await waitFor(() => expect(button("Save progress")).toBeEnabled())
      fireEvent.click(button("Save progress"))

      expect(await screen.findByText("Recorded")).toBeVisible()
      expect(screen.getByLabelText("Bank statement")).toBeInTheDocument()
      expect(to("/api/agent/bank-statement")).toHaveLength(1)
      expect(
        to("/api/independence/spend/statements").map(
          (b) => b.account.closingBalance,
        ),
      ).toEqual([1500, 7])
    })

    it("keeps what recording one left in doubt until it is dismissed, whatever the next one says", async () => {
      const record = async (): Promise<void> => {
        await screen.findByLabelText("Account")
        await chooseAccount()
        confirmAll()
        await waitFor(() => expect(button("Record statement")).toBeEnabled())
        fireEvent.click(button("Record statement"))
      }
      const doubt = "Trade t1 may already have cash legs; no cash was changed"
      warnings = [doubt]
      await read()
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Review Account ending 0001",
        }),
      )
      await record()
      expect(await screen.findByText(doubt)).toBeVisible()

      warnings = []
      fireEvent.click(
        await screen.findByRole("button", { name: "Review Account 2" }),
      )
      await record()

      await waitFor(() =>
        expect(to("/api/cash/statements/commit")).toHaveLength(2),
      )
      expect(await screen.findByText("Recorded")).toBeVisible()
      expect(screen.getByText(doubt)).toBeVisible()
    })

    it("goes back from one account to the accounts", async () => {
      await read()
      fireEvent.click(
        await screen.findByRole("button", { name: "Review Account 2" }),
      )
      await screen.findByLabelText("Account")

      fireEvent.click(button("Back"))

      expect(button("Review Account ending 0001")).toBeVisible()
    })
  })

  describe("of a file recorded before", () => {
    beforeEach(() => {
      listed = [
        {
          id: "s1",
          kind: "BANK",
          issuer: "Example Bank",
          statementDate: "2026-11-30",
          currency: "SGD",
          createdAt: "2026-12-01T00:00:00Z",
          lines: 1,
          total: 1,
          months: ["2026-11"],
          fileHash: mockHash,
          unconfirmed: 0,
          counted: true,
          manualTaken: 0,
        },
      ]
    })

    it("reads it only when asked to, for another account", async () => {
      await read()
      expect(to("/api/agent/bank-statement")).toHaveLength(0)

      fireEvent.click(button("Read it for another account"))
      await act(() => jest.advanceTimersByTimeAsync(2500))

      await screen.findByLabelText("Account")
      expect(to("/api/agent/bank-statement")).toHaveLength(1)
    })

    it("asks again before a further read, when the other account is recorded too", async () => {
      lookup = { data: [], statementId: "s1" }
      await read()
      fireEvent.click(button("Read it for another account"))
      await act(() => jest.advanceTimersByTimeAsync(2500))
      expect(await screen.findByText(/is already recorded:/)).toBeVisible()

      fireEvent.click(button("Read statement"))
      await act(() => jest.advanceTimersByTimeAsync(2500))

      expect(button("Read it for another account")).toBeVisible()
      expect(to("/api/agent/bank-statement")).toHaveLength(1)
    })

    it("asks the same of an image, which waits on consent too", async () => {
      jest.useFakeTimers()
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <StatementTab accounts={bankAccounts} />
        </SWRConfig>,
      )
      await screen.findByText(/Example Bank/)
      fireEvent.click(screen.getByRole("radio", { name: "Bank account" }))
      fireEvent.change(screen.getByLabelText("Bank statement"), {
        target: { files: [new File(["x"], "b.png", { type: "image/png" })] },
      })
      const consent = async (): Promise<void> => {
        const send = await screen.findByRole("button", {
          name: "Send image to be read",
        })
        fireEvent.click(screen.getByRole("checkbox"))
        await waitFor(() => expect(send).toBeEnabled())
        fireEvent.click(send)
      }
      await consent()

      expect(
        await screen.findByRole("button", {
          name: "Read it for another account",
        }),
      ).toBeVisible()
      expect(to("/api/agent/bank-statement")).toHaveLength(0)
    })
  })

  it("tells of a card payment without asking to confirm it", async () => {
    const [account] = statement.accounts
    statementRead = {
      ...statement,
      accounts: [
        {
          ...account,
          lines: [
            line("GIRO", 300, "UNCLASSIFIED"),
            { ...line("CARD BILL", 120, "TRANSFER"), paysCard: true },
            line("WALLET", 20, "TRANSFER"),
          ],
        },
      ],
    }
    lookup = {
      data: [{ ...unrecorded, paysCard: true }, unrecorded, unrecorded],
    }
    await review()
    await chooseAccount()

    expect(
      await screen.findByText(/its purchases count from the card's statement/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Import this card's statement/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Confirmed GIRO/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Confirmed CARD BILL/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Confirm WALLET/)).toBeInTheDocument()
    expect(screen.getByText(/1 line left to confirm/)).toBeVisible()
  })

  it("lets money out be a transfer but never pay", async () => {
    await review()
    await chooseAccount()

    const fast = within(screen.getByLabelText("Category for FAST"))
    expect(
      fast.getByRole("option", { name: "Transfer or card payment" }),
    ).toBeInTheDocument()
    expect(fast.queryByRole("option", { name: "Salary" })).toBeNull()
  })

  describe("into an account that keeps only the closing balance", () => {
    const [account] = statement.accounts
    const closing = (): HTMLElement => screen.getByLabelText("Closing balance")
    beforeEach(() => {
      settings = []
    })

    it("asks for the closing balance, starting from the printed one, and records what the user leaves", async () => {
      await review()
      await chooseAccount()
      expect(screen.queryByLabelText("Closing balance")).toBeNull()
      expect(button("Save progress")).toBeEnabled()

      confirmAll()
      expect(closing()).toHaveValue(1500)
      const lines = screen.getByRole("region", { name: "Transactions" })
      expect(
        lines.compareDocumentPosition(closing()) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(screen.queryByText(/Calculated/)).toBeNull()

      fireEvent.change(closing(), { target: { value: "" } })
      expect(screen.getByText(/Enter the one on your statement/)).toBeVisible()
      expect(button("Record statement")).toBeDisabled()

      fireEvent.change(closing(), { target: { value: "-12.5" } })
      await waitFor(() => expect(button("Record statement")).toBeEnabled())
      fireEvent.click(button("Record statement"))

      await screen.findByRole("status")
      expect(to("/api/independence/spend/statements")).toMatchObject([
        { account: { cashAssetId: "bank1", closingBalance: -12.5 } },
      ])
    })

    it.each([
      ["the printed one", 1500, 1500],
      ["none when it is only calculated", null, null],
    ])("saves progress with %s", async (_, printed, saved) => {
      statementRead = {
        ...statement,
        accounts: [{ ...account, closingBalance: printed, read: 1480 }],
      }
      await review()
      await chooseAccount()
      await waitFor(() => expect(button("Save progress")).toBeEnabled())
      fireEvent.click(button("Save progress"))

      await screen.findByRole("status")
      const [request] = to("/api/independence/spend/statements")
      expect(request.account.closingBalance).toBe(saved)
    })

    it("posts only what settles an entry waiting in the account, and says which lines have one", async () => {
      await review()
      await chooseAccount()
      confirmAll()
      await waitFor(() => expect(button("Record statement")).toBeEnabled())
      expect(screen.queryByText(/new lines? to post/)).toBeNull()
      expect(screen.queryByText(/adjustment/)).toBeNull()

      fireEvent.click(button("Record statement"))

      await screen.findByRole("status")
      const [commit] = to("/api/cash/statements/commit")
      expect(commit.lines).toMatchObject([
        { id: "0:1", payslip: { batch: "b" } },
      ])
      expect(commit.adjustment).toBeUndefined()
      const [request] = to("/api/independence/spend/statements")
      expect(
        request.lines.map((l: { ownEntry?: boolean }) => l.ownEntry ?? false),
      ).toEqual([false, true, false])
    })

    it("posts nothing when no line settles an entry", async () => {
      preview = () => ({
        lines: ["0:0", "0:1", "0:2"].map(isNew),
        balance: balanced,
      })
      await review()
      await chooseAccount()
      confirmAll()
      await waitFor(() => expect(button("Record statement")).toBeEnabled())

      fireEvent.click(button("Record statement"))

      await screen.findByRole("status")
      expect(to("/api/cash/statements/commit")).toEqual([])
      expect(to("/api/independence/spend/statements")).toHaveLength(1)
    })

    it("starts from what the lines come to when no closing balance was read", async () => {
      statementRead = {
        ...statement,
        accounts: [{ ...account, closingBalance: null, read: 1480 }],
      }
      await review()
      await chooseAccount()
      confirmAll()

      expect(closing()).toHaveValue(1480)
      expect(screen.getByText(/Calculated balance/)).toBeVisible()
    })

    it("starts from the account's previous statement when no opening balance was read either", async () => {
      statementRead = {
        ...statement,
        accounts: [{ ...account, closingBalance: null, read: null }],
      }
      preview = () => ({
        lines: [isNew("0:0"), settles, isNew("0:2")],
        balance: { recorded: 900, after: 1460, closing: null, gap: null },
      })
      listed = [
        {
          id: "s0",
          kind: "BANK",
          issuer: "Example Bank",
          statementDate: "2026-10-31",
          currency: "SGD",
          createdAt: "2026-11-01T00:00:00Z",
          lines: 1,
          total: 1,
          months: ["2026-10"],
          unconfirmed: 0,
          counted: true,
          manualTaken: 0,
          account: {
            portfolioId: "p1",
            cashAssetId: "bank1",
            closingBalance: 900,
          },
        },
      ]
      await review()
      await chooseAccount()
      confirmAll()

      await waitFor(() => expect(closing()).toHaveValue(1460))
    })

    it("waits for the user to type a closing balance when nothing says what it is", async () => {
      statementRead = {
        ...statement,
        accounts: [{ ...account, closingBalance: null, read: null }],
      }
      await review()
      await chooseAccount()
      confirmAll()
      expect(closing()).toHaveValue(null)
      expect(button("Record statement")).toBeDisabled()

      fireEvent.change(closing(), { target: { value: "0" } })

      await waitFor(() => expect(button("Record statement")).toBeEnabled())
    })

    it("matches a recorded statement's lines as if those it posted were gone, since its balance replaces them", async () => {
      listed = [
        {
          id: "s1",
          kind: "BANK",
          fileHash: mockHash,
          statementDate: "2026-11-30",
          months: [],
          lines: 3,
          total: 40,
        },
      ]
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <StatementTab
            accounts={bankAccounts}
            initialStatement={{ id: "s1", kind: "BANK" }}
          />
        </SWRConfig>,
      )

      await waitFor(() =>
        expect(
          to("/api/cash/statements/preview").at(-1)?.replacedUploadIds,
        ).toEqual([`${mockHash}-bank1`, "2026-11-30-bank1"]),
      )
    })

    it("lets the user have every line posted instead", async () => {
      await review()
      await chooseAccount()

      fireEvent.click(button("Post every line instead"))

      await waitFor(() =>
        expect(to("/api/independence/spend/statements/accounts/bank1")).toEqual(
          [{ everyLine: true }],
        ),
      )
    })
  })

  describe("whose closing balance comes from what svc-data says of the account", () => {
    const [account] = statement.accounts
    const setting = (everyLine: boolean): unknown[] => [
      { cashAssetId: "bank1", everyLine, statements: 1, withoutBalance: 0 },
    ]
    const comesTo = (after: number) => (): AccountStatementPreview => ({
      lines: [isNew("0:0"), settles, isNew("0:2")],
      balance: { recorded: 940, after, closing: null, gap: null },
    })
    const closing = (): HTMLElement => screen.getByLabelText("Closing balance")
    /** Has svc-retire take the lines the earlier statement posted out of the account. */
    const replaceLines = async (): Promise<void> => {
      settings = setting(false)
      fireEvent.click(button("Keep closing balance only"))
      fireEvent.click(button("Replace the lines"))
      await screen.findByLabelText("Closing balance")
    }

    beforeEach(async () => {
      statementRead = {
        ...statement,
        accounts: [{ ...account, closingBalance: null, read: null }],
      }
      listed = [
        {
          id: "s0",
          kind: "BANK",
          fileHash: "earlier",
          statementDate: "2026-10-31",
          account: {
            portfolioId: "p1",
            cashAssetId: "bank1",
            closingBalance: 5,
          },
          months: [],
          lines: 3,
          total: 40,
        },
      ]
      settings = setting(true)
      preview = comesTo(1500)
      await review()
      await chooseAccount()
      confirmAll()
      await waitFor(() => expect(button("Record statement")).toBeEnabled())
    })

    it("works it out again once the posted lines are replaced, and holds the save until then", async () => {
      preview = comesTo(1200)
      const [held, answer] = hold()
      previewHeld = held

      await replaceLines()

      expect(closing()).toHaveValue(null)
      expect(button("Record statement")).toBeDisabled()
      await answer()
      await waitFor(() => expect(closing()).toHaveValue(1200))
      expect(button("Record statement")).toBeEnabled()
    })

    it("does not go back to what it was the last time the account was recorded so", async () => {
      preview = comesTo(1200)
      await replaceLines()
      await waitFor(() => expect(closing()).toHaveValue(1200))
      settings = setting(true)
      fireEvent.click(button("Post every line instead"))
      await screen.findByRole("button", { name: "Keep closing balance only" })

      previewHeld = hold()[0]
      await replaceLines()

      expect(closing()).toHaveValue(null)
    })

    it("is not taken from an earlier answer when svc-data gives none", async () => {
      preview = comesTo(1200)
      await replaceLines()
      await waitFor(() => expect(closing()).toHaveValue(1200))

      previewFails = true
      fireEvent.click(screen.getByLabelText(/^Ignore GROCER/))

      expect(await screen.findByText("Ruled out by svc-data")).toBeVisible()
      expect(closing()).toHaveValue(null)
      expect(button("Record statement")).toBeDisabled()
    })
  })

  it("asks before it puts balances in place of the lines posted, and says what it did", async () => {
    settings = [
      {
        cashAssetId: "bank1",
        everyLine: true,
        statements: 3,
        withoutBalance: 1,
      },
    ]
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={bankAccounts} />
      </SWRConfig>,
    )
    const put = (): any[] =>
      to("/api/independence/spend/statements/accounts/bank1")

    fireEvent.click(
      await screen.findByRole("button", { name: "Keep closing balance only" }),
    )
    expect(screen.getByText(/2 recorded statements/)).toBeVisible()
    expect(screen.getByText(/1 statement has no closing balance/)).toBeVisible()
    fireEvent.click(button("Cancel"))
    expect(put()).toEqual([])

    fireEvent.click(button("Keep closing balance only"))
    fireEvent.click(button("Replace the lines"))

    expect(await screen.findByText(/31 posted lines/)).toBeVisible()
    expect(put()).toEqual([{ everyLine: false }])
  })

  it("asks when every statement would keep its lines, and says so for as long as they do", async () => {
    settings = [
      {
        cashAssetId: "bank1",
        everyLine: true,
        statements: 1,
        withoutBalance: 1,
      },
    ]
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StatementTab accounts={bankAccounts} />
      </SWRConfig>,
    )
    const kept = /1 statement has no closing balance/

    fireEvent.click(
      await screen.findByRole("button", { name: "Keep closing balance only" }),
    )
    expect(screen.getByText(kept)).toBeVisible()
    expect(screen.queryByText(/are removed from the account/)).toBeNull()

    settings = [
      {
        cashAssetId: "bank1",
        everyLine: false,
        statements: 1,
        withoutBalance: 1,
      },
    ]
    fireEvent.click(button("Change the account"))

    expect(
      await screen.findByText(
        /closing balance and one expenses entry are kept/,
      ),
    ).toBeVisible()
    expect(screen.getByText(kept)).toBeVisible()
  })
})
