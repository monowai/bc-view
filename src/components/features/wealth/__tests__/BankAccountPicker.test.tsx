import React from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import "@testing-library/jest-dom"
import BankAccountPicker from "../BankAccountPicker"
import type { SpendAccount } from "../useSpendLog"
import type { SpendAccountRef } from "types/independence"
import type { Portfolio } from "types/beancounter"
import { makePortfolio } from "@test-fixtures/beancounter"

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

function Picker({
  accounts,
  start,
  fixed,
}: {
  accounts: SpendAccount[]
  start: SpendAccountRef
  fixed: boolean
}): React.ReactElement {
  const [value, setValue] = React.useState(start)
  return (
    <>
      <BankAccountPicker
        accounts={accounts}
        currency="SGD"
        value={value}
        fixed={fixed}
        onChange={setValue}
      />
      <output>{value.portfolioId}</output>
    </>
  )
}
const show = (
  accounts: SpendAccount[] = [everyday, overseas],
  start: SpendAccountRef = { portfolioId: "", cashAssetId: "" },
  fixed = false,
): ReturnType<typeof render> =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <Picker accounts={accounts} start={start} fixed={fixed} />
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
    global.fetch = jest.fn((url: string) => {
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

  it("takes the portfolio holding the account, and offers no other", async () => {
    portfolios = [live, other]
    holders = [other]
    show()
    choose()

    await waitFor(() =>
      expect(screen.getByLabelText("Portfolio")).toHaveValue("other"),
    )
    expect(options("Portfolio")).toEqual([
      "Select a portfolio...",
      expect.stringContaining("OTHER"),
    ])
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

    expect(await screen.findByText("Add a portfolio first.")).toBeVisible()
  })

  it("says when the portfolios cannot be looked up", async () => {
    portfoliosFail = true
    show()

    expect(
      await screen.findByText(/Could not look up your portfolios/),
    ).toBeVisible()
  })
})
