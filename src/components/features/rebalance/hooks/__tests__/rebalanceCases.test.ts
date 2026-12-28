import fs from "fs"
import path from "path"
import { act, renderHook } from "@testing-library/react"
import useSwr from "swr"
import { RebalanceAction } from "types/rebalance"
import { useRebalanceExecution } from "../useRebalanceExecution"
import cases from "./rebalance-cases.json"

// The page works out trades itself while a target is being edited. The server books its own.
// rebalance-cases.json holds the right answers to both. svc-rebalance's test sources work them
// out from the rules, without the server's code. If a case fails here the hook is wrong, or the
// rules changed there. Never edit the file.

jest.mock("swr")
;(useSwr as jest.Mock).mockReturnValue({ data: undefined })

const FILE = "rebalance-cases.json"
const SERVER_FILE = path.resolve(
  process.cwd(),
  "../svc-rebalance/src/test/resources",
  FILE,
)

const ACTIONS: Record<string, RebalanceAction> = { "1": "BUY", "-1": "SELL" }

type Case = (typeof cases)[number]
type Page = ReturnType<typeof useRebalanceExecution>

/** The page loads the case's execution, and is sent the expected one back when it saves. */
async function openPage(c: Case): Promise<{ current: Page }> {
  global.fetch = jest.fn().mockImplementation((_url, init) =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          data: init?.method === "PUT" ? c.expected : c.execution,
        }),
    }),
  )
  const { result } = renderHook(() =>
    useRebalanceExecution({
      executionId: c.execution.id,
      portfolioIds: c.execution.portfolioIds,
    }),
  )
  await act(async () => {})
  return result
}

function sent(method: string): unknown {
  const call = (global.fetch as jest.Mock).mock.calls.find(
    ([, init]) => init?.method === method,
  )
  return JSON.parse(call[1].body)
}

function expectFigures(page: Page, expected: Case["expected"]): void {
  const { displayItems, activeItems, cashSummary, incomplete } = page
  const targets = displayItems.map((i) => [i.assetId, i.effectiveTarget])
  expect(Object.fromEntries(targets)).toEqual(
    Object.fromEntries(
      expected.items.map((i) => [i.assetId, i.effectiveTarget]),
    ),
  )
  const trades = activeItems.map((i) => ({
    assetId: i.assetId,
    deltaQuantity: i.deltaQuantity,
    deltaValue: i.deltaValue,
    action: ACTIONS[Math.sign(i.deltaQuantity)],
  }))
  expect(trades.sort((a, b) => a.assetId.localeCompare(b.assetId))).toEqual(
    expected.items
      .filter((i) => i.assetId !== "CASH" && i.action !== "HOLD")
      .map(({ assetId, deltaQuantity, deltaValue, action }) => ({
        assetId,
        deltaQuantity,
        deltaValue,
        action,
      })),
  )
  const cash = expected.cashSummary
  expect(cashSummary.currentMarketValue).toBe(cash.projectedMarketValue)
  expect(cashSummary.currentCash).toBe(cash.currentCash)
  expect(cashSummary.targetCash).toBe(cash.targetCash)
  expect(cashSummary.cashFromSales).toBe(cash.cashFromSales)
  expect(cashSummary.cashForPurchases).toBe(cash.cashForPurchases)
  expect(cashSummary.netImpact).toBe(cash.netImpact)
  expect(cashSummary.projectedCash).toBe(cash.projectedCash)
  expect(incomplete).toBe(expected.incomplete)
}

describe("the page is right in every shared rebalance case", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", async (_, c) => {
    const page = await openPage(c)
    expectFigures(page.current, c.execution)

    act(() => {
      c.edits.forEach((edit) => {
        if (edit.exclude) page.current.handlers.excludeToggle(edit.assetId)
        if (edit.target != null)
          page.current.handlers.targetChange(edit.assetId, edit.target)
      })
    })
    expectFigures(page.current, c.expected)

    await act(async () => void (await page.current.handlers.save()))
    expect(sent("PUT")).toEqual({
      itemUpdates: c.expected.items
        .filter((i) => !i.isPrivate)
        .map((i) => ({
          assetId: i.assetId,
          ...(i.hasOverride && { effectiveTargetOverride: i.effectiveTarget }),
          clearTargetOverride: !i.hasOverride,
          excluded: i.excluded,
        })),
    })
    expectFigures(page.current, c.expected)

    act(() => page.current.setSelectedBrokerId(c.commit.brokerId ?? undefined))
    await act(async () => void (await page.current.handlers.commit()))
    expect(sent("POST")).toEqual({
      portfolioId: c.commit.portfolioId,
      transactionStatus: "PROPOSED",
      ...(c.commit.brokerId && { brokerId: c.commit.brokerId }),
    })
  })

  const itWithServer = fs.existsSync(SERVER_FILE) ? it : it.skip
  itWithServer("holds the same cases as the server's repository", () => {
    expect(cases).toEqual(JSON.parse(fs.readFileSync(SERVER_FILE, "utf8")))
  })
})
