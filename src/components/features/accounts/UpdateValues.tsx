import React, { useId, useState } from "react"
import Link from "next/link"
import type { AssetValuation } from "types/beancounter"
import ActionMenu from "@components/ui/ActionMenu"
import Alert from "@components/ui/Alert"
import { AddInstitutionButton } from "@components/features/accounts/InstitutionHint"
import EmptyState from "@components/ui/EmptyState"
import PriceHistoryDialog from "@components/features/accounts/PriceHistoryDialog"
import MathInput from "@components/ui/MathInput"
import Spinner from "@components/ui/Spinner"
import { SegmentedChoice } from "@components/features/transactions/TrnFormParts"
import { QuickTooltip } from "@components/ui/Tooltip"
import {
  CARD_CLASS,
  DUE_PILL,
  FIELD_CLASS,
  TEXT_BUTTON,
} from "@components/features/accounts/BulkEditParts"
import {
  useUpdateValues,
  type UpdateValuesState,
} from "@components/features/accounts/useUpdateValues"
import {
  amountOrBlank,
  countOf,
  formatCurrency,
  formatPrice,
} from "@lib/formatters"
import { tracksUnits, type BalanceRow } from "@lib/assets/balanceChanges"
import { holdingsHref } from "@lib/holdings/holdingsHref"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import { countryName } from "@lib/countries"
import {
  dueLabel,
  groupsToggleText,
  hiddenBalancesText,
  lastValued,
  moveTargets,
  staleWindowText,
  takesBalance,
  takesBuckets,
  type ValuationGroup,
  type ValuesSaveResult,
} from "@lib/assets/valuations"

const ACCOUNTS_PATH = "/accounts"
const NONE = "—"
const CELL = "px-3 py-2"
/**
 * Every row lines up on one line: the 32px line of its new-value field. Cells
 * sit at the top and give their first line of text that height, so a name, a
 * date or a figure reads level with the figure typed beside it.
 */
const LINE_CELL = `${CELL} align-top leading-8`
const NOT_HELD = "Not held in any portfolio."

/**
 * Why a fund shows no holding: none, or the load failed. The list is not
 * drawn while the holdings load.
 */
const notHeldNote = (held: BalanceRow[] | undefined): string =>
  held ? NOT_HELD : "Could not load where it is held"
const COLUMNS = 6
// Room on the left for the currency code; figures sit right, in tabular numerals.
const AMOUNT_FIELD_CLASS = `w-40 pl-12 text-right tabular-nums ${FIELD_CLASS}`
const UNITS_FIELD_CLASS = `w-28 text-right tabular-nums ${FIELD_CLASS}`

/** The drag's own type: dropped on a field, it types nothing. */
const ASSET_DRAG_TYPE = "application/x-beancounter-asset"
const HANDLE_CLASS =
  "inline-flex h-8 w-6 items-center justify-center rounded-md text-gray-500 cursor-grab hover:bg-gray-100 hover:text-gray-700 active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-wait disabled:text-gray-400 disabled:hover:bg-transparent"

interface RowProps {
  asset: AssetValuation
  state: UpdateValuesState
}

/** What an empty Move to menu says: whether the list is there, failed or still coming. */
const moveEmptyText = (loaded: boolean, failed: boolean): string => {
  if (loaded) return "No other institution. Add one on the Institutions tab."
  return failed ? "Could not load institutions" : "Loading institutions…"
}

/** Where the asset can go in its group: to the top, up, down or to the bottom. */
function placeItems(
  asset: AssetValuation,
  state: UpdateValuesState,
): { label: string; onSelect: () => void }[] {
  const places = state.neighboursOf(asset)
  return (
    [
      ["Move to top", places.top],
      ["Move up", places.above],
      ["Move down", places.below],
      ["Move to bottom", places.bottom],
    ] as const
  ).flatMap(([label, target]) =>
    target
      ? [{ label, onSelect: () => void state.reorder(asset, target) }]
      : [],
  )
}

/**
 * The grab handle at the left of an asset's name. Dragged, it carries the
 * asset onto another of its group's rows, to reorder them, or to another
 * institution's group; activated, it opens a menu of where it can go, the way
 * to move by keyboard or touch.
 */
function MoveHandle({ asset, state }: RowProps): React.ReactElement {
  const busy = state.isMoving(asset.assetId)
  // Its country's institutions first; every asset in that country shares the read.
  const { institutions, error } = useInstitutions(asset.country)
  return (
    <ActionMenu
      label={`Move ${asset.name}`}
      emptyText={moveEmptyText(Boolean(institutions), Boolean(error))}
      icon={
        busy
          ? "fa-circle-notch fa-spin motion-reduce:animate-none"
          : "fa-grip-vertical"
      }
      align="left"
      className="relative mr-1 inline-block align-top"
      triggerClassName={HANDLE_CLASS}
      triggerProps={{
        draggable: !busy,
        disabled: busy,
        "aria-busy": busy,
        onDragStart: (e) => {
          e.dataTransfer.effectAllowed = "move"
          e.dataTransfer.setData(ASSET_DRAG_TYPE, asset.assetId)
          // The row goes with the pointer, not the handle alone.
          const row = e.currentTarget.closest("tr")
          if (row) e.dataTransfer.setDragImage?.(row, 16, 16)
          state.startDrag(asset)
        },
        onDragEnd: () => state.endDrag(),
      }}
      items={[
        ...placeItems(asset, state),
        ...moveTargets(institutions, asset).map((target) => ({
          label: target.name,
          onSelect: () => void state.moveAsset(asset, target.key),
        })),
      ]}
    />
  )
}

/**
 * One of an asset's rows. Another of its group's assets dropped anywhere on it
 * is placed beside it, and the row lights up while it would take the drop;
 * any other drop goes on to the group's body.
 */
function AssetRow({
  asset,
  state,
  children,
}: RowProps & { children: React.ReactNode }): React.ReactElement {
  const [over, setOver] = useState(false)
  const onDragOver = (e: React.DragEvent): void => {
    if (!state.canReorderOnto(asset)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = "move"
    setOver(true)
  }
  return (
    <tr
      // Lit only while a drag is on, so a drag cancelled over the row leaves it unlit.
      className={over && state.canReorderOnto(asset) ? "bg-blue-50" : undefined}
      onDragEnter={onDragOver}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        if (!state.canReorderOnto(asset)) return
        e.preventDefault()
        e.stopPropagation()
        state.dropOnAsset(asset)
      }}
    >
      {children}
    </tr>
  )
}

/**
 * The cells every asset starts with: the asset, with a way to add an
 * institution where it has none, and when it was last valued. They span every
 * portfolio row of a fund.
 */
function AssetCells({
  asset,
  state,
  rowSpan,
}: RowProps & { rowSpan?: number }): React.ReactElement {
  return (
    <>
      <th
        scope="row"
        rowSpan={rowSpan}
        className={`${CELL} text-left align-top font-normal`}
      >
        <MoveHandle asset={asset} state={state} />
        <QuickTooltip text={`${asset.code} · ${asset.currency}`}>
          <span className="font-medium leading-8 text-gray-900">
            {asset.name}
          </span>
        </QuickTooltip>
        <span className="sr-only">
          {asset.code} · {asset.currency}
        </span>
        {!asset.institutionId && (
          <AddInstitutionButton
            name={asset.name}
            onClick={() => void state.editAsset(asset)}
            className="ml-2"
          />
        )}
      </th>
      <td
        rowSpan={rowSpan}
        className={`${LINE_CELL} whitespace-nowrap text-gray-600`}
      >
        {lastValued(asset)}
        {asset.due && <span className={`ml-2 ${DUE_PILL}`}>{"Due"}</span>}
      </td>
    </>
  )
}

/** The portfolio a row is held in, linked to its holdings. */
function PortfolioCell({ row }: { row: BalanceRow }): React.ReactElement {
  return (
    <td className={`${LINE_CELL} text-gray-600`}>
      <Link
        href={holdingsHref(row.portfolio.code)}
        className="text-blue-700 hover:underline"
      >
        {row.portfolio.name}
      </Link>
    </td>
  )
}

/**
 * A new balance or price, with its currency set inside the field's left edge.
 * One width and one inset for every row, so the figures line up down the column.
 */
function AmountField({
  currency,
  ...input
}: {
  currency: string
  "aria-label": string
  value: number | string
  onChange: (value: number | undefined) => void
  placeholder?: string
  disabled: boolean
}): React.ReactElement {
  return (
    <span className="relative inline-flex h-8 items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 flex w-12 items-center pl-2 text-xs text-gray-500"
      >
        {currency}
      </span>
      <MathInput {...input} className={AMOUNT_FIELD_CLASS} />
    </span>
  )
}

/** An account with no balance to enter: why, across the remaining columns. */
function NoteRow({
  asset,
  state,
  note,
}: RowProps & { note: string }): React.ReactElement {
  return (
    <AssetRow asset={asset} state={state}>
      <AssetCells asset={asset} state={state} />
      <td colSpan={4} className={`${LINE_CELL} text-gray-500`}>
        {note}
      </td>
    </AssetRow>
  )
}

/** A bank account: one row per portfolio that holds it, each with a new balance. */
function AccountRows({ asset, state }: RowProps): React.ReactElement {
  if (!state.balanceRows) {
    return (
      <NoteRow
        asset={asset}
        state={state}
        note="Could not load the current balance"
      />
    )
  }
  const rows = state.balanceRows.filter((r) => r.account.id === asset.assetId)
  if (rows.length === 0) {
    return (
      <NoteRow
        asset={asset}
        state={state}
        note={`${NOT_HELD} Use Set Balances on Custom Assets to add it to one.`}
      />
    )
  }
  return (
    <>
      {rows.map((row) => {
        const change = state.balanceChangeOf(row.key)
        return (
          <AssetRow key={row.key} asset={asset} state={state}>
            <AssetCells asset={asset} state={state} />
            <PortfolioCell row={row} />
            <td
              className={`${LINE_CELL} text-right tabular-nums whitespace-nowrap`}
            >
              {row.currency} {formatCurrency(row.balance)}
            </td>
            <td className={`${CELL} align-top`}>
              <AmountField
                currency={row.currency}
                aria-label={`New balance for ${asset.name} in ${row.portfolio.name}`}
                value={state.balanceEdits[row.key]?.target ?? ""}
                onChange={(value) =>
                  state.editBalance(row.key, { target: amountOrBlank(value) })
                }
                placeholder={formatCurrency(row.balance)}
                disabled={state.saving}
              />
            </td>
            <td className={`${CELL} min-w-48 align-top`}>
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
          </AssetRow>
        )
      })}
    </>
  )
}

/** Where a fund is held: the portfolio, and the value svc-position gave it. */
function HoldingCells({ row }: { row: BalanceRow }): React.ReactElement {
  return (
    <>
      <PortfolioCell row={row} />
      <td className={`${LINE_CELL} text-right tabular-nums whitespace-nowrap`}>
        {row.value
          ? `${row.value.currency} ${formatCurrency(row.value.amount)}`
          : NONE}
      </td>
    </>
  )
}

/**
 * A fund's one new price, which starts empty over the price it has now, and
 * the way to its price history.
 */
function PriceField({ asset, state }: RowProps): React.ReactElement {
  const [showHistory, setShowHistory] = useState(false)
  const current = state.storedPrices?.get(asset.assetId)
  return (
    <>
      <span className="flex items-center gap-1">
        <AmountField
          currency={asset.currency}
          aria-label={`New price for ${asset.name}`}
          value={state.priceEdits[asset.assetId]?.price ?? ""}
          onChange={(value) =>
            state.editPrice(asset.assetId, { price: value ?? "" })
          }
          placeholder={current ? formatPrice(current.close) : undefined}
          disabled={state.saving}
        />
        <button
          type="button"
          aria-label={`Price history for ${asset.name}`}
          onClick={() => setShowHistory(true)}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <i className="fas fa-clock-rotate-left" aria-hidden="true"></i>
        </button>
      </span>
      {state.priceError && (
        <span className="mt-1 block text-xs text-gray-500">
          {"Could not load the current price"}
        </span>
      )}
      {showHistory && (
        <PriceHistoryDialog
          assetId={asset.assetId}
          name={asset.name}
          currency={asset.currency}
          onClose={() => setShowHistory(false)}
        />
      )}
    </>
  )
}

/** The units a fund holds in a portfolio, typed as that row's new balance. */
function UnitsField({
  asset,
  state,
  row,
}: RowProps & { row: BalanceRow }): React.ReactElement {
  return (
    <MathInput
      aria-label={`New units for ${asset.name} in ${row.portfolio.name}`}
      value={state.balanceEdits[row.key]?.target ?? ""}
      onChange={(value) =>
        state.editBalance(row.key, { target: amountOrBlank(value) })
      }
      placeholder={String(row.balance)}
      disabled={state.saving}
      className={UNITS_FIELD_CLASS}
    />
  )
}

/** Whether a fund row's entered units are added or reduced; empty while unchanged. */
function UnitChangeCell({
  row,
  state,
}: {
  row: BalanceRow | undefined
  state: UpdateValuesState
}): React.ReactElement {
  const change = row && state.unitChangeOf(row.key)
  return (
    <td className={`${LINE_CELL} text-gray-600`}>
      {change && (change.type === "ADD" ? "Add" : "Reduce")}
    </td>
  )
}

/**
 * A fund: each portfolio that holds it with its value there, and one new
 * price for the fund on the first. Held in units, each portfolio's row takes
 * its new units too, and says whether they are added or reduced. The price
 * keeps its place while the holdings load, so what is typed stays put.
 */
function FundRows({ asset, state }: RowProps): React.ReactElement {
  const held = state.balanceRows?.filter((r) => r.account.id === asset.assetId)
  const [first, ...rest] = held ?? []
  return (
    <>
      <AssetRow asset={asset} state={state}>
        <AssetCells asset={asset} state={state} rowSpan={rest.length + 1} />
        {first ? (
          <HoldingCells row={first} />
        ) : (
          <td colSpan={2} className={`${LINE_CELL} text-gray-500`}>
            {notHeldNote(held)}
          </td>
        )}
        <td className={`${CELL} align-top`}>
          <span className="flex flex-wrap items-center gap-2">
            {first && tracksUnits(first) && (
              <>
                <UnitsField asset={asset} state={state} row={first} />
                <span className="text-xs text-gray-500">{"units at"}</span>
              </>
            )}
            <PriceField asset={asset} state={state} />
          </span>
        </td>
        <UnitChangeCell row={first} state={state} />
      </AssetRow>
      {rest.map((row) => (
        <AssetRow key={row.key} asset={asset} state={state}>
          <HoldingCells row={row} />
          <td className={`${CELL} align-top`}>
            {tracksUnits(row) && (
              <UnitsField asset={asset} state={state} row={row} />
            )}
          </td>
          <UnitChangeCell row={row} state={state} />
        </AssetRow>
      ))}
    </>
  )
}

/**
 * A fund whose value is the sum of its buckets (CPF): each portfolio that
 * holds it with its balance there, and no input. Its balance is set bucket by
 * bucket in the balance dialog, which "Set balance" opens.
 */
function BucketRows({ asset, state }: RowProps): React.ReactElement {
  const held = state.balanceRows?.filter((r) => r.account.id === asset.assetId)
  const [first, ...rest] = held ?? []
  const rowSpan = rest.length + 1
  const balanceCells = (row: BalanceRow): React.ReactElement => (
    <>
      <PortfolioCell row={row} />
      <td className={`${LINE_CELL} text-right tabular-nums whitespace-nowrap`}>
        {row.currency} {formatCurrency(row.balance)}
      </td>
    </>
  )
  return (
    <>
      <AssetRow asset={asset} state={state}>
        <AssetCells asset={asset} state={state} rowSpan={rowSpan} />
        {first ? (
          balanceCells(first)
        ) : (
          <td colSpan={2} className={`${LINE_CELL} text-gray-500`}>
            {notHeldNote(held)}
          </td>
        )}
        <td rowSpan={rowSpan} className={LINE_CELL}>
          <button
            type="button"
            aria-label={`Set balance for ${asset.name}`}
            onClick={() => void state.setBuckets(asset)}
            disabled={state.saving}
            className={TEXT_BUTTON}
          >
            {"Set balance"}
          </button>
        </td>
        <td rowSpan={rowSpan} className={CELL}></td>
      </AssetRow>
      {rest.map((row) => (
        <AssetRow key={row.key} asset={asset} state={state}>
          {balanceCells(row)}
        </AssetRow>
      ))}
    </>
  )
}

/** What the last Save did: what failed, and how many assets were marked. */
function SaveOutcome({
  outcome,
}: {
  outcome: ValuesSaveResult
}): React.ReactElement {
  if (outcome.errors.length === 0) {
    return (
      <Alert variant="success" className="m-4">
        {`Saved. ${countOf(outcome.confirmedCount, "asset")} marked as checked.`}
      </Alert>
    )
  }
  return (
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
  )
}

/**
 * One institution's assets: a header that opens and closes them, then their
 * rows. A body of its own in the one table, so every group shares its columns.
 */
function GroupBody({
  group,
  state,
}: {
  group: ValuationGroup
  state: UpdateValuesState
}): React.ReactElement {
  const id = useId()
  const open = state.isOpen(group.key)
  const { country } = group
  const [over, setOver] = useState(false)
  // A drag that ended anywhere leaves no group marked for the next one.
  if (over && !state.dragging) setOver(false)
  const target = over && state.canDropOn(group.key)
  // Only a group the dragged asset would move to takes the drop.
  const onDragOver = (e: React.DragEvent): void => {
    if (!state.canDropOn(group.key)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    if (!over) setOver(true)
  }
  return (
    <tbody
      id={id}
      className="divide-y divide-gray-200"
      onDragEnter={onDragOver}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOver(false)
        }
      }}
      onDrop={(e) => {
        // A drop it does not take, such as text into a field, is the browser's.
        if (!state.canDropOn(group.key)) return
        e.preventDefault()
        setOver(false)
        state.dropOn(group.key)
      }}
    >
      <tr className={target ? "bg-blue-50" : "bg-gray-50"}>
        <td
          colSpan={COLUMNS}
          className={`p-0 ${target ? "ring-2 ring-inset ring-blue-600" : ""}`}
        >
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => state.toggleGroup(group.key)}
            className={`flex w-full items-center gap-2 ${CELL} text-left hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600`}
          >
            <i
              aria-hidden="true"
              className={`fas fa-chevron-right w-3 text-xs text-gray-500 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
            ></i>
            <span className="font-medium text-gray-900">{group.name}</span>
            {country && (
              <span className="text-xs text-gray-500">{`· ${countryName(country)}`}</span>
            )}
            <span className="text-xs text-gray-500">
              {countOf(group.assets.length, "asset")}
            </span>
            {group.dueCount > 0 && (
              <span className={DUE_PILL}>{dueLabel(group.dueCount)}</span>
            )}
          </button>
        </td>
      </tr>
      {open &&
        group.assets.map((asset) => {
          if (takesBuckets(asset))
            return (
              <BucketRows key={asset.assetId} asset={asset} state={state} />
            )
          return takesBalance(asset) ? (
            <AccountRows key={asset.assetId} asset={asset} state={state} />
          ) : (
            <FundRows key={asset.assetId} asset={asset} state={state} />
          )
        })}
    </tbody>
  )
}

/** Every account and fund by institution, under the one Save. */
function ValuesCard({
  state,
  dueCount,
}: {
  state: UpdateValuesState
  dueCount: number
}): React.ReactElement {
  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-200">
        <span className={dueCount > 0 ? DUE_PILL : "text-xs text-gray-500"}>
          {dueLabel(dueCount)}
        </span>
        <button
          type="button"
          onClick={() => void state.save()}
          disabled={state.saving || !state.canSave}
          className="ml-auto px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          {state.saving ? "Saving..." : "Save"}
        </button>
      </div>

      {state.outcome && <SaveOutcome outcome={state.outcome} />}
      {state.editError && <Alert className="m-4">{state.editError}</Alert>}
      {state.moveError && <Alert className="m-4">{state.moveError}</Alert>}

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
          {state.groups.map((group) => (
            <GroupBody key={group.key} group={group} state={state} />
          ))}
        </table>
      </div>
    </div>
  )
}

/**
 * Above the table: the checkbox that hides zero balances with how many rows
 * it is hiding, and the button that opens or closes every group.
 */
function ListControls({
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
        <label htmlFor={id}>{"Hide zero balances"}</label>
      </div>
      {state.hiddenCount > 0 && (
        <p className="text-xs text-gray-500">
          {hiddenBalancesText(state.hiddenCount)}
        </p>
      )}
      {state.groups.length > 0 && (
        <button
          type="button"
          onClick={() => state.setAllOpen(!state.allOpen)}
          className={`ml-auto ${TEXT_BUTTON}`}
        >
          {groupsToggleText(state.allOpen)}
        </button>
      )}
    </div>
  )
}

function Body({ state }: { state: UpdateValuesState }): React.ReactElement {
  if (!state.valuations || state.balancesLoading) {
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
  // Nothing listed at all; the table can also be empty because every row is hidden.
  if (state.valuations.assets.length === 0) {
    return (
      <EmptyState
        icon="fas fa-university"
        title="Nothing to value here"
        description="Bank accounts and private funds you use are listed here. Add one on Custom Assets, or edit one marked Inactive to bring it back."
        action={
          <Link href={ACCOUNTS_PATH} className={`font-semibold ${TEXT_BUTTON}`}>
            {"Go to Custom Assets"}
          </Link>
        }
      />
    )
  }
  return (
    <>
      <ListControls state={state} />
      {state.assets.length > 0 && (
        <ValuesCard state={state} dueCount={state.valuations.dueCount} />
      )}
    </>
  )
}

/**
 * Bank balances, fund prices and fund units in one list. Save records what changed and
 * marks as checked only the rows a value was entered for.
 */
export default function UpdateValues(): React.ReactElement {
  const state = useUpdateValues()
  return (
    <div className="p-4">
      <div className="mb-4">
        <Link href={ACCOUNTS_PATH} className={TEXT_BUTTON}>
          {"← Custom Assets"}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{"Update values"}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {
            "Enter the value of each row you have checked, even one that has not changed, then save. Record interest as Income and fees as a Deduction."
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
      {state.editDialogs}
    </div>
  )
}
