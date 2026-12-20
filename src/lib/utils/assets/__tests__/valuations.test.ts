import {
  assetsToConfirm,
  enteredAssetIds,
  dueLabel,
  changesOnShow,
  groupsToggleText,
  groupToggled,
  groupsAllSet,
  groupsOpen,
  hiddenBalancesText,
  hideZeroBalances,
  lastValued,
  ownPortfolioRows,
  saveReady,
  saveValues,
  staleWindowText,
  takesBalance,
  takesBuckets,
  takesPrice,
  valuationFundIds,
  valuationGroups,
  valuationHoldings,
  type ValuesSaveDeps,
  type Neighbours,
  neighbours,
  orderWith,
} from "@lib/assets/valuations"
import type {
  BalanceChange,
  BalanceRow,
  UnitChange,
} from "@lib/assets/balanceChanges"
import type { PriceChange } from "@lib/assets/priceChanges"
import type { AssetValuation } from "types/beancounter"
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

describe("how a row takes its value", () => {
  const pension = makeAssetValuation({ assetId: "a5", category: "POLICY" })
  const cpf = makeAssetValuation({
    assetId: "a6",
    category: "POLICY",
    entry: "EDIT",
  })

  it("takes a retirement fund entered as a value as a balance, like an account", () => {
    expect(takesBalance(pension)).toBe(true)
    expect(takesBuckets(pension)).toBe(false)
    expect(takesPrice(pension)).toBe(false)
    expect(takesBalance(savings)).toBe(true)
  })

  it("takes a bucketed fund through its buckets, never as one balance or price", () => {
    expect(takesBuckets(cpf)).toBe(true)
    expect(takesBalance(cpf)).toBe(false)
    expect(takesPrice(cpf)).toBe(false)
  })

  it("goes by svc-data's entry, not the category", () => {
    expect(takesBuckets({ ...savings, entry: "EDIT" })).toBe(true)
    expect(takesBalance({ ...savings, entry: "EDIT" })).toBe(false)
  })

  it("never hides a bucketed fund's zero balance", () => {
    const row: BalanceRow = {
      key: "a6:pf-core",
      account: { id: "a6", name: "CPF", currency: "SGD" },
      portfolio: core,
      currency: "SGD",
      balance: 0,
    }
    expect(hideZeroBalances([cpf], [row]).rows).toEqual([row])
  })
})

describe("what a row says", () => {
  it("shows the day an asset was last valued, or never", () => {
    expect(lastValued(savings)).toBe(formatDate("2026-11-01"))
    expect(lastValued(fund)).toBe("never")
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

describe("enteredAssetIds", () => {
  const row = (assetId: string, portfolio = core): BalanceRow => ({
    key: `${assetId}:${portfolio.id}`,
    account: { id: assetId, name: assetId, currency: "SGD" },
    portfolio,
    currency: "SGD",
    balance: 100,
  })
  const rows = [row("a1"), row("a1", kids), row("a3")]
  const typed = (target: string): { target: string; chosenType: null } => ({
    target,
    chosenType: null,
  })
  const price = (value: number | ""): { price: number | ""; date: string } => ({
    price: value,
    date: "2026-01-01",
  })

  it("holds an account whose input has a value, changed or not", () => {
    expect(
      enteredAssetIds(
        rows,
        { "a1:pf-core": typed("100"), "a3:pf-core": typed("55") },
        {},
      ),
    ).toEqual(ids("a1", "a3"))
  })

  it("holds an account entered in any one of its portfolios, and takes zero for a value", () => {
    expect(enteredAssetIds(rows, { "a1:pf-kids": typed("0") }, {})).toEqual(
      ids("a1"),
    )
  })

  it("leaves out an account never typed into, or typed into and cleared", () => {
    expect(enteredAssetIds(rows, { "a1:pf-core": typed("") }, {})).toEqual(
      ids(),
    )
  })

  it("ignores what was typed against a row that is no longer loaded", () => {
    expect(enteredAssetIds(rows, { "gone:pf-core": typed("5") }, {})).toEqual(
      ids(),
    )
  })

  it("holds a fund given a price above zero, changed or not", () => {
    expect(enteredAssetIds([], {}, { a2: price(1.5) })).toEqual(ids("a2"))
  })

  it("leaves out a fund with a cleared price, or one that is not above zero", () => {
    expect(
      enteredAssetIds([], {}, { a2: price(""), f1: price(0), f2: price(-1) }),
    ).toEqual(ids())
  })
})

describe("saveReady", () => {
  const assets = [savings, cheque, fund]

  it("is not ready when no row holds a value", () => {
    expect(saveReady(assets, ids(), true, true)).toBe(false)
  })

  it("is ready with one row entered", () => {
    expect(saveReady(assets, ids("a1"), true, true)).toBe(true)
  })

  it("ignores a value on an asset that is not on show", () => {
    expect(saveReady([savings], ids("a3"), true, true)).toBe(false)
  })

  it("waits for where the assets are held", () => {
    expect(saveReady(assets, ids("a1"), false, true)).toBe(false)
  })

  it("waits for the prices when a fund is on show, and only then", () => {
    expect(saveReady(assets, ids("a1"), true, false)).toBe(false)
    expect(saveReady([savings, cheque], ids("a1"), true, false)).toBe(true)
  })
})

describe("assetsToConfirm", () => {
  const assets = [fund, savings, cheque]

  it("confirms each asset with a value entered, in list order", () => {
    expect(assetsToConfirm(assets, ids("a3", "a2"), ids())).toEqual([
      "a2",
      "a3",
    ])
  })

  it("never confirms an asset left empty", () => {
    expect(assetsToConfirm(assets, ids(), ids())).toEqual([])
    expect(assetsToConfirm(assets, ids("a1"), ids())).toEqual(["a1"])
  })

  it("never confirms an asset with a failed write", () => {
    expect(assetsToConfirm(assets, ids("a1", "a3"), ids("a1"))).toEqual(["a3"])
  })

  it("never confirms an asset that is not on show", () => {
    expect(assetsToConfirm([savings], ids("a3", "a2"), ids())).toEqual([])
  })
})

describe("saveValues", () => {
  const placedFund = makeUnplacedValuation({ assetId: "f1", name: "Bank fund" })
  const assets = [savings, cheque, placedFund]
  const confirmed = makeAssetValuations({ dueCount: 0 })

  const deps = (overrides: Partial<ValuesSaveDeps> = {}): ValuesSaveDeps => ({
    saveBalances: jest.fn().mockResolvedValue(undefined),
    saveUnits: jest.fn().mockResolvedValue(undefined),
    savePrices: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue(confirmed),
    today: "2026-12-17",
    ...overrides,
  })

  it("writes no units for a fund with no price, and leaves it unconfirmed", async () => {
    const d = deps()
    const unpriced: UnitChange = {
      row: { ...balanceChange("f1").row },
      quantity: 10,
      type: "ADD",
      price: 0,
    }
    const result = await saveValues(assets, [], [], [unpriced], ids("f1"), d)
    expect(d.saveUnits).not.toHaveBeenCalled()
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result.errors).toEqual([
      "Bank fund has no price: enter one to change its units",
    ])
    expect(result.wrote).toBe(false)
  })

  it("writes and confirms nothing when no row holds a value", async () => {
    const d = deps()
    const result = await saveValues(assets, [], [], [], ids(), d)
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result).toEqual({ errors: [], confirmedCount: 0, wrote: false })
  })

  it("confirms an asset entered unchanged without writing anything", async () => {
    const d = deps()
    const result = await saveValues(assets, [], [], [], ids("a3"), d)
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
      [],
      ids("a1", "f1"),
      d,
    )
    expect(order).toEqual(["balances", "prices", "confirm"])
    expect(d.saveBalances).toHaveBeenCalledWith([balance])
    expect(d.savePrices).toHaveBeenCalledWith(
      [{ assetId: "f1", price: 2.5, date: "2026-12-17" }],
      expect.any(Function),
    )
    // Cheque was left empty, so it is not confirmed.
    expect(d.confirm).toHaveBeenCalledWith(["a1", "f1"])
    expect(result).toEqual({ errors: [], confirmedCount: 2, wrote: true })
  })

  it("names a fund by its name when its price fails", async () => {
    const d = deps()
    await saveValues(assets, [], [priceChange("f1")], [], ids("f1"), d)
    const nameOf = (d.savePrices as jest.Mock).mock.calls[0][1]
    expect(nameOf("f1")).toBe("Bank fund")
  })

  it("leaves out the changes and values of an asset that is not on show", async () => {
    const d = deps()
    await saveValues(
      assets,
      [balanceChange("hidden")],
      [priceChange("other-fund")],
      [],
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
      [],
      ids("a1", "a3", "f1"),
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
      [],
      ids("a1", "a3"),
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
      [],
      ids("f1", "f2"),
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
    const result = await saveValues(
      assets,
      [balanceChange("a1")],
      [],
      [],
      ids("a1"),
      d,
    )
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result).toEqual({ errors: ["nope"], confirmedCount: 0, wrote: true })
  })

  it("reports a failed confirm; what was written stays written", async () => {
    const d = deps({
      confirm: jest.fn().mockRejectedValue(new Error("svc-data is down")),
    })
    const result = await saveValues(
      assets,
      [balanceChange("a1")],
      [],
      [],
      ids("a1"),
      d,
    )
    expect(result).toEqual({
      errors: ["Could not mark the assets as checked: svc-data is down"],
      confirmedCount: 0,
      wrote: true,
    })
  })
})

describe("ownPortfolioRows", () => {
  const managed = makePortfolio({ id: "pf-managed", name: "Managed" })
  const rowOf = (assetId: string, portfolio = core): BalanceRow => ({
    key: `${assetId}:${portfolio.id}`,
    account: { id: assetId, name: assetId, currency: "SGD" },
    portfolio,
    currency: "SGD",
    balance: 10,
  })
  const keysOf = (rows: BalanceRow[] | undefined): string[] | undefined =>
    rows?.map((r) => r.key)

  it("keeps only the rows in a portfolio svc-data lists for the asset", () => {
    const rows = [
      rowOf("a1"),
      rowOf("a1", managed),
      rowOf("a2", managed),
      rowOf("a2"),
    ]
    expect(keysOf(ownPortfolioRows([savings, fund], rows))).toEqual([
      "a1:pf-core",
      "a2:pf-core",
    ])
  })

  it("reads each asset's own list, not one list for all", () => {
    const both = { ...savings, portfolioIds: ["pf-core", "pf-kids"] }
    const rows = [rowOf("a1", kids), rowOf("a3", kids), rowOf("a3")]
    expect(keysOf(ownPortfolioRows([both, cheque], rows))).toEqual([
      "a1:pf-kids",
      "a3:pf-core",
    ])
  })

  it("leaves an asset with no row when none of its rows is in its list", () => {
    expect(ownPortfolioRows([savings], [rowOf("a1", managed)])).toEqual([])
    expect(
      ownPortfolioRows([{ ...savings, portfolioIds: [] }], [rowOf("a1")]),
    ).toEqual([])
  })

  it("drops a row for an asset that is not listed", () => {
    expect(ownPortfolioRows([savings], [rowOf("elsewhere")])).toEqual([])
  })

  it("stays unloaded while the rows have not loaded", () => {
    expect(ownPortfolioRows([savings], undefined)).toBeUndefined()
  })
})

describe("hideZeroBalances", () => {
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
  const keysOf = (rows: BalanceRow[] | undefined): string[] | undefined =>
    rows?.map((r) => r.key)

  it("hides each portfolio row whose loaded balance is zero, and counts the rows", () => {
    const result = hideZeroBalances(
      [savings, cheque],
      [
        rowOf("a1", 0),
        rowOf("a1", 10, other),
        rowOf("a1", 0, kids),
        rowOf("a3", 40),
      ],
    )
    expect(keysOf(result.rows)).toEqual(["a1:pf-other", "a3:pf-core"])
    expect(idsOf(result.assets)).toEqual(["a1", "a3"])
    expect(result.hiddenCount).toBe(2)
  })

  it("drops an account whose every row is hidden", () => {
    const result = hideZeroBalances(
      [savings, cheque],
      [rowOf("a1", 0), rowOf("a1", 0, other), rowOf("a3", 40)],
    )
    expect(idsOf(result.assets)).toEqual(["a3"])
    expect(keysOf(result.rows)).toEqual(["a3:pf-core"])
    expect(result.hiddenCount).toBe(2)
  })

  it("keeps a row with a balance, whatever its sign", () => {
    const assets = [savings, cheque]
    const rows = [rowOf("a1", 0.01), rowOf("a3", -5)]
    const result = hideZeroBalances(assets, rows)
    expect(result.assets).toEqual(assets)
    expect(result.rows).toEqual(rows)
    expect(result.hiddenCount).toBe(0)
  })

  it("never hides a fund or any of its rows, even one holding no units", () => {
    const rows = [rowOf(fund.assetId, 0), rowOf(fund.assetId, 5, other)]
    const result = hideZeroBalances([fund], rows)
    expect(idsOf(result.assets)).toEqual([fund.assetId])
    expect(result.rows).toEqual(rows)
    expect(result.hiddenCount).toBe(0)
  })

  it("hides nothing while the balances have not loaded or failed to load", () => {
    const assets = [savings, cheque, fund]
    const result = hideZeroBalances(assets, undefined)
    expect(result.assets).toEqual(assets)
    expect(result.rows).toBeUndefined()
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps an account that no portfolio holds: no balance is not a zero balance", () => {
    const result = hideZeroBalances([savings], [])
    expect(idsOf(result.assets)).toEqual(["a1"])
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps what is left in the order it arrived", () => {
    const result = hideZeroBalances(
      [fund, cheque, savings],
      [rowOf("a3", 0), rowOf("a1", 5)],
    )
    expect(idsOf(result.assets)).toEqual(["a2", "a1"])
  })
})

describe("hiddenBalancesText", () => {
  it("counts the hidden rows, in the singular and the plural", () => {
    expect(hiddenBalancesText(1)).toBe("1 zero balance is hidden")
    expect(hiddenBalancesText(3)).toBe("3 zero balances are hidden")
  })
})

describe("changesOnShow", () => {
  it("keeps only the changes to rows on show, so a hidden row is never written", () => {
    const shown = balanceChange("a1", core)
    const hidden = balanceChange("a1", kids)
    expect(changesOnShow([shown, hidden], [shown.row])).toEqual([shown])
    expect(changesOnShow([shown, hidden], undefined)).toEqual([])
  })
})

describe("valuationGroups", () => {
  const other = makeAssetValuation({
    assetId: "a4",
    name: "Term deposit",
    institutionId: "i2",
    institutionName: "Other Bank",
    due: false,
  })
  const notDue = { ...cheque, due: false }

  it("groups by institution in the order each first appears, rows in the order sent", () => {
    const groups = valuationGroups([other, savings, fund, notDue])
    expect(groups.map((g) => g.name)).toEqual([
      "Other Bank",
      "Example Bank",
      "No institution",
    ])
    expect(groups.map((g) => g.assets.map((a) => a.assetId))).toEqual([
      ["a4"],
      ["a1", "a3"],
      ["a2"],
    ])
  })

  it("never sorts: an institution seen late keeps its late place", () => {
    const groups = valuationGroups([fund, savings, other])
    expect(groups.map((g) => g.name)).toEqual([
      "No institution",
      "Example Bank",
      "Other Bank",
    ])
  })

  it("puts every asset with no institution in one group, placed by its first", () => {
    const loose = makeUnplacedValuation({ assetId: "a5", name: "Loose" })
    const groups = valuationGroups([fund, savings, loose])
    expect(groups).toHaveLength(2)
    expect(groups[0].name).toBe("No institution")
    expect(groups[0].assets.map((a) => a.assetId)).toEqual(["a2", "a5"])
  })

  it("keys a group by its institution id, and counts what svc-data marked due", () => {
    const groups = valuationGroups([savings, notDue, other, fund])
    expect(groups.map((g) => g.key)).toEqual(["i1", "i2", ""])
    expect(groups.map((g) => g.dueCount)).toEqual([1, 0, 1])
  })

  it("has no group for no assets", () => {
    expect(valuationGroups([])).toEqual([])
  })
})

describe("which groups are open", () => {
  const other = makeAssetValuation({
    assetId: "a4",
    institutionId: "i2",
    institutionName: "Other Bank",
    due: false,
  })
  const groups = valuationGroups([savings, other, fund])

  it("starts a group with a due asset open and the rest closed", () => {
    expect(groupsOpen({}, groups)).toEqual({ i1: true, i2: false, "": true })
  })

  it("keeps what is already known when the list is read again", () => {
    const allChecked = valuationGroups(
      [savings, other, fund].map((a) => ({ ...a, due: false })),
    )
    const known = { i1: true, i2: true, "": false }
    // The same object: nothing new was seen, so there is nothing to store.
    expect(groupsOpen(known, allChecked)).toBe(known)
  })

  it("adds only a group not seen before", () => {
    expect(groupsOpen({ i1: false }, groups)).toEqual({
      i1: false,
      i2: false,
      "": true,
    })
  })

  it("flips one group and leaves the others", () => {
    expect(groupToggled({ i1: true, i2: false }, "i2")).toEqual({
      i1: true,
      i2: true,
    })
    expect(groupToggled({ i1: true, i2: false }, "i1")).toEqual({
      i1: false,
      i2: false,
    })
  })

  it("opens or closes every group on show, keeping one that is not", () => {
    expect(groupsAllSet({ gone: true, i1: false }, groups, true)).toEqual({
      gone: true,
      i1: true,
      i2: true,
      "": true,
    })
    expect(groupsAllSet({}, groups, false)).toEqual({
      i1: false,
      i2: false,
      "": false,
    })
  })

  it("offers to collapse only when every group is open", () => {
    expect(groupsToggleText(true)).toBe("Collapse all")
    expect(groupsToggleText(false)).toBe("Expand all")
  })
})

describe("neighbours", () => {
  const [group] = valuationGroups(
    ["a1", "a2", "a3", "a4"].map((assetId) =>
      makeAssetValuation({ assetId, institutionId: "i1" }),
    ),
  )
  const of = (index: number): Neighbours =>
    neighbours(group, group.assets[index])

  it("names the top and the bottom only where they are not the next one over", () => {
    expect(of(0)).toEqual({ below: "a2", bottom: "a4" })
    expect(of(1)).toEqual({ above: "a1", below: "a3", bottom: "a4" })
    expect(of(2)).toEqual({ above: "a2", below: "a4", top: "a1" })
    expect(of(3)).toEqual({ above: "a3", top: "a1" })
  })
})

describe("orderWith", () => {
  const at = (assetId: string, institutionId?: string): AssetValuation =>
    makeAssetValuation({ assetId, institutionId })
  const first = at("a1", "i1")
  const second = at("a2", "i1")
  const elsewhere = at("x1", "i2")
  const third = at("a3", "i1")
  const listed = [first, second, elsewhere, third]

  it("puts an asset moved down below the one it lands on", () => {
    expect(orderWith(listed, first, "a2")).toEqual(["a2", "a1", "a3"])
  })

  it("puts an asset moved up above the one it lands on", () => {
    expect(orderWith(listed, third, "a1")).toEqual(["a3", "a1", "a2"])
  })

  it("sends only the asset's own institution, every one of its assets", () => {
    expect(orderWith(listed, second, "a3")).toEqual(["a1", "a3", "a2"])
  })

  it("keeps the order when the target is not in the asset's institution", () => {
    expect(orderWith(listed, third, "x1")).toEqual(["a1", "a2", "a3"])
  })
})
