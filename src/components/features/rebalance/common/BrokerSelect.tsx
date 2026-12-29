import type { ConfirmOptions } from "@hooks/useConfirm"
import React from "react"

/** Structural subset shared by `Broker` and `BrokerWithAccounts` — the two
 *  call sites fetch brokers via different endpoints (one with settlement
 *  accounts, one without), but the select only ever needs id/name/account
 *  number. */
interface SelectableBroker {
  id: string
  name: string
  accountNumber?: string
}

/** What becomes of trades sent with no broker. */
export type WithoutBroker = "NO_ACCOUNT" | "PORTFOLIO_DEFAULT" | "NOT_KNOWN"

const WITHOUT_BROKER_LABEL: Record<WithoutBroker, string> = {
  NO_ACCOUNT: "-- No account --",
  PORTFOLIO_DEFAULT: "-- The portfolio's default --",
  NOT_KNOWN: "-- None chosen --",
}

/** What to ask first when none is chosen, unless the default stands in. */
const WITHOUT_BROKER_QUESTION: Partial<Record<WithoutBroker, string>> = {
  NO_ACCOUNT:
    "Your proposed transactions won't be tagged with a brokerage account. Continue anyway?",
  NOT_KNOWN:
    "The portfolio could not be read, so it may have no default brokerage account. Your proposed transactions would then not be tagged with one. Continue anyway?",
}

interface BrokerSelectProps {
  brokers: SelectableBroker[]
  value: string | undefined
  onChange: (brokerId: string | undefined) => void
  /** Callers own their surrounding label/heading markup, which differs
   *  between the adhoc execute wizard and the Invest Cash dialog — only the
   *  select itself is shared, so each call site passes its exact existing
   *  className to keep styling pixel-identical. */
  className: string
  /** Optional id, forwarded to the <select> so a caller's <label htmlFor>
   *  can associate with it. */
  id?: string
  /** What to call choosing none. Left out, a broker is always chosen. */
  withoutBroker?: WithoutBroker
}

/**
 * The broker-picker <select> shared by the rebalance execution flows.
 */
const BrokerSelect: React.FC<BrokerSelectProps> = ({
  brokers,
  value,
  onChange,
  className,
  id,
  withoutBroker,
}) => (
  <select
    id={id}
    value={value || ""}
    onChange={(e) => onChange(e.target.value || undefined)}
    className={className}
  >
    {withoutBroker && (
      <option value="">{WITHOUT_BROKER_LABEL[withoutBroker]}</option>
    )}
    {brokers.map((broker) => (
      <option key={broker.id} value={broker.id}>
        {broker.name}
        {broker.accountNumber ? ` (${broker.accountNumber})` : ""}
      </option>
    ))}
  </select>
)

export default BrokerSelect

/**
 * Shared "no broker tagged" confirm gate used before committing proposed
 * transactions when there is a broker to pick and none was picked.
 * Resolves true when it's fine to proceed — a broker is selected, the
 * portfolio's default stands in for it, there is nothing to choose from, or
 * the user confirmed anyway. The only broker there is gets picked by itself,
 * but not before the portfolio is known. `confirm` is the function from
 * `useConfirm()`.
 */
export function confirmBrokerSelection(
  brokerCount: number,
  selectedBrokerId: string | undefined,
  confirm: (options: ConfirmOptions) => Promise<boolean>,
  withoutBroker: WithoutBroker | undefined = "NO_ACCOUNT",
): Promise<boolean> {
  const question = WITHOUT_BROKER_QUESTION[withoutBroker]
  const toChooseFrom = withoutBroker === "NOT_KNOWN" ? 1 : 2
  if (question && brokerCount >= toChooseFrom && !selectedBrokerId) {
    return confirm({
      title: "No brokerage account selected",
      message: question,
      confirmLabel: "Continue",
      variant: "amber",
    })
  }
  return Promise.resolve(true)
}
