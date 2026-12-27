import { toSettlementAccountOptions } from "../SettlementAccountSelect"
import type { Asset } from "types/beancounter"

const account = (name: string, displayCode: string): Asset =>
  ({
    id: displayCode,
    name,
    displayCode,
    market: { code: "PRIVATE" },
    accountingType: { currency: { code: "SGD" } },
  }) as unknown as Asset

describe("toSettlementAccountOptions", () => {
  it("names an account by its code too, unless its name says it", () => {
    const labels = toSettlementAccountOptions([
      account("Cash Savings", "UOB"),
      account("WISE SGD", "WISE"),
      account("UOB One", "UOB-ONE"),
      account("", "DBS"),
    ]).map((o) => o.label)

    expect(labels).toEqual([
      "UOB: Cash Savings (SGD)",
      "WISE SGD (SGD)",
      "UOB One (SGD)",
      "DBS (SGD)",
    ])
  })
})
