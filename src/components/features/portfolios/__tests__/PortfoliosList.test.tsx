import React from "react"
import { render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import PortfoliosList from "../PortfoliosList"
import { makePortfolio, NZD, USD } from "@test-fixtures/beancounter"

let mockPermissions = {
  ai: false,
  preview: false,
  admin: false,
  canUseAi: false,
}
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => mockPermissions,
}))
jest.mock("@components/features/portfolios/usePortfolioReview", () => ({
  usePortfolioReview: () => ({ popup: null, showReview: jest.fn() }),
}))

const usdPortfolio = makePortfolio({
  id: "p-usd",
  code: "USDP",
  name: "Dollar Portfolio",
  base: USD,
  marketValue: 10000,
})
const nzdPortfolio = makePortfolio({
  id: "p-nzd",
  code: "NZDP",
  name: "Kiwi Portfolio",
  base: NZD,
  currency: NZD,
  marketValue: 20000,
})

function renderList(
  fxRates: Record<string, number>,
  portfolios = [usdPortfolio, nzdPortfolio],
): void {
  render(
    <PortfoliosList
      portfolios={portfolios}
      displayCurrency={USD}
      currencies={[USD, NZD]}
      fxRates={fxRates}
      onCurrencyChange={jest.fn()}
      onImportClick={jest.fn()}
      onShareClick={jest.fn()}
      onCorporateActions={jest.fn()}
      onDelete={jest.fn()}
    />,
  )
}

describe("PortfoliosList FX conversion", () => {
  it("converts each portfolio and the total at its rate", () => {
    renderList({ USD: 1, NZD: 0.6 })

    expect(screen.getAllByText("12,000.00").length).toBeGreaterThan(0)
    expect(screen.getAllByText("22,000.00").length).toBeGreaterThan(0)
  })

  it("shows a placeholder, not the unconverted value, when a portfolio's rate is missing", () => {
    renderList({ USD: 1 })

    expect(screen.getAllByText("10,000.00").length).toBeGreaterThan(0)
    expect(screen.queryAllByText("20,000.00")).toHaveLength(0)
  })

  it("does not add a portfolio without a rate into the total", () => {
    renderList({ USD: 1 })

    expect(screen.queryAllByText("30,000.00")).toHaveLength(0)
    expect(screen.getAllByText("–").length).toBeGreaterThan(0)
  })

  it("treats a portfolio already in the display currency as rate 1", () => {
    renderList({})

    expect(screen.getAllByText("10,000.00").length).toBeGreaterThan(0)
  })
})

describe("PortfoliosList AI access", () => {
  afterEach(() => {
    mockPermissions = {
describe("PortfoliosList with a portfolio that owes more than it holds", () => {
  it("shows its value and no percentage: nothing is a share of what is owed", () => {
    renderList({ USD: 1 }, [
      { ...usdPortfolio, marketValue: -900, gainOnDay: 100, irr: null },
    ])

    expect(screen.getAllByText("-900.00").length).toBeGreaterThan(0)
    expect(document.body).not.toHaveTextContent(/\d%/)
  })
})

      ai: false,
      preview: false,
      admin: false,
      canUseAi: false,
    }
  })

  it("offers the Briefing to a preview user", () => {
    mockPermissions = { ai: false, preview: true, admin: false, canUseAi: true }
    renderList({ USD: 1, NZD: 0.6 })

    expect(screen.getAllByLabelText("Briefing").length).toBeGreaterThan(0)
  })

  it("hides the Briefing from a user without AI access", () => {
    renderList({ USD: 1, NZD: 0.6 })

    expect(screen.queryAllByLabelText("Briefing")).toHaveLength(0)
  })
})
