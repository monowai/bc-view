/**
 * Round a monetary value to cents using decimal half-up. Plain
 * `Math.round(n * 100) / 100` (and `n.toFixed(2)`) mis-round values whose
 * IEEE-754 representation lands just below the .5 boundary — e.g. 1.005 is
 * stored as 1.00499999…, so both naive forms yield 1.00. Nudging by a relative
 * epsilon before scaling restores the intended half-up result (1.005 → 1.01).
 */
export const roundMoney = (n: number): number =>
  Math.round((n + Math.sign(n) * Math.abs(n) * Number.EPSILON) * 100) / 100

/**
 * Rounds halves away from zero, as the servers' decimals do. Works on the
 * decimal digits, because 1.005 * 100 is 100.49999999999999. Use it where the
 * figure must equal a server's: {@link roundMoney} misses some large halves
 * (46236.825 gives 46236.82).
 */
export function roundTo(value: number, decimals: number): number {
  // 15 digits is what a double holds exactly; the rest is noise from the sums.
  const digits = String(Number(Math.abs(value).toPrecision(15)))
  const [mantissa, exponent = "0"] = digits.split("e")
  const shifted = Number(`${mantissa}e${Number(exponent) + decimals}`)
  const rounded = Math.round(shifted)
  // `|| 0` turns -0 into 0
  return Math.sign(value) * Number(`${rounded}e-${decimals}`) || 0
}
