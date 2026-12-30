import { fiStanding } from "./fiCalculations"

// 4,000 a month net: an FI number of 1,200,000; 300,000 held is 25% of it.
const held = { liquidAssets: 300_000, netMonthlyExpenses: 4_000 }

describe("fiStanding", () => {
  it("takes the service's figures first", () => {
    expect(
      fiStanding(
        {
          fiNumber: 1_000_000,
          fiProgress: 31,
          gapToFi: 690_000,
          isFinanciallyIndependent: false,
        },
        held,
      ),
    ).toEqual({
      fiNumber: 1_000_000,
      fiProgress: 31,
      gapToFi: 690_000,
      isAchieved: false,
    })
  })

  it("takes the service's 0 for a figure", () => {
    expect(
      fiStanding({ fiNumber: 0, fiProgress: 0, gapToFi: 0 }, held),
    ).toMatchObject({ fiNumber: 0, fiProgress: 0, gapToFi: 0 })
  })

  it("works out what the service did not send", () => {
    expect(fiStanding(undefined, held)).toEqual({
      fiNumber: 1_200_000,
      fiProgress: 25,
      gapToFi: 900_000,
      isAchieved: false,
    })
  })

  it("has no standing without an FI number", () => {
    expect(fiStanding(undefined, { liquidAssets: 300_000 })).toBeNull()
  })
})
