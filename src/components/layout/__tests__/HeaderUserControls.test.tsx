import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import HeaderUserControls from "../HeaderUserControls"
import { useUser } from "@auth0/nextjs-auth0/client"

const mockUseUser = useUser as jest.MockedFunction<typeof useUser>

let mockPreferences: { preferredName: string; zenMode?: boolean } = {
  preferredName: "Test User",
}
jest.mock("@contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: mockPreferences,
    isLoading: false,
    error: null,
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

let mockPathname = "/"
jest.mock("next/router", () => ({
  useRouter: () => ({ pathname: mockPathname, asPath: mockPathname }),
}))

// next/image needs a configured loader; the avatar is not under test.
jest.mock("next/image", () => ({
  __esModule: true,
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}))

const openAccountMenu = (): void => {
  fireEvent.click(screen.getByRole("button", { name: /Test User/ }))
}

const groupOf = (name: string): string[] =>
  Array.from(
    screen.getByRole("group", { name }).querySelectorAll("a"),
    (link) => `${link.textContent?.trim()} ${link.getAttribute("href")}`,
  )

jest.mock("@hooks/usePrivacyMode", () => ({
  usePrivacyMode: () => ({ hideValues: false, toggleHideValues: jest.fn() }),
}))

describe("HeaderUserControls", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockPathname = "/"
    mockPermissions = { ...mockPermissions, admin: false, canUseAi: false }
    mockPreferences = { preferredName: "Test User" }
  })

  it("keeps what the account menu already held", () => {
    render(<HeaderUserControls />)
    openAccountMenu()
    for (const [name, href] of [
      ["Settings", "/settings"],
      ["Milestones", "/milestones"],
      ["Shares", "/shares"],
      ["Logout", "/auth/logout"],
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href)
    }
  })

  it("holds the tools as a Tools group", () => {
    render(<HeaderUserControls />)
    openAccountMenu()
    expect(groupOf("Tools")).toEqual([
      "FX rates /fx",
      "FX calculator /fx/calculator",
      "Tax rates /tax-rates",
      "Cost stack /tools/cost-stack",
    ])
  })

  it("adds Chat to Tools for a user with AI access", () => {
    mockPermissions = { ...mockPermissions, canUseAi: true }
    render(<HeaderUserControls />)
    openAccountMenu()
    expect(groupOf("Tools")).toContain("Chat /chat")
  })

  it("holds the admin pages as an Admin group, for an admin", () => {
    mockPermissions = { ...mockPermissions, admin: true }
    render(<HeaderUserControls />)
    openAccountMenu()
    expect(groupOf("Admin")).toEqual([
      "Overview /admin",
      "Services /admin/services",
      "Tasks /admin/tasks",
      "Reviews and Briefings /admin/ai-quota",
      "Metrics /admin/metrics",
      "Loggers /admin/loggers",
      "Assets /admin/assets",
      "Accounting Types /admin/accounting-types",
      "Scenarios /admin/scenarios",
    ])
  })

  it("holds the same entries in zen mode and out of it", () => {
    mockPermissions = { ...mockPermissions, admin: true, canUseAi: true }
    const entries = (zenMode: boolean): string[] => {
      mockPreferences = { preferredName: "Test User", zenMode }
      const { unmount } = render(<HeaderUserControls />)
      openAccountMenu()
      const shown = screen
        .getAllByRole("link")
        .map(
          (link) => `${link.textContent?.trim()} ${link.getAttribute("href")}`,
        )
      unmount()
      return shown
    }
    const outOfZen = entries(false)
    expect(outOfZen).toEqual(
      expect.arrayContaining(["Chat /chat", "Scenarios /admin/scenarios"]),
    )
    expect(entries(true)).toEqual(outOfZen)
  })

  it("has no Admin group for anyone else", () => {
    render(<HeaderUserControls />)
    openAccountMenu()
    expect(
      screen.queryByRole("group", { name: "Admin" }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: "Overview" }),
    ).not.toBeInTheDocument()
  })

  it("marks the tool the user is on", () => {
    mockPathname = "/fx/calculator"
    render(<HeaderUserControls />)
    openAccountMenu()
    expect(screen.getByRole("link", { name: "FX calculator" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    // Its parent page is not the current one, though the path starts with it.
    for (const name of ["FX rates", "Tax rates"]) {
      expect(screen.getByRole("link", { name })).not.toHaveAttribute(
        "aria-current",
      )
    }
  })

  it("closes once a tool is chosen", () => {
    render(<HeaderUserControls />)
    openAccountMenu()
    fireEvent.click(screen.getByRole("link", { name: "FX rates" }))
    expect(
      screen.queryByRole("group", { name: "Tools" }),
    ).not.toBeInTheDocument()
  })

  it("renders styled Sign In button when not authenticated", () => {
    mockUseUser.mockReturnValueOnce({
      user: undefined,
      error: undefined,
      isLoading: false,
      invalidate: jest.fn(),
    } as unknown as ReturnType<typeof useUser>)

    render(<HeaderUserControls />)
    const cta = screen.getByRole("link", { name: /Sign In/i })
    expect(cta).toHaveAttribute("href", "/auth/login")
    // Privacy toggle hidden when unauth
    expect(
      screen.queryByRole("button", { name: /Hide values|Show values/i }),
    ).not.toBeInTheDocument()
  })
})
