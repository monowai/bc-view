import { NO_INSTITUTION } from "@lib/assets/institutions"
import {
  assetsToConfirm,
  changedAssetIds,
  clearTick,
  dueLabel,
  hideZeroBalanceAccounts,
  institutionOf,
  lastValued,
  saveReady,
  saveValues,
  staleWindowText,
  toggleTick,
  valuationFundIds,
  valuationHoldings,
  type ValuesSaveDeps,
} from "@lib/assets/valuations"
import type { BalanceChange, BalanceRow } from "@lib/assets/balanceChanges"
import type { PriceChange } from "@lib/assets/priceChanges"
import { formatDate } from "@lib/formatters"
import {
  makeAssetValuation,
  makeAssetValuations,
  makeUnplacedValuation,
} from "@test-fixtures/institution"
import { makePortfolio } from "@test-fixtures/portfolio"

const savings = makeAssetValuation()
const fund = makeUnplacedValuation()
const cheque = makeAssetValuation({ assetId: "a3", name: "Cheque" })
const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
const kids = makePortfolio({ id: "pf-kids", code: "KIDS", name: "Kids" })

const balanceChange = (assetId: string, portfolio = core): BalanceChange => ({
  row: {
    key: `${assetId}:${portfolio.id}`,
    account: { id: assetId, name: assetId, currency: "SGD" },
    portfolio,
    currency: "SGD",
    balance: 100,
  },
  adjustment: { type: "DEPOSIT", amount: 5, newBalance: 105 },
  options: [],
  type: "DEPOSIT",
})
const priceChange = (assetId: string): PriceChange => ({
  assetId,
  price: 2.5,
  date: "2026-01-01",
})
const ids = (...assetIds: string[]): Set<string> => new Set(assetIds)

describe("what a row says", () => {
  it("shows the day an asset was last valued, or never", () => {
    expect(lastValued(savings)).toBe(formatDate("2026-11-01"))
    expect(lastValued(fund)).toBe("never")
  })

  it("names an asset's institution as svc-data sent it, or says it has none", () => {
    expect(institutionOf(savings)).toBe("Example Bank")
    expect(institutionOf(fund)).toBe(NO_INSTITUTION)
  })

  it("says how many are due, or that all are up to date", () => {
    expect(dueLabel(2)).toBe("2 due")
    expect(dueLabel(0)).toBe("Up to date")
  })

  it("states the window svc-data is using", () => {
    expect(staleWindowText(30)).toBe(
      "A value is due a fresh look after 30 days.",
    )
    expect(staleWindowText(1)).toBe("A value is due a fresh look after 1 day.")
  })
})

describe("which assets are loaded", () => {
  const assets = [savings, fund]

  it("reads where every asset is held, funds as well as accounts, in its own currency", () => {
    expect(valuationHoldings(assets)).toEqual([
      { id: "a1", name: "Everyday savings", currency: "SGD" },
      { id: "a2", name: "Example fund", currency: "USD" },
    ])
  })

  it("reads mutual funds as priced assets", () => {
    expect(valuationFundIds(assets)).toEqual(["a2"])
  })
})

describe("changedAssetIds", () => {
  it("holds each asset with a changed balance or price, once", () => {
    expect(
      changedAssetIds(
        [balanceChange("a1", core), balanceChange("a1", kids)],
        [priceChange("a2")],
      ),
    ).toEqual(ids("a1", "a2"))
  })

  it("is empty when nothing changed", () => {
    expect(changedAssetIds([], [])).toEqual(ids())
  })
})

describe("the No change tick", () => {
  it("ticks an asset, and unticks it when toggled again", () => {
    const ticked = toggleTick(ids(), "a1", ids())
    expect(ticked).toEqual(ids("a1"))
    expect(toggleTick(ticked, "a1", ids())).toEqual(ids())
  })

  it("does not tick an asset whose value was changed", () => {
    expect(toggleTick(ids(), "a1", ids("a1"))).toEqual(ids())
  })

  it("is cleared by an edit to that asset, and to no other", () => {
    expect(clearTick(ids("a1", "a3"), "a1")).toEqual(ids("a3"))
  })

  it("leaves the ticks alone when the edited asset was not ticked", () => {
    const ticked = ids("a3")
    expect(clearTick(ticked, "a1")).toBe(ticked)
  })
})

describe("saveReady", () => {
  const assets = [savings, cheque, fund]

  it("is not ready when no row is changed or ticked", () => {
    expect(saveReady(assets, ids(), ids(), true, true)).toBe(false)
  })

  it("is ready with one changed row", () => {
    expect(saveReady(assets, ids("a1"), ids(), true, true)).toBe(true)
  })

  it("is ready with one ticked row", () => {
    expect(saveReady(assets, ids(), ids("a2"), true, true)).toBe(true)
  })

  it("ignores a change or tick on an asset that is not on show", () => {
    expect(saveReady([savings], ids("a3"), ids("a2"), true, true)).toBe(false)
  })

  it("waits for where the assets are held", () => {
    expect(saveReady(assets, ids("a1"), ids(), false, true)).toBe(false)
  })

  it("waits for the prices when a fund is on show, and only then", () => {
    expect(saveReady(assets, ids("a1"), ids(), true, false)).toBe(false)
    expect(saveReady([savings, cheque], ids("a1"), ids(), true, false)).toBe(
      true,
    )
  })
})

describe("assetsToConfirm", () => {
  const assets = [fund, savings, cheque]

  it("confirms a changed asset whose writes landed and a ticked one, in list order", () => {
    expect(assetsToConfirm(assets, ids("a3"), ids(), ids("a2"))).toEqual([
      "a2",
      "a3",
    ])
  })

  it("never confirms an asset that was neither changed nor ticked", () => {
    expect(assetsToConfirm(assets, ids(), ids(), ids())).toEqual([])
    expect(assetsToConfirm(assets, ids("a1"), ids(), ids())).toEqual(["a1"])
  })

  it("never confirms an asset with a failed write, even when it is ticked", () => {
    expect(
      assetsToConfirm(assets, ids("a1", "a3"), ids("a1"), ids("a1")),
    ).toEqual(["a3"])
  })

  it("never confirms an asset that is not on show", () => {
    expect(assetsToConfirm([savings], ids("a3"), ids(), ids("a2"))).toEqual([])
  })
})

describe("saveValues", () => {
  const placedFund = makeUnplacedValuation({ assetId: "f1", name: "Bank fund" })
  const assets = [savings, cheque, placedFund]
  const confirmed = makeAssetValuations({ dueCount: 0 })

  const deps = (overrides: Partial<ValuesSaveDeps> = {}): ValuesSaveDeps => ({
    saveBalances: jest.fn().mockResolvedValue(undefined),
    savePrices: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue(confirmed),
    today: "2026-12-17",
    ...overrides,
  })

  it("writes and confirms nothing when nothing was changed or ticked", async () => {
    const d = deps()
    const result = await saveValues(assets, [], [], ids(), d)
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result).toEqual({ errors: [], confirmedCount: 0, wrote: false })
  })

  it("confirms a ticked asset without writing anything", async () => {
    const d = deps()
    const result = await saveValues(assets, [], [], ids("a3"), d)
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
    expect(d.confirm).toHaveBeenCalledWith(["a3"])
    expect(result).toEqual({ errors: [], confirmedCount: 1, wrote: false })
  })

  it("saves balances and prices, the prices dated today, then confirms only what was touched", async () => {
    const order: string[] = []
    const d = deps({
      saveBalances: jest.fn(() => {
        order.push("balances")
        return Promise.resolve()
      }),
      savePrices: jest.fn(() => {
        order.push("prices")
        return Promise.resolve()
      }),
      confirm: jest.fn(() => {
        order.push("confirm")
        return Promise.resolve(confirmed)
      }),
    })
    const balance = balanceChange("a1")
    const result = await saveValues(
      assets,
      [balance],
      [priceChange("f1")],
      ids(),
      d,
    )
    expect(order).toEqual(["balances", "prices", "confirm"])
    expect(d.saveBalances).toHaveBeenCalledWith([balance])
    expect(d.savePrices).toHaveBeenCalledWith(
      [{ assetId: "f1", price: 2.5, date: "2026-12-17" }],
      expect.any(Function),
    )
    // Cheque was left alone, so it is not confirmed.
    expect(d.confirm).toHaveBeenCalledWith(["a1", "f1"])
    expect(result).toEqual({ errors: [], confirmedCount: 2, wrote: true })
  })

  it("names a fund by its name when its price fails", async () => {
    const d = deps()
    await saveValues(assets, [], [priceChange("f1")], ids(), d)
    const nameOf = (d.savePrices as jest.Mock).mock.calls[0][1]
    expect(nameOf("f1")).toBe("Bank fund")
  })

  it("leaves out the changes and ticks of an asset that is not on show", async () => {
    const d = deps()
    await saveValues(
      assets,
      [balanceChange("hidden")],
      [priceChange("other-fund")],
      ids("hidden"),
      d,
    )
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
    expect(d.confirm).not.toHaveBeenCalled()
  })

  it("does not confirm an account whose balance failed, and still confirms the rest", async () => {
    const d = deps({
      saveBalances: jest
        .fn()
        .mockRejectedValue(new Error("Failed to set balances in Core")),
    })
    const result = await saveValues(
      assets,
      [balanceChange("a1")],
      [priceChange("f1")],
      ids("a3"),
      d,
    )
    expect(d.confirm).toHaveBeenCalledWith(["a3", "f1"])
    expect(result).toEqual({
      errors: ["Failed to set balances in Core"],
      confirmedCount: 2,
      wrote: true,
    })
  })

  it("does not confirm an account that failed in one portfolio though it saved in another", async () => {
    const saveBalances = jest.fn((changes: BalanceChange[]) =>
      changes[0].row.portfolio.id === "pf-kids"
        ? Promise.reject(new Error("Failed to set balances in Kids"))
        : Promise.resolve(),
    )
    const d = deps({ saveBalances })
    await saveValues(
      assets,
      [
        balanceChange("a1", core),
        balanceChange("a1", kids),
        balanceChange("a3", core),
      ],
      [],
      ids(),
      d,
    )
    // One request per portfolio, so one portfolio's failure is known on its own.
    expect(saveBalances).toHaveBeenCalledTimes(2)
    expect(d.confirm).toHaveBeenCalledWith(["a3"])
  })

  it("does not confirm a fund whose price failed, and still writes the others", async () => {
    const other = makeUnplacedValuation({ assetId: "f2", name: "Other fund" })
    const savePrices = jest.fn((changes: PriceChange[]) =>
      changes[0].assetId === "f1"
        ? Promise.reject(new Error("Failed to save the price for Bank fund"))
        : Promise.resolve(),
    )
    const d = deps({ savePrices })
    const result = await saveValues(
      [placedFund, other],
      [],
      [priceChange("f1"), priceChange("f2")],
      ids(),
      d,
    )
    expect(savePrices).toHaveBeenCalledTimes(2)
    expect(d.confirm).toHaveBeenCalledWith(["f2"])
    expect(result.errors).toEqual(["Failed to save the price for Bank fund"])
  })

  it("confirms nothing when every write failed", async () => {
    const d = deps({
      saveBalances: jest.fn().mockRejectedValue(new Error("nope")),
    })
    const result = await saveValues(assets, [balanceChange("a1")], [], ids(), d)
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result).toEqual({ errors: ["nope"], confirmedCount: 0, wrote: true })
  })

  it("reports a failed confirm; what was written stays written", async () => {
    const d = deps({
      confirm: jest.fn().mockRejectedValue(new Error("svc-data is down")),
    })
    const result = await saveValues(assets, [balanceChange("a1")], [], ids(), d)
    expect(result).toEqual({
      errors: ["Could not mark the assets as checked: svc-data is down"],
      confirmedCount: 0,
      wrote: true,
    })
  })
})

describe("hideZeroBalanceAccounts", () => {
  const other = makePortfolio({ id: "pf-other", code: "OTHER", name: "Other" })
  const rowOf = (
    assetId: string,
    balance: number,
    portfolio = core,
  ): BalanceRow => ({
    key: `${assetId}:${portfolio.id}`,
    account: { id: assetId, name: assetId, currency: "SGD" },
    portfolio,
    currency: "SGD",
    balance,
  })
  const idsOf = (assets: { assetId: string }[]): string[] =>
    assets.map((a) => a.assetId)

  it("hides an account whose loaded balance is zero and counts it", () => {
    const result = hideZeroBalanceAccounts(
      [savings, cheque],
      [rowOf("a1", 0), rowOf("a3", 40)],
    )
    expect(idsOf(result.assets)).toEqual(["a3"])
    expect(result.hiddenCount).toBe(1)
  })

  it("keeps an account with a balance, whatever its sign", () => {
    const assets = [savings, cheque]
    const result = hideZeroBalanceAccounts(assets, [
      rowOf("a1", 0.01),
      rowOf("a3", -5),
    ])
    expect(result.assets).toEqual(assets)
    expect(result.hiddenCount).toBe(0)
  })

  it("never hides a fund, even when no portfolio holds a unit of it", () => {
    const result = hideZeroBalanceAccounts([fund], [rowOf(fund.assetId, 0)])
    expect(idsOf(result.assets)).toEqual([fund.assetId])
    expect(result.hiddenCount).toBe(0)
  })

  it("hides nothing while the balances have not loaded or failed to load", () => {
    const assets = [savings, cheque, fund]
    const result = hideZeroBalanceAccounts(assets, undefined)
    expect(result.assets).toEqual(assets)
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps an account that no portfolio holds: no balance is not a zero balance", () => {
    const result = hideZeroBalanceAccounts([savings], [])
    expect(idsOf(result.assets)).toEqual(["a1"])
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps an account held in two portfolios unless both balances are zero", () => {
    const result = hideZeroBalanceAccounts(
      [savings, cheque],
      [
        rowOf("a1", 0),
        rowOf("a1", 10, other),
        rowOf("a3", 0),
        rowOf("a3", 0, other),
      ],
    )
    expect(idsOf(result.assets)).toEqual(["a1"])
    expect(result.hiddenCount).toBe(1)
  })

  it("keeps what is left in the order it arrived", () => {
    const result = hideZeroBalanceAccounts(
      [fund, cheque, savings],
      [rowOf("a3", 0), rowOf("a1", 5)],
    )
    expect(idsOf(result.assets)).toEqual(["a2", "a1"])
  })
})
