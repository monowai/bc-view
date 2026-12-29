import React from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import useSWR, { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import BankAccountPicker from "../BankAccountPicker"
import type { SpendAccount } from "../useSpendLog"
import type { SpendAccountRef } from "types/independence"
import type { Asset, Portfolio } from "types/beancounter"
import { makePortfolio } from "@test-fixtures/beancounter"
import { makeAsset } from "@test-fixtures/asset"
import { accountsKey } from "@utils/api/client/assets"
import { simpleFetcher } from "@utils/api/fetchHelper"

const live = makePortfolio({ id: "live", code: "LIVE" })
const other = makePortfolio({ id: "other", code: "OTHER" })
const archived = makePortfolio({ id: "old", code: "OLD", active: false })
const everyday = { id: "bank1", name: "UOB: Cash Savings", currency: "SGD" }
const overseas = { id: "bank2", name: "Overseas", currency: "USD" }

let portfolios: Portfolio[]
/** The portfolios holding bank1. */
let holders: Portfolio[]
let portfoliosFail: boolean
/** The lookup of who holds bank1: answered, failed, or still out. */
let holding: "known" | "failed" | "pending"
/** What was sent to be created, and how svc-data answers. */
let created: Array<{ url: string; data: unknown }>
let refusal: { status: number; message: string } | null
/** The numbers kept, by account, and those sent to be. */
let numbers: Record<string, string>
let saved: Array<{ url: string; accountNumber: string }>
/** The currency told of when the statement's was not read. */
let told: string[]

function Picker({
  accounts: known,
  start,
  fixed,
  currency = "SGD",
  accountNumber,
}: {
  accounts: SpendAccount[]
  start: SpendAccountRef
  fixed: boolean
  currency?: string | null
  accountNumber?: string
}): React.ReactElement {
  const [value, setValue] = React.useState(start)
  // As the spend log reads them: a created account joins this list.
  const { data } = useSWR<{ data: Record<string, Asset> }>(
    accountsKey,
    simpleFetcher(accountsKey),
  )
  const accounts = [
    ...known,
    ...Object.values(data?.data ?? {}).map((a) => ({
      id: a.id,
      name: a.name ?? "",
      currency: "SGD",
    })),
  ]
  return (
    <>
      <BankAccountPicker
        accounts={accounts}
        currency={currency}
        value={value}
        fixed={fixed}
        suggestedName="UOB 1234"
        accountNumber={accountNumber}
        onChange={setValue}
        onCurrency={(ccy) => told.push(ccy)}
      />
      <output>{value.portfolioId}</output>
      <span data-testid="account">{value.cashAssetId}</span>
    </>
  )
}
const show = (
  accounts: SpendAccount[] = [everyday, overseas],
  start: SpendAccountRef = { portfolioId: "", cashAssetId: "" },
  fixed = false,
  currency: string | null = "SGD",
  accountNumber?: string,
): ReturnType<typeof render> =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <Picker
        accounts={accounts}
        start={start}
        fixed={fixed}
        currency={currency}
        accountNumber={accountNumber}
      />
    </SWRConfig>,
  )
const choose = (): void => {
  fireEvent.change(screen.getByLabelText("Account"), {
    target: { value: "bank1" },
  })
}
const options = (label: string): Array<string | null> =>
  Array.from(screen.getByLabelText<HTMLSelectElement>(label).options).map(
    (o) => o.textContent,
  )

describe("BankAccountPicker", () => {
  beforeEach(() => {
    portfolios = [live]
    holders = []
    portfoliosFail = false
    holding = "known"
    created = []
    refusal = null
    told = []
    numbers = {}
    saved = []
    let savings: Record<string, Asset> = {}
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        saved.push({ url, ...JSON.parse(init.body as string) })
        return Promise.resolve({ ok: true, status: 204 })
      }
      if (url === "/api/assets/account-numbers")
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: numbers }),
        })
      if (init?.method === "POST") {
        const { data } = JSON.parse(init.body as string)
        created.push({ url, data })
        if (refusal)
          return Promise.resolve({
            ok: false,
            status: refusal.status,
            json: () => Promise.resolve({ message: refusal?.message }),
          })
        if (url === "/api/assets") {
          const [code] = Object.keys(data)
          savings = {
            [code]: makeAsset({ id: "made", code, name: data[code].name }),
          }
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ data: savings }),
          })
        }
        const made = makePortfolio({ id: "fresh", ...data[0] })
        portfolios = [...portfolios, made]
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: [made] }),
        })
      }
      if (url === accountsKey)
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: savings }),
        })
      const positions = url.includes("/positions")
      if (positions && holding === "pending") return new Promise(() => {})
      return Promise.resolve({
        ok: !(positions ? holding === "failed" : portfoliosFail),
        status: 500,
        json: () =>
          Promise.resolve({
            data: positions
              ? holders.map((portfolio) => ({ portfolio }))
              : portfolios,
          }),
      })
    }) as unknown as typeof fetch
  })

  it("offers the accounts in the currency asked for", () => {
    show()

    expect(options("Account")).toEqual([
      "Choose an account",
      "UOB: Cash Savings (SGD)",
    ])
  })

  it("says when there is no account in the currency", () => {
    show([overseas])

    expect(screen.getByText(/no bank account in SGD/)).toBeVisible()
    expect(screen.queryByLabelText("Account")).toBeNull()
  })

  it("takes the one portfolio in use, though another is archived", async () => {
    portfolios = [live, archived]
    show()
    choose()

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("live"),
    )
    expect(screen.queryByLabelText("Portfolio")).toBeNull()
  })

  it("takes the one portfolio holding the account without asking", async () => {
    portfolios = [live, other]
    holders = [other]
    show()
    choose()

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("other"),
    )
    expect(screen.queryByLabelText("Portfolio")).toBeNull()
  })

  it("asks among the portfolios holding the account when several do", async () => {
    const third = makePortfolio({ id: "third", code: "THIRD" })
    portfolios = [live, other, third]
    holders = [other, third]
    show()
    choose()

    expect(await screen.findByLabelText("Portfolio")).toHaveValue("")
    expect(options("Portfolio")).toEqual([
      "Select a portfolio...",
      expect.stringContaining("OTHER"),
      expect.stringContaining("THIRD"),
    ])
    expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull()
  })

  it("corrects an earlier choice of a portfolio that no longer holds the account", async () => {
    portfolios = [live, other]
    holders = [other]
    show(undefined, { portfolioId: "live", cashAssetId: "bank1" })

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("other"),
    )
  })

  it("offers no new portfolio to a user with one", async () => {
    show()
    choose()

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("live"),
    )
    expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull()
  })

  it("asks for the portfolio when only an archived one holds the account", async () => {
    portfolios = [live, other, archived]
    holders = [archived]
    show()
    choose()

    await waitFor(() => expect(options("Portfolio")).toHaveLength(3))
    expect(screen.getByLabelText("Portfolio")).toHaveValue("")
    expect(screen.queryByRole("option", { name: /OLD/ })).toBeNull()
  })

  it("takes no portfolio before it is known who holds the account", async () => {
    holding = "pending"
    show()
    choose()
    await act(async () => {})

    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("takes no portfolio when who holds the account cannot be looked up", async () => {
    holding = "failed"
    show()
    choose()

    expect(await screen.findByText(/Could not look up/)).toBeVisible()
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
  })

  it("shows a recorded statement's account whatever its currency, without looking up who holds it", async () => {
    show([overseas], { portfolioId: "live", cashAssetId: "bank2" }, true)

    expect(screen.getByLabelText("Account")).toHaveValue("bank2")
    await act(async () => {})
    expect(global.fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/positions"),
      expect.anything(),
    )
  })

  it("still names a recorded statement's portfolio once it is archived", async () => {
    portfolios = [live, archived]
    show(undefined, { portfolioId: "old", cashAssetId: "bank1" }, true)

    expect(await screen.findByLabelText("Portfolio")).toHaveValue("old")
    expect(screen.getByLabelText("Account")).toBeDisabled()
  })

  it("says to add a portfolio when there is none", async () => {
    portfolios = []
    show()

    expect(await screen.findByText("You have no portfolio yet.")).toBeVisible()
  })

  const press = (name: string): void => {
    fireEvent.click(screen.getByRole("button", { name }))
  }
  const typeName = (name: string): void => {
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } })
  }

  it("creates the account that is missing, in the statement's currency, and chooses it", async () => {
    show([overseas])
    press("New account")

    expect(screen.getByLabelText("Name")).toHaveValue("UOB 1234")
    expect(screen.getByText("Currency: SGD")).toBeVisible()
    typeName(" Main Savings ")
    press("Create")

    expect(await screen.findByLabelText("Account")).toHaveValue("made")
    expect(options("Account")).toContain("Main Savings (SGD)")
    expect(created).toEqual([
      {
        url: "/api/assets",
        data: {
          "MAIN-SAVINGS": {
            market: "PRIVATE",
            code: "MAIN-SAVINGS",
            name: "Main Savings",
            currency: "SGD",
            category: "ACCOUNT",
            owner: "",
          },
        },
      },
    ])
    // Nobody holds it, so it goes to the one portfolio in use.
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("live"),
    )
  })

  it("says the statement's currency is that of an account created when none was read", async () => {
    show([], undefined, false, null)
    await screen.findByText("You have no bank account yet.")
    press("New account")
    press("Create")

    await waitFor(() => expect(told).toEqual(["USD"]))
  })

  it("keeps what was typed and says why when the account is refused", async () => {
    const inUse =
      "You already have an asset with the code RAINY-DAY. Use another name or code."
    refusal = { status: 409, message: inUse }
    show()
    press("New account")
    typeName("Rainy day")
    press("Create")

    expect(await screen.findByRole("alert")).toHaveTextContent(inUse)
    expect(screen.getByLabelText("Name")).toHaveValue("Rainy day")
    expect(screen.getByTestId("account")).toBeEmptyDOMElement()

    press("Cancel")
    expect(screen.queryByLabelText("Name")).toBeNull()
  })

  describe("when the statement prints its account's number", () => {
    const PRINTED = "000-123456-7"
    const showNumbered = (
      currency: string | null = "SGD",
      accounts?: SpendAccount[],
    ): ReturnType<typeof render> =>
      show(accounts, undefined, false, currency, PRINTED)

    it("chooses the account that has it, however it is spaced, and lets the user choose another", async () => {
      numbers = { bank1: "000 1234567" }
      const spare = { id: "bank3", name: "Spare", currency: "SGD" }
      showNumbered("SGD", [everyday, spare])

      await waitFor(() =>
        expect(screen.getByLabelText("Account")).toHaveValue("bank1"),
      )
      expect(
        screen.queryByText(/Account number|This statement is of/),
      ).toBeNull()

      fireEvent.change(screen.getByLabelText("Account"), {
        target: { value: "bank3" },
      })
      await act(async () => {})
      expect(screen.getByLabelText("Account")).toHaveValue("bank3")
    })

    it("tells the currency of the account it chooses when none was read", async () => {
      numbers = { bank2: PRINTED }
      showNumbered(null)

      await waitFor(() => expect(told).toEqual(["USD"]))
    })

    it("chooses none when accounts in two currencies have it", async () => {
      numbers = { bank1: PRINTED, bank2: PRINTED }
      showNumbered(null)
      await act(async () => {})

      expect(screen.getByLabelText("Account")).toHaveValue("")
    })

    it("says it is to be kept with an account that has none", async () => {
      showNumbered()
      await act(async () => {})
      choose()

      expect(
        await screen.findByText(/000-123456-7 is kept with this account/),
      ).toBeVisible()
      expect(saved).toEqual([])
    })

    it("warns when the account chosen has another", async () => {
      numbers = { bank1: "000-999999-9" }
      showNumbered()
      await act(async () => {})
      choose()

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /of account 000-123456-7, but this account is 000-999999-9/,
      )
    })

    it("keeps it with the account created for the statement", async () => {
      showNumbered("SGD", [overseas])
      await act(async () => {})
      press("New account")
      expect(screen.getByText(/000-123456-7 is kept with it/)).toBeVisible()
      press("Create")

      expect(await screen.findByLabelText("Account")).toHaveValue("made")
      expect(saved).toEqual([
        { url: "/api/assets/made/account-number", accountNumber: PRINTED },
      ])
    })
  })

  it("creates a portfolio for an account that none holds, and chooses it", async () => {
    portfolios = [live, other]
    show()
    expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull()
    choose()
    await screen.findByRole("button", { name: "New portfolio" })
    press("New portfolio")
    typeName("Live")
    press("Create")

    await waitFor(() =>
      expect(screen.getByLabelText("Portfolio")).toHaveValue("fresh"),
    )
    expect(screen.getByTestId("account")).toHaveTextContent("bank1")
    // LIVE is in use.
    expect(created).toEqual([
      {
        url: "/api/portfolios",
        data: [{ code: "LIVE-2", name: "Live", currency: "SGD", base: "SGD" }],
      },
    ])
  })

  it("offers no new portfolio for an account that one holds", async () => {
    portfolios = [live, other]
    holders = [other]
    show()
    choose()

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("other"),
    )
    expect(screen.queryByRole("button", { name: "New portfolio" })).toBeNull()
  })

  it("offers nothing new for a recorded statement", async () => {
    show(undefined, { portfolioId: "live", cashAssetId: "bank1" }, true)
    await act(async () => {})

    expect(screen.queryByRole("button", { name: /New/ })).toBeNull()
  })

  it("says when the portfolios cannot be looked up", async () => {
    portfoliosFail = true
    show()

    expect(
      await screen.findByText(/Could not look up your portfolios/),
    ).toBeVisible()
  })
})
