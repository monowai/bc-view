import React from "react"
import { render, screen, within } from "@testing-library/react"
import "@testing-library/jest-dom"
import AssetBrokersPopup from "../AssetBrokersPopup"
import { AssetBrokerHoldingsResponse } from "types/beancounter"
import { makeAsset } from "@test-fixtures/beancounter"

jest.mock("swr", () => ({
  __esModule: true,
  default: jest.fn(),
}))

import useSWR from "swr"

const group = (
  portfolioId: string,
  portfolioCode: string,
  quantity: number,
): {
  portfolioId: string
  portfolioCode: string
  quantity: number
  transactions: []
} => ({ portfolioId, portfolioCode, quantity, transactions: [] })

const response: AssetBrokerHoldingsResponse = {
  data: [
    {
      brokerId: "b-1",
      brokerName: "IBRK",
      holding: {
        assetId: "nvda",
        assetCode: "NVDA",
        market: "US",
        quantity: 150,
        portfolioGroups: [
          group("pf-1", "GROWTH", 100),
          group("pf-2", "KIDS", 50),
        ],
      },
    },
    {
      brokerId: "b-2",
      brokerName: "Saxo",
      holding: {
        assetId: "nvda",
        assetCode: "NVDA",
        market: "US",
        quantity: 20,
        portfolioGroups: [group("pf-2", "KIDS", 20)],
      },
    },
  ],
}

const asset = makeAsset({ id: "nvda", code: "NVDA", name: "Nvidia" })

describe("AssetBrokersPopup", () => {
  it("lists each brokerage with the portfolio's quantity and the total held", () => {
    ;(useSWR as jest.Mock).mockReturnValue({
      data: response,
      isLoading: false,
    })

    render(
      <AssetBrokersPopup
        asset={asset}
        portfolioId="pf-1"
        onClose={jest.fn()}
      />,
    )

    const ibrk = screen.getByRole("row", { name: /IBRK/ })
    expect(within(ibrk).getByText("100")).toBeInTheDocument()
    expect(within(ibrk).getByText("150")).toBeInTheDocument()
    const saxo = screen.getByRole("row", { name: /Saxo/ })
    expect(within(saxo).getByText("-")).toBeInTheDocument()
    expect(within(saxo).getByText("20")).toBeInTheDocument()
  })

  it("says when no brokerage holds the asset", () => {
    ;(useSWR as jest.Mock).mockReturnValue({
      data: { data: [] },
      isLoading: false,
    })

    render(
      <AssetBrokersPopup
        asset={asset}
        portfolioId="pf-1"
        onClose={jest.fn()}
      />,
    )

    expect(
      screen.getByText(/not held at any brokerage account/i),
    ).toBeInTheDocument()
  })

  it("says the holdings failed to load when the fetch errors", () => {
    ;(useSWR as jest.Mock).mockReturnValue({
      data: undefined,
      error: new Error("500"),
      isLoading: false,
    })

    render(
      <AssetBrokersPopup
        asset={asset}
        portfolioId="pf-1"
        onClose={jest.fn()}
      />,
    )

    expect(
      screen.getByText(/could not load brokerage holdings/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/not held at any brokerage account/i),
    ).not.toBeInTheDocument()
  })

  it("shows a dash for the portfolio when a brokerage has no portfolio groups", () => {
    ;(useSWR as jest.Mock).mockReturnValue({
      data: {
        data: [
          {
            brokerId: "b-1",
            brokerName: "IBRK",
            holding: {
              assetId: "nvda",
              assetCode: "NVDA",
              market: "US",
              quantity: 150,
            },
          },
        ],
      },
      isLoading: false,
    })

    render(
      <AssetBrokersPopup
        asset={asset}
        portfolioId="pf-1"
        onClose={jest.fn()}
      />,
    )

    const ibrk = screen.getByRole("row", { name: /IBRK/ })
    expect(within(ibrk).getByText("-")).toBeInTheDocument()
    expect(within(ibrk).getByText("150")).toBeInTheDocument()
  })
})
