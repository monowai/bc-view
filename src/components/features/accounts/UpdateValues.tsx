import React, { useId } from "react"
import Link from "next/link"
import type { AssetValuation } from "types/beancounter"
import Alert from "@components/ui/Alert"
import EmptyState from "@components/ui/EmptyState"
import MathInput from "@components/ui/MathInput"
import Spinner from "@components/ui/Spinner"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { AMOUNT_INPUT_CLASS } from "@components/features/accounts/BulkEditParts"
import {
  useUpdateValues,
  type UpdateValuesState,
} from "@components/features/accounts/useUpdateValues"
import {
  amountOrBlank,
  countOf,
  formatCurrency,
  formatDate,
  formatPrice,
} from "@lib/formatters"
import {
  dueLabel,
  hiddenAccountsText,
  lastValued,
  staleWindowText,
  takesBalance,
  type ValuationSection,
} from "@lib/assets/valuations"

const ACCOUNTS_PATH = "/accounts"
const NONE = "—"
const CELL = "px-3 py-2"

/** The cells every row starts with: the asset, and when it was last valued. */
function AssetCells({ asset }: { asset: AssetValuation }): React.ReactElement {
  return (
    <>
      <th scope="row" className={`${CELL} text-left font-normal`}>
        <span className="block font-medium text-gray-900">{asset.name}</span>
        <span className="block text-xs text-gray-500">
          {asset.code} · {asset.currency}
        </span>
      </th>
      <td className={`${CELL} whitespace-nowrap text-gray-600`}>
        {lastValued(asset)}
        {asset.due && (
          <span className="ml-2 rounded-full bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700">
            {"Due"}
          </span>
        )}
      </td>
    </>
  )
}

/** A row that has nothing to enter: why, across the remaining columns. */
function NoteRow({
  asset,
  note,
}: {
  asset: AssetValuation
  note: string
}): React.ReactElement {
  return (
    <tr>
      <AssetCells asset={asset} />
      <td colSpan={4} className={`${CELL} text-gray-500`}>
        {note}
      </td>
    </tr>
  )
}

/** A bank account: one row per portfolio that holds it, each with a new balance. */
function AccountRows({
  asset,
  state,
  disabled,
}: {
  asset: AssetValuation
  state: UpdateValuesState
  disabled: boolean
}): React.ReactElement {
  if (!state.balanceRows) {
    return (
      <NoteRow
        asset={asset}
        note={
          state.balanceError
            ? "Could not load the current balance"
            : "Loading balance…"
        }
      />
    )
  }
  const rows = state.balanceRows.filter((r) => r.account.id === asset.assetId)
  if (rows.length === 0) {
    return (
      <NoteRow
        asset={asset}
        note="Not held in any portfolio. Use Set Balances on Custom Assets to add it to one."
      />
    )
  }
  return (
    <>
      {rows.map((row) => {
        const change = state.balanceChangeOf(row.key)
        return (
          <tr key={row.key}>
            <AssetCells asset={asset} />
            <td className={`${CELL} text-gray-600`}>{row.portfolio.name}</td>
            <td className={`${CELL} text-right tabular-nums whitespace-nowrap`}>
              {row.currency} {formatCurrency(row.balance)}
            </td>
            <td className={CELL}>
              <MathInput
                aria-label={`New balance for ${asset.name} in ${row.portfolio.name}`}
                value={state.balanceEdits[row.key]?.target ?? row.balance}
                onChange={(value) =>
                  state.editBalance(row.key, { target: amountOrBlank(value) })
                }
                placeholder={formatCurrency(row.balance)}
                className={AMOUNT_INPUT_CLASS}
                disabled={disabled}
              />
            </td>
            <td className={`${CELL} min-w-48`}>
              {change && (
                <SegmentedChoice
                  name={`trn-type-${row.key}`}
                  legend={`Transaction type for ${asset.name} in ${row.portfolio.name}`}
                  value={change.type}
                  options={change.options}
                  onChange={(value) =>
                    state.editBalance(row.key, { chosenType: value })
                  }
                />
              )}
            </td>
          </tr>
        )
      })}
    </>
  )
}

/** A fund: its current price and that price's date, and a new price. */
function FundRow({
  asset,
  state,
  disabled,
}: {
  asset: AssetValuation
  state: UpdateValuesState
  disabled: boolean
}): React.ReactElement {
  const current = state.storedPrices?.get(asset.assetId)
  const unknown = state.priceError
    ? "Could not load the current price"
    : state.storedPrices
      ? "No price yet"
      : "Loading price…"
  return (
    <tr>
      <AssetCells asset={asset} />
      <td className={`${CELL} text-gray-500`}>{NONE}</td>
      <td className={`${CELL} text-right whitespace-nowrap`}>
        {current ? (
          <>
            <span className="block tabular-nums">
              {formatPrice(current.close)}
            </span>
            <span className="block text-xs text-gray-500">
              {formatDate(current.priceDate)}
            </span>
          </>
        ) : (
          <span className="text-gray-500">{unknown}</span>
        )}
      </td>
      <td className={CELL}>
        <MathInput
          aria-label={`New price for ${asset.name}`}
          value={state.priceEditOf(asset.assetId).price}
          onChange={(value) =>
            state.editPrice(asset.assetId, { price: value ?? "" })
          }
          className={AMOUNT_INPUT_CLASS}
          disabled={disabled}
        />
      </td>
      <td className={CELL}></td>
    </tr>
  )
}

/** One institution's accounts and funds, with the Save that covers them all. */
function SectionCard({
  section,
  state,
}: {
  section: ValuationSection
  state: UpdateValuesState
}): React.ReactElement {
  const saving = state.savingKey === section.key
  const busy = state.savingKey !== null
  const outcome = state.outcomes[section.key]
  return (
    <section aria-label={section.name} className="bg-white shadow rounded-lg">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-200">
        <h2 className="text-lg font-semibold text-gray-900">{section.name}</h2>
        <span
          className={
            section.dueCount > 0
              ? "rounded-full bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700"
              : "text-xs text-gray-500"
          }
        >
          {dueLabel(section.dueCount)}
        </span>
        <button
          type="button"
          aria-label={`Save ${section.name}`}
          onClick={() => void state.save(section)}
          disabled={busy || !state.canSave(section)}
          className="ml-auto px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>

      {outcome && outcome.errors.length > 0 && (
        <Alert className="m-4">
          <ul className="space-y-1">
            {outcome.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
          <p className="mt-1">
            {outcome.confirmedCount > 0
              ? `${countOf(outcome.confirmedCount, "other asset")} marked as checked. What failed was not.`
              : "Nothing was marked as checked."}
          </p>
        </Alert>
      )}
      {outcome && outcome.errors.length === 0 && (
        <Alert variant="success" className="m-4">
          {`Saved. ${countOf(outcome.confirmedCount, "asset")} marked as checked.`}
        </Alert>
      )}

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50">
            <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
              <th className={`${CELL} text-left`}>{"Asset"}</th>
              <th className={`${CELL} text-left`}>{"Last valued"}</th>
              <th className={`${CELL} text-left`}>{"Portfolio"}</th>
              <th className={`${CELL} text-right`}>{"Current"}</th>
              <th className={`${CELL} text-left`}>{"New value"}</th>
              <th className={`${CELL} text-left`}>{"Record as"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {section.assets.map((asset) =>
              takesBalance(asset) ? (
                <AccountRows
                  key={asset.assetId}
                  asset={asset}
                  state={state}
                  disabled={busy}
                />
              ) : (
                <FundRow
                  key={asset.assetId}
                  asset={asset}
                  state={state}
                  disabled={busy}
                />
              ),
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** The checkbox that hides zero-balance accounts, and how many it is hiding. */
function HideZeroToggle({
  state,
}: {
  state: UpdateValuesState
}): React.ReactElement {
  const id = useId()
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="checkbox"
          checked={state.hideZero}
          onChange={(e) => state.setHideZero(e.target.checked)}
        />
        <label htmlFor={id}>{"Hide accounts with a zero balance"}</label>
      </div>
      {state.hiddenCount > 0 && (
        <p className="text-xs text-gray-500">
          {hiddenAccountsText(state.hiddenCount)}
        </p>
      )}
    </div>
  )
}

function Body({ state }: { state: UpdateValuesState }): React.ReactElement {
  if (!state.valuations) {
    if (state.error) {
      return (
        <Alert>{`Could not load your accounts and funds: ${state.error.message}`}</Alert>
      )
    }
    return (
      <p role="status" className="py-8 text-center text-gray-600">
        <Spinner label="Loading…" />
      </p>
    )
  }
  // Nothing listed at all; sections can also be empty because every one is hidden.
  if (state.valuations.assets.length === 0) {
    return (
      <EmptyState
        icon="fas fa-university"
        title="Nothing to value here"
        description="Bank accounts and private funds you use are listed here. Add one on Custom Assets, or edit one marked Not in use to bring it back."
        action={
          <Link
            href={ACCOUNTS_PATH}
            className="text-sm font-semibold text-blue-700 hover:underline"
          >
            {"Go to Custom Assets"}
          </Link>
        }
      />
    )
  }
  return (
    <>
      <HideZeroToggle state={state} />
      <div className="space-y-6">
        {state.sections.map((section) => (
          <SectionCard key={section.key} section={section} state={state} />
        ))}
      </div>
    </>
  )
}

/**
 * Bank balances and fund prices, institution by institution. A section's Save
 * records what changed and marks the rest as checked.
 */
export default function UpdateValues(): React.ReactElement {
  const state = useUpdateValues()
  return (
    <div className="p-4">
      <div className="mb-4">
        <Link
          href={ACCOUNTS_PATH}
          className="text-sm text-blue-700 hover:underline"
        >
          {"← Custom Assets"}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{"Update values"}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {
            "Enter the balances and prices that changed, then save each institution. Save also marks what you left alone as checked. Record interest as Income and fees as a Deduction."
          }
          {state.valuations && (
            <>
              {" "}
              {staleWindowText(state.valuations.staleDays)}{" "}
              <Link href="/settings" className="text-blue-700 hover:underline">
                {"Change"}
              </Link>
            </>
          )}
        </p>
      </div>
      <Body state={state} />
    </div>
  )
}
