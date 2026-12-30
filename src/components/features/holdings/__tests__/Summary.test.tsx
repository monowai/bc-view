import React from "react"
import { fireEvent, render, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import SummaryHeader, {
  SummaryHeaderMobile,
  SummaryRow,
  SummaryRowMobile,
} from "../Summary"
import { Portfolio, PortfolioSummary } from "types/beancounter"
import { makePortfolio } from "@test-fixtures/beancounter"

// Mock the holdingState hook
const mockSetAsAt = jest.fn()
jest.mock("@lib/holdings/holdingState", () => ({
  useHoldingState: () => ({
    asAt: new Date("2024-01-01"),
    setAsAt: mockSetAsAt,
  }),
}))

let mockHideValues = false
jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: mockHideValues }),
}))

const mockPortfolio: Portfolio = makePortfolio({
  id: "test-portfolio",
  marketValue: 10000,
})

const mockSummary: PortfolioSummary = {
  totals: {
    marketValue: 12643.74,
    purchases: 8150.65,
    sales: 1000.0,
    cash: 500.0,
    income: 299.02,
    gain: 4284.31,
    irr: 0.15,
    currency: { code: "USD", name: "US Dollar", symbol: "$" },
  },
  currency: { code: "USD", name: "US Dollar", symbol: "$" },
}

describe("Summary Mobile View Tests (TDD)", () => {
  describe("Mobile View (width < 768px)", () => {
    beforeEach(() => {
      // Mock mobile viewport
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        configurable: true,
        value: 375,
      })
      Object.defineProperty(window, "innerHeight", {
        writable: true,
        configurable: true,
        value: 667,
      })
    })

    it("should hide Purchases and Income sections in mobile view", () => {
      // SummaryRowMobile is rendered outside table for mobile/tablet views
      const { container } = render(<SummaryRowMobile {...mockSummary} />)

      // Find the sections in the horizontal card (mobile layout)
      // The mobile layout uses a grid with 3 columns on mobile, 4 on tablet
      const gridContainer = container.querySelector(".grid")
      expect(gridContainer).toBeInTheDocument()
      expect(gridContainer).toHaveClass("grid-cols-3")
      expect(gridContainer).toHaveClass("md:grid-cols-4")

      // Get all the text-center divs
      const columns = gridContainer?.querySelectorAll(".text-center")

      // The Purchases column should not exist (removed entirely)
      const purchasesColumn = Array.from(columns || []).find((col) =>
        col.textContent?.includes("Purchases"),
      )
      expect(purchasesColumn).toBeUndefined()

      // The Income column should exist but be hidden on mobile, shown on tablet
      const incomeColumn = Array.from(columns || []).find((col) =>
        col.textContent?.includes("Income"),
      )
      expect(incomeColumn).toBeInTheDocument()
      expect(incomeColumn).toHaveClass("hidden")
      expect(incomeColumn).toHaveClass("md:block")
    })

    it("should show columns in order: Value, Income, Gain, IRR", () => {
      // SummaryRowMobile is rendered outside table for mobile/tablet views
      const { container } = render(<SummaryRowMobile {...mockSummary} />)

      const gridContainer = container.querySelector(".grid")
      const columns = gridContainer?.querySelectorAll(".text-center")

      // Verify we have 4 columns
      expect(columns).toHaveLength(4)

      // Verify the order: Value (visible), Income (hidden), Gain (visible), IRR (visible)
      const columnLabels = Array.from(columns || []).map(
        (col) => col.querySelector(".text-slate-500")?.textContent,
      )

      expect(columnLabels[0]).toBe("Value")
      expect(columnLabels[1]).toBe("Income")
      expect(columnLabels[2]).toBe("Net Gain")
      expect(columnLabels[3]).toBe("IRR")
    })
  })

  describe("Tablet View (width >= 768px)", () => {
    beforeEach(() => {
      // Mock tablet viewport
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        configurable: true,
        value: 768,
      })
    })

    it("should show Income instead of Purchases in tablet view", () => {
      // SummaryRowMobile is rendered outside table for mobile/tablet views
      const { container } = render(<SummaryRowMobile {...mockSummary} />)

      // Find the sections in the horizontal card
      const gridContainer = container.querySelector(".grid")
      expect(gridContainer).toHaveClass("grid-cols-3")
      expect(gridContainer).toHaveClass("md:grid-cols-4")

      const columns = gridContainer?.querySelectorAll(".text-center")

      // Purchases should not exist
      const purchasesColumn = Array.from(columns || []).find((col) =>
        col.textContent?.includes("Purchases"),
      )
      expect(purchasesColumn).toBeUndefined()

      // Income should exist and be shown on tablet
      const incomeColumn = Array.from(columns || []).find((col) =>
        col.textContent?.includes("Income"),
      )
      expect(incomeColumn).toBeInTheDocument()
      expect(incomeColumn).toHaveClass("hidden")
      expect(incomeColumn).toHaveClass("md:block")
    })

    it("should show all summary fields in correct order in tablet view", () => {
      // SummaryRowMobile is rendered outside table for mobile/tablet views
      const { container } = render(<SummaryRowMobile {...mockSummary} />)

      const gridContainer = container.querySelector(".grid")
      const columns = gridContainer?.querySelectorAll(".text-center")

      // Verify we have 4 columns
      expect(columns).toHaveLength(4)

      // Verify the order: Value, Income, Gain, IRR
      const columnLabels = Array.from(columns || []).map(
        (col) => col.querySelector(".text-slate-500")?.textContent,
      )

      expect(columnLabels[0]).toBe("Value")
      expect(columnLabels[1]).toBe("Income")
      expect(columnLabels[2]).toBe("Net Gain")
      expect(columnLabels[3]).toBe("IRR")
    })
  })

  describe("Desktop View (width >= 1280px)", () => {
    beforeEach(() => {
      // Mock desktop viewport
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        configurable: true,
        value: 1920,
      })
    })

    it("should render summary values on the same row as the As At date picker in desktop mode", () => {
      const { container } = render(
        <table>
          <SummaryHeader
            portfolio={mockPortfolio}
            portfolioSummary={mockSummary}
          />
          <SummaryRow />
        </table>,
      )

      // Get the thead element
      const thead = container.querySelector("thead")
      expect(thead).toBeInTheDocument()

      // Get all rows in thead
      const theadRows = thead?.querySelectorAll("tr")
      expect(theadRows?.length).toBe(2) // Should have exactly 2 rows

      // Second row should contain BOTH the date picker AND the summary values
      const secondRow = theadRows?.[1]
      expect(secondRow).toBeInTheDocument()

      // Should contain the date picker
      const dateInput = secondRow?.querySelector('input[type="date"]')
      expect(dateInput).toBeInTheDocument()

      // Should NOT have a separate tbody with values (values should be in the header row)
      const tbody = container.querySelector("tbody")
      const tbodyRows = tbody?.querySelectorAll("tr")

      // tbody should either not exist or should be empty (no value rows)
      // The values should be in cells of the second thead row
      if (tbody && tbodyRows) {
        // If tbody exists, it should not contain the summary value row
        const hasValueCells = Array.from(tbodyRows).some((row) => {
          const cells = row.querySelectorAll("td")
          return cells.length > 1 // Value rows have multiple cells
        })
        expect(hasValueCells).toBe(false)
      }

      // The second header row should have multiple cells (date + values)
      const secondRowCells = secondRow?.querySelectorAll("td, th")
      expect(secondRowCells?.length).toBeGreaterThan(1)
    })

    it("should display As At date with same font size and bold styling as the values", () => {
      const { container } = render(
        <table>
          <SummaryHeader
            portfolio={mockPortfolio}
            portfolioSummary={mockSummary}
          />
          <SummaryRow />
        </table>,
      )

      const thead = container.querySelector("thead")
      const theadRows = thead?.querySelectorAll("tr")
      const secondRow = theadRows?.[1]

      // Get the date cell (first cell in second row)
      const dateCell = secondRow?.querySelector("td")
      expect(dateCell).toBeInTheDocument()

      // Date cell should have matching font size classes as value cells
      expect(dateCell).toHaveClass("text-sm")

      // Date cell should be bold/medium weight to match values
      const hasFontWeight =
        dateCell?.classList.contains("font-bold") ||
        dateCell?.classList.contains("font-medium")
      expect(hasFontWeight).toBe(true)
    })
  })
})

describe("Summary as-at date and gain colours", () => {
  afterEach(() => {
    mockHideValues = false
  })

  beforeEach(() => mockSetAsAt.mockClear())

  const dateInputs = (container: HTMLElement): HTMLInputElement[] =>
    Array.from(container.querySelectorAll("input"))

  it.each([
    [
      "mobile and tablet headers",
      <SummaryHeaderMobile key="m" portfolio={mockPortfolio} />,
      ["input text-xs w-28", "input text-sm"],
    ],
    [
      "desktop header",
      <table key="d">
        <SummaryHeader portfolio={mockPortfolio} />
      </table>,
      ["input text-sm font-medium"],
    ],
  ])("submits a valid as-at date from the %s", async (_name, ui, classes) => {
    const { container } = render(ui)
    const inputs = dateInputs(container)
    expect(inputs.map((i) => i.className)).toEqual(classes)

    fireEvent.change(inputs[0], { target: { value: "2024-03-04" } })
    await waitFor(() => expect(mockSetAsAt).toHaveBeenCalledWith("2024-03-04"))
    // One form per breakpoint, one field behind them.
    inputs.forEach((i) => expect(i.value).toBe("2024-03-04"))
  })

  it("ignores a cleared as-at date", async () => {
    const { container } = render(
      <SummaryHeaderMobile portfolio={mockPortfolio} />,
    )
    fireEvent.change(dateInputs(container)[0], { target: { value: "" } })
    await new Promise((r) => setTimeout(r, 0))
    expect(mockSetAsAt).not.toHaveBeenCalled()
  })

  it("hides the IRR with the other figures on a narrow screen", () => {
    mockHideValues = true
    const { container, getAllByText } = render(
      <SummaryRowMobile {...mockSummary} />,
    )
    expect(container).not.toHaveTextContent("15.00")
    expect(getAllByText("****")).toHaveLength(4)
  })

  it.each([
    [0.1, 5, "text-emerald-700", "text-emerald-700"],
    [-0.1, -5, "text-red-600", "text-red-600"],
    [0, 0, "text-slate-700", "text-slate-700"],
    [0.1, -5, "text-emerald-700", "text-red-600"],
  ])("colours irr %s and gain %s", (irr, gain, irrClass, gainClass) => {
    const summary = {
      ...mockSummary,
      totals: { ...mockSummary.totals, irr, gain },
    }
    const mobile = render(<SummaryRowMobile {...summary} />)
    const cells = mobile.container.querySelectorAll(".text-center")
    expect(cells[2].children[1]).toHaveClass(gainClass)
    expect(cells[3].children[1]).toHaveClass(irrClass)
    mobile.unmount()

    const desktop = render(
      <table>
        <SummaryHeader portfolio={mockPortfolio} portfolioSummary={summary} />
      </table>,
    )
    const values = desktop.container.querySelectorAll("tr:nth-child(2) td")
    expect(values[7]).toHaveClass(irrClass)
    expect(values[8]).toHaveClass(gainClass)
  })
})
