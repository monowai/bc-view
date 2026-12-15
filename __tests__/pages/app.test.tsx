import Home from "@pages/index"
import React from "react"
import { render, screen, waitFor } from "@testing-library/react"
import { portfolioResult } from "../fixtures"
import { enableFetchMocks } from "jest-fetch-mock"
import simpleGit from "../../__mocks__/simple-git"
import { useUser } from "@auth0/nextjs-auth0/client"

const mockUseUser = useUser as jest.MockedFunction<typeof useUser>

enableFetchMocks()

// Mock RegistrationContext to return registered state immediately
jest.mock("../../src/contexts/RegistrationContext", () => ({
  useRegistration: () => ({
    isChecking: false,
    isRegistered: true,
    isNewlyRegistered: false,
    isOnboardingComplete: true,
    markOnboardingComplete: jest.fn(),
    error: null,
  }),
  RegistrationProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}))

// Mock UserPreferencesContext to avoid loading state
jest.mock("../../src/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    preferences: {
      baseCurrencyCode: "USD",
      reportingCurrencyCode: "USD",
      preferredName: "Test User",
    },
    isLoading: false,
    error: null,
  }),
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}))

describe("<Home />", () => {
  beforeEach(() => {
    fetchMock.resetMocks()
    // Set localStorage to indicate onboarding is complete
    localStorage.setItem("bc_onboarding_complete", "true")
  })

  afterEach(() => {
    localStorage.clear()
  })

  test("renders for authorised user", async () => {
    const git = simpleGit()
    expect(git)

    // Real SWR against the BFF routes: one portfolio, nothing else recorded.
    const answers: Array<[string, unknown]> = [
      ["/api/portfolios", portfolioResult],
      ["/api/payslips/recurring", { data: null }],
      ["/api/independence/settings", { id: "settings-1", lifeExpectancy: 0 }],
      ["/api/independence/spend/sheets", { currency: null, data: [] }],
      ["/count", { count: 0 }],
    ]
    fetchMock.mockResponse((req) =>
      Promise.resolve(
        JSON.stringify(
          answers.find(([path]) => req.url.includes(path))?.[1] ?? { data: [] },
        ),
      ),
    )

    render(<Home />)

    // With a portfolio and nothing else, the path is on its second step.
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "You are on step 2 of 4",
      }),
    ).toBeInTheDocument()
    expect(screen.getByText("Welcome back, Test User")).toBeInTheDocument()
    expect(screen.getByText("You have 1 portfolio.")).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Open net worth" }),
    ).toHaveAttribute("href", "/wealth")
  })

  test("renders unauth landing with Sign In CTA when no user", async () => {
    mockUseUser.mockReturnValue({
      user: undefined,
      error: undefined,
      isLoading: false,
      invalidate: jest.fn(),
    } as unknown as ReturnType<typeof useUser>)

    render(<Home />)

    // Logged-out visitors get the marketing landing.
    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: /your whole financial picture/i,
        }),
      ).toBeInTheDocument()
    })

    const signIn = screen.getByRole("link", { name: /^Sign in$/i })
    expect(signIn).toHaveAttribute("href", "/auth/login")

    // The three pillars link to their learn pages.
    const learn = screen.getAllByRole("link", { name: /learn more/i })
    expect(learn.map((l) => l.getAttribute("href"))).toEqual([
      "/learn/wealth",
      "/learn/independence",
      "/learn/strategy",
    ])

    // No authed-only chrome on the marketing landing.
    expect(screen.queryByText(/Let's Get You Started/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Welcome back/i)).not.toBeInTheDocument()
  })
})
