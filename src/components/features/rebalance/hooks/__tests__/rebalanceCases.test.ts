import fs from "fs"
import path from "path"
import { act, renderHook } from "@testing-library/react"
import useSwr from "swr"
import { ExecutionDto, RebalanceAction } from "types/rebalance"
import { useRebalanceExecution } from "../useRebalanceExecution"
import cases from "./rebalance-cases.json"

// The page works out trades itself while a target is being edited. The server books its own.
// rebalance-cases.json holds the server's answers, written by svc-rebalance's
// RebalanceCasesTest. If a case fails here, make the hook match it. Never edit the file.

jest.mock("swr")
;(useSwr as jest.Mock).mockReturnValue({ data: undefined })

const FILE = "rebalance-cases.json"
const SERVER_FILE = path.resolve(
  process.cwd(),
  "../svc-rebalance/src/test/resources",
  FILE,
)

const ACTIONS: Record<string, RebalanceAction> = { "1": "BUY", "-1": "SELL" }

describe("the page agrees with the server's rebalance engine", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", async (_, c) => {
    const execution = c.execution as unknown as ExecutionDto
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: execution }),
    })
    const { result } = renderHook(() =>
      useRebalanceExecution({
        executionId: execution.id,
        portfolioIds: ["NZ"],
      }),
    )
    await act(async () => {})

    act(() => {
      c.edits.forEach((edit) => {
        if (edit.exclude) result.current.handlers.excludeToggle(edit.assetId)
        if (edit.target != null)
          result.current.handlers.targetChange(edit.assetId, edit.target)
      })
    })

    const { displayItems, activeItems, cashSummary, incomplete } =
      result.current
    const targets = displayItems.map((i) => [i.assetId, i.effectiveTarget])
    expect(Object.fromEntries(targets)).toEqual(
      Object.fromEntries(
        c.expected.items.map((i) => [i.assetId, i.effectiveTarget]),
      ),
    )
    const trades = activeItems.map((i) => ({
      assetId: i.assetId,
      deltaQuantity: i.deltaQuantity,
      deltaValue: i.deltaValue,
      action: ACTIONS[Math.sign(i.deltaQuantity)],
    }))
    expect(trades.sort((a, b) => a.assetId.localeCompare(b.assetId))).toEqual(
      c.expected.items
        .filter((i) => i.assetId !== "CASH" && i.action !== "HOLD")
        .map(({ assetId, deltaQuantity, deltaValue, action }) => ({
          assetId,
          deltaQuantity,
          deltaValue,
          action,
        })),
    )
    const expected = c.expected.cashSummary
    expect(cashSummary.currentMarketValue).toBe(expected.projectedMarketValue)
    expect(cashSummary.currentCash).toBe(expected.currentCash)
    expect(cashSummary.targetCash).toBe(expected.targetCash)
    expect(cashSummary.cashFromSales).toBe(expected.cashFromSales)
    expect(cashSummary.cashForPurchases).toBe(expected.cashForPurchases)
    expect(cashSummary.netImpact).toBe(expected.netImpact)
    expect(cashSummary.projectedCash).toBe(expected.projectedCash)
    expect(incomplete).toBe(c.expected.incomplete)
  })

  const itWithServer = fs.existsSync(SERVER_FILE) ? it : it.skip
  itWithServer("holds the same cases as the server's repository", () => {
    expect(cases).toEqual(JSON.parse(fs.readFileSync(SERVER_FILE, "utf8")))
  })
})
