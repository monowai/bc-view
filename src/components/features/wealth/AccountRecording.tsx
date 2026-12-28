import React, { useState } from "react"
import { useSWRConfig } from "swr"
import type {
  StatementAccountChanged,
  StatementAccountSetting,
} from "types/independence"
import { isHoldingsKey, isNetWorthKey } from "@utils/api/client/holdings"
import {
  changeStatementAccount,
  isSpendKey,
} from "@utils/api/client/independence"
import { isAccountStatementKey } from "@utils/api/client/accountStatement"
import { ApiError } from "@utils/api/client/request"
import { countOf } from "@utils/formatters"
import Spinner from "@components/ui/Spinner"

const LINK =
  "rounded px-2 py-1 text-sm text-independence-700 hover:bg-independence-50 disabled:opacity-50"

function changedSummary(changed: StatementAccountChanged): string {
  if (changed.statements === 0) return "Changed."
  return `Changed: ${countOf(changed.statements, "closing balance")} in place of ${countOf(changed.removed, "posted line")}.`
}

/**
 * How bank statements of an account are recorded in it, and the user's change of that. Keeping only the
 * closing balance puts one, and an expenses entry, in place of the lines each recorded statement posted,
 * so that is asked about first.
 */
export default function AccountRecording({
  name,
  setting: { cashAssetId, everyLine, statements, withoutBalance },
}: {
  name: string
  setting: StatementAccountSetting
}): React.ReactElement {
  const { mutate } = useSWRConfig()
  const [asking, setAsking] = useState(false)
  const [changing, setChanging] = useState(false)
  const [changed, setChanged] = useState<StatementAccountChanged | null>(null)
  const [error, setError] = useState<string | null>(null)
  const replaced = statements - withoutBalance

  const change = async (toEveryLine: boolean): Promise<void> => {
    setChanging(true)
    setError(null)
    setChanged(null)
    try {
      setChanged(await changeStatementAccount(cashAssetId, toEveryLine))
      setAsking(false)
      // A statement under review was matched with the account as it was before.
      void mutate(isAccountStatementKey, undefined)
      void mutate(isSpendKey)
      void mutate(isHoldingsKey)
      void mutate(isNetWorthKey)
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : "The account could not be changed. Try again.",
      )
    } finally {
      setChanging(false)
    }
  }

  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-gray-600">
          <span className="font-medium text-gray-900">{name}</span>:{" "}
          {everyLine
            ? "every line of a statement is posted."
            : "a statement's closing balance and one expenses entry are kept."}
        </span>
        {!asking && (
          <button
            type="button"
            disabled={changing}
            onClick={() =>
              everyLine && statements > 0
                ? setAsking(true)
                : void change(!everyLine)
            }
            className={LINK}
          >
            {everyLine
              ? "Keep closing balance only"
              : "Post every line instead"}
          </button>
        )}
      </div>
      {!everyLine && <KeepingLines statements={withoutBalance} />}
      {asking && (
        <div
          role="group"
          aria-label={`Keep only the closing balance in ${name}?`}
          className="flex flex-col gap-2 rounded bg-gray-50 p-2 text-gray-700"
        >
          {replaced > 0 && (
            <p>
              The lines posted from {countOf(replaced, "recorded statement")}{" "}
              are removed from the account. Each statement leaves its closing
              balance and one expenses entry, which open the statement. Payslips
              and other transactions it settled stay, and so does your budget.
            </p>
          )}
          <KeepingLines statements={withoutBalance} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={changing}
              onClick={() => void change(false)}
              className="rounded bg-independence-600 px-3 py-1 text-sm font-medium text-white hover:bg-independence-700 disabled:opacity-50"
            >
              {replaced > 0 ? "Replace the lines" : "Change the account"}
            </button>
            <button
              type="button"
              disabled={changing}
              onClick={() => setAsking(false)}
              className="rounded px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {changing && <Spinner label="Changing…" />}
      {changed && (
        <p role="status" className="text-gray-700">
          {changedSummary(changed)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-loss">
          {error}
        </p>
      )}
    </div>
  )
}

/** The recorded statements whose lines stay posted, as there is no balance to put in their place. */
function KeepingLines({
  statements,
}: {
  statements: number
}): React.ReactElement | null {
  if (statements === 0) return null
  const one = statements === 1
  return (
    <p className="text-amber-700">
      {countOf(statements, "statement")} {one ? "has" : "have"} no closing
      balance, so {one ? "its" : "their"} lines stay. To replace them, continue{" "}
      {one ? "it" : "each"} and enter one.
    </p>
  )
}

/** How each account of the user's bank statements is recorded; nothing when there are none. */
export function StatementAccountList({
  settings,
  nameOf,
}: {
  settings: StatementAccountSetting[]
  nameOf: (cashAssetId: string) => string | undefined
}): React.ReactElement | null {
  if (settings.length === 0) return null
  return (
    <section
      aria-labelledby="account-recording"
      className="flex flex-col gap-2 border-t border-gray-200 pt-3"
    >
      <h3
        id="account-recording"
        className="text-sm font-semibold text-gray-900"
      >
        What a bank statement leaves in your account
      </h3>
      {settings.map((setting) => (
        <AccountRecording
          key={setting.cashAssetId}
          name={nameOf(setting.cashAssetId) ?? "Closed account"}
          setting={setting}
        />
      ))}
    </section>
  )
}
