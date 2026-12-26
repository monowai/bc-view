import React from "react"
import { render, screen, fireEvent, within } from "@testing-library/react"
import HeaderBrand from "../HeaderBrand"
import HeaderRecord from "../HeaderRecord"
import { HeaderDialogsProvider } from "../HeaderDialogs"
import { useUser } from "@auth0/nextjs-auth0/client"

const mockUseUser = useUser as jest.MockedFunction<typeof useUser>

let mockPathname = "/"
jest.mock("next/router", () => ({
  useRouter: () => ({
    pathname: mockPathname,
    asPath: mockPathname,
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
  usePortfolioList: () => ({ portfolios: mockPortfolios }),
}))

// Pending proposed-transaction count drives the To Review pill and menu dot.
let mockProposedCount = 0
jest.mock("@hooks/useProposedCount", () => ({
  useProposedCount: () => mockProposedCount,
}))

jest.mock("@components/features/wealth/SpendLogDialog", () => ({
  __esModule: true,
  default: ({ initialTab }: { initialTab?: string }) => (
    <div role="dialog" aria-label="Monthly Spend" data-tab={initialTab} />
  ),
}))

jest.mock("@components/features/independence/PayslipModal", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Enter Payslip" />,
}))

jest.mock("@components/features/independence/PayslipTemplateDialog", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Set Up Payslip" />,
}))

jest.mock("@components/features/independence/BudgetDialog", () => ({
  __esModule: true,
  default: () => <div role="dialog" aria-label="Budget" />,
}))

jest.mock("@components/features/transactions/RecordTrnDialog", () => ({
  __esModule: true,
  default: ({ form }: { form: string }) => (
    <div role="dialog" aria-label={`Record ${form}`} />
  ),
}))

// The bar as Header lays it out: the places, then the Record button, sharing
// the dialogs they open.
// jsdom has no PointerEvent, so a hover would lose its pointerType.
class TestPointerEvent extends MouseEvent {
  readonly pointerType: string
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerType = init.pointerType ?? ""
  }
}
if (!window.PointerEvent) {
  Object.defineProperty(window, "PointerEvent", { value: TestPointerEvent })
}

function renderBar(): void {
  render(
    <HeaderDialogsProvider>
      <HeaderBrand />
      <HeaderRecord />
    </HeaderDialogsProvider>,
  )
}

const open = (name: RegExp): void => {
  fireEvent.click(screen.getByRole("button", { name }))
}

const signedOut = (): void => {
  mockUseUser.mockReturnValue({
    user: undefined,
    error: undefined,
    isLoading: false,
    invalidate: jest.fn(),
  } as unknown as ReturnType<typeof useUser>)
}

describe("HeaderBrand", () => {
  const signedIn = mockUseUser.getMockImplementation()

  beforeEach(() => {
    jest.clearAllMocks()
    mockUseUser.mockImplementation(signedIn)
    mockPathname = "/"
    mockPortfolios = [{ id: "pf-1" }, { id: "pf-2" }] // master mode by default
    mockProposedCount = 0
    mockPermissions = { ...mockPermissions, admin: false, canUseAi: false }
  })

  it("offers Home, three lists of places and Record, and nothing else", () => {
    renderBar()
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    )
    for (const name of [/^Wealth/, /^Plan/, /^Invest/, /^Record$/]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument()
    }
    expect(
      screen.queryByRole("button", { name: /^Tools/ }),
    ).not.toBeInTheDocument()
  })

  it("keeps Admin out of the bar, even for an admin", () => {
    mockPermissions = { ...mockPermissions, admin: true }
    renderBar()
    expect(
      screen.queryByRole("button", { name: /^Admin/ }),
    ).not.toBeInTheDocument()
  })

  it("lists Wealth's places in order, each with its target", () => {
    renderBar()
    open(/^Wealth/)
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.classList.contains("menu-row"))
      .map((link) => [link.textContent?.trim(), link.getAttribute("href")])
    expect(links).toEqual([
      ["Net worth", "/wealth"],
      ["Portfolios", "/portfolios"],
      ["Holdings and income", "/holdings/aggregated"],
      ["How it is spread", "/allocation"],
      ["To review", "/trns/proposed"],
      ["Brokerage accounts", "/brokers"],
      ["Import", "/brokers/import"],
    ])
  })

  it("lists Plan's places, then the budget and payslip template", () => {
    renderBar()
    open(/^Plan/)
    expect(screen.getByRole("link", { name: "Your plan" })).toHaveAttribute(
      "href",
      "/independence",
    )
    expect(screen.getByRole("link", { name: "Your path" })).toHaveAttribute(
      "href",
      "/independence?view=plan",
    )
    expect(
      screen.getByRole("link", { name: "Payslips and spending" }),
    ).toHaveAttribute("href", "/records")
    const budget = screen.getByRole("button", { name: "Budget" })
    expect(budget.previousElementSibling).toHaveAttribute("role", "separator")
    expect(budget.nextElementSibling).toBe(
      screen.getByRole("button", { name: "Payslip template" }),
    )
  })

  it("Plan no longer holds the forms that record something", () => {
    renderBar()
    open(/^Plan/)
    expect(
      screen.queryByRole("button", { name: /payslip$/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /spend/i }),
    ).not.toBeInTheDocument()
  })

  it("opens the budget from Plan", () => {
    renderBar()
    open(/^Plan/)
    fireEvent.click(screen.getByRole("button", { name: "Budget" }))
    expect(screen.getByRole("dialog", { name: "Budget" })).toBeInTheDocument()
  })

  it("opens the payslip set-up from Plan's Payslip template", () => {
    renderBar()
    open(/^Plan/)
    fireEvent.click(screen.getByRole("button", { name: "Payslip template" }))
    expect(
      screen.getByRole("dialog", { name: "Set Up Payslip" }),
    ).toBeInTheDocument()
  })

  it("keeps a list open when a mouse user clicks the name they are hovering", () => {
    renderBar()
    const record = screen.getByRole("button", { name: "Record" })
    fireEvent.pointerEnter(record.parentElement as HTMLElement, {
      pointerType: "mouse",
    })
    expect(record).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(record)

    expect(record).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("button", { name: "A payslip" })).toBeVisible()
  })

  it("still closes an open list on a second click without a mouse over it", () => {
    renderBar()
    const record = screen.getByRole("button", { name: "Record" })
    fireEvent.click(record)
    fireEvent.click(record)

    expect(record).toHaveAttribute("aria-expanded", "false")
  })

  it("lists Invest's places, each with its target", () => {
    renderBar()
    open(/^Invest/)
    const targets: [string, string][] = [
      ["Models", "/rebalance/models"],
      ["Rebalance", "/rebalance"],
      ["Watchlist", "/watchlist"],
      ["Custom assets", "/accounts"],
      ["Asset lookup", "/assets/lookup"],
      ["News", "/news"],
    ]
    for (const [name, href] of targets) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href)
    }
  })

  describe("Record", () => {
    it("lists what can be entered", () => {
      renderBar()
      open(/^Record$/)
      const names = [
        "A trade",
        "A cash movement",
        "A payslip",
        "This month's spending",
        "A card or bank statement",
      ]
      for (const name of names) {
        expect(screen.getByRole("button", { name })).toBeInTheDocument()
      }
      expect(
        screen
          .getAllByRole("button")
          .map((button) => button.textContent ?? "")
          .filter((text) => names.includes(text)),
      ).toEqual(names)
      expect(
        screen.getByRole("link", { name: "A broker statement" }),
      ).toHaveAttribute("href", "/brokers/import")
    })

    it("opens and closes like the lists of places", () => {
      renderBar()
      const record = screen.getByRole("button", { name: /^Record$/ })
      expect(record).toHaveAttribute("aria-haspopup", "true")
      expect(record).toHaveAttribute("aria-expanded", "false")
      fireEvent.click(record)
      expect(record).toHaveAttribute("aria-expanded", "true")
      fireEvent.keyDown(record, { key: "Escape" })
      expect(record).toHaveAttribute("aria-expanded", "false")
      expect(
        screen.queryByRole("button", { name: "A payslip" }),
      ).not.toBeInTheDocument()
    })

    it("opens a trade to record, with nothing mounted until asked", () => {
      renderBar()
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      open(/^Record$/)
      fireEvent.click(screen.getByRole("button", { name: "A trade" }))
      expect(
        screen.getByRole("dialog", { name: "Record trade" }),
      ).toBeInTheDocument()
    })

    it("opens a cash movement to record", () => {
      renderBar()
      open(/^Record$/)
      fireEvent.click(screen.getByRole("button", { name: "A cash movement" }))
      expect(
        screen.getByRole("dialog", { name: "Record cash" }),
      ).toBeInTheDocument()
    })

    it("opens the payslip entry", () => {
      renderBar()
      open(/^Record$/)
      fireEvent.click(screen.getByRole("button", { name: "A payslip" }))
      expect(
        screen.getByRole("dialog", { name: "Enter Payslip" }),
      ).toBeInTheDocument()
    })

    it("opens the spend log on this month", () => {
      renderBar()
      open(/^Record$/)
      fireEvent.click(
        screen.getByRole("button", { name: "This month's spending" }),
      )
      expect(
        screen.getByRole("dialog", { name: "Monthly Spend" }),
      ).not.toHaveAttribute("data-tab")
    })

    it("opens the spend log on its Statement tab for a card statement", () => {
      renderBar()
      open(/^Record$/)
      fireEvent.click(
        screen.getByRole("button", { name: "A card or bank statement" }),
      )
      expect(
        screen.getByRole("dialog", { name: "Monthly Spend" }),
      ).toHaveAttribute("data-tab", "statement")
    })

    it("is hidden when unauthenticated", () => {
      signedOut()
      renderBar()
      expect(
        screen.queryByRole("button", { name: /^Record$/ }),
      ).not.toBeInTheDocument()
    })
  })

  it("flags Wealth and counts To review when proposals are pending", () => {
    mockProposedCount = 3
    renderBar()
    const wealth = screen.getByRole("button", { name: /^Wealth/i })
    expect(wealth).toHaveAccessibleName(/3 to review/)
    fireEvent.click(wealth)
    expect(screen.getByRole("link", { name: /To review/ })).toHaveTextContent(
      "3",
    )
  })

  it("shows no count or flag when nothing is pending", () => {
    renderBar()
    const wealth = screen.getByRole("button", { name: /^Wealth/i })
    expect(wealth).toHaveAccessibleName("Wealth")
    fireEvent.click(wealth)
    expect(screen.getByRole("link", { name: /To review/ })).toHaveTextContent(
      /^To review$/,
    )
  })

  it("marks the list and the entry of the page the user is on", () => {
    mockPathname = "/allocation"
    renderBar()
    const wealth = screen.getByRole("button", { name: /^Wealth/ })
    expect(wealth.className).toContain("after:bg-blue-400")
    expect(
      screen.getByRole("button", { name: /^Invest/ }).className,
    ).not.toContain("after:bg-blue-400")
    fireEvent.click(wealth)
    expect(screen.getByRole("link", { name: "How it is spread" })).toHaveClass(
      "bg-wealth-50",
    )
    expect(screen.getByRole("link", { name: "Net worth" })).not.toHaveClass(
      "bg-wealth-50",
    )
  })

  it.each([
    ["/independence", /^Plan/, "Your plan", "independence"],
    ["/independence?view=plan", /^Plan/, "Your path", "independence"],
    ["/watchlist", /^Invest/, "Watchlist", "invest"],
  ])("tints the current entry on %s with its list's colour", (...args) => {
    const [pathname, list, entry, tone] = args
    mockPathname = pathname
    renderBar()
    open(list)
    expect(screen.getByRole("link", { name: entry })).toHaveClass(
      `bg-${tone}-50`,
      `text-${tone}-700`,
    )
  })

  it("marks the current entry of Record in grey, and not the button", () => {
    mockPathname = "/brokers/import"
    renderBar()
    const record = screen.getByRole("button", { name: /^Record$/ })
    expect(record.className).not.toContain("after:bg-blue-400")
    fireEvent.click(record)
    expect(
      screen.getByRole("link", { name: "A broker statement" }),
    ).toHaveClass("bg-gray-50", "text-gray-700")
  })

  it("marks Home on the home page only", () => {
    renderBar()
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    )
  })

  it("does not mark Home on another page", () => {
    mockPathname = "/wealth"
    renderBar()
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
    )
  })

  it("shows an in-development badge linking to the repo, even when unauthenticated", () => {
    signedOut()
    renderBar()
    const badge = screen.getByRole("link", { name: /development/i })
    expect(badge).toHaveAttribute("href", "https://github.com/monowai/bc-view")
    expect(badge).toHaveTextContent(/beta/i)
  })

  it("marks each domain with its capability icon (DESIGN.md)", () => {
    renderBar()
    open(/^Wealth/)
    expect(
      screen.getByRole("link", { name: "Net worth" }).querySelector("i"),
    ).toHaveClass("fa-coins")
    open(/^Plan/)
    expect(
      screen.getByRole("link", { name: "Your plan" }).querySelector("i"),
    ).toHaveClass("fa-umbrella-beach")
  })

  it("hides the Portfolios link in zen mode (single portfolio)", () => {
    mockPortfolios = [{ id: "pf-1" }]
    renderBar()
    open(/^Wealth/)
    expect(screen.getByRole("link", { name: "Net worth" })).toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: /Portfolios/i }),
    ).not.toBeInTheDocument()
  })

  it("puts Holdings in the Portfolios slot, after Net worth, in zen mode", () => {
    mockPortfolios = [{ id: "pf-1", code: "MY PF" }]
    renderBar()
    open(/^Wealth/)
    expect(screen.getByRole("link", { name: "Holdings" })).toHaveAttribute(
      "href",
      "/holdings/MY%20PF",
    )
    const labels = screen
      .getAllByRole("link")
      .map((link) => link.textContent?.trim())
    expect(labels[labels.indexOf("Net worth") + 1]).toBe("Holdings")
  })

  it("omits Holdings in master mode, where Portfolios is the entry point", () => {
    renderBar()
    open(/^Wealth/)
    expect(
      screen.queryByRole("link", { name: "Holdings" }),
    ).not.toBeInTheDocument()
  })

  describe("mobile drawer", () => {
    const openDrawer = (): HTMLElement => {
      window.scrollTo = jest.fn()
      renderBar()
      fireEvent.click(screen.getByRole("button", { name: /Navigation menu/i }))
      return screen.getByRole("dialog", { name: "Navigation" })
    }

    const groups = (drawer: HTMLElement): (string | null)[] =>
      Array.from(drawer.querySelectorAll("nav p")).map((p) => p.textContent)

    it("has the same groups in the same order, then Record and Tools", () => {
      expect(groups(openDrawer())).toEqual([
        "Wealth",
        "Plan",
        "Invest",
        "Record",
        "Tools",
      ])
    })

    it("ends with Admin for an admin", () => {
      mockPermissions = { ...mockPermissions, admin: true }
      const drawer = openDrawer()
      expect(groups(drawer).at(-1)).toBe("Admin")
      expect(
        within(drawer).getByRole("link", { name: "Reviews and Briefings" }),
      ).toHaveAttribute("href", "/admin/ai-quota")
    })

    it("starts with Home", () => {
      const drawer = openDrawer()
      expect(within(drawer).getAllByRole("link")[0]).toHaveAttribute(
        "href",
        "/",
      )
      expect(within(drawer).getAllByRole("link")[0]).toHaveTextContent("Home")
    })

    it("offers Chat under Tools to a user with AI access only", () => {
      mockPermissions = { ...mockPermissions, canUseAi: true }
      const drawer = openDrawer()
      expect(
        within(drawer).getByRole("link", { name: "Chat" }),
      ).toHaveAttribute("href", "/chat")
    })

    it("hides Chat from a user without AI access", () => {
      const drawer = openDrawer()
      expect(
        within(drawer).queryByRole("link", { name: "Chat" }),
      ).not.toBeInTheDocument()
      expect(
        within(drawer).getByRole("link", { name: "Cost stack" }),
      ).toHaveAttribute("href", "/tools/cost-stack")
    })

    it("opens a card statement from its Record group", () => {
      const drawer = openDrawer()
      fireEvent.click(
        within(drawer).getByRole("button", {
          name: "A card or bank statement",
        }),
      )
      expect(
        screen.queryByRole("dialog", { name: "Navigation" }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole("dialog", { name: "Monthly Spend" }),
      ).toHaveAttribute("data-tab", "statement")
    })

    it("locks background scroll while open", () => {
      window.scrollTo = jest.fn()
      renderBar()
      const toggle = screen.getByRole("button", { name: /Navigation menu/i })
      expect(document.body.style.position).toBe("")
      fireEvent.click(toggle)
      expect(document.body.style.position).toBe("fixed")
      expect(document.body.style.overflow).toBe("hidden")
      fireEvent.click(toggle)
      expect(document.body.style.position).toBe("")
      expect(document.body.style.overflow).toBe("")
    })

    it("closes via the backdrop", () => {
      openDrawer()
      fireEvent.click(screen.getByTestId("mobile-nav-backdrop"))
      expect(
        screen.queryByRole("dialog", { name: "Navigation" }),
      ).not.toBeInTheDocument()
    })

    it("closes on Escape", () => {
      openDrawer()
      fireEvent.keyDown(document, { key: "Escape" })
      expect(
        screen.queryByRole("dialog", { name: "Navigation" }),
      ).not.toBeInTheDocument()
    })
  })

  it("hides the lists and the menu button when unauthenticated", () => {
    signedOut()
    renderBar()
    for (const name of [/^Wealth/, /^Plan/, /^Invest/, /Navigation menu/i]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument()
    }
    expect(screen.queryByRole("link", { name: "Home" })).not.toBeInTheDocument()
  })
})
