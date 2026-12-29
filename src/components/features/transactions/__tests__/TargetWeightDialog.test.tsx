import React from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import TargetWeightDialog from "../TargetWeightDialog"
import { Asset, Portfolio } from "types/beancounter"
import { makeAsset, makePortfolio } from "@test-fixtures/beancounter"

const mockPortfolio: Portfolio = makePortfolio({
  id: "test-portfolio-id",
  marketValue: 100000,
})

const mockAsset: Asset = makeAsset({
  code: "AAPL",
  name: "Apple Inc",
  market: {
    code: "NASDAQ",
    name: "NASDAQ Stock Exchange",
    currency: { code: "USD", name: "US Dollar", symbol: "$" },
  },
})

describe("TargetWeightDialog Component", () => {
  const mockOnClose = jest.fn()
  const mockOnConfirm = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("Rendering", () => {
    it("should not render when modalOpen is false", () => {
      render(
        <TargetWeightDialog
          modalOpen={false}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      expect(screen.queryByText("Rebalance Position")).not.toBeInTheDocument()
    })

    it("should render when modalOpen is true", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      expect(screen.getByText("Rebalance Position")).toBeInTheDocument()
      expect(screen.getByText(/AAPL/)).toBeInTheDocument()
    })

    it("should display current weight", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      expect(screen.getByText("Current Weight")).toBeInTheDocument()
      expect(screen.getByText("5.00%")).toBeInTheDocument()
    })

    it("should have target weight input initialized to current weight", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      expect(input).toHaveValue("5")
    })
  })

  describe("Calculations", () => {
    it("should calculate required shares for increasing weight (BUY)", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "10" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        // Target 10% of $100,000 = $10,000
        // Current position: 100 shares @ $150 = $15,000 (5% = $5,000 target based on display, but 15% actual)
        // Actually: currentWeight=5 means position is 5% of portfolio = $5,000
        // So currentQuantity * currentPrice should equal 5% of marketValue
        // 100 * 150 = 15000, but shown as 5%... Let me recalculate
        // If currentWeight=5%, then position value = 5% * 100000 = $5,000
        // Target 10% = $10,000, need additional $5,000
        // At $150/share, need 5000/150 = 33.33 => 33 shares
        expect(screen.getByText(/33/)).toBeInTheDocument()
        expect(screen.getByText(/Buy/i)).toBeInTheDocument()
      })
    })

    it("should calculate required shares for decreasing weight (SELL)", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={10}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "5" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        // Target 5% of $100,000 = $5,000
        // Current 10% = $10,000
        // Need to reduce by $5,000 => sell 5000/150 = 33.33 => 33 shares
        expect(screen.getByText(/33/)).toBeInTheDocument()
        expect(screen.getByText(/Sell/i)).toBeInTheDocument()
      })
    })

    it("should show 0 shares when target equals current weight", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      // Input already initialized to 5 (current weight)
      await waitFor(() => {
        expect(screen.getByText("0")).toBeInTheDocument()
      })
    })

    it("should round shares to nearest whole number", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "5.5" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        // 0.5% of $100,000 = $500
        // $500 / $150 = 3.33 => 3 shares
        expect(screen.getByText(/3/)).toBeInTheDocument()
      })
    })
  })

  describe("User Interactions", () => {
    it("should call onClose when Cancel is clicked", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      fireEvent.click(screen.getByText("Cancel"))
      expect(mockOnClose).toHaveBeenCalledTimes(1)
    })

    it("should call onClose when backdrop is clicked", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      // Find and click the backdrop (the dark overlay)
      const backdrop = document.querySelector(".bg-black.opacity-50")
      if (backdrop) {
        fireEvent.click(backdrop)
      }
      expect(mockOnClose).toHaveBeenCalledTimes(1)
    })

    it("should call onConfirm with correct data when Proceed is clicked", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "10" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        fireEvent.click(screen.getByText("Proceed"))
      })

      expect(mockOnConfirm).toHaveBeenCalledWith({
        asset: "AAPL",
        market: "NASDAQ",
        quantity: 33,
        price: 150,
        type: "BUY",
        currentPositionQuantity: 100,
      })
    })

    it("should disable Proceed button when required shares is 0", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      // Target weight equals current weight, so shares needed is 0
      const proceedButton = screen.getByText("Proceed")
      expect(proceedButton).toBeDisabled()
    })
  })

  describe("Edge Cases", () => {
    it("sizes nothing against the known part of a portfolio", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={{
            ...mockPortfolio,
            leftOut: [
              {
                assetId: "acme",
                code: "ACME",
                name: "Acme",
                reason: "NO_PRICE",
              },
            ],
          }}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "10" } })
      fireEvent.blur(input)

      await waitFor(() => expect(input).toHaveValue("10"))
      expect(screen.getByText("Proceed")).toBeDisabled()
    })

    it("should handle target weight of 0 (sell all)", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "0" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        // Should sell all shares - current value is 5% of $100k = $5000
        // But we have 100 shares, so sell value / price = 5000 / 150 = 33.33 => 33
        // Actually the component should use currentQuantity for selling all
        expect(screen.getByText(/Sell/i)).toBeInTheDocument()
      })
    })

    it("treats a cleared target weight as no trade, not its first digit or 0%", () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.focus(input)
      fireEvent.change(input, { target: { value: "8" } })
      fireEvent.change(input, { target: { value: "" } })
      fireEvent.blur(input)

      expect(screen.getByText("Proceed")).toBeDisabled()
      expect(input).toHaveValue("5")
    })

    it("should clamp negative target weight to 0", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "-10" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        // MathInput shows empty string for zero values (better UX)
        expect(input).toHaveValue("")
      })
    })

    it("should clamp target weight above 100 to 100", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "150" } })
      fireEvent.blur(input) // MathInput evaluates on blur

      await waitFor(() => {
        expect(input).toHaveValue("100")
      })
    })
  })

  describe("FX-aware sizing (#1156)", () => {
    // Portfolio in NZD, asset priced/traded in USD (fxRate = USD -> NZD).
    const nzdPortfolio: Portfolio = makePortfolio({
      id: "nzd-portfolio-id",
      currency: { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
      marketValue: 100000,
    })

    it("uses the fx-adjusted price, not the naive base-currency-diff / trade-price division", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={nzdPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150} // USD, trade currency
          fxRate={2} // 1 USD = 2 NZD
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "10" } })
      fireEvent.blur(input)

      await waitFor(() => {
        // Target 10% of NZ$100,000 = NZ$10,000; current 5% = NZ$5,000.
        // Diff = NZ$5,000, priced in NZD at $150 USD * fxRate 2 = NZ$300/share.
        // 5000 / 300 = 16.67 => 17 shares.
        // The naive (no-fx) calculation would divide by the raw USD price
        // (5000 / 150 = 33.33 => 33) — asserting 17 is absent proves the fx
        // adjustment, not just rounding, drove the result.
        expect(screen.getByText("17")).toBeInTheDocument()
        expect(screen.queryByText("33")).not.toBeInTheDocument()
        expect(screen.getByText(/Buy/i)).toBeInTheDocument()
      })

      fireEvent.click(screen.getByText("Proceed"))
      expect(mockOnConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ quantity: 17, price: 150, type: "BUY" }),
      )
    })

    it("defaults to fxRate 1 (same-currency behaviour) when the prop is omitted", async () => {
      render(
        <TargetWeightDialog
          modalOpen={true}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          asset={mockAsset}
          portfolio={mockPortfolio}
          currentWeight={5}
          currentQuantity={100}
          currentPrice={150}
        />,
      )

      const input = screen.getByRole("textbox")
      fireEvent.change(input, { target: { value: "10" } })
      fireEvent.blur(input)

      await waitFor(() => {
        expect(screen.getByText(/33/)).toBeInTheDocument()
      })
    })
  })
})
