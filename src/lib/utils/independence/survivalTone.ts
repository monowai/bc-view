/** How a share of simulated markets survived reads: good, a worry, or bad. */
export type SurvivalTone = "positive" | "warning" | "negative"

/** One definition of the thresholds, for every surface that tones the odds. */
export function survivalTone(successRate: number): SurvivalTone {
  if (successRate >= 80) return "positive"
  return successRate >= 60 ? "warning" : "negative"
}
