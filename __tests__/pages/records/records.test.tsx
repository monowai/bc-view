import React from "react"
import { render, screen, fireEvent, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import RecordsPage from "@pages/records"
import { makePayslip } from "@test-fixtures/beancounter"
import { Payslip } from "types/beancounter"
import { formatDate } from "@lib/formatters"

jest.mock("@auth0/nextjs-auth0/client", () => ({
  withPageAuthRequired: (Component: React.ComponentType) => Component,
}))

let mockPayslips: {
  payslips: Payslip[]
  isLoading: boolean
  error: unknown
} = { payslips: [], isLoading: false, error: undefined }
jest.mock("@components/features/independence/usePayslips", () => ({
  usePayslips: () => mockPayslips,
}))

let mockSheets = {
  rows: [] as Array<{
    month: string
    actual: number
    budget: number
    estimated: boolean
    debitedFrom?: string
    categories: Array<{
      categoryLabelId: string
      categoryName: string
      actual: number
      budget: number | null
      estimated: boolean
      typed: number | null
      cardTotal: number | null
    }>
  }>,
  currency: "SGD",
  isLoading: false,
  unavailable: false,
}
jest.mock("@components/features/records/useExpenseSheets", () => ({
  useExpenseSheets: () => mockSheets,
}))

jest.mock("@components/features/independence/PayslipModal", () => ({
  __esModule: true,
  default: ({ payslip }: { payslip?: Payslip }) => (
    <div role="dialog">
      {payslip ? `editing payslip ${payslip.batch}` : "new payslip"}
    </div>
  ),
}))
jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: ({ initialMonth }: { initialMonth?: string }) => (
    <div role="dialog">spend log {initialMonth}</div>
  ),
}))

jest.mock("@components/features/wealth/CardLinesDialog", () => ({
  __esModule: true,
  default: ({
    month,
    category,
    spent,
    onClose,
  }: {
    month: string
    category: { categoryLabelId: string; categoryName: string }
    spent?: { typed: number; actual: number }
    onClose: () => void
  }) => (
    <div role="dialog" aria-label="card lines">
      {`card lines ${month} ${category.categoryLabelId}`}
      {spent && ` spent ${spent.typed}/${spent.actual}`}
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  ),
}))

const Page = RecordsPage as React.ComponentType

describe("records page", () => {
  beforeEach(() => {
    mockPayslips = { payslips: [], isLoading: false, error: undefined }
    mockSheets = {
      rows: [],
      currency: "SGD",
      isLoading: false,
      unavailable: false,
    }
  })

  it("opens on Payslips when payslips are recorded", () => {
    mockPayslips.payslips = [makePayslip({ batch: "ps-1" })]
    render(<Page />)
    expect(screen.getByRole("tab", { name: "Payslips" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("opens on Expenses for someone with no payslips, such as a retiree", () => {
    render(<Page />)
    expect(screen.getByRole("tab", { name: "Expenses" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("lists each payslip with the net pay svc-data derived", () => {
    mockPayslips.payslips = [
      makePayslip({
        batch: "ps-2",
        tradeDate: "2026-11-25",
        grossSalary: 6000,
        tax: 500,
        employeeContribution: 1200,
        // Deliberately not gross - employee - tax: the view must not recompute.
        netPay: 4321,
      }),
      makePayslip({ batch: "ps-1", tradeDate: "2026-10-25" }),
    ]
    render(<Page />)
    const rows = screen.getAllByRole("row").slice(1)
    expect(rows).toHaveLength(2)
    const first = within(rows[0])
    expect(first.getByText(formatDate("2026-11-25"))).toBeInTheDocument()
    expect(first.getByText("6,000.00")).toBeInTheDocument()
    expect(first.getByText("4,321.00")).toBeInTheDocument()
    expect(first.getByText("SGD Cash")).toBeInTheDocument()
  })

  it("notes whether each payslip's CPF was calculated or keyed", () => {
    mockPayslips.payslips = [
      makePayslip({ batch: "ps-3", cpfSource: "CALCULATED" }),
      makePayslip({ batch: "ps-2", cpfSource: "KEYED" }),
      makePayslip({
        batch: "ps-1",
        cpfAssetId: null,
        employeeContribution: 0,
        cpfSource: "NONE",
      }),
    ]
    render(<Page />)
    const rows = screen.getAllByRole("row").slice(1)
    expect(within(rows[0]).getByText("Calculated")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Keyed")).toBeInTheDocument()
    expect(within(rows[2]).queryByText(/Calculated|Keyed/)).toBeNull()
  })

  it("opens a payslip for amending from its row", () => {
    mockPayslips.payslips = [makePayslip({ batch: "ps-2" })]
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: /^Edit payslip/ }))
    expect(screen.getByText("editing payslip ps-2")).toBeInTheDocument()
  })

  it("offers to record a payslip when there are none", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Payslips" }))
    expect(screen.getByText("No payslips recorded")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Enter Payslip" }))
    expect(screen.getByText("new payslip")).toBeInTheDocument()
  })

  it("offers to record a payslip alongside the recorded ones", () => {
    mockPayslips.payslips = [makePayslip({ batch: "ps-2" })]
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Enter Payslip" }))
    expect(screen.getByText("new payslip")).toBeInTheDocument()
  })

  it("says so when payslips fail to load", () => {
    mockPayslips = {
      payslips: [],
      isLoading: false,
      error: { message: "boom" },
    }
    render(<Page />)
    expect(screen.getByText(/Could not load your payslips/)).toBeInTheDocument()
  })

  it("lists one expense sheet per month with recorded spend", () => {
    mockSheets.rows = [
      {
        month: "2026-11",
        actual: 2500,
        budget: 3000,
        estimated: false,
        debitedFrom: "DBS Savings",
        categories: [],
      },
      {
        month: "2026-10",
        actual: 2800,
        budget: 0,
        estimated: true,
        categories: [],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    const rows = screen.getAllByRole("row").slice(1)
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText("November 2026")).toBeInTheDocument()
    expect(within(rows[0]).getByText("SGD 2,500")).toBeInTheDocument()
    expect(within(rows[0]).getByText("SGD 3,000")).toBeInTheDocument()
    expect(within(rows[0]).getByText("DBS Savings")).toBeInTheDocument()
    expect(within(rows[1]).getByText("Estimated")).toBeInTheDocument()
  })

  it("opens the spend log at a sheet's month", () => {
    mockSheets.rows = [
      {
        month: "2026-10",
        actual: 2800,
        budget: 3000,
        estimated: false,
        categories: [],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    fireEvent.click(screen.getByRole("button", { name: /^Edit spend/ }))
    expect(screen.getByText("spend log 2026-10")).toBeInTheDocument()
  })

  it("expands a month into the categories it recorded", () => {
    mockSheets.rows = [
      {
        month: "2026-11",
        actual: 1330,
        budget: 1400,
        estimated: false,
        categories: [
          {
            categoryLabelId: "groceries",
            categoryName: "Groceries",
            actual: 1020,
            budget: 1100,
            estimated: false,
            typed: 20,
            cardTotal: 1000,
          },
          {
            categoryLabelId: "utilities",
            categoryName: "Utilities",
            actual: 310,
            budget: null,
            estimated: true,
            typed: null,
            cardTotal: null,
          },
        ],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    const toggle = screen.getByRole("button", {
      name: "Show categories for November 2026",
    })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("Groceries")).not.toBeInTheDocument()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute("aria-expanded", "true")
    const groceries = screen.getByText("Groceries").closest("tr")!
    expect(within(groceries).getByText("SGD 1,020")).toBeInTheDocument()
    expect(within(groceries).getByText("SGD 1,100")).toBeInTheDocument()
    const utilities = screen.getByText("Utilities").closest("tr")!
    expect(within(utilities).getByText("Estimated")).toBeInTheDocument()
    // No budget to compare: a dash, not a zero.
    expect(within(utilities).getByText("–")).toBeInTheDocument()
  })

  it("opens the card lines behind a category's spend, and closes them", () => {
    mockSheets.rows = [
      {
        month: "2026-11",
        actual: 1020,
        budget: 1100,
        estimated: false,
        categories: [
          {
            categoryLabelId: "groceries",
            categoryName: "Groceries",
            actual: 1020,
            budget: 1100,
            estimated: false,
            typed: 20,
            cardTotal: 1000,
          },
        ],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    fireEvent.click(
      screen.getByRole("button", { name: "Show categories for November 2026" }),
    )
    const spend = screen.getByRole("button", {
      name: "Card lines for Groceries, November 2026",
    })
    expect(spend).toHaveTextContent("SGD 1,020")

    fireEvent.click(spend)
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "card lines 2026-11 groceries spent 20/1020",
    )

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("passes no hand-entered split when nothing was typed", () => {
    mockSheets.rows = [
      {
        month: "2026-11",
        actual: 1000,
        budget: 0,
        estimated: false,
        categories: [
          {
            categoryLabelId: "groceries",
            categoryName: "Groceries",
            actual: 1000,
            budget: null,
            estimated: false,
            typed: null,
            cardTotal: 1000,
          },
        ],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    fireEvent.click(
      screen.getByRole("button", { name: "Show categories for November 2026" }),
    )
    fireEvent.click(
      screen.getByRole("button", {
        name: "Card lines for Groceries, November 2026",
      }),
    )
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "card lines 2026-11 groceries",
    )
    expect(screen.getByRole("dialog")).not.toHaveTextContent("spent")
  })

  it("leaves a category with no card statements as plain text", () => {
    mockSheets.rows = [
      {
        month: "2026-11",
        actual: 310,
        budget: 0,
        estimated: false,
        categories: [
          {
            categoryLabelId: "utilities",
            categoryName: "Utilities",
            actual: 310,
            budget: null,
            estimated: false,
            typed: 310,
            cardTotal: null,
          },
        ],
      },
    ]
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    fireEvent.click(
      screen.getByRole("button", { name: "Show categories for November 2026" }),
    )
    const row = screen.getByText("Utilities").closest("tr")!
    expect(within(row).getByText("SGD 310")).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Card lines for/ }),
    ).not.toBeInTheDocument()
  })

  it("offers to enter spend from the Expenses tab", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    fireEvent.click(screen.getByRole("button", { name: "Enter Spend" }))
    expect(screen.getByRole("dialog")).toHaveTextContent("spend log")
  })

  it("says when no spend is recorded", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("tab", { name: "Expenses" }))
    expect(screen.getByText("No spend recorded")).toBeInTheDocument()
  })
})
