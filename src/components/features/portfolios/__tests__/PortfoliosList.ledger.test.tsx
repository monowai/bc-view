import React from "react"
import { render, screen, within, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import { Currency, LeftOut, Portfolio } from "types/beancounter"
import PortfoliosList from "../PortfoliosList"
import NetWorthToday from "@components/features/wealth/NetWorthToday"
import { toTodayChange } from "@lib/wealth/wealthSummary"
import { makeNetWorth } from "@test-fixtures/portfolio"

jest.mock("next/router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}))
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ canUseAi: true }),
}))
jest.mock("@components/features/portfolios/usePortfolioReview", () => ({
  usePortfolioReview: () => ({ popup: null, showReview: jest.fn() }),
}))

const usd = { code: "USD", symbol: "$" } as Currency

const portfolio = (
  code: string,
  marketValue: number,
  gainOnDay: number,
  irr: number,
): Portfolio =>
  ({
    id: code.toLowerCase(),
    code,
    name: `${code} Fund`,
    currency: usd,
    base: usd,
    marketValue,
    gainOnDay,
    irr,
  }) as Portfolio

const renderList = (portfolios: Portfolio[]): void => {
  window.localStorage.clear()
  render(
    <PortfoliosList
      portfolios={portfolios}
      displayCurrency={usd}
      currencies={[usd]}
      fxRates={{}}
      onCurrencyChange={jest.fn()}
      onImportClick={jest.fn()}
      onShareClick={jest.fn()}
      onCorporateActions={jest.fn()}
      onDelete={jest.fn()}
    />,
  )
}

describe("PortfoliosList ledger", () => {
  const book = [
    portfolio("AAA", 750, 7.5, 0.1),
    portfolio("BBB", 250, -5, -0.05),
  ]

  it("leads with the total, its day move and the portfolio count", () => {
    renderList(book)
    const summary = screen.getByTestId("portfolios-summary")
    expect(within(summary).getByText("1,000.00")).toBeInTheDocument()
    expect(within(summary).getByText("+0.25%")).toBeInTheDocument()
    expect(within(summary).getByText("2 portfolios")).toBeInTheDocument()
  })

  it("signs gains and losses so direction never relies on colour", () => {
    renderList(book)
    const row = screen.getAllByRole("row", { name: /AAA/ })[0]
    expect(within(row).getByText("+1.01%")).toBeInTheDocument()
    expect(within(row).getByText("+10.00%")).toBeInTheDocument()
    const loser = screen.getAllByRole("row", { name: /BBB/ })[0]
    expect(within(loser).getByText("-1.96%")).toBeInTheDocument()
    expect(within(loser).getByText("-5.00%")).toBeInTheDocument()
  })

  describe("with a portfolio that has no value to show", () => {
    const growth = { ...portfolio("Growth", 0, 0, 0), irr: null }
    const summaryOf = (...others: Portfolio[]): HTMLElement => {
      renderList([...book, ...others])
      return screen.getByTestId("portfolios-summary")
    }

    it.each<[string, Partial<Portfolio>]>([
      [
        "not known",
        { marketValue: null, gainOnDay: null, valuedAt: "2024-03-14" },
      ],
      [
        "never worked out",
        { gainOnDay: undefined, valuedAt: undefined, irr: 0 },
      ],
    ])("totals the others and names it: %s", (_why, figures) => {
      const summary = summaryOf({ ...growth, ...figures })
      expect(summary).toHaveTextContent(
        /1,000\.00without Growth Fund\+0\.25%.*3 portfolios/,
      )
      const [row] = screen.getAllByRole("row", { name: /Growth/ })
      expect(row).not.toHaveTextContent("0.00")
      // Its card on a phone says dashes too, without a currency mark.
      expect(document.body).not.toHaveTextContent(/\b0\.00%|\$–/)
    })

    it("counts one that is worth nothing", () => {
      expect(
        summaryOf({ ...growth, valuedAt: "2024-03-14" }),
      ).not.toHaveTextContent("without")
    })

    it("names one whose change alone is not known beside the change", () => {
      const summary = summaryOf({
        ...growth,
        marketValue: 1_000,
        gainOnDay: null,
      })
      expect(summary).toHaveTextContent(
        /2,000\.00\+0\.25%todaywithout Growth Fund3 portfolios/,
      )
    })

    it("names an overdrawn one there like any other", () => {
      const summary = summaryOf({
        ...growth,
        marketValue: -500,
        gainOnDay: null,
      })
      expect(summary).toHaveTextContent(
        /500\.00\+0\.25%todaywithout Growth Fund/,
      )
    })

    it("says the change is not known when none is", () => {
      renderList([{ ...growth, marketValue: 1_000, gainOnDay: null }])
      expect(screen.getByTestId("portfolios-summary")).toHaveTextContent(
        /1,000\.00–todaywithout Growth Fund/,
      )
    })

    it("sorts it last both ways", () => {
      renderList([
        ...book,
        {
          ...growth,
          marketValue: null,
          gainOnDay: null,
          valuedAt: "2024-03-14",
        },
      ])
      const order = (): string[] =>
        screen
          .getAllByRole("link")
          .map((link) => link.textContent ?? "")
          .filter((text) => /^(AAA|BBB|Growth)$/.test(text))
          .slice(-3)
      const button = screen.getByRole("button", { name: /^Market Value/ })
      fireEvent.click(button)
      expect(order().at(-1)).toBe("Growth")
      fireEvent.click(button)
      expect(order().at(-1)).toBe("Growth")
    })
  })

  describe("with a portfolio valued by its known part", () => {
    const missing = (
      name: string,
      reason: LeftOut["reason"] = "NO_PRICE",
      debt = false,
    ): LeftOut => ({ assetId: name, code: name, name, reason, debt })
    const partial = (
      code: string,
      marketValue: number | null,
      ...leftOut: LeftOut[]
    ): Portfolio => ({
      ...portfolio(code, 0, 0, 0.1),
      marketValue,
      valuedAt: "2024-03-14",
      leftOut,
    })
    const rowOf = (name: RegExp): HTMLElement =>
      screen.getAllByRole("row", { name })[0]
    const summary = (): HTMLElement => screen.getByTestId("portfolios-summary")

    it("names what is missing in its row, its card and the total", () => {
      renderList([...book, partial("Growth", 1_000, missing("Acme"))])
      expect(rowOf(/Growth/)).toHaveTextContent("1,000.00without Acme")
      expect(summary()).toHaveTextContent("2,000.00without Acme")
      // Row, card and total.
      expect(screen.getAllByText("without Acme")).toHaveLength(3)
      expect(rowOf(/AAA/)).not.toHaveTextContent("without")
    })

    it("names an asset missing from two of them once in the total", () => {
      renderList([
        partial("Growth", 1_000, missing("Acme")),
        partial("Income", 500, missing("Acme"), missing("Beta")),
      ])
      expect(summary()).toHaveTextContent("1,500.00without Acme and Beta")
    })

    it("names a holding with no known cost at the return alone", () => {
      renderList([partial("Growth", 1_000, missing("Pension", "NO_COST"))])
      expect(rowOf(/Growth/)).toHaveTextContent("+10.00%without Pension")
      expect(summary()).not.toHaveTextContent("without")
    })

    it("names a holding with an old price at the change on the day alone", () => {
      renderList([
        ...book,
        {
          ...partial("Growth", 1_000, missing("Acme", "NO_CHANGE")),
          gainOnDay: 10,
        },
      ])
      const row = rowOf(/Growth/)
      expect(within(row).getAllByText("without Acme")).toHaveLength(1)
      expect(row).toHaveTextContent("+1.01%without Acme+10.00%")
      expect(summary()).toHaveTextContent(/2,000\.00\+.*on the daywithout Acme/)
      // Row, card and total.
      expect(screen.getAllByText("without Acme")).toHaveLength(3)
    })

    it("says why one that leaves out a debt has no value, nor the total", () => {
      renderList([
        ...book,
        partial("Growth", null, missing("Everyday", "NO_RATE", true)),
      ])
      const why = "–No total: overdrawn Everyday has no exchange rate"
      expect(rowOf(/Growth/)).toHaveTextContent(why)
      expect(summary()).toHaveTextContent(why)
      // There is no return either, so nothing to say of it.
      expect(rowOf(/Growth/)).not.toHaveTextContent("without")
    })

    it("names the portfolio, not its holdings, when all of it is missing", () => {
      const eur = { code: "EUR", symbol: "E" } as Currency
      renderList([
        ...book,
        {
          ...partial("Growth", 500, missing("Acme")),
          currency: eur,
          base: eur,
        },
      ])
      expect(summary()).toHaveTextContent("1,000.00without Growth Fund")
      expect(summary()).not.toHaveTextContent("Acme")
    })

    it("counts holdings and portfolios together as items", () => {
      const four = ["Acme", "Beta", "Gamma", "Delta"].map((n) => missing(n))
      renderList([partial("Growth", 1_000, ...four)])
      expect(summary()).toHaveTextContent("without 4 holdings")
      renderList([
        partial("Growth", 1_000, ...four.slice(1)),
        partial("Income", null),
      ])
      expect(screen.getAllByTestId("portfolios-summary")[1]).toHaveTextContent(
        "without 4 items",
      )
    })

    it.each([null, undefined, []])(
      "says nothing when none is: %p",
      (leftOut) => {
        renderList([{ ...book[0], leftOut }])
        expect(document.body).not.toHaveTextContent("without")
      },
    )
  })

  describe("with a balance stated again on the day", () => {
    // A pension of 98,990 stated today beside shares now worth 1,010.
    const pension = {
      ...portfolio("Pension", 100_000, 10, 0.1),
      gainOnDayValue: 1_010,
    }
    const percentOn = (element: HTMLElement): string | undefined =>
      element.textContent?.match(/[+-]?\d+\.\d+%/)?.[0]

    it("shows the same percent today as net worth", () => {
      const shares = {
        ...portfolio("Shares", 2_020, 20, 0.1),
        gainOnDayValue: 2_020,
      }
      renderList([pension, shares])
      render(
        <NetWorthToday
          change={toTodayChange(
            makeNetWorth({
              totalValue: 102_020,
              gainOnDay: 30,
              gainOnDayValue: 3_030,
              gainOnDayPercent: 1,
            }),
          )}
          symbol="$"
        />,
      )
      expect(percentOn(screen.getByTestId("portfolios-summary"))).toBe("+1.00%")
      expect(percentOn(screen.getByTestId("net-worth-today"))).toBe("+1.00%")
    })

    it("measures the row's change on the holdings it counts", () => {
      renderList([pension])
      const [row] = screen.getAllByRole("row", { name: /Pension/ })
      expect(row).toHaveTextContent("+1.00%")
    })

    it("sorts by that percent", () => {
      renderList([portfolio("Shares", 10_050, 50, 0.1), pension])
      fireEvent.click(screen.getByRole("button", { name: /^Day %/ }))
      const [, first] = screen.getAllByRole("row")
      expect(first).toHaveTextContent("Pension")
    })

    it("measures a row valued before that was stored on its whole value", () => {
      renderList([pension, { ...book[0], gainOnDayValue: null }])
      // 17.5 / (1,010 + 750 - 17.5)
      expect(percentOn(screen.getByTestId("portfolios-summary"))).toBe("+1.00%")
      const [row] = screen.getAllByRole("row", { name: /AAA/ })
      expect(row).toHaveTextContent("+1.01%")
    })
  })

  it("has no total while an overdrawn portfolio has no exchange rate", () => {
    const eur = { code: "EUR", symbol: "E" } as Currency
    renderList([
      ...book,
      { ...portfolio("CCC", -400, 4, 0), currency: eur, base: eur },
    ])
    const summary = screen.getByTestId("portfolios-summary")
    expect(summary).toHaveTextContent(
      /^–No total: overdrawn CCC Fund has no exchange rate3 portfolios$/,
    )
    // Neither a share of the total nor a percentage of it.
    expect(document.body).not.toHaveTextContent(/75\.0%|\+0\.25%/)
    expect(screen.getByRole("row", { name: /^Total/ })).toHaveTextContent(/––$/)
  })

  it("shows each portfolio's share of the total", () => {
    renderList(book)
    const row = screen.getAllByRole("row", { name: /AAA/ })[0]
    expect(within(row).getByText("75.0%")).toBeInTheDocument()
  })

  it("opens a portfolio through a real link", () => {
    renderList(book)
    expect(screen.getAllByRole("link", { name: "AAA" })[0]).toHaveAttribute(
      "href",
      "/holdings/AAA",
    )
  })

  it("names every row action for assistive technology", () => {
    renderList(book)
    expect(
      screen.getAllByRole("button", { name: "Delete AAA" }).length,
    ).toBeGreaterThan(0)
  })

  it("offers the selection total and a way to clear it", () => {
    renderList(book)
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select AAA" })[0])
    const tray = screen.getByRole("region", { name: "Selected portfolios" })
    expect(within(tray).getByText("1 selected")).toBeInTheDocument()
    expect(within(tray).getByText("750.00")).toBeInTheDocument()
    expect(
      within(tray).getByRole("button", { name: "Holdings" }),
    ).toHaveAttribute("title", "View selected portfolios as one")
    fireEvent.click(within(tray).getByRole("button", { name: "Clear" }))
    expect(
      screen.queryByRole("region", { name: "Selected portfolios" }),
    ).not.toBeInTheDocument()
  })

  it("shows the loss of a portfolio that is worth nothing since today", () => {
    renderList([
      ...book,
      { ...portfolio("Lost", 0, -100, 0), valuedAt: "2024-03-14" },
    ])
    const [row] = screen.getAllByRole("row", { name: /Lost/ })
    expect(row).toHaveTextContent("-100.00%")
  })

  it("keeps the summary's day move when the book is flat", () => {
    renderList([portfolio("AAA", 750, 0, 0.1)])
    const summary = screen.getByTestId("portfolios-summary")
    expect(within(summary).getByText("0.00%")).toBeInTheDocument()
  })

  it("shows a portfolio that did not move as 0.00%, not as not known", () => {
    renderList([portfolio("AAA", 750, 0, 0.1)])
    const row = screen.getAllByRole("row", { name: /AAA/ })[0]
    expect(within(row).getByText("0.00%")).toBeInTheDocument()
  })

  it("shows no day percent when there is no previous value to compare", () => {
    renderList([portfolio("AAA", 100, 100, 0.1)])
    const row = screen.getAllByRole("row", { name: /AAA/ })[0]
    expect(within(row).queryByText("0.00%")).not.toBeInTheDocument()
  })

  it("keeps the active sort icon visible on the white header", () => {
    renderList(book)
    const button = screen.getByRole("button", { name: /^Code/ })
    expect(button.querySelector("svg, i, span")).not.toHaveClass("text-white")
  })
})
