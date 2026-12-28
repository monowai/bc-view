import { Transaction } from "types/beancounter"
import { buildLadderRows, pairAutoSettleRows } from "./cashLadderPairs"

const trade = (
  id: string,
  callerId: string,
  tradeDate = "2026-11-05",
): Transaction =>
  ({
    id,
    tradeDate,
    trnType: "BUY",
    callerRef: { provider: "BC", batch: "20261125", callerId },
  }) as unknown as Transaction

const leg = (
  id: string,
  batch: string,
  tradeDate = "2026-11-05",
): Transaction =>
  ({
    id,
    tradeDate,
    trnType: "DEPOSIT",
    callerRef: { provider: "BC-AUTO", batch, callerId: `${id}-c` },
  }) as unknown as Transaction

const plain = (id: string, tradeDate = "2026-11-05"): Transaction =>
  ({
    id,
    tradeDate,
    trnType: "DEPOSIT",
    callerRef: null,
  }) as unknown as Transaction

describe("pairAutoSettleRows", () => {
  it("pairs a leg with the trade it settles, leg above", () => {
    const pairs = pairAutoSettleRows([leg("l1", "c1"), trade("t1", "c1")])

    expect(pairs.get("l1")).toEqual({
      trade: expect.objectContaining({ id: "t1" }),
      edge: "top",
      adjacent: true,
    })
    expect(pairs.get("t1")).toEqual({
      trade: expect.objectContaining({ id: "t1" }),
      edge: "bottom",
      adjacent: true,
    })
  })

  it("marks a pair split by another row as not adjacent", () => {
    const pairs = pairAutoSettleRows([
      leg("l1", "c1"),
      plain("d1"),
      trade("t1", "c1"),
    ])

    expect(pairs.get("l1")?.adjacent).toBe(false)
    expect(pairs.get("d1")).toBeUndefined()
  })

  it("leaves a leg whose trade is in another portfolio unpaired", () => {
    const pairs = pairAutoSettleRows([
      leg("l1", "elsewhere"),
      trade("t1", "c1"),
    ])

    expect(pairs.size).toBe(0)
  })
})

describe("buildLadderRows", () => {
  const kinds = (rows: ReturnType<typeof buildLadderRows>): string[] =>
    rows.map((row) =>
      row.kind === "pair" ? `${row.leg.id}+${row.trade.id}` : row.trn.id,
    )

  it("folds a leg and its trade into one line", () => {
    const trns = [leg("l1", "c1"), trade("t1", "c1"), plain("d1")]
    const rows = buildLadderRows(trns, pairAutoSettleRows(trns), new Set())

    expect(kinds(rows)).toEqual(["l1+t1", "d1"])
  })

  it("leaves an open pair as two entries, each carrying its pair", () => {
    const trns = [leg("l1", "c1"), trade("t1", "c1")]
    const rows = buildLadderRows(
      trns,
      pairAutoSettleRows(trns),
      new Set(["t1"]),
    )

    expect(kinds(rows)).toEqual(["l1", "t1"])
    expect(rows.every((row) => row.kind === "one" && row.pair)).toBe(true)
  })

  it("does not fold a pair split by another row", () => {
    const trns = [leg("l1", "c1"), plain("d1"), trade("t1", "c1")]
    const rows = buildLadderRows(trns, pairAutoSettleRows(trns), new Set())

    expect(kinds(rows)).toEqual(["l1", "d1", "t1"])
  })
})
