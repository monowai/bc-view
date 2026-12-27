import { toSettlementAccountOptions } from "../SettlementAccountSelect"
import {
  resolveBrokerSettlementAccount,
  resolveSelfSettleAccount,
} from "@lib/trns/tradeFormHelpers"
import { buildCombinedAssetOptions } from "@lib/trns/cashFormHelpers"
import type { Asset, BrokerWithAccounts } from "types/beancounter"
import { makeAsset, SGD } from "@test-fixtures/asset"

const account = (name: string, displayCode: string): Asset =>
  makeAsset({
    id: displayCode,
    name,
    displayCode,
    code: `owner.${displayCode}`,
    market: { code: "PRIVATE", name: "PRIVATE", currency: SGD },
  })

describe("an account in a dropdown", () => {
  it("is named by its code too, unless its name says it", () => {
    const labels = toSettlementAccountOptions([
      account("Cash Savings", "UOB"),
      account("WISE SGD", "WISE"),
      account("UOB One", "UOB-ONE"),
      account("Aspire", "SP"),
      account("", "DBS"),
    ]).map((o) => o.label)

    expect(labels).toEqual([
      "UOB: Cash Savings (SGD)",
      "WISE SGD (SGD)",
      "UOB One (SGD)",
      "SP: Aspire (SGD)",
      "DBS (SGD)",
    ])
  })

  it("is named the same when it is preselected, and on the cash form", () => {
    const uob = account("Cash Savings", "UOB")
    const broker = {
      id: "b1",
      settlementAccounts: [{ currencyCode: "SGD", accountId: "UOB" }],
    } as unknown as BrokerWithAccounts

    const labels = [
      resolveSelfSettleAccount({ assetId: "UOB", accounts: [uob] })?.label,
      resolveBrokerSettlementAccount({
        brokerId: "b1",
        tradeCurrency: "SGD",
        brokers: [broker],
        allBankAccounts: [uob],
      })?.label,
      ...buildCombinedAssetOptions(undefined, { uob }, { uob }).map(
        (o) => o.label,
      ),
    ]

    expect(new Set(labels)).toEqual(new Set(["UOB: Cash Savings (SGD)"]))
  })
})
