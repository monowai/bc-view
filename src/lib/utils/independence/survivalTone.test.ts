import { survivalTone } from "./survivalTone"

describe("survivalTone", () => {
  it.each([
    [100, "positive"],
    [80, "positive"],
    [79.9, "warning"],
    [60, "warning"],
    [59.9, "negative"],
    [0, "negative"],
  ])("reads %s%% of markets survived as %s", (successRate, tone) => {
    expect(survivalTone(successRate)).toBe(tone)
  })
})
