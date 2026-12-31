import React from "react"
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import "@testing-library/jest-dom"
import { SWRConfig } from "swr"
import UsersPageDefault from "@pages/admin/users"
import {
  makeAdminUser,
  makeAgentQuota,
  makeAgentQuotaOverview,
} from "@test-fixtures/beancounter"
import { formatDate } from "@lib/formatters"

let mockAdmin = true
jest.mock("@hooks/usePermissions", () => ({
  usePermissions: () => ({ admin: mockAdmin, isLoading: false }),
}))

const UsersPage = UsersPageDefault as React.ComponentType

const users = [
  makeAdminUser({
    id: "u-default",
    email: "default@example.com",
    since: "2026-01-02",
    lastSeen: "2026-10-20T03:04:05Z",
  }),
  makeAdminUser({
    id: "u-custom",
    email: "custom@example.com",
    lastSeen: null,
    active: false,
  }),
  makeAdminUser({ id: "u-unlimited", email: "unlimited@example.com" }),
  makeAdminUser({ id: "u-disabled", email: "disabled@example.com" }),
]

const overview = makeAgentQuotaOverview({
  defaultLimit: 10,
  users: {
    "u-custom": makeAgentQuota({
      limit: 25,
      used: 3,
      remaining: 22,
      override: true,
    }),
    "u-unlimited": makeAgentQuota({
      limit: 0,
      used: 4,
      remaining: 0,
      override: true,
      unlimited: true,
    }),
    "u-disabled": makeAgentQuota({
      limit: 0,
      used: 0,
      remaining: 0,
      override: true,
    }),
  },
})

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response
}

let saveResponse: Response
const mockFetch = jest.fn()

beforeEach(() => {
  mockAdmin = true
  saveResponse = jsonResponse(200, { data: makeAgentQuota() })
  mockFetch.mockReset()
  mockFetch.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET"
    if (url === "/api/admin/users") {
      return Promise.resolve(jsonResponse(200, { data: users }))
    }
    if (url === "/api/admin/ai-quota" && method === "GET") {
      return Promise.resolve(jsonResponse(200, { data: overview }))
    }
    if (url.startsWith("/api/admin/ai-quota/")) {
      return Promise.resolve(saveResponse)
    }
    return Promise.resolve(jsonResponse(404, {}))
  })
  global.fetch = mockFetch as unknown as typeof fetch
})

function renderPage(): void {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <UsersPage />
    </SWRConfig>,
  )
}

async function row(id: string): Promise<ReturnType<typeof within>> {
  return within(await screen.findByTestId(`user-row-${id}`))
}

function saveCalls(): [string, RequestInit][] {
  return mockFetch.mock.calls.filter(([url]) =>
    String(url).startsWith("/api/admin/ai-quota/"),
  )
}

describe("admin Users page", () => {
  it("denies a non-admin", () => {
    mockAdmin = false
    renderPage()

    expect(screen.getByText("Access Denied")).toBeInTheDocument()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("merges users with the overview; an absent user is on the default", async () => {
    renderPage()

    const r = await row("u-default")
    expect(r.getByText("default@example.com")).toBeInTheDocument()
    expect(r.getByText(formatDate("2026-01-02"))).toBeInTheDocument()
    expect(r.getByText(formatDate("2026-10-20T03:04:05Z"))).toBeInTheDocument()
    expect(r.getByTestId("quota-use")).toHaveTextContent("0 of 10 used")
    expect(r.getByRole("combobox")).toHaveValue("default")
    expect(r.getByRole("option", { name: "Default (10)" })).toBeInTheDocument()
  })

  it("shows overrides, never-seen and inactive users", async () => {
    renderPage()

    const custom = await row("u-custom")
    expect(custom.getByTestId("quota-use")).toHaveTextContent("3 of 25 used")
    expect(custom.getByText("—")).toBeInTheDocument()
    expect(custom.getByText("Inactive")).toBeInTheDocument()
    expect(custom.getByRole("combobox")).toHaveValue("custom")
    expect(custom.getByRole("spinbutton")).toHaveValue(25)

    const unlimited = await row("u-unlimited")
    expect(unlimited.getByTestId("quota-use")).toHaveTextContent("Unlimited")
    expect(unlimited.getByRole("combobox")).toHaveValue("unlimited")

    const disabled = await row("u-disabled")
    expect(disabled.getByTestId("quota-use")).toHaveTextContent("Disabled")
    expect(disabled.getByRole("combobox")).toHaveValue("disabled")
  })

  it("disables Save until the allowance changes", async () => {
    renderPage()
    const r = await row("u-default")

    expect(r.getByRole("button", { name: /^Save/ })).toBeDisabled()
    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "unlimited" },
    })
    expect(r.getByRole("button", { name: /^Save/ })).toBeEnabled()
  })

  it("Default sends a DELETE", async () => {
    renderPage()
    const r = await row("u-custom")

    fireEvent.change(r.getByRole("combobox"), { target: { value: "default" } })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(saveCalls()).toHaveLength(1))
    const [url, init] = saveCalls()[0]
    expect(url).toBe("/api/admin/ai-quota/u-custom")
    expect(init.method).toBe("DELETE")
    expect(init.body).toBeUndefined()
  })

  it("Custom sends a PUT with the weekly limit", async () => {
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), { target: { value: "custom" } })
    fireEvent.change(r.getByRole("spinbutton"), { target: { value: "42" } })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(saveCalls()).toHaveLength(1))
    const [url, init] = saveCalls()[0]
    expect(url).toBe("/api/admin/ai-quota/u-default")
    expect(init.method).toBe("PUT")
    expect(JSON.parse(String(init.body))).toEqual({ weeklyLimit: 42 })
  })

  it("will not save a custom limit below one", async () => {
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), { target: { value: "custom" } })
    fireEvent.change(r.getByRole("spinbutton"), { target: { value: "0" } })

    expect(r.getByRole("button", { name: /^Save/ })).toBeDisabled()
  })

  it("Unlimited sends a PUT with unlimited true", async () => {
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "unlimited" },
    })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(saveCalls()).toHaveLength(1))
    const [url, init] = saveCalls()[0]
    expect(url).toBe("/api/admin/ai-quota/u-default")
    expect(init.method).toBe("PUT")
    expect(JSON.parse(String(init.body))).toEqual({ unlimited: true })
  })

  it("Disabled sends a PUT with a weekly limit of zero", async () => {
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "disabled" },
    })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(saveCalls()).toHaveLength(1))
    const [, init] = saveCalls()[0]
    expect(init.method).toBe("PUT")
    expect(JSON.parse(String(init.body))).toEqual({ weeklyLimit: 0 })
  })

  it("revalidates the overview after a save", async () => {
    renderPage()
    const r = await row("u-default")
    const overviewLoads = (): number =>
      mockFetch.mock.calls.filter(([url]) => url === "/api/admin/ai-quota")
        .length
    const before = overviewLoads()

    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "unlimited" },
    })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(overviewLoads()).toBeGreaterThan(before))
  })

  it("shows an inline error when the save fails", async () => {
    saveResponse = jsonResponse(500, { message: "svc-agent unavailable" })
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "unlimited" },
    })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    expect(await r.findByRole("alert")).toHaveTextContent(
      "svc-agent unavailable",
    )
  })

  it("names each Save button by the user it saves", async () => {
    renderPage()
    const r = await row("u-default")

    expect(
      r.getByRole("button", { name: "Save allowance for default@example.com" }),
    ).toBeInTheDocument()
  })

  it("does not report a saved change as failed when the reload fails", async () => {
    let overviewLoads = 0
    const base = mockFetch.getMockImplementation()
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/admin/ai-quota" && (init?.method ?? "GET") === "GET") {
        overviewLoads += 1
        if (overviewLoads > 1) return Promise.reject(new Error("offline"))
      }
      return base!(url, init)
    })
    renderPage()
    const r = await row("u-default")

    fireEvent.change(r.getByRole("combobox"), {
      target: { value: "unlimited" },
    })
    fireEvent.click(r.getByRole("button", { name: /^Save/ }))

    await waitFor(() => expect(overviewLoads).toBeGreaterThan(1))
    expect(r.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("shows the load error, not an empty list, when users cannot be read", async () => {
    const base = mockFetch.getMockImplementation()
    mockFetch.mockImplementation((url: string, init?: RequestInit) =>
      url === "/api/admin/users"
        ? Promise.resolve(jsonResponse(500, { message: "down" }))
        : base!(url, init),
    )
    renderPage()

    await waitFor(() =>
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument(),
    )
    expect(screen.queryByText("No users found")).not.toBeInTheDocument()
  })

  it("filters rows by email", async () => {
    renderPage()
    await row("u-default")

    fireEvent.change(screen.getByLabelText("Filter by email"), {
      target: { value: "CUSTOM" },
    })

    expect(screen.getByTestId("user-row-u-custom")).toBeInTheDocument()
    expect(screen.queryByTestId("user-row-u-default")).not.toBeInTheDocument()
  })

  function use(replacement: ReturnType<typeof makeAdminUser>[]): void {
    const base = mockFetch.getMockImplementation()
    mockFetch.mockImplementation((url: string, init?: RequestInit) =>
      url === "/api/admin/users"
        ? Promise.resolve(jsonResponse(200, { data: replacement }))
        : base!(url, init),
    )
  }

  function respond(
    method: string,
    path: string,
    status: number,
    body: unknown,
  ): void {
    const base = mockFetch.getMockImplementation()
    mockFetch.mockImplementation((url: string, init?: RequestInit) =>
      url === path && (init?.method ?? "GET") === method
        ? Promise.resolve(jsonResponse(status, body))
        : base!(url, init),
    )
  }

  const calls = (method: string, path: string): unknown[] =>
    mockFetch.mock.calls.filter(
      ([url, init]) => url === path && (init?.method ?? "GET") === method,
    )

  it("says whose email is confirmed, and that no one else gets reviews", async () => {
    use([
      makeAdminUser({ id: "yes", emailConfirmed: true }),
      makeAdminUser({ id: "no", emailConfirmed: false }),
      makeAdminUser({ id: "unknown", emailConfirmed: null }),
    ])
    renderPage()

    const yes = await row("yes")
    expect(yes.getByTestId("email-state")).toHaveTextContent(
      /^Email confirmed$/,
    )
    expect(yes.getByTestId("quota-use")).toHaveTextContent("0 of 10 used")
    const no = await row("no")
    expect(no.getByTestId("email-state")).toHaveTextContent(
      "Email not confirmed",
    )
    expect(no.getByTestId("quota-use")).toHaveTextContent(
      "None until email confirmed",
    )
    const unknown = await row("unknown")
    expect(unknown.getByTestId("email-state")).toHaveTextContent(
      "Email status unknown",
    )
  })

  it("stores and removes the administrator role", async () => {
    use([
      makeAdminUser({ id: "plain", emailConfirmed: true, admin: false }),
      makeAdminUser({ id: "boss", emailConfirmed: true, admin: true }),
    ])
    respond("PUT", "/api/admin/users/plain/admin", 204, null)
    respond("DELETE", "/api/admin/users/boss/admin", 400, {
      message: "The last administrator cannot be removed",
    })
    renderPage()

    const plain = await row("plain")
    fireEvent.click(plain.getByRole("button", { name: /^Make admin/ }))
    await waitFor(() =>
      expect(calls("GET", "/api/admin/users").length).toBeGreaterThan(1),
    )
    expect(calls("PUT", "/api/admin/users/plain/admin")).toHaveLength(1)

    const boss = await row("boss")
    expect(boss.getByText("Admin")).toBeInTheDocument()
    expect(boss.getByRole("button", { name: /^Offboard/ })).toBeDisabled()
    fireEvent.click(boss.getByRole("button", { name: /^Remove admin/ }))
    expect(await boss.findByRole("alert")).toHaveTextContent(
      "The last administrator cannot be removed",
    )
  })

  it("offers admin only to a confirmed user, and nothing for an inactive one", async () => {
    use([
      makeAdminUser({ id: "no", emailConfirmed: false }),
      makeAdminUser({ id: "unknown", emailConfirmed: null }),
      makeAdminUser({ id: "gone", active: false }),
    ])
    renderPage()

    const no = await row("no")
    expect(no.getByRole("button", { name: /^Make admin/ })).toBeDisabled()
    const unknown = await row("unknown")
    expect(unknown.getByRole("button", { name: /^Make admin/ })).toBeDisabled()
    const gone = await row("gone")
    expect(gone.queryByRole("button", { name: /^Offboard/ })).toBeNull()
  })

  const offboardable = makeAdminUser({ id: "leaver", email: "leaver@b.com" })
  const preview = {
    data: {
      ownerIds: ["leaver"],
      summary: {
        portfolioCount: 1,
        assetCount: 2,
        taxRateCount: 0,
        brokerCount: 0,
      },
    },
  }

  it("offboards a user only once their email is typed", async () => {
    use([offboardable])
    respond("GET", "/api/admin/users/leaver/offboarding", 200, preview)
    respond("DELETE", "/api/admin/users/leaver", 200, { success: true })
    renderPage()
    const leaver = await row("leaver")
    fireEvent.click(leaver.getByRole("button", { name: /^Offboard/ }))

    const dialog = within(await screen.findByRole("dialog"))
    expect(
      await dialog.findByText(/1 portfolio with .* 2 private assets/),
    ).toBeInTheDocument()
    const confirm = dialog.getByRole("button", { name: /^Delete data/ })
    expect(confirm).toBeDisabled()
    fireEvent.change(dialog.getByRole("textbox"), {
      target: { value: "someone@b.com" },
    })
    expect(confirm).toBeDisabled()
    fireEvent.change(dialog.getByRole("textbox"), {
      target: { value: "leaver@b.com" },
    })
    fireEvent.click(confirm)

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(calls("DELETE", "/api/admin/users/leaver")).toHaveLength(1)
    expect(calls("GET", "/api/admin/users").length).toBeGreaterThan(1)
  })

  it("keeps the dialog open with the reason when offboarding fails", async () => {
    use([offboardable])
    respond("GET", "/api/admin/users/leaver/offboarding", 200, preview)
    respond("DELETE", "/api/admin/users/leaver", 502, {
      message: "Could not delete the user's retirement plans.",
    })
    renderPage()
    const leaver = await row("leaver")
    fireEvent.click(leaver.getByRole("button", { name: /^Offboard/ }))
    const dialog = within(await screen.findByRole("dialog"))
    fireEvent.change(await dialog.findByRole("textbox"), {
      target: { value: "leaver@b.com" },
    })
    fireEvent.click(dialog.getByRole("button", { name: /^Delete data/ }))

    expect(
      await dialog.findByText("Could not delete the user's retirement plans."),
    ).toBeInTheDocument()
  })

  it("shows why a user cannot be offboarded and offers no way to do it", async () => {
    use([offboardable])
    respond("GET", "/api/admin/users/leaver/offboarding", 400, {
      message: "Close your own account from Settings",
    })
    renderPage()
    const leaver = await row("leaver")
    fireEvent.click(leaver.getByRole("button", { name: /^Offboard/ }))
    const dialog = within(await screen.findByRole("dialog"))

    expect(
      await dialog.findByText("Close your own account from Settings"),
    ).toBeInTheDocument()
    expect(dialog.queryByRole("textbox")).toBeNull()
    expect(dialog.getByRole("button", { name: /^Delete data/ })).toBeDisabled()
  })
})
