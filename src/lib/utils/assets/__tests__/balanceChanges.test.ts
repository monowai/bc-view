import React from "react"
import { renderHook, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"
import {
  BalanceAccount,
  BalanceRow,
  balanceChanges,
  saveBalanceChanges,
  shownBalanceRows,
  useBalanceRows,
} from "../balanceChanges"
import { createTrns } from "@utils/api/client/trns"
import { makePortfolio } from "@test-fixtures/portfolio"

jest.mock("@utils/api/client/trns", () => ({ createTrns: jest.fn() }))

const jsonResponse = (status: number, body: unknown): Response =>
  ({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  }) as unknown as Response

const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
const row = (id: string, balance: number): BalanceRow => ({
  key: `${id}:pf-core`,
  account: { id, name: id, currency: "NZD" },
  portfolio: core,
  currency: "NZD",
  balance,
})

describe("balanceChanges", () => {
  const rows = [row("a", 100), row("b", 20)]

  it("has no change for a row never edited", () => {
    expect(balanceChanges(rows, {})).toEqual([])
  })

  it("has no change for a row whose new balance equals its current one", () => {
    expect(
      balanceChanges(rows, {
        "a:pf-core": { target: "100", chosenType: null },
      }),
    ).toEqual([])
  })

  it("has no change for a cleared input", () => {
    expect(
      balanceChanges(rows, { "a:pf-core": { target: "", chosenType: null } }),
    ).toEqual([])
  })

  it("moves an increase in as a deposit unless income is chosen", () => {
    const [deposit] = balanceChanges(rows, {
      "a:pf-core": { target: "155.2", chosenType: null },
    })
    expect(deposit.row.key).toBe("a:pf-core")
    expect(deposit.type).toBe("DEPOSIT")
    expect(deposit.adjustment.amount).toBe(55.2)

    const [income] = balanceChanges(rows, {
      "a:pf-core": { target: "155.2", chosenType: "INCOME" },
    })
    expect(income.type).toBe("INCOME")
  })

  it("moves a decrease out as a withdrawal", () => {
    const [change] = balanceChanges(rows, {
      "b:pf-core": { target: "15", chosenType: null },
    })
    expect(change.type).toBe("WITHDRAWAL")
    expect(change.adjustment.amount).toBe(5)
  })
})

describe("shownBalanceRows", () => {
  const rows = [row("a", 100), row("z", 0)]

  it("hides zero balances unless asked or edited", () => {
    expect(shownBalanceRows(rows, {}, false).map((r) => r.key)).toEqual([
      "a:pf-core",
    ])
    expect(shownBalanceRows(rows, {}, true)).toHaveLength(2)
    expect(
      shownBalanceRows(
        rows,
        { "z:pf-core": { target: "5", chosenType: null } },
        false,
      ),
    ).toHaveLength(2)
  })
})

describe("saveBalanceChanges", () => {
  it("names the portfolio whose post failed, with the server's reason", async () => {
    jest
      .mocked(createTrns)
      .mockResolvedValue(jsonResponse(400, { message: "Closed" }))
    await expect(
      saveBalanceChanges(
        balanceChanges([row("a", 100)], {
          "a:pf-core": { target: "150", chosenType: null },
        }),
      ),
    ).rejects.toThrow("Failed to set balances in Core: Closed")
  })
})

describe("useBalanceRows", () => {
  const wrapper = ({
    children,
  }: {
    children: React.ReactNode
  }): React.ReactElement =>
    React.createElement(
      SWRConfig,
      { value: { provider: () => new Map(), dedupingInterval: 0 } },
      children,
    )

  it("rereads the rows when an account's currency changes", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse(200, { data: [{ portfolio: core, balance: 10 }] }),
      )
    const { result, rerender } = renderHook(
      ({ accounts }: { accounts: BalanceAccount[] }) =>
        useBalanceRows(accounts),
      {
        wrapper,
        initialProps: { accounts: [{ id: "a1", name: "a1", currency: "NZD" }] },
      },
    )
    await waitFor(() =>
      expect(result.current.loaded?.rows[0].currency).toBe("NZD"),
    )

    rerender({ accounts: [{ id: "a1", name: "a1", currency: "USD" }] })

    await waitFor(() =>
      expect(result.current.loaded?.rows[0].currency).toBe("USD"),
    )
  })
})
