import { useEffect, useState } from "react"
import type { FxResponse } from "types/beancounter"
import { postFxRates } from "@utils/api/client/fx"

/** The rates asked for, by "FROM:TO": the same few serve a whole page. */
const asked = new Map<
  string,
  { rate: Promise<number | null>; timestamp: number }
>()
const KEPT_FOR_MS = 5 * 60 * 1000

/** Drops the rates asked for, so that the next use asks again. */
export function forgetFxRates(): void {
  asked.clear()
}

/** The rate of a pair, or null when there is no usable one: never 1. */
async function fetchFxRate(
  pair: string,
  from: string,
  to: string,
): Promise<number | null> {
  try {
    const response = await postFxRates({
      rateDate: "today",
      pairs: [{ from, to }],
    })
    const { data }: FxResponse = await response.json()
    const rate = data?.rates?.[pair]?.rate
    // Zero or NaN would convert to a confident wrong amount.
    if (!Number.isFinite(rate) || rate <= 0) return null
    return rate
  } catch (err) {
    console.error("Failed to fetch FX rate:", err)
    return null
  }
}

/** As {@link fetchFxRate}, asked once by all who want the pair. */
function fxRateOf(
  pair: string,
  from: string,
  to: string,
): Promise<number | null> {
  const known = asked.get(pair)
  if (known && Date.now() - known.timestamp < KEPT_FOR_MS) return known.rate

  const entry = { rate: fetchFxRate(pair, from, to), timestamp: Date.now() }
  asked.set(pair, entry)
  // No rate is not kept: the next to want it asks again.
  void entry.rate.then((rate) => {
    if (rate === null && asked.get(pair) === entry) asked.delete(pair)
  })
  return entry.rate
}

export interface PairRate {
  /** Null while it is looked up, and when there is none. */
  rate: number | null
  isPending: boolean
}

const NO_CONVERSION: PairRate = { rate: 1, isPending: false }
const PENDING: PairRate = { rate: null, isPending: true }

/**
 * Today's rate from one currency to another. It is always that of the pair
 * asked for now: after a change of currency it is pending, never the one of
 * the pair before. With a currency not known yet there is nothing to convert.
 */
export function useFxRate(
  from: string | undefined,
  to: string | undefined,
): PairRate {
  const pair = from && to && from !== to ? `${from}:${to}` : null
  const [answer, setAnswer] = useState<{
    pair: string
    rate: number | null
  } | null>(null)

  useEffect(() => {
    if (!pair || !from || !to) return undefined
    let cancelled = false
    void fxRateOf(pair, from, to).then((rate) => {
      if (!cancelled) setAnswer({ pair, rate })
    })
    return () => {
      cancelled = true
    }
  }, [pair, from, to])

  if (!pair) return NO_CONVERSION
  if (answer?.pair !== pair) return PENDING
  return { rate: answer.rate, isPending: false }
}
