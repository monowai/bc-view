import { useCallback, useState } from "react"
import useSwr from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { brokersWithAccountsKey } from "@utils/api/client/brokers"
import { portfolioKey } from "@utils/api/client/portfolios"
import { BrokerWithAccounts, Portfolio } from "types/beancounter"

const NO_BROKERS: BrokerWithAccounts[] = []

interface PortfolioBroker {
  brokers: BrokerWithAccounts[]
  brokerId: string | undefined
  setBrokerId: (brokerId: string | undefined) => void
  resetBroker: () => void
  /** The portfolio names a broker, so its trades are never without one. */
  hasDefault: boolean
}

/**
 * The broker for trades booked to a portfolio: the one the user picks, else
 * the portfolio's default, else the only one there is. Clearing it is a pick
 * too, so nothing is filled in again.
 */
export function usePortfolioBroker(
  portfolioId: string | undefined,
  enabled = true,
): PortfolioBroker {
  const brokersKey = enabled ? brokersWithAccountsKey : null
  const { data: brokersData } = useSwr<{ data: BrokerWithAccounts[] }>(
    brokersKey,
    simpleFetcher(brokersWithAccountsKey),
  )
  const ownKey = portfolioKey(`${portfolioId}`)
  const { data: portfolioData } = useSwr<{ data: Portfolio }>(
    enabled && portfolioId ? ownKey : null,
    simpleFetcher(ownKey),
  )
  const [pick, setPick] = useState<{ brokerId: string | undefined }>()

  const brokers = brokersData?.data || NO_BROKERS
  const defaultBroker = brokers.find(
    (broker) => broker.id === portfolioData?.data?.defaultBrokerId,
  )
  const onlyBroker = brokers.length === 1 ? brokers[0] : undefined

  return {
    brokers,
    brokerId: pick ? pick.brokerId : (defaultBroker ?? onlyBroker)?.id,
    setBrokerId: useCallback((brokerId) => setPick({ brokerId }), []),
    resetBroker: useCallback(() => setPick(undefined), []),
    hasDefault: defaultBroker !== undefined,
  }
}
