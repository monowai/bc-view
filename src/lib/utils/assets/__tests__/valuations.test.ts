import { NO_INSTITUTION } from "@lib/assets/institutions"
import {
  dueLabel,
  hideZeroBalanceAccounts,
  lastValued,
  saveSection,
  sectionReady,
  staleWindowText,
  valuationAccounts,
  valuationFundIds,
  valuationSections,
  type SectionSaveDeps,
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

describe("valuationSections", () => {
  it("makes one section per institution in the order they arrive, never re-sorting", () => {
    const sections = valuationSections([
      makeAssetValuation({
        assetId: "z1",
        institutionId: "i9",
        institutionName: "Zed Bank",
      }),
      savings,
      fund,
    ])
    expect(sections.map((s) => [s.key, s.name])).toEqual([
      ["i9", "Zed Bank"],
      ["i1", "Example Bank"],
      ["", NO_INSTITUTION],
    ])
  })

  it("holds the assets with no institution last, wherever they arrive", () => {
    const sections = valuationSections([fund, savings])
    expect(sections.map((s) => s.name)).toEqual([
      "Example Bank",
      NO_INSTITUTION,
    ])
  })

  it("lists a section's assets in the order they arrive", () => {
    const [section] = valuationSections([
      makeAssetValuation({ assetId: "b", name: "Term deposit" }),
      makeAssetValuation({ assetId: "a", name: "Cheque" }),
    ])
    expect(section.assets.map((a) => a.name)).toEqual([
      "Term deposit",
      "Cheque",
    ])
  })

  it("counts a section's due assets from the server's flags alone", () => {
    const [section] = valuationSections([
      // Valued long ago yet not due, and never valued yet not due: the flag wins.
      makeAssetValuation({ assetId: "a", valuedAt: "2001-01-01", due: false }),
      makeAssetValuation({ assetId: "b", valuedAt: undefined, due: false }),
      makeAssetValuation({ assetId: "c", valuedAt: "2999-01-01", due: true }),
    ])
    expect(section.dueCount).toBe(1)
  })

  it("has no section for no assets", () => {
    expect(valuationSections([])).toEqual([])
  })
})

describe("sectionReady", () => {
  const [bank, unplaced] = valuationSections([savings, fund])

  it("waits for the balances of a section that holds an account", () => {
    expect(sectionReady(bank, false, true)).toBe(false)
    expect(sectionReady(bank, true, false)).toBe(true)
  })

  it("waits for the prices of a section that holds a fund", () => {
    expect(sectionReady(unplaced, true, false)).toBe(false)
    expect(sectionReady(unplaced, false, true)).toBe(true)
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

describe("which assets take a balance and which a price", () => {
  const assets = [savings, fund]

  it("reads bank accounts as balance accounts in their own currency", () => {
    expect(valuationAccounts(assets)).toEqual([
      { id: "a1", name: "Everyday savings", currency: "SGD" },
    ])
  })

  it("reads mutual funds as priced assets", () => {
    expect(valuationFundIds(assets)).toEqual(["a2"])
  })
})

describe("saveSection", () => {
  const core = makePortfolio({ id: "pf-core", name: "Core" })
  const kids = makePortfolio({ id: "pf-kids", name: "Kids" })
  const cheque = makeAssetValuation({ assetId: "a3", name: "Cheque" })
  const placedFund = makeUnplacedValuation({
    assetId: "f1",
    name: "Bank fund",
    institutionId: "i1",
    institutionName: "Example Bank",
  })
  const [section] = valuationSections([savings, cheque, placedFund])
  const confirmed = makeAssetValuations({ dueCount: 0 })

  const balanceChange = (
    assetId: string,
    portfolio = core,
    name = assetId,
  ): BalanceChange => ({
    row: {
      key: `${assetId}:${portfolio.id}`,
      account: { id: assetId, name, currency: "SGD" },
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

  const deps = (overrides: Partial<SectionSaveDeps> = {}): SectionSaveDeps => ({
    saveBalances: jest.fn().mockResolvedValue(undefined),
    savePrices: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue(confirmed),
    today: "2026-12-17",
    ...overrides,
  })

  it("confirms every asset in the section when nothing was changed", async () => {
    const d = deps()
    const result = await saveSection(section, [], [], d)
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
    expect(d.confirm).toHaveBeenCalledWith(["a1", "a3", "f1"])
    expect(result).toEqual({
      valuations: confirmed,
      errors: [],
      confirmedCount: 3,
      wrote: false,
    })
  })

  it("saves the section's balances and prices, the prices dated today, then confirms", async () => {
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
    const result = await saveSection(section, [balance], [priceChange("f1")], d)
    expect(order).toEqual(["balances", "prices", "confirm"])
    expect(d.saveBalances).toHaveBeenCalledWith([balance])
    expect(d.savePrices).toHaveBeenCalledWith(
      [{ assetId: "f1", price: 2.5, date: "2026-12-17" }],
      expect.any(Function),
    )
    expect(result.wrote).toBe(true)
    expect(result.errors).toEqual([])
  })

  it("names a fund by its name when its price fails", async () => {
    const d = deps()
    await saveSection(section, [], [priceChange("f1")], d)
    const nameOf = (d.savePrices as jest.Mock).mock.calls[0][1]
    expect(nameOf("f1")).toBe("Bank fund")
  })

  it("leaves another section's changes alone", async () => {
    const d = deps()
    await saveSection(
      section,
      [balanceChange("elsewhere")],
      [priceChange("other-fund")],
      d,
    )
    expect(d.saveBalances).not.toHaveBeenCalled()
    expect(d.savePrices).not.toHaveBeenCalled()
  })

  it("does not confirm an account whose balance failed, and still confirms the rest", async () => {
    const d = deps({
      saveBalances: jest
        .fn()
        .mockRejectedValue(new Error("Failed to set balances in Core")),
    })
    const result = await saveSection(section, [balanceChange("a1")], [], d)
    expect(d.confirm).toHaveBeenCalledWith(["a3", "f1"])
    expect(result.errors).toEqual(["Failed to set balances in Core"])
    expect(result.confirmedCount).toBe(2)
    expect(result.valuations).toBe(confirmed)
  })

  it("does not confirm an account that failed in one portfolio though it saved in another", async () => {
    const saveBalances = jest.fn((changes: BalanceChange[]) =>
      changes[0].row.portfolio.id === "pf-kids"
        ? Promise.reject(new Error("Failed to set balances in Kids"))
        : Promise.resolve(),
    )
    const d = deps({ saveBalances })
    await saveSection(
      section,
      [
        balanceChange("a1", core),
        balanceChange("a1", kids),
        balanceChange("a3", core),
      ],
      [],
      d,
    )
    // One request per portfolio, so one portfolio's failure is known on its own.
    expect(saveBalances).toHaveBeenCalledTimes(2)
    expect(d.confirm).toHaveBeenCalledWith(["a3", "f1"])
  })

  it("does not confirm a fund whose price failed, and still writes the others", async () => {
    const other = makeUnplacedValuation({
      assetId: "f2",
      name: "Other fund",
      institutionId: "i1",
      institutionName: "Example Bank",
    })
    const [both] = valuationSections([placedFund, other])
    const savePrices = jest.fn((changes: PriceChange[]) =>
      changes[0].assetId === "f1"
        ? Promise.reject(new Error("Failed to save the price for Bank fund"))
        : Promise.resolve(),
    )
    const d = deps({ savePrices })
    const result = await saveSection(
      both,
      [],
      [priceChange("f1"), priceChange("f2")],
      d,
    )
    expect(savePrices).toHaveBeenCalledTimes(2)
    expect(d.confirm).toHaveBeenCalledWith(["f2"])
    expect(result.errors).toEqual(["Failed to save the price for Bank fund"])
  })

  it("confirms nothing when every asset's write failed", async () => {
    const [only] = valuationSections([savings])
    const d = deps({
      saveBalances: jest.fn().mockRejectedValue(new Error("nope")),
    })
    const result = await saveSection(only, [balanceChange("a1")], [], d)
    expect(d.confirm).not.toHaveBeenCalled()
    expect(result).toEqual({
      valuations: undefined,
      errors: ["nope"],
      confirmedCount: 0,
      wrote: true,
    })
  })

  it("reports a failed confirm; what was written stays written", async () => {
    const d = deps({
      confirm: jest.fn().mockRejectedValue(new Error("svc-data is down")),
    })
    const result = await saveSection(section, [balanceChange("a1")], [], d)
    expect(result).toEqual({
      valuations: undefined,
      errors: ["Could not mark the assets as checked: svc-data is down"],
      confirmedCount: 0,
      wrote: true,
    })
  })
})

describe("hideZeroBalanceAccounts", () => {
  const core = makePortfolio({ id: "pf-core", code: "CORE", name: "Core" })
  const other = makePortfolio({ id: "pf-other", code: "OTHER", name: "Other" })
  const cheque = makeAssetValuation({ assetId: "a3", name: "Cheque" })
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
  const idsOf = (sections: { assets: { assetId: string }[] }[]): string[][] =>
    sections.map((s) => s.assets.map((a) => a.assetId))

  it("hides an account whose loaded balance is zero and counts it", () => {
    const result = hideZeroBalanceAccounts(
      valuationSections([savings, cheque]),
      [rowOf("a1", 0), rowOf("a3", 40)],
    )
    expect(idsOf(result.sections)).toEqual([["a3"]])
    expect(result.hiddenCount).toBe(1)
  })

  it("keeps an account with a balance, whatever its sign", () => {
    const sections = valuationSections([savings, cheque])
    const result = hideZeroBalanceAccounts(sections, [
      rowOf("a1", 0.01),
      rowOf("a3", -5),
    ])
    expect(result.sections).toEqual(sections)
    expect(result.hiddenCount).toBe(0)
  })

  it("never hides a fund, even when a zero balance row carries its id", () => {
    const result = hideZeroBalanceAccounts(valuationSections([fund]), [
      rowOf(fund.assetId, 0),
    ])
    expect(idsOf(result.sections)).toEqual([[fund.assetId]])
    expect(result.hiddenCount).toBe(0)
  })

  it("hides nothing while the balances have not loaded or failed to load", () => {
    const sections = valuationSections([savings, cheque, fund])
    const result = hideZeroBalanceAccounts(sections, undefined)
    expect(result.sections).toEqual(sections)
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps an account that no portfolio holds: no balance is not a zero balance", () => {
    const result = hideZeroBalanceAccounts(valuationSections([savings]), [])
    expect(idsOf(result.sections)).toEqual([["a1"]])
    expect(result.hiddenCount).toBe(0)
  })

  it("keeps an account held in two portfolios unless both balances are zero", () => {
    const sections = valuationSections([savings, cheque])
    const result = hideZeroBalanceAccounts(sections, [
      rowOf("a1", 0),
      rowOf("a1", 10, other),
      rowOf("a3", 0),
      rowOf("a3", 0, other),
    ])
    expect(idsOf(result.sections)).toEqual([["a1"]])
    expect(result.hiddenCount).toBe(1)
  })

  it("drops a section left with nothing to show, and counts across sections", () => {
    const elsewhere = makeAssetValuation({
      assetId: "z1",
      institutionId: "i9",
      institutionName: "Zed Bank",
    })
    const result = hideZeroBalanceAccounts(
      valuationSections([elsewhere, savings, cheque, fund]),
      [rowOf("z1", 0), rowOf("a1", 0), rowOf("a3", 40)],
    )
    expect(result.sections.map((s) => s.name)).toEqual([
      "Example Bank",
      NO_INSTITUTION,
    ])
    expect(result.hiddenCount).toBe(2)
  })

  it("leaves the due count svc-data sent alone", () => {
    const due = makeAssetValuation({ due: true })
    const [section] = hideZeroBalanceAccounts(
      valuationSections([due, { ...cheque, due: true }]),
      [rowOf("a1", 0), rowOf("a3", 40)],
    ).sections
    expect(section.dueCount).toBe(2)
  })
})
