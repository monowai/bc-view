import React from "react"
import { render, screen, within, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import { Currency, Portfolio } from "types/beancounter"
import PortfoliosList from "../PortfoliosList"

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
        /1,000\.00without Growth Fund\+0\.25%today3 portfolios/,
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

  it("keeps the summary's day move when the book is flat", () => {
    renderList([portfolio("AAA", 750, 0, 0.1)])
    const summary = screen.getByTestId("portfolios-summary")
    expect(within(summary).getByText("0.00%")).toBeInTheDocument()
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
