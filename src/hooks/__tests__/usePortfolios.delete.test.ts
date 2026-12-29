import { act, renderHook, waitFor } from "@testing-library/react"
import useSwr from "swr"
import { usePortfolios } from "@hooks/usePortfolios"
import { netWorthUrl } from "@utils/api/client/holdings"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { makePortfolio, USD } from "@test-fixtures/beancounter"

// With SWR itself: only it shows what is asked for again after a delete.
describe("deleting a portfolio", () => {
  it("asks for the list and the net worth again, and not for the portfolio", async () => {
    const asked: string[] = []
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      asked.push(`${init?.method ?? "GET"} ${url}`)
      const data = url.startsWith("/api/currencies")
        ? [USD]
        : [makePortfolio({ id: "gone" })]
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data }),
      })
    }) as jest.Mock
    const { result } = renderHook(() => {
      const key = netWorthUrl("currency=USD")
      useSwr(key, simpleFetcher(key))
      return usePortfolios()
    })
    await waitFor(() => expect(result.current.portfolios).toHaveLength(1))
    asked.length = 0

    await act(() => result.current.deletePortfolio("gone"))

    expect(asked.filter((ask) => ask.includes("gone"))).toEqual([
      expect.stringMatching(/^DELETE /),
    ])
    expect(asked).toContain("GET /api/portfolios?inactive=true")
    expect(asked).toContain(`GET ${netWorthUrl("currency=USD")}`)
  })
})
