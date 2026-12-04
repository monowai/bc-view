import { priceChanges } from "../priceChanges"
import { StoredPrice } from "types/beancounter"

const stored = new Map<string, StoredPrice>([
  ["mf-a", { asset: { id: "mf-a" }, priceDate: "2026-11-30", close: 2.441 }],
])

describe("priceChanges", () => {
  it("has no change for a price equal to the current one, whatever its date", () => {
    expect(
      priceChanges({ "mf-a": { price: 2.441, date: "2026-12-01" } }, stored),
    ).toEqual([])
  })

  it("has no change for a cleared or zero price", () => {
    expect(
      priceChanges(
        {
          "mf-a": { price: "", date: "2026-12-01" },
          "mf-z": { price: 0, date: "2026-12-01" },
        },
        stored,
      ),
    ).toEqual([])
  })

  it("saves a new price, and any price for a fund with none", () => {
    expect(
      priceChanges(
        {
          "mf-a": { price: 2.5, date: "2026-12-01" },
          "mf-z": { price: 1.1, date: "2026-11-28" },
        },
        stored,
      ),
    ).toEqual([
      { assetId: "mf-a", price: 2.5, date: "2026-12-01" },
      { assetId: "mf-z", price: 1.1, date: "2026-11-28" },
    ])
  })

  it("saves a price entered before current prices load", () => {
    expect(
      priceChanges({ "mf-a": { price: 2.441, date: "2026-12-01" } }, undefined),
    ).toEqual([{ assetId: "mf-a", price: 2.441, date: "2026-12-01" }])
  })
})
