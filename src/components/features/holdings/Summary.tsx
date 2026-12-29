import React, { ReactElement, useCallback } from "react"
import { formatPercent, NO_FIGURE } from "@lib/formatters"
import { Portfolio, PortfolioSummary } from "types/beancounter"
import { gainLeftOut, valueLeftOut } from "@lib/leftOut"
import LeftOutNote from "@components/ui/LeftOutNote"
import { FormatValue } from "@components/ui/MoneyUtils"
import { Control, Controller, useForm } from "react-hook-form"
import { useHoldingState } from "@lib/holdings/holdingState"
import Link from "next/link"
import { getTodayDate } from "@lib/dateUtils"
import { ViewMode } from "./ViewToggle"
import DateInput from "@components/ui/DateInput"
import { useRouter } from "next/router"
import { holdingsHref } from "@lib/holdings/holdingsHref"

const headers = [
  {
    key: "summary.currency",
    label: "Currency",
    align: "left" as const,
    mobile: false,
    medium: false,
  },
  {
    key: "summary.value",
    label: "Value",
    align: "right" as const,
    mobile: true,
    medium: true,
  },
  {
    key: "summary.purchases",
    label: "Purchases",
    align: "right" as const,
    mobile: false,
    medium: true,
  },
  {
    key: "summary.sales",
    label: "Sales",
    align: "right" as const,
    mobile: false,
    medium: true,
  },
  {
    key: "summary.cash",
    label: "Cash on Hand",
    align: "right" as const,
    mobile: false,
    medium: false,
  },
  {
    key: "summary.dividends",
    label: "Income",
    align: "right" as const,
    mobile: false,
    medium: false,
  },
  {
    key: "summary.irr",
    label: "IRR",
    align: "right" as const,
    mobile: true,
    medium: true,
  },
  {
    key: "summary.gain",
    label: "Net Gain",
    align: "right" as const,
    mobile: true,
    medium: true,
  },
]

/**
 * The as-at date behind the header. One form instance per header, so the
 * inputs a header renders per breakpoint stay on the same field.
 */
function useAsAtForm(): {
  control: Control
  submit: () => void
  handleDateChange: (field: any) => (dateValue: string) => void
  asAt: string
} {
  const { control, handleSubmit } = useForm()
  const holdingState = useHoldingState()

  const onSubmit = useCallback(
    (data: any): void => {
      holdingState.setAsAt(data.date)
    },
    [holdingState],
  )

  const handleDateChange = useCallback(
    (field: any) => (dateValue: string) => {
      field.onChange(dateValue)
      const date = new Date(dateValue)
      if (!isNaN(date.getTime())) {
        handleSubmit(onSubmit)()
      }
    },
    [handleSubmit, onSubmit],
  )

  return {
    control,
    submit: handleSubmit(onSubmit),
    handleDateChange,
    asAt: holdingState.asAt,
  }
}

function AsAtDateForm({
  form,
  className,
}: {
  form: ReturnType<typeof useAsAtForm>
  className: string
}): ReactElement {
  return (
    <form onSubmit={form.submit}>
      <Controller
        name="date"
        control={form.control}
        render={({ field }) => (
          <DateInput
            value={field.value || getTodayDate(form.asAt)}
            onChange={form.handleDateChange(field)}
            className={className}
          />
        )}
      />
    </form>
  )
}

/** Gain-or-loss colour for a signed value. */
function signColorClass(value: number | null | undefined): string {
  if (value == null) return "text-slate-700"
  if (value > 0) return "text-emerald-700"
  if (value < 0) return "text-red-600"
  return "text-slate-700"
}

/** The display breakpoint a summary column starts showing from. */
function columnVisibility(column: {
  mobile: boolean
  medium: boolean
}): string {
  if (column.mobile) return ""
  return column.medium ? "hidden md:table-cell" : "hidden xl:table-cell"
}

interface SummaryHeaderProps {
  portfolio: Portfolio
  portfolioSummary?: PortfolioSummary
  viewMode?: ViewMode
  onViewModeChange?: (mode: ViewMode) => void
  /** If true, display "Aggregated" instead of portfolio name */
  isAggregated?: boolean
  /** The user's portfolios; with more than one, the name becomes a switcher */
  portfolios?: Portfolio[]
  /** Keep the tablet header on desktop, for views with no desktop header */
  showOnDesktop?: boolean
}

function PortfolioName({
  portfolio,
  portfolios = [],
  isAggregated,
  editClassName,
}: {
  portfolio: Portfolio
  portfolios?: Portfolio[]
  isAggregated: boolean
  editClassName: string
}): ReactElement {
  const router = useRouter()
  if (isAggregated) return <>Aggregated</>
  // A portfolio shared with the user is not in their own list: no switcher.
  // Match by id: a shared portfolio can carry the same code as one of theirs.
  const canSwitch =
    portfolios.length > 1 && portfolios.some((p) => p.id === portfolio.id)
  return (
    <>
      {canSwitch ? (
        <select
          aria-label="Portfolio"
          value={portfolio.id}
          onChange={(e) => {
            const chosen = portfolios.find((p) => p.id === e.target.value)
            if (chosen) router.push(holdingsHref(chosen.code))
          }}
          className="bg-transparent font-semibold text-slate-800 border-0 p-0 pr-6 focus:ring-0 cursor-pointer max-w-full truncate"
        >
          {portfolios.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      ) : (
        portfolio.name
      )}
      <Link
        href={`/portfolios/${portfolio.id}`}
        aria-label="Edit portfolio"
        className={`far fa-edit text-slate-400 hover:text-blue-700 transition-colors ${editClassName}`}
      />
    </>
  )
}

// Mobile/Tablet header - must be rendered OUTSIDE the table element
export function SummaryHeaderMobile({
  portfolio,
  isAggregated = false,
  portfolios,
  showOnDesktop = false,
}: SummaryHeaderProps): ReactElement {
  const asAtForm = useAsAtForm()
  const router = useRouter()

  return (
    <>
      {/* Mobile header - Refined styling */}
      <div className="md:hidden mx-2 mt-1">
        <div className="bg-gradient-to-r from-slate-50 to-white rounded-t-xl border border-b-0 border-slate-200/80 px-3 py-2.5 [@media(max-height:500px)_and_(orientation:landscape)]:py-1">
          <div className="flex items-center justify-between gap-2">
            {/* Portfolio name */}
            <h3 className="font-semibold text-sm text-slate-800 truncate flex-shrink min-w-0">
              <PortfolioName
                portfolio={portfolio}
                portfolios={portfolios}
                isAggregated={isAggregated}
                editClassName="ml-1.5"
              />
            </h3>

            {/* Trade button + Date picker */}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {!isAggregated && (
                <button
                  type="button"
                  onClick={() =>
                    router.push({
                      pathname: router.pathname,
                      query: { ...router.query, action: "trade" },
                    })
                  }
                  className="inline-flex items-center justify-center w-8 h-8 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors duration-200"
                  title={"Trade"}
                >
                  <i className="fas fa-exchange-alt text-sm"></i>
                </button>
              )}
              <AsAtDateForm form={asAtForm} className="input text-xs w-28" />
            </div>
          </div>
        </div>
      </div>

      {/* Tablet header */}
      <div
        data-testid="tablet-header"
        className={`hidden md:block ${showOnDesktop ? "" : "xl:hidden"} mx-2 mt-1`}
      >
        <div className="bg-gradient-to-r from-slate-50 to-white rounded-t-xl border border-b-0 border-slate-200/80 px-4 py-3 [@media(max-height:500px)_and_(orientation:landscape)]:py-1">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-semibold text-base text-slate-800">
              <PortfolioName
                portfolio={portfolio}
                portfolios={portfolios}
                isAggregated={isAggregated}
                editClassName="ml-2"
              />
            </h3>
            <AsAtDateForm form={asAtForm} className="input text-sm" />
          </div>
        </div>
      </div>
    </>
  )
}

// Desktop table header - renders as thead, must be inside table
export default function SummaryHeader({
  portfolio,
  portfolioSummary,
  isAggregated = false,
  portfolios,
}: SummaryHeaderProps): ReactElement {
  const asAtForm = useAsAtForm()
  const holdingState = useHoldingState()
  const displayCurrencyOption = holdingState.displayCurrency

  // Get currency display for header - use custom display currency if set
  const displayCurrency =
    displayCurrencyOption?.mode === "CUSTOM" &&
    displayCurrencyOption?.customCode
      ? displayCurrencyOption.customCode
      : portfolioSummary?.currency?.code || "Mixed"
  const currencyTotals = portfolioSummary?.totals !== undefined
  const totals = portfolioSummary?.totals

  // Prepare desktop table data (same as in SummaryRow)
  const dataWithVisibility = [
    { content: displayCurrency, mobile: false, medium: false }, // summary.currency
    {
      content:
        currencyTotals && totals ? (
          <>
            <FormatValue value={totals.marketValue} defaultValue="-" />
            <LeftOutNote
              leftOut={valueLeftOut(totals.leftOut)}
              className="block text-xs font-normal text-slate-500"
            />
          </>
        ) : (
          <div>-</div>
        ),
      mobile: true,
      medium: true,
    }, // summary.value
    {
      content:
        currencyTotals && totals ? (
          <FormatValue value={totals.purchases} defaultValue="-" />
        ) : (
          <div>-</div>
        ),
      mobile: false,
      medium: true,
    }, // summary.purchases
    {
      content:
        currencyTotals && totals ? (
          <FormatValue value={totals.sales} defaultValue="-" />
        ) : (
          <div>-</div>
        ),
      mobile: false,
      medium: true,
    }, // summary.sales
    {
      content:
        currencyTotals && totals ? (
          <FormatValue value={totals.cash} defaultValue="-" />
        ) : (
          <div>-</div>
        ),
      mobile: false,
      medium: false,
    }, // summary.cash
    {
      content:
        currencyTotals && totals ? (
          <FormatValue value={totals.income} defaultValue="-" />
        ) : (
          <div>-</div>
        ),
      mobile: false,
      medium: false,
    }, // summary.dividends (income)
    {
      content:
        currencyTotals && totals ? (
          <>{totals.irr === null ? NO_FIGURE : formatPercent(totals.irr)}</>
        ) : (
          <div>-</div>
        ),
      mobile: true,
      medium: true,
    }, // summary.irr
    {
      content:
        currencyTotals && totals ? (
          <>
            <FormatValue value={totals.gain} />
            <LeftOutNote
              leftOut={gainLeftOut(totals.leftOut)}
              className="block text-xs font-normal text-slate-500"
            />
          </>
        ) : (
          <div>-</div>
        ),
      mobile: true,
      medium: true,
    }, // summary.gain
  ]

  const irrColorClass = signColorClass(totals?.irr)
  const gainColorClass = signColorClass(totals?.gain)

  return (
    <thead className="hidden xl:table-header-group">
      {/* Header row with portfolio name and column labels */}
      <tr className="bg-gradient-to-r from-slate-100 to-slate-50 border-b border-slate-200">
        <th className="px-3 py-2.5 text-sm text-left font-semibold text-slate-800">
          <PortfolioName
            portfolio={portfolio}
            portfolios={portfolios}
            isAggregated={isAggregated}
            editClassName="ml-2"
          />
        </th>
        {headers.map((header) => (
          <th
            key={header.key}
            className={`px-2 py-2.5 text-xs font-medium uppercase tracking-wide text-slate-500 text-${header.align} ${columnVisibility(header)}`}
          >
            {header.label}
          </th>
        ))}
      </tr>
      {/* Values row with refined styling */}
      <tr className="bg-gradient-to-br from-slate-50 via-white to-wealth-50/20 border-b border-slate-200/60">
        <td className="px-3 py-3 text-sm font-medium text-slate-700">
          <AsAtDateForm form={asAtForm} className="input text-sm font-medium" />
        </td>
        {/* Summary values with enhanced styling */}
        {dataWithVisibility.map((item, index) => {
          // Get alignment from headers array
          const alignment = headers[index]?.align || "right"

          // Apply color coding to IRR (index 6) and Gain (index 7)
          let colorClass = "text-slate-800"
          if (index === 6) colorClass = irrColorClass
          if (index === 7) colorClass = gainColorClass

          return (
            <td
              key={index}
              className={`px-2 py-3 text-sm font-semibold tabular-nums text-${alignment} ${columnVisibility(item)} ${colorClass}`}
            >
              {item.content}
            </td>
          )
        })}
      </tr>
    </thead>
  )
}

// Mobile/Tablet summary row - must be rendered OUTSIDE the table element
export function SummaryRowMobile({
  totals,
  currency,
}: PortfolioSummary): ReactElement {
  const holdingState = useHoldingState()
  const displayCurrencyOption = holdingState.displayCurrency
  const currencyTotals = totals !== undefined

  // Get effective display currency code
  const displayCurrencyCode =
    displayCurrencyOption?.mode === "CUSTOM" &&
    displayCurrencyOption?.customCode
      ? displayCurrencyOption.customCode
      : currency?.code

  const irrColorClass = signColorClass(totals?.irr)
  const gainColorClass = signColorClass(totals?.gain)

  return (
    <div className="xl:hidden [@media(max-height:500px)_and_(orientation:landscape)]:hidden mx-2 my-3 relative">
      {/* Refined summary card with subtle gradient and shadow */}
      <div className="bg-gradient-to-br from-slate-50 via-white to-wealth-50/30 rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        {/* Top accent line */}
        <div className="h-0.5 bg-gradient-to-r from-wealth-500 via-wealth-600 to-wealth-700" />

        <div className="px-4 py-4 md:px-6 md:py-5">
          <div className="grid grid-cols-3 md:grid-cols-4 gap-3 md:gap-6">
            {/* Market Value - Primary metric */}
            <div className="text-center">
              <div className="text-micro md:text-xs font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                {"Value"}
              </div>
              <div className="font-semibold text-lg md:text-2xl text-slate-800 tabular-nums">
                {currencyTotals ? (
                  <FormatValue value={totals.marketValue} defaultValue="-" />
                ) : (
                  "-"
                )}
              </div>
              {displayCurrencyCode && (
                <div className="text-micro md:text-xs text-slate-400 mt-0.5">
                  {displayCurrencyCode}
                </div>
              )}
              <LeftOutNote
                leftOut={valueLeftOut(totals?.leftOut)}
                className="block text-micro leading-tight md:text-xs text-slate-500"
              />
            </div>

            {/* Dividends - Hidden on mobile */}
            <div className="hidden md:block text-center">
              <div className="text-micro md:text-xs font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                {"Income"}
              </div>
              <div className="font-semibold text-lg md:text-2xl text-slate-700 tabular-nums">
                {currencyTotals ? (
                  <FormatValue value={totals.income} defaultValue="-" />
                ) : (
                  "-"
                )}
              </div>
            </div>

            {/* Gain - Color coded */}
            <div className="text-center">
              <div className="text-micro md:text-xs font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                {"Net Gain"}
              </div>
              <div
                className={`font-semibold text-lg md:text-2xl tabular-nums ${gainColorClass}`}
              >
                {currencyTotals ? <FormatValue value={totals.gain} /> : "-"}
              </div>
              <LeftOutNote
                leftOut={gainLeftOut(totals?.leftOut)}
                className="block text-micro leading-tight md:text-xs text-slate-500"
              />
            </div>

            {/* IRR - Color coded with background pill */}
            <div className="text-center">
              <div className="text-micro md:text-xs font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                {"IRR"}
              </div>
              <div
                className={`inline-flex items-center font-semibold text-lg md:text-2xl tabular-nums ${irrColorClass}`}
              >
                {currencyTotals ? (
                  <>
                    {totals.irr === null
                      ? NO_FIGURE
                      : formatPercent(totals.irr)}
                  </>
                ) : (
                  "-"
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Desktop summary row - returns empty fragment as values are now in SummaryHeader
// This component exists for backward compatibility but doesn't render anything
// Use SummaryRowMobile for mobile/tablet views (must be rendered outside table)
export function SummaryRow(): ReactElement {
  return <></>
}
