import React from "react"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import useSWR from "swr"
import InvestCashDialog from "../InvestCashDialog"

jest.mock("swr", () => ({ __esModule: true, default: jest.fn() }))
const mockPush = jest.fn()
jest.mock("next/router", () => ({ useRouter: () => ({ push: mockPush }) }))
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

async function preview(
  items: unknown[],
  answers: Record<string, unknown> = {},
): Promise<jest.Mock> {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ data: execution(items) }),
  })
  global.fetch = fetchMock
  ;(useSWR as unknown as jest.Mock).mockImplementation(
    (key: string | null) => ({
      data: key && answers[key] ? { data: answers[key] } : undefined,
    }),
  )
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

const commitAnswers = (fetchMock: jest.Mock, data: unknown): void => {
  fetchMock.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ data }),
  })
  fireEvent.click(screen.getByRole("button", { name: /Create Proposed/ }))
}

describe("InvestCashDialog", () => {
  beforeEach(() => mockPush.mockClear())

  it("shows what was warned about before going to the proposed trades", async () => {
    const fetchMock = await preview([item({})])
    commitAnswers(fetchMock, {
      warnings: ["Funding portfolio will be overdrawn"],
    })

    expect(
      await screen.findByText("Funding portfolio will be overdrawn"),
    ).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
    expect(
      screen.queryByRole("button", { name: /Create Proposed/ }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Continue" }))
    expect(mockPush).toHaveBeenCalledWith("/trns/proposed")
  })

  it("goes straight to the proposed trades when the answer has no warnings field", async () => {
    const fetchMock = await preview([item({})])
    commitAnswers(fetchMock, { transactionsCreated: 1 })

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/trns/proposed"))
  })

  it("commits through the portfolio's default broker and names no cash account", async () => {
    const fetchMock = await preview([item({})], {
      "/api/brokers?includeAccounts=true": [
        {
          id: "b1",
          name: "One",
          settlementAccounts: [{ currencyCode: "NZD", accountId: "one-nzd" }],
        },
        {
          id: "b2",
          name: "Two",
          settlementAccounts: [{ currencyCode: "NZD", accountId: "two-nzd" }],
        },
      ],
      "/api/portfolios/p1": { id: "p1", defaultBrokerId: "b2" },
    })
    // The portfolio settles through a broker whatever is picked here.
    expect(screen.queryByText("-- No account --")).not.toBeInTheDocument()
    commitAnswers(fetchMock, { transactionsCreated: 1 })

    await waitFor(() => expect(mockPush).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
    expect(url).toBe("/api/rebalance/executions/exec-1/commit")
    expect(JSON.parse(init.body)).toEqual({
      portfolioId: "p1",
      transactionStatus: "PROPOSED",
      brokerId: "b2",
    })
  })

  it("does not send its edits again when a commit is repeated", async () => {
    const fetchMock = await preview([
      item({}),
      item({ assetId: "a2", snapshotPrice: null, unpriced: true }),
    ])
    fireEvent.click(screen.getByRole("checkbox"))
    const sent = (): string[] =>
      fetchMock.mock.calls.slice(1).flatMap(([, init]) => init?.method ?? [])
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      Promise.resolve({
        ok: init?.method === "PUT",
        json: () => Promise.resolve({ message: "Not known yet" }),
      }),
    )
    const create = screen.getByRole("button", { name: /Create Proposed/ })
    fireEvent.click(create)
    await screen.findByText("Not known yet")

    fireEvent.click(create)

    // The server refuses edits once anything is booked.
    await waitFor(() => expect(sent()).toEqual(["PUT", "POST", "POST"]))
  })

  it("says why a partly booked investment takes no more edits, and finishes it", async () => {
    const items = [item({}), item({ assetId: "a2", assetCode: "BBB" })]
    const fetchMock = await preview(items)
    const partlyBooked = {
      ...execution([{ ...items[0], locked: true }, items[1]]),
      status: "IN_PROGRESS",
      actions: { change: false, changeFrom: null, leaveOut: ["a2"] },
    }
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "POST"
          ? { ok: false, json: () => Promise.resolve({ message: "Refused" }) }
          : { ok: true, json: () => Promise.resolve({ data: partlyBooked }) },
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: /Create Proposed/ }))
    await screen.findByText(/already booked/)

    expect(screen.getByText("Refused")).toBeInTheDocument()
    screen
      .getAllByRole("textbox")
      .forEach((input) => expect(input).toBeDisabled())
    expect(screen.queryByText("Back")).not.toBeInTheDocument()
    fireEvent.click(
      screen.getAllByRole("checkbox", { name: "Leave out BBB" })[0],
    )
    fetchMock.mockClear()
    fireEvent.click(screen.getByRole("button", { name: /Book the rest/ }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/commit$/)
    expect(JSON.parse(init.body).leaveOut).toEqual(["a2"])
  })

  it("can be edited again once the server says that nothing was booked", async () => {
    const fetchMock = await preview([item({})])
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "POST"
          ? { ok: false, json: () => Promise.resolve({ message: "Refused" }) }
          : {
              ok: true,
              json: () =>
                Promise.resolve({
                  data: {
                    ...execution([item({})]),
                    status: "IN_PROGRESS",
                    actions: { change: true, changeFrom: null, leaveOut: [] },
                  },
                }),
            },
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: /Create Proposed/ }))
    await screen.findByText("Refused")

    screen
      .getAllByRole("textbox")
      .forEach((input) => expect(input).toBeEnabled())
    expect(screen.getByText("Back")).toBeInTheDocument()
    expect(screen.queryByText(/already booked/)).not.toBeInTheDocument()
  })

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
