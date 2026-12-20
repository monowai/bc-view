import React from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@testing-library/jest-dom"
import useSwr, { mutate } from "swr"
import AccountsPage from "@pages/accounts"
import { makeAsset, makeAssetEdits } from "@test-fixtures/beancounter"
import { Asset } from "types/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
  mutate: jest.fn().mockResolvedValue(undefined),
}))

const mockUpdateAsset = jest.fn()
const mockDeleteAsset = jest.fn()
const mockSetAssetSector = jest.fn()
const mockWritePrice = jest.fn()

jest.mock("@utils/api/client/assets", () => ({
  assetsKey: "/api/assets",
  assetsExportUrl: "/api/assets/export",
  deleteAsset: (...a: unknown[]) => mockDeleteAsset(...a),
  importAssets: jest.fn(),
  updateAsset: (...a: unknown[]) => mockUpdateAsset(...a),
}))
jest.mock("@utils/api/client/classifications", () => ({
  sectorsKey: "/api/classifications/sectors",
  setAssetSector: (...a: unknown[]) => mockSetAssetSector(...a),
}))
jest.mock("@utils/api/client/prices", () => ({
  writePrice: (...a: unknown[]) => mockWritePrice(...a),
}))
jest.mock("@utils/api/client/holdings", () => ({
  aggregatedHoldingsTodayKey: "/api/holdings/aggregated",
}))
// The tab the page opens on comes from `?tab=`, once the router is ready.
const mockRouter: { isReady: boolean; query: Record<string, string> } = {
  isReady: true,
  query: {},
}
jest.mock("next/router", () => ({
  useRouter: () => ({ push: jest.fn(), ...mockRouter }),
}))
jest.mock("@components/features/accounts/ManageInstitutions", () => ({
  __esModule: true,
  default: (p: {
    onDirtyChange?: (count: number) => void
    section?: string
  }) => (
    <div>
      <span>{"institutions-body"}</span>
      <span>{`section:${p.section}`}</span>
      <button onClick={() => p.onDirtyChange?.(1)}>
        {"dirty-institutions"}
      </button>
    </div>
  ),
}))

// Dialogs and overview have their own tests; expose just the callbacks the page wires.
jest.mock("@components/features/accounts/OverviewTab", () => ({
  __esModule: true,
  default: (p: { onSelectCategory: (c: string) => void }) => (
    <button onClick={() => p.onSelectCategory("RE")}>
      {"overview-pick-RE"}
    </button>
  ),
}))
jest.mock("@components/features/accounts/AccountActions", () => ({
  __esModule: true,
  default: (p: { onImportClick: () => void }) => (
    <button onClick={p.onImportClick}>{"open-import"}</button>
  ),
}))
jest.mock("@components/features/accounts/EditAccountDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    sectors: unknown[]
    onClose: () => void
    onSave: (...a: unknown[]) => Promise<void>
  }) => (
    <div>
      <span>{`editing ${p.asset.name}`}</span>
      <button
        onClick={() =>
          p.onSave(
            "a1",
            makeAssetEdits({ sector: "Tech", expectedReturnRate: 0.05 }),
          )
        }
      >
        {"save-with-sector"}
      </button>
      <button onClick={() => p.onSave("a1", makeAssetEdits()).catch(() => {})}>
        {"save-no-sector"}
      </button>
      <button
        onClick={() =>
          p.onSave(
            "a1",
            makeAssetEdits({ category: "ACCOUNT", institutionId: "" }),
          )
        }
      >
        {"save-clear-institution"}
      </button>
      <button
        onClick={() =>
          p.onSave(
            "a1",
            // Real estate is never on Update values: the status alone asks for the reread.
            makeAssetEdits({ status: "Inactive" }),
          )
        }
      >
        {"save-inactive"}
      </button>
      <button onClick={p.onClose}>{"close-edit"}</button>
    </div>
  ),
}))
jest.mock("@components/features/accounts/DeleteAccountDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onClose: () => void
    onConfirm: (id: string) => Promise<void>
  }) => (
    <div>
      <span>{`deleting ${p.asset.name}`}</span>
      <button onClick={() => p.onConfirm("a1").catch(() => {})}>
        {"confirm-delete"}
      </button>
      <button onClick={p.onClose}>{"close-delete"}</button>
    </div>
  ),
}))
jest.mock("@components/features/assets/SetPriceDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onClose: () => void
    onSave: (id: string, d: string, price: string) => Promise<void>
  }) => (
    <div>
      <span>{`pricing ${p.asset.name}`}</span>
      <button
        onClick={() => p.onSave("a1", "2026-01-02", "12.5").catch(() => {})}
      >
        {"save-price"}
      </button>
      <button onClick={p.onClose}>{"close-price"}</button>
    </div>
  ),
}))
jest.mock("@components/features/accounts/SetAccountBalancesDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onClose: () => void
    onComplete: () => void
  }) => (
    <div>
      <span>{`balances ${p.asset.name}`}</span>
      <button onClick={p.onComplete}>{"complete-balances"}</button>
      <button onClick={p.onClose}>{"close-balances"}</button>
    </div>
  ),
}))
jest.mock("@components/features/holdings/SetBalanceDialog", () => ({
  __esModule: true,
  default: (p: {
    asset: Asset
    onClose: () => void
    onComplete: () => void
  }) => (
    <div>
      <span>{`balance ${p.asset.name}`}</span>
      <button onClick={p.onComplete}>{"complete-balance"}</button>
      <button onClick={p.onClose}>{"close-balance"}</button>
    </div>
  ),
}))
jest.mock("@components/features/accounts/MutualFundPriceTable", () => ({
  __esModule: true,
  default: (p: { funds: Asset[]; onDirtyChange: (n: number) => void }) => (
    <div>
      <span>{`fund prices ${p.funds.map((a) => a.name).join(",")}`}</span>
      <button onClick={() => p.onDirtyChange(1)}>{"dirty-funds"}</button>
    </div>
  ),
}))
jest.mock("@components/features/accounts/AllAssetsTable", () => ({
  __esModule: true,
  default: (p: {
    assets: Asset[]
    onSaved: () => void
    onDirtyChange: (n: number) => void
  }) => (
    <div>
      <span>{`all assets ${p.assets.map((a) => a.name).join(",")}`}</span>
      <button onClick={p.onSaved}>{"saved-all"}</button>
      <button onClick={() => p.onDirtyChange(2)}>{"dirty-all"}</button>
      <button onClick={() => p.onDirtyChange(0)}>{"clean-all"}</button>
    </div>
  ),
}))
jest.mock("@components/ui/CsvImportDialog", () => ({
  __esModule: true,
  default: (p: { onClose: () => void; onComplete: () => void }) => (
    <div>
      <span>{"import dialog"}</span>
      <button onClick={p.onComplete}>{"complete-import"}</button>
      <button onClick={p.onClose}>{"close-import"}</button>
    </div>
  ),
}))

const bank = makeAsset({
  id: "a1",
  code: "BANK",
  name: "Savings",
  displayCode: "BANK",
  assetCategory: { id: "ACCOUNT", name: "Bank Account" },
})
const house = makeAsset({
  id: "a2",
  code: "HOME",
  name: "Family Home",
  displayCode: "HOME",
  assetCategory: { id: "RE", name: "Real Estate" },
})
const pension = makeAsset({
  id: "a3",
  code: "PEN",
  name: "Pension Pot",
  displayCode: "PEN",
  assetCategory: { id: "POLICY", name: "Policy" },
})

interface SwrState {
  assets?: unknown
  error?: unknown
  loading?: boolean
}
function setSwr({ assets, error, loading }: SwrState = {}): void {
  ;(useSwr as jest.Mock).mockImplementation((key: string) => {
    if (key === "/api/assets") {
      return { data: assets, error, isLoading: !!loading }
    }
    if (key.endsWith("/currencies")) {
      return {
        data: { data: [{ code: "USD", name: "US Dollar", symbol: "$" }] },
        isLoading: false,
      }
    }
    if (key.endsWith("/categories")) {
      return {
        data: {
          data: [
            { id: "ACCOUNT", name: "Bank Account" },
            { id: "RE", name: "Real Estate" },
            { id: "POLICY", name: "Policy" },
            { id: "MUTUAL FUND", name: "Mutual Fund" },
            { id: "EQUITY", name: "Equity" },
          ],
        },
        isLoading: false,
      }
    }
    return {
      data: { data: [{ code: "T", name: "Tech", standard: "GICS" }] },
      isLoading: false,
    }
  })
}

const rows = (): HTMLElement => screen.getAllByRole("table")[0]

describe("Custom Assets page", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockRouter.isReady = true
    mockRouter.query = {}
    jest.spyOn(console, "error").mockImplementation(() => {})
    setSwr({ assets: { data: { a1: bank, a2: house, a3: pension } } })
    mockUpdateAsset.mockResolvedValue({ ok: true })
    mockDeleteAsset.mockResolvedValue({ ok: true })
    mockSetAssetSector.mockResolvedValue(undefined)
    mockWritePrice.mockResolvedValue({ ok: true })
  })
  afterEach(() => jest.restoreAllMocks())

  it("shows the loader while data is loading", () => {
    setSwr({ loading: true })
    render(<AccountsPage />)
    expect(screen.getByTestId("loading")).toBeInTheDocument()
  })

  it("shows an error alert when assets fail to load", () => {
    setSwr({ error: new Error("x") })
    render(<AccountsPage />)
    expect(screen.getByText("Error loading custom assets")).toBeInTheDocument()
  })

  it("shows tabs with counts for user asset categories only", () => {
    render(<AccountsPage />)
    expect(screen.getByRole("tab", { name: "Overview" })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "All 3" })).toBeInTheDocument()
    expect(
      screen.getByRole("tab", { name: "Real Estate 1" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("tab", { name: /Equity/ }),
    ).not.toBeInTheDocument()
  })

  it("edits every asset inline on the All tab and filters by category", async () => {
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByRole("tab", { name: "All 3" }))
    expect(
      screen.getByText("all assets Savings,Family Home,Pension Pot"),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
    expect(within(rows()).getByText("Family Home")).toBeInTheDocument()
    expect(within(rows()).queryByText("Savings")).not.toBeInTheDocument()
  })

  it("refreshes holdings once the All tab saves", async () => {
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByRole("tab", { name: "All 3" }))
    await user.click(screen.getByText("saved-all"))
    expect(mutate).toHaveBeenCalledWith("/api/holdings/aggregated")
  })

  describe("leaving a tab with unsaved changes", () => {
    it("asks first, and stays on the tab to keep editing", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "All 3" }))
      await user.click(screen.getByText("dirty-all"))
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))

      expect(
        screen.getByText("Discard 2 unsaved change(s)?"),
      ).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Keep editing" }))
      expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument()
      expect(screen.getByText(/^all assets/)).toBeInTheDocument()

      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(screen.getByRole("button", { name: "Discard" }))
      expect(screen.queryByText(/^all assets/)).not.toBeInTheDocument()
      expect(within(rows()).getByText("Family Home")).toBeInTheDocument()
    })

    it("guards unsaved prices on the Mutual Fund tab too", async () => {
      const fund = makeAsset({
        id: "a4",
        code: "FUND",
        name: "Global Fund",
        displayCode: "FUND",
        assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
      })
      setSwr({ assets: { data: { a1: bank, a4: fund } } })
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Mutual Fund 1" }))
      await user.click(screen.getByText("dirty-funds"))
      await user.click(screen.getByRole("tab", { name: "Overview" }))
      expect(
        screen.getByText("Discard 1 unsaved change(s)?"),
      ).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Discard" }))
      expect(screen.getByText("overview-pick-RE")).toBeInTheDocument()
    })

    it("switches at once when nothing is unsaved", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "All 3" }))
      await user.click(screen.getByText("dirty-all"))
      await user.click(screen.getByText("clean-all"))
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument()
      expect(within(rows()).getByText("Family Home")).toBeInTheDocument()
    })
  })

  it("lists a category's assets by name", async () => {
    const other = makeAsset({
      id: "a5",
      code: "BACH",
      name: "Beach House",
      displayCode: "BACH",
      assetCategory: { id: "RE", name: "Real Estate" },
    })
    setSwr({ assets: { data: { a2: house, a5: other } } })
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByRole("tab", { name: "Real Estate 2" }))
    const names = within(rows())
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[1].textContent)
    expect(names).toEqual(["Beach House", "Family Home"])
  })

  it("links to Update values, where balances and prices are entered", () => {
    render(<AccountsPage />)
    expect(screen.getByRole("link", { name: /Update values/ })).toHaveAttribute(
      "href",
      "/accounts/update-values",
    )
    expect(
      screen.queryByRole("button", { name: /Update Balances/ }),
    ).not.toBeInTheDocument()
  })

  describe("the Institutions tab", () => {
    it("comes after the categories and holds the institutions", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      const tabs = screen.getAllByRole("tab")
      expect(tabs[tabs.length - 1]).toHaveTextContent("Institutions")
      expect(screen.queryByRole("link", { name: /Institutions/ })).toBeNull()
      await user.click(screen.getByRole("tab", { name: "Institutions" }))
      expect(screen.getByText("institutions-body")).toBeInTheDocument()
    })

    it("opens on the tab named in the link", () => {
      mockRouter.query = { tab: "institutions" }
      render(<AccountsPage />)
      expect(screen.getByText("institutions-body")).toBeInTheDocument()
      expect(screen.getByRole("tab", { name: "Institutions" })).toHaveAttribute(
        "aria-selected",
        "true",
      )
    })

    it("hands the section named in the link to the tab", () => {
      mockRouter.query = { tab: "institutions", section: "shared" }
      render(<AccountsPage />)
      expect(screen.getByText("section:shared")).toBeInTheDocument()
    })

    it("waits for the router before reading the link", () => {
      mockRouter.isReady = false
      mockRouter.query = { tab: "institutions" }
      render(<AccountsPage />)
      expect(screen.queryByText("institutions-body")).toBeNull()
    })

    it("leaves the Update values link to the asset tabs", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      expect(
        screen.getByRole("link", { name: /Update values/ }),
      ).toBeInTheDocument()
      await user.click(screen.getByRole("tab", { name: "Institutions" }))
      expect(screen.queryByRole("link", { name: /Update values/ })).toBeNull()
    })

    it("ignores a tab it does not know", () => {
      mockRouter.query = { tab: "nonsense" }
      render(<AccountsPage />)
      expect(screen.getByText("overview-pick-RE")).toBeInTheDocument()
    })

    it("asks first when leaving it with an unsaved pick", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Institutions" }))
      await user.click(screen.getByText("dirty-institutions"))
      await user.click(screen.getByRole("tab", { name: "Overview" }))
      expect(
        screen.getByText("Discard 1 unsaved change(s)?"),
      ).toBeInTheDocument()
      await user.click(screen.getByRole("button", { name: "Keep editing" }))
      expect(screen.getByText("institutions-body")).toBeInTheDocument()
    })
  })

  it("prices mutual funds in a table on the Mutual Fund tab", async () => {
    const fund = makeAsset({
      id: "a4",
      code: "FUND",
      name: "Global Fund",
      displayCode: "FUND",
      assetCategory: { id: "MUTUAL FUND", name: "Mutual Fund" },
    })
    setSwr({ assets: { data: { a1: bank, a4: fund } } })
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByRole("tab", { name: "Mutual Fund 1" }))
    expect(screen.getByText("fund prices Global Fund")).toBeInTheDocument()
  })

  it("navigates to a category from the overview", async () => {
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByText("overview-pick-RE"))
    expect(within(rows()).getByText("Family Home")).toBeInTheDocument()
  })

  it("explains an empty category", async () => {
    setSwr({ assets: { data: {} } })
    const user = userEvent.setup()
    render(<AccountsPage />)
    await user.click(screen.getByRole("tab", { name: "All 0" }))
    expect(screen.getByText("all assets")).toBeInTheDocument()
    await user.click(screen.getByRole("tab", { name: "Real Estate 0" }))
    expect(screen.getByText("No Real Estate assets yet.")).toBeInTheDocument()
  })

  describe("the institution hint", () => {
    const HINT = "Add an institution"

    it("opens the editor for a policy that takes an institution and has none", async () => {
      setSwr({
        assets: {
          data: { a2: house, a3: { ...pension, takesInstitution: true } },
        },
      })
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Policy 1" }))
      await user.click(
        within(rows()).getByRole("button", {
          name: "Add an institution to Pension Pot",
        }),
      )
      expect(screen.getByText("editing Pension Pot")).toBeInTheDocument()
    })

    it("shows no hint once the asset has an institution", async () => {
      setSwr({
        assets: {
          data: {
            a3: { ...pension, takesInstitution: true, institutionId: "i1" },
          },
        },
      })
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Policy 1" }))
      expect(screen.queryByText(HINT)).toBeNull()
    })

    it("never hints at real estate", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      expect(within(rows()).getByText("Family Home")).toBeInTheDocument()
      expect(screen.queryByText(HINT)).toBeNull()
    })
  })

  describe("edit", () => {
    async function openEdit(): Promise<ReturnType<typeof userEvent.setup>> {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(within(rows()).getByRole("button", { name: /Edit/ }))
      return user
    }

    it("saves the asset, sector and refreshes the list", async () => {
      const user = await openEdit()
      expect(screen.getByText("editing Family Home")).toBeInTheDocument()
      await user.click(screen.getByText("save-with-sector"))
      await waitFor(() =>
        expect(mockUpdateAsset).toHaveBeenCalledWith("a1", {
          market: "PRIVATE",
          code: "CODE",
          name: "New Name",
          currency: "USD",
          category: "RE",
          expectedReturnRate: 0.05,
        }),
      )
      expect(mockSetAssetSector).toHaveBeenCalledWith("a1", "Tech")
      await waitFor(() =>
        expect(screen.queryByText(/editing/)).not.toBeInTheDocument(),
      )
      expect(mutate).toHaveBeenCalledWith("/api/assets")
    })

    it("passes the institution the dialog saved, an empty id to clear it", async () => {
      const user = await openEdit()
      await user.click(screen.getByText("save-clear-institution"))
      await waitFor(() => expect(mockUpdateAsset).toHaveBeenCalled())
      expect(mockUpdateAsset.mock.calls[0][1]).toHaveProperty(
        "institutionId",
        "",
      )
    })

    it("saves an asset as inactive and rereads what is due a value", async () => {
      const user = await openEdit()
      await user.click(screen.getByText("save-inactive"))
      await waitFor(() => expect(mockUpdateAsset).toHaveBeenCalled())
      expect(mockUpdateAsset.mock.calls[0][1]).toHaveProperty(
        "status",
        "Inactive",
      )
      await waitFor(() =>
        expect(mutate).toHaveBeenCalledWith("/api/assets/valuations"),
      )
    })

    it("sends no status when the dialog saved none, and leaves what is due alone", async () => {
      const user = await openEdit()
      await user.click(screen.getByText("save-no-sector"))
      await waitFor(() =>
        expect(screen.queryByText(/editing/)).not.toBeInTheDocument(),
      )
      expect(mockUpdateAsset.mock.calls[0][1]).not.toHaveProperty("status")
      // Real estate is never on Update values, so that list is not reread.
      expect(mutate).not.toHaveBeenCalledWith("/api/assets/valuations")
    })

    it("rereads what is due when a bank account is saved as real estate", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Bank Account 1" }))
      await user.click(within(rows()).getByRole("button", { name: /Edit/ }))
      expect(screen.getByText("editing Savings")).toBeInTheDocument()
      // The dialog saves it with the real-estate category.
      await user.click(screen.getByText("save-no-sector"))
      await waitFor(() =>
        expect(mutate).toHaveBeenCalledWith("/api/assets/valuations"),
      )
    })

    it("skips the sector call when none is chosen", async () => {
      const user = await openEdit()
      await user.click(screen.getByText("save-no-sector"))
      await waitFor(() => expect(mockUpdateAsset).toHaveBeenCalled())
      expect(mockSetAssetSector).not.toHaveBeenCalled()
    })

    it("still closes when only the sector update fails", async () => {
      mockSetAssetSector.mockRejectedValue(new Error("sector down"))
      const user = await openEdit()
      await user.click(screen.getByText("save-with-sector"))
      await waitFor(() =>
        expect(screen.queryByText(/editing/)).not.toBeInTheDocument(),
      )
    })

    it("keeps the dialog open when the update is rejected", async () => {
      mockUpdateAsset.mockResolvedValue({ ok: false })
      const user = await openEdit()
      await user.click(screen.getByText("save-no-sector"))
      await waitFor(() => expect(console.error).toHaveBeenCalled())
      expect(screen.getByText("editing Family Home")).toBeInTheDocument()
    })

    it("closes without saving", async () => {
      const user = await openEdit()
      await user.click(screen.getByText("close-edit"))
      expect(screen.queryByText(/editing/)).not.toBeInTheDocument()
      expect(mockUpdateAsset).not.toHaveBeenCalled()
    })
  })

  describe("delete", () => {
    async function openDelete(): Promise<ReturnType<typeof userEvent.setup>> {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(within(rows()).getByRole("button", { name: /Delete/ }))
      return user
    }

    it("deletes and invalidates the asset list and holdings", async () => {
      const user = await openDelete()
      await user.click(screen.getByText("confirm-delete"))
      await waitFor(() =>
        expect(screen.queryByText(/deleting/)).not.toBeInTheDocument(),
      )
      expect(mockDeleteAsset).toHaveBeenCalledWith("a1")
      expect(mutate).toHaveBeenCalledWith("/api/assets")
      expect(mutate).toHaveBeenCalledWith("/api/holdings/aggregated")
    })

    it("keeps the dialog open and logs the server's message on failure", async () => {
      mockDeleteAsset.mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: "Asset has transactions" }),
      })
      const user = await openDelete()
      await user.click(screen.getByText("confirm-delete"))
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Error deleting asset:",
          "Asset has transactions",
        ),
      )
      expect(screen.getByText(/deleting/)).toBeInTheDocument()
    })

    it("falls back to a generic message when the error body is unreadable", async () => {
      mockDeleteAsset.mockResolvedValue({
        ok: false,
        json: () => Promise.reject(new Error("bad json")),
      })
      const user = await openDelete()
      await user.click(screen.getByText("confirm-delete"))
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Error deleting asset:",
          "Failed to delete asset",
        ),
      )
    })

    it("closes without deleting", async () => {
      const user = await openDelete()
      await user.click(screen.getByText("close-delete"))
      expect(screen.queryByText(/deleting/)).not.toBeInTheDocument()
    })
  })

  describe("price, balances and import", () => {
    it("sets a price for a non-account asset", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(
        within(rows()).getByRole("button", { name: /Set Price/ }),
      )
      expect(screen.getByText("pricing Family Home")).toBeInTheDocument()
      await user.click(screen.getByText("save-price"))
      await waitFor(() =>
        expect(screen.queryByText(/pricing/)).not.toBeInTheDocument(),
      )
      expect(mockWritePrice).toHaveBeenCalledWith({
        assetId: "a1",
        date: "2026-01-02",
        closePrice: 12.5,
      })
    })

    it("keeps the price dialog open when the price write fails", async () => {
      mockWritePrice.mockResolvedValue({ ok: false })
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(
        within(rows()).getByRole("button", { name: /Set Price/ }),
      )
      await user.click(screen.getByText("save-price"))
      await waitFor(() => expect(console.error).toHaveBeenCalled())
      expect(screen.getByText(/pricing/)).toBeInTheDocument()
    })

    it("closes the price dialog", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Real Estate 1" }))
      await user.click(
        within(rows()).getByRole("button", { name: /Set Price/ }),
      )
      await user.click(screen.getByText("close-price"))
      expect(screen.queryByText(/pricing/)).not.toBeInTheDocument()
    })

    it("opens and completes the account balances dialog", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Bank Account 1" }))
      await user.click(
        within(rows()).getByRole("button", { name: /Set Balances/ }),
      )
      expect(screen.getByText("balances Savings")).toBeInTheDocument()
      await user.click(screen.getByText("complete-balances"))
      expect(screen.queryByText(/balances Savings/)).not.toBeInTheDocument()
      await user.click(
        within(rows()).getByRole("button", { name: /Set Balances/ }),
      )
      await user.click(screen.getByText("close-balances"))
      expect(screen.queryByText(/balances Savings/)).not.toBeInTheDocument()
    })

    it("opens the policy balance dialog and refreshes on completion", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByRole("tab", { name: "Policy 1" }))
      await user.click(
        within(rows()).getByRole("button", { name: /Set Balance$/ }),
      )
      expect(screen.getByText("balance Pension Pot")).toBeInTheDocument()
      await user.click(screen.getByText("complete-balance"))
      await waitFor(() =>
        expect(screen.queryByText(/balance Pension/)).not.toBeInTheDocument(),
      )
      expect(mutate).toHaveBeenCalledWith("/api/assets")
      await user.click(
        within(rows()).getByRole("button", { name: /Set Balance$/ }),
      )
      await user.click(screen.getByText("close-balance"))
      expect(screen.queryByText(/balance Pension/)).not.toBeInTheDocument()
    })

    it("imports assets and refreshes the list", async () => {
      const user = userEvent.setup()
      render(<AccountsPage />)
      await user.click(screen.getByText("open-import"))
      expect(screen.getByText("import dialog")).toBeInTheDocument()
      await user.click(screen.getByText("complete-import"))
      await waitFor(() =>
        expect(screen.queryByText("import dialog")).not.toBeInTheDocument(),
      )
      expect(mutate).toHaveBeenCalledWith("/api/assets")
      await user.click(screen.getByText("open-import"))
      await user.click(screen.getByText("close-import"))
      expect(screen.queryByText("import dialog")).not.toBeInTheDocument()
    })
  })
})
