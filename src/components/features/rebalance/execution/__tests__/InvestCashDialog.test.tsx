import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import useSWR from "swr"
import InvestCashDialog from "../InvestCashDialog"

jest.mock("swr", () => ({ __esModule: true, default: jest.fn() }))
jest.mock("next/router", () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock("@components/features/rebalance/hooks/useApprovedModels", () => ({
  useApprovedModels: () => ({
    approvedModels: [{ id: "m1", name: "Growth", currentPlanId: "plan-1" }],
    isLoading: false,
  }),
}))
jest.mock("@components/features/rebalance/common/ModelCard", () => ({
  __esModule: true,
  default: ({ onClick }: { onClick: () => void }) => (
    <button onClick={onClick}>{"pick model"}</button>
  ),
}))

const item = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  assetId: "a1",
  assetCode: "AAA",
  deltaQuantity: 5,
  snapshotPrice: 10,
  ...overrides,
})

const execution = (items: unknown[]): Record<string, unknown> => ({
  id: "exec-1",
  currency: "NZD",
  snapshotCashValue: 1000,
  items,
})

async function preview(items: unknown[]): Promise<jest.Mock> {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ data: execution(items) }),
  })
  global.fetch = fetchMock
  ;(useSWR as unknown as jest.Mock).mockReturnValue({ data: undefined })
  render(
    <InvestCashDialog
      modalOpen
      portfolioId="p1"
      onClose={jest.fn()}
      onSuccess={jest.fn()}
    />,
  )
  fireEvent.change(screen.getByPlaceholderText("10k"), {
    target: { value: "100" },
  })
  fireEvent.click(screen.getByText("pick model"))
  fireEvent.click(screen.getByRole("button", { name: "Preview" }))
  await screen.findByRole("button", { name: /Create Proposed/ })
  return fetchMock
}

describe("InvestCashDialog", () => {
  it("invests without an unpriced asset only once the user agrees", async () => {
    const fetchMock = await preview([
      item({}),
      item({
        assetId: "a2",
        assetCode: "ZZZ",
        deltaQuantity: 0,
        snapshotPrice: null,
        unpriced: true,
      }),
    ])
    const create = screen.getByRole("button", { name: /Create Proposed/ })
    expect(screen.getByRole("alert")).toHaveTextContent(/ZZZ/)
    expect(create).toBeDisabled()

    fireEvent.click(screen.getByRole("checkbox"))
    fireEvent.click(create)

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      itemUpdates: [{ assetId: "a2", excluded: true }],
    })
  })

  it("asks nothing when every asset has a price, and marks a plan price", async () => {
    await preview([item({ priceSource: "PLAN", priceDate: "2025-06-30" })])

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Create Proposed/ }),
    ).toBeEnabled()
    expect(screen.getAllByText(/Plan price/)[0]).toHaveTextContent("2025-06-30")
  })
})
