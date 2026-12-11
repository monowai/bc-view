import React from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import HeaderBrand from "../HeaderBrand"
import { useUser } from "@auth0/nextjs-auth0/client"

const mockUseUser = useUser as jest.MockedFunction<typeof useUser>

jest.mock("next/router", () => ({
  useRouter: () => ({
    pathname: "/",
    events: { on: jest.fn(), off: jest.fn() },
    push: jest.fn(),
  }),
}))

let mockPermissions = {
  ai: false,
  preview: false,
  admin: false,
  canUseAi: false,
  isLoading: false,
}
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => mockPermissions,
}))

// Portfolio count drives zen mode (single portfolio hides portfolio-list nav).
let mockPortfolios: Array<{ id: string; code?: string }> = []
jest.mock("@hooks/usePortfolios", () => ({
  usePortfolios: () => ({ portfolios: mockPortfolios }),
}))

// Pending proposed-transaction count drives the To Review pill and menu dot.
let mockProposedCount = 0
jest.mock("@hooks/useProposedCount", () => ({
  useProposedCount: () => mockProposedCount,
}))

jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Monthly Spend" />,
}))

jest.mock("@components/features/independence/PayslipTemplateDialog", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Set Up Payslip" />,
}))

jest.mock("@components/features/independence/BudgetDialog", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Budget" />,
}))

describe("HeaderBrand", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockPortfolios = [{ id: "pf-1" }, { id: "pf-2" }] // master mode by default
    mockProposedCount = 0
  })

  it("Wealth dropdown links To Review to the proposed transactions page", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(screen.getByRole("link", { name: /To Review/ })).toHaveAttribute(
      "href",
      "/trns/proposed",
    )
  })

  it("Invest dropdown links to Assets; Wealth no longer does", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Invest/i }))
    expect(screen.getByRole("link", { name: "Assets" })).toHaveAttribute(
      "href",
      "/accounts",
    )
    fireEvent.click(screen.getByRole("button", { name: /^Invest/i }))
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(
      screen.queryByRole("link", { name: "Assets" }),
    ).not.toBeInTheDocument()
  })

  it("Invest dropdown no longer carries the proposed transactions entry", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Invest/i }))
    expect(
      screen.queryByRole("link", { name: /Transactions/ }),
    ).not.toBeInTheDocument()
  })

  it("flags Wealth and counts To Review when proposals are pending", () => {
    mockProposedCount = 3
    render(<HeaderBrand />)
    const wealth = screen.getByRole("button", { name: /^Wealth/i })
    expect(wealth).toHaveAccessibleName(/3 to review/)
    fireEvent.click(wealth)
    expect(screen.getByRole("link", { name: /To Review/ })).toHaveTextContent(
      "3",
    )
  })

  it("shows no count or flag when nothing is pending", () => {
    render(<HeaderBrand />)
    const wealth = screen.getByRole("button", { name: /^Wealth/i })
    expect(wealth).toHaveAccessibleName("Wealth")
    fireEvent.click(wealth)
    expect(screen.getByRole("link", { name: /To Review/ })).toHaveTextContent(
      /^To Review$/,
    )
  })

  it("shows an in-development badge linking to the repo, even when unauthenticated", () => {
    mockUseUser.mockReturnValueOnce({
      user: undefined,
      error: undefined,
      isLoading: false,
      invalidate: jest.fn(),
    } as unknown as ReturnType<typeof useUser>)

    render(<HeaderBrand />)
    const badge = screen.getByRole("link", { name: /development/i })
    expect(badge).toHaveAttribute("href", "https://github.com/monowai/bc-view")
    expect(badge).toHaveTextContent(/beta/i)
  })

  it("renders nav dropdowns for authenticated user", () => {
    render(<HeaderBrand />)
    expect(screen.getByRole("button", { name: /^Wealth/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Invest/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Plan/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Tools/i })).toBeInTheDocument()
  })

  it("shows the Portfolios link in master mode (multiple portfolios)", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(
      screen.getByRole("link", { name: /Portfolios/i }),
    ).toBeInTheDocument()
  })

  it("Wealth dropdown links to the Watchlist", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(screen.getByRole("link", { name: /^Watchlist$/i })).toHaveAttribute(
      "href",
      "/watchlist",
    )
  })

  it("Admin dropdown links to Reviews and Briefings for an admin", () => {
    mockPermissions = { ...mockPermissions, admin: true }
    try {
      render(<HeaderBrand />)
      fireEvent.click(screen.getByRole("button", { name: /^Admin/i }))
      expect(
        screen.getByRole("link", { name: /^Reviews and Briefings$/i }),
      ).toHaveAttribute("href", "/admin/ai-quota")
    } finally {
      mockPermissions = { ...mockPermissions, admin: false }
    }
  })

  it("Wealth dropdown links to the image import", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(screen.getByRole("link", { name: /^Import$/i })).toHaveAttribute(
      "href",
      "/brokers/import",
    )
  })

  it("hides the Portfolios link in zen mode (single portfolio)", () => {
    mockPortfolios = [{ id: "pf-1" }]
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    // Net Worth still there; the portfolio list is gone.
    expect(screen.getByRole("link", { name: /Net Worth/i })).toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: /Portfolios/i }),
    ).not.toBeInTheDocument()
  })

  it("links Holdings to the sole portfolio's positions in zen mode", () => {
    mockPortfolios = [{ id: "pf-1", code: "MY PF" }]
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(screen.getByRole("link", { name: /^Holdings$/i })).toHaveAttribute(
      "href",
      "/holdings/MY%20PF",
    )
  })

  it("puts Holdings in the Portfolios slot, after Net Worth, in zen mode", () => {
    mockPortfolios = [{ id: "pf-1", code: "MY PF" }]
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    const labels = screen
      .getAllByRole("link")
      .map((link) => link.textContent?.trim())
    const netWorth = labels.indexOf("Net Worth")
    expect(netWorth).toBeGreaterThanOrEqual(0)
    expect(labels[netWorth + 1]).toBe("Holdings")
  })

  it("omits Holdings in master mode, where Portfolios is the entry point", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(
      screen.queryByRole("link", { name: /^Holdings$/i }),
    ).not.toBeInTheDocument()
  })

  it("Tools dropdown has a single Brokerage Accounts entry (Open Brokerage lives on /brokers)", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Tools/i }))
    const brokers = screen.getByRole("link", { name: /Brokerage Accounts/i })
    expect(brokers).toHaveAttribute("href", "/brokers")
    expect(
      screen.queryByRole("link", { name: /Open Brokerage/i }),
    ).not.toBeInTheDocument()
  })

  it("Tools dropdown offers Chat to a preview user", () => {
    mockPermissions = { ...mockPermissions, preview: true, canUseAi: true }
    try {
      render(<HeaderBrand />)
      fireEvent.click(screen.getByRole("button", { name: /^Tools/i }))
      expect(screen.getByRole("link", { name: /^Chat/i })).toHaveAttribute(
        "href",
        "/chat",
      )
    } finally {
      mockPermissions = { ...mockPermissions, preview: false, canUseAi: false }
    }
  })

  it("Tools dropdown hides Chat from a user without AI access", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Tools/i }))
    expect(
      screen.queryByRole("link", { name: /^Chat/i }),
    ).not.toBeInTheDocument()
  })

  it("Plan dropdown offers Enter Payslip", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    expect(
      screen.getByRole("button", { name: /^Enter Payslip$/i }),
    ).toBeInTheDocument()
  })

  it("Plan dropdown has Payslip after a divider, opening Set Up Payslip", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    const payslip = screen.getByRole("button", { name: /^Payslip$/i })
    expect(payslip.previousElementSibling).toHaveAttribute("role", "separator")

    fireEvent.click(payslip)
    expect(
      screen.getByRole("dialog", { name: "Set Up Payslip" }),
    ).toBeInTheDocument()
  })

  it("Plan dropdown ends with Budget, after Payslip, opening the budget", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    const budget = screen.getByRole("button", { name: /^Budget$/i })
    const panel = budget.parentElement as HTMLElement
    expect(panel.lastElementChild).toBe(budget)
    expect(budget.previousElementSibling).toBe(
      screen.getByRole("button", { name: /^Payslip$/i }),
    )

    fireEvent.click(budget)
    expect(screen.getByRole("dialog", { name: "Budget" })).toBeInTheDocument()
  })

  it("Plan dropdown links to the payslip and expense records", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    expect(
      screen.getByRole("link", { name: /^Payslips & Expenses$/i }),
    ).toHaveAttribute("href", "/records")
  })

  it("marks each domain with its capability icon (DESIGN.md)", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Wealth/i }))
    expect(
      screen.getByRole("link", { name: /^Net Worth$/i }).querySelector("i"),
    ).toHaveClass("fa-coins")
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    expect(
      screen.getByRole("link", { name: /^Independence$/i }).querySelector("i"),
    ).toHaveClass("fa-umbrella-beach")
    expect(
      screen.getByRole("button", { name: /^Enter Spend$/i }).querySelector("i"),
    ).toHaveClass("fa-basket-shopping")
  })

  it("Plan dropdown opens the spend log from Enter Spend", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Plan/i }))
    fireEvent.click(screen.getByRole("button", { name: /^Enter Spend$/i }))
    expect(
      screen.getByRole("dialog", { name: "Monthly Spend" }),
    ).toBeInTheDocument()
  })

  it("Tools dropdown no longer offers Enter Payslip", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Tools/i }))
    expect(
      screen.getByRole("link", { name: /Cost Stack/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Enter Payslip$/i }),
    ).not.toBeInTheDocument()
  })

  it("Tools dropdown includes Cost Stack link", () => {
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /^Tools/i }))
    const link = screen.getByRole("link", { name: /Cost Stack/i })
    expect(link).toHaveAttribute("href", "/tools/cost-stack")
  })

  it("locks background scroll while the mobile menu is open", () => {
    window.scrollTo = jest.fn()
    render(<HeaderBrand />)
    const toggle = screen.getByRole("button", { name: /Navigation menu/i })
    expect(document.body.style.position).toBe("")
    fireEvent.click(toggle)
    expect(document.body.style.position).toBe("fixed")
    expect(document.body.style.overflow).toBe("hidden")
    fireEvent.click(toggle)
    expect(document.body.style.position).toBe("")
    expect(document.body.style.overflow).toBe("")
  })

  it("opens the mobile drawer and closes it via the backdrop", () => {
    window.scrollTo = jest.fn()
    render(<HeaderBrand />)
    expect(
      screen.queryByRole("dialog", { name: "Navigation" }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /Navigation menu/i }))
    expect(
      screen.getByRole("dialog", { name: "Navigation" }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByTestId("mobile-nav-backdrop"))
    expect(
      screen.queryByRole("dialog", { name: "Navigation" }),
    ).not.toBeInTheDocument()
  })

  it("closes the mobile drawer on Escape", () => {
    window.scrollTo = jest.fn()
    render(<HeaderBrand />)
    fireEvent.click(screen.getByRole("button", { name: /Navigation menu/i }))
    fireEvent.keyDown(document, { key: "Escape" })
    expect(
      screen.queryByRole("dialog", { name: "Navigation" }),
    ).not.toBeInTheDocument()
  })

  it("hides nav dropdowns when unauthenticated", () => {
    mockUseUser.mockReturnValueOnce({
      user: undefined,
      error: undefined,
      isLoading: false,
      invalidate: jest.fn(),
    } as unknown as ReturnType<typeof useUser>)

    render(<HeaderBrand />)
    expect(
      screen.queryByRole("button", { name: /^Wealth/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Invest/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Plan/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Tools/i }),
    ).not.toBeInTheDocument()
    // Mobile hamburger also hidden
    expect(
      screen.queryByRole("button", { name: /Navigation menu/i }),
    ).not.toBeInTheDocument()
  })
})
