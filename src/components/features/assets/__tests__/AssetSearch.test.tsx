import React from "react"
import { render, screen, waitFor, act } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AssetSearch from "../AssetSearch"
import { AssetOption } from "types/beancounter"

// Helper to flush debounce timers and async work
const flushAsync = async (): Promise<void> => {
  await act(() => {
    jest.advanceTimersByTime(350)
  })
  // Allow React to process state updates
  await act(async () => {
    await Promise.resolve()
  })
}

describe("AssetSearch", () => {
  const mockOnSelect = jest.fn()
  const mockFetch = global.fetch as jest.Mock

  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockFetch.mockReset()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("renders with placeholder text", () => {
    render(<AssetSearch onSelect={mockOnSelect} />)
    expect(screen.getByText("Search for asset...")).toBeInTheDocument()
  })

  describe("specific market search", () => {
    it("passes market to backend which handles local+external merge", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "VCT",
                name: "Vector Ltd",
                market: "NZX",
                assetId: "abc-123",
                currency: "NZD",
                type: "Equity",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} market="NZX" />)

      const input = screen.getByRole("combobox")
      await user.type(input, "VCT")
      await flushAsync()

      // Single fetch — backend merges local DB + external provider
      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledTimes(1)
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining("market=NZX"),
        )
      })

      await waitFor(() => {
        expect(
          screen.getByText("VCT - Vector Ltd (NZX, Equity)"),
        ).toBeInTheDocument()
      })
    })
  })

  describe("no market search", () => {
    it("omits market parameter when no market is specified", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "AAPL",
                name: "Apple Inc",
                market: "US",
                assetId: "id-1",
                currency: "USD",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} />)

      const input = screen.getByRole("combobox")
      await user.type(input, "AAPL")
      await flushAsync()

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledTimes(1)
        // No market parameter sent — backend searches local DB
        expect(mockFetch).toHaveBeenCalledWith(
          expect.not.stringContaining("market="),
        )
      })

      await waitFor(() => {
        expect(screen.getByText("AAPL - Apple Inc (US)")).toBeInTheDocument()
      })
    })

    it("shows no-results message when search returns empty", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      })

      render(<AssetSearch onSelect={mockOnSelect} />)

      const input = screen.getByRole("combobox")
      await user.type(input, "ZZZZZ")
      await flushAsync()

      await waitFor(() => {
        expect(screen.getByText("No assets found")).toBeInTheDocument()
      })
    })

    it("shows create-asset message when noResultsHref is provided and no results", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      })

      render(
        <AssetSearch onSelect={mockOnSelect} noResultsHref="/assets/account" />,
      )

      const input = screen.getByRole("combobox")
      await user.type(input, "ZZZZZ")
      await flushAsync()

      await waitFor(() => {
        expect(screen.getByText(/No results found/)).toBeInTheDocument()
        expect(screen.getByText("Create a private asset?")).toBeInTheDocument()
      })
    })
  })

  describe("onSelect callback", () => {
    it("calls onSelect when an option is selected", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "MSFT",
                name: "Microsoft Corp",
                market: "US",
                assetId: "msft-id",
                currency: "USD",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} market="US" />)

      const input = screen.getByRole("combobox")
      await user.type(input, "MSFT")
      await flushAsync()

      await waitFor(() => {
        expect(
          screen.getByText("MSFT - Microsoft Corp (US)"),
        ).toBeInTheDocument()
      })

      await user.click(screen.getByText("MSFT - Microsoft Corp (US)"))

      expect(mockOnSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: "MSFT",
          assetId: "msft-id",
          market: "US",
          currency: "USD",
        }),
      )
    })

    it("renders and selects an option whose assetId is null (uncached asset)", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "COWZ",
                name: "PACER US CASH COWS 100 ETF",
                market: "US",
                region: "US",
                assetId: null,
                currency: null,
                type: "Mutual Fund",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} market="US" />)

      const input = screen.getByRole("combobox")
      await user.type(input, "COWZ")
      await flushAsync()

      await waitFor(() => {
        expect(
          screen.getByText(
            "COWZ - PACER US CASH COWS 100 ETF (US, Mutual Fund)",
          ),
        ).toBeInTheDocument()
      })

      await user.click(
        screen.getByText("COWZ - PACER US CASH COWS 100 ETF (US, Mutual Fund)"),
      )

      expect(mockOnSelect).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: "COWZ",
          market: "US",
          assetId: null,
        }),
      )
    })

    it("calls onSelect with null when cleared", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "MSFT",
                name: "Microsoft Corp",
                market: "US",
                assetId: "msft-id",
                currency: "USD",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} market="US" isClearable />)

      const input = screen.getByRole("combobox")
      await user.type(input, "MSFT")
      await flushAsync()

      await waitFor(() => {
        expect(
          screen.getByText("MSFT - Microsoft Corp (US)"),
        ).toBeInTheDocument()
      })

      // Select it first
      await user.click(screen.getByText("MSFT - Microsoft Corp (US)"))
      mockOnSelect.mockClear()

      // Click the clear button (react-select renders an svg with role)
      const clearButton = screen.getByRole("combobox").closest("div")
      const clearIndicator = clearButton?.querySelector(
        "[class*='indicatorContainer']:first-of-type",
      )
      if (clearIndicator) {
        await user.click(clearIndicator)
        expect(mockOnSelect).toHaveBeenCalledWith(null)
      }
    })
  })

  describe("filterResults", () => {
    it("applies filterResults to exclude options", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "AAA",
                name: "Asset A",
                market: "US",
                assetId: "id-a",
              },
              {
                symbol: "BBB",
                name: "Asset B",
                market: "US",
                assetId: "id-b",
              },
            ],
          }),
      })

      const filterResults = (results: AssetOption[]): AssetOption[] =>
        results.filter((r) => r.assetId !== "id-a")

      render(
        <AssetSearch
          onSelect={mockOnSelect}
          market="US"
          filterResults={filterResults}
        />,
      )

      const input = screen.getByRole("combobox")
      await user.type(input, "AA")
      await flushAsync()

      await waitFor(() => {
        expect(screen.getByText("BBB - Asset B (US)")).toBeInTheDocument()
      })
      expect(screen.queryByText("AAA - Asset A (US)")).not.toBeInTheDocument()
    })
  })

  describe("MARKET:KEYWORD parsing", () => {
    it("searches the parsed market when MARKET:KEYWORD syntax is used", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "BHP",
                name: "BHP Group",
                market: "ASX",
                assetId: "bhp-id",
              },
            ],
          }),
      })

      render(
        <AssetSearch
          onSelect={mockOnSelect}
          knownMarkets={["ASX", "NZX", "US"]}
        />,
      )

      const input = screen.getByRole("combobox")
      await user.type(input, "ASX:BHP")
      await flushAsync()

      await waitFor(() => {
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining("market=ASX"),
        )
        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining("keyword=BHP"),
        )
      })
    })
  })

  describe("extra options", () => {
    const PLACES = [
      {
        extra: true as const,
        value: "p:/fx",
        label: "FX rates",
        hint: "Tools",
      },
      { extra: true as const, value: "p:/tax", label: "Tax rates" },
    ]
    const onExtra = jest.fn()
    const extraOptions = {
      label: "Pages",
      optionsFor: (input: string) =>
        PLACES.filter((p) => p.label.toUpperCase().includes(input)),
      onSelect: onExtra,
    }
    const typeInto = async (text: string): Promise<void> => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      await user.type(screen.getByRole("combobox"), text)
    }

    it("shows the extras for what is typed in a group of their own, before any asset is searched for", async () => {
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("fx")

      expect(screen.getByText("Pages")).toBeInTheDocument()
      expect(
        screen.getByText("FX rates").closest('[role="option"]'),
      ).toHaveTextContent("FX rates · Tools")
      expect(screen.queryByText("Tax rates")).not.toBeInTheDocument()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("shows the extras for input too short to search assets with", async () => {
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("t")
      await flushAsync()

      expect(screen.getByText("FX rates")).toBeInTheDocument()
      expect(screen.getByText("Tax rates")).toBeInTheDocument()
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("puts the extras above the assets found", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [{ symbol: "FXI", name: "China ETF", market: "US" }],
          }),
      })
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("fx")
      await flushAsync()

      const asset = await screen.findByText("FXI - China ETF (US)")
      const page = screen.getByText("FX rates")
      expect(
        page.compareDocumentPosition(asset) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(
        screen.getAllByRole("option").map((option) => option.textContent),
      ).toEqual(["FX rates · Tools", "FXI - China ETF (US)"])
    })

    it("keeps the extras when the asset search fails or finds nothing", async () => {
      mockFetch.mockRejectedValueOnce(new Error("down"))
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("fx")
      await flushAsync()

      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(screen.getByText("FX rates")).toBeInTheDocument()
      expect(screen.queryByText("No assets found")).not.toBeInTheDocument()
    })

    it("shows no group when nothing typed matches an extra", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      })
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("zzz")
      await flushAsync()

      expect(screen.queryByText("Pages")).not.toBeInTheDocument()
      expect(await screen.findByText("No assets found")).toBeInTheDocument()
    })

    it("hands a picked extra to its own handler, not to the asset one", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
      render(
        <AssetSearch onSelect={mockOnSelect} extraOptions={extraOptions} />,
      )
      await typeInto("fx")
      await user.click(screen.getByText("FX rates"))

      expect(onExtra).toHaveBeenCalledWith(PLACES[0])
      expect(mockOnSelect).not.toHaveBeenCalled()
      expect(screen.getByRole("combobox")).toHaveValue("")
    })

    it("gives an extra no option action", async () => {
      render(
        <AssetSearch
          onSelect={mockOnSelect}
          extraOptions={extraOptions}
          optionAction={() => <button type="button">act</button>}
        />,
      )
      await typeInto("fx")

      expect(screen.getByText("FX rates")).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "act" })).toBeNull()
    })

    it("asks for two characters, as before, when no extras are given", async () => {
      render(<AssetSearch onSelect={mockOnSelect} />)
      await typeInto("f")
      await flushAsync()

      expect(screen.getByText("Type at least 2 characters")).toBeInTheDocument()
      expect(screen.queryByText("Pages")).not.toBeInTheDocument()
      expect(mockFetch).not.toHaveBeenCalled()
    })
  })

  describe("market grouping", () => {
    it("groups results under a market heading when no market filter is set", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "SMOT",
                name: "VanEck SMOT US",
                market: "US",
                assetId: "smot-us",
                currency: "USD",
              },
              {
                symbol: "SMOT",
                name: "VanEck SMOT LON",
                market: "LON",
                assetId: "smot-lon",
                currency: "GBP",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} />)

      const input = screen.getByRole("combobox")
      await user.type(input, "SMOT")
      await flushAsync()

      await waitFor(() => {
        expect(screen.getByText("US")).toBeInTheDocument()
        expect(screen.getByText("LON")).toBeInTheDocument()
        expect(
          screen.getByText("SMOT - VanEck SMOT US (US)"),
        ).toBeInTheDocument()
        expect(
          screen.getByText("SMOT - VanEck SMOT LON (LON)"),
        ).toBeInTheDocument()
      })
    })

    it("does not group results when a specific market filter is set", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              {
                symbol: "SMOT",
                name: "VanEck SMOT LON",
                market: "LON",
                assetId: "smot-lon",
                currency: "GBP",
              },
            ],
          }),
      })

      render(<AssetSearch onSelect={mockOnSelect} market="LON" />)

      const input = screen.getByRole("combobox")
      await user.type(input, "SMOT")
      await flushAsync()

      await waitFor(() => {
        expect(
          screen.getByText("SMOT - VanEck SMOT LON (LON)"),
        ).toBeInTheDocument()
      })
      // Single-market results render flat — no separate group heading element.
      expect(screen.queryAllByText("LON")).toHaveLength(0)
    })
  })
})
