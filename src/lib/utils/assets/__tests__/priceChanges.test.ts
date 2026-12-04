import { act, renderHook } from "@testing-library/react"
import { fetchStoredPrices, priceChanges, usePriceEdits } from "../priceChanges"
import { StoredPrice } from "types/beancounter"
import { getBulkPrices } from "@utils/api/client/prices"

jest.mock("@utils/api/client/prices", () => ({
  bulkPricesUrl: "/api/prices/bulk",
  getBulkPrices: jest.fn(),
  writePrice: jest.fn(),
}))

const jsonResponse = (status: number, body: unknown): Response =>
  ({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  }) as unknown as Response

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

describe("usePriceEdits", () => {
  it("keeps both of two edits made to one fund in the same batch", () => {
    const { result } = renderHook(() => usePriceEdits(stored))
    act(() => {
      result.current.edit("mf-a", { price: 2.5 })
      result.current.edit("mf-a", { date: "2026-11-28" })
    })
    expect(result.current.changes).toEqual([
      { assetId: "mf-a", price: 2.5, date: "2026-11-28" },
    ])
  })
})

describe("fetchStoredPrices", () => {
  it("has no prices when svc-data resolves none of the assets", async () => {
    jest
      .mocked(getBulkPrices)
      .mockResolvedValue(jsonResponse(200, { data: {} }))
    await expect(fetchStoredPrices(["mf-gone"])).resolves.toEqual(new Map())
  })
})
