import React, { useCallback, useMemo, useState } from "react"
import { formatSignedPercent, gainLossClass, NO_FIGURE } from "@lib/formatters"
import { addKnown, compareKnown } from "@lib/known"
import {
  dayPercentOf,
  gainLeftOut,
  missingGainLabel,
  missingPriceLabel,
  valueLeftOut,
} from "@lib/leftOut"
import { subTotalOf } from "@lib/holdings/calculateHoldings"
import {
  corporateActionsFrom,
  dividendsFrom,
} from "@lib/holdings/corporateActionsFrom"
import type { ValueInOption } from "types/constants"
import {
  Asset,
  CashTransferData,
  CostAdjustData,
  Currency,
  Holdings,
  MovePositionData,
  Portfolio,
  PortfolioBreakdownData,
  Position,
  PriceChartData,
  QuickSellData,
  SetBalanceData,
  SetCashBalanceData,
  SetPriceData,
} from "types/beancounter"
import LeftOutNote from "@components/ui/LeftOutNote"
import {
  FormatValue,
  PrivateQuantity,
  ResponsiveFormatValue,
} from "@components/ui/MoneyUtils"
import {
  buildTradesHref,
  buildAggregatedTradesHref,
  getPositionDisplayName,
  isConstantPrice,
  isFundLike,
  isNonTradeable,
  priceDecimals,
} from "@lib/assets/assetUtils"
import { useDisplayCurrencyConversion } from "@lib/hooks/useDisplayCurrencyConversion"
import { getGroupComparator } from "@lib/categoryMapping"
import { useRouter } from "next/router"
import { AlphaProgress } from "@components/ui/ProgressBar"
import ChartIconButton from "@components/features/holdings/ChartIconButton"
import WatchIcon from "@components/features/watchlists/WatchIcon"
import { QuickTooltip } from "@components/ui/Tooltip"
import AssetReviewButton from "@components/features/assets/AssetReviewButton"
import { useAssetReview } from "@components/features/assets/useAssetReview"
import { useHoldingAnalysis } from "@components/features/assets/useHoldingAnalysis"
import {
  canAnalyseHolding,
  holdingAnalysisPortfolioCode,
} from "@lib/holdings/holdingAnalysis"
import {
  ActionsMenu,
  CashActionsMenu,
  CorporateActionsData,
  SectorWeightingsData,
} from "@components/features/holdings/ActionsMenus"

interface SharedActionHandlers {
  onTrade?: (data: QuickSellData) => void
  onQuickSell?: (data: QuickSellData) => void
  onCorporateActions?: (data: CorporateActionsData) => void
  onSetPrice?: (data: SetPriceData) => void
  onSetBalance?: (data: SetBalanceData) => void
  onSectorWeightings?: (data: SectorWeightingsData) => void
  onCostAdjust?: (data: CostAdjustData) => void
  onMovePosition?: (data: MovePositionData) => void
  onRecordIncome?: (data: QuickSellData) => void
  onRecordExpense?: (data: QuickSellData) => void
  onSetCashBalance?: (data: SetCashBalanceData) => void
  onCashTransfer?: (data: CashTransferData) => void
  onCashTransaction?: (assetCode: string, initialType?: string) => void
  onPriceChart?: (data: PriceChartData) => void
  onPortfolioBreakdown?: (data: PortfolioBreakdownData) => void
  onEditAsset?: (asset: Asset) => void
  onGoToPortfolio?: (asset: Asset) => void
}

interface CardViewProps extends SharedActionHandlers {
  holdings: Holdings
  portfolio: Portfolio
  valueIn: ValueInOption
  groupBy?: string
  targetAssetId?: string
}

interface PositionCardProps extends SharedActionHandlers {
  position: Position
  portfolio: Portfolio
  valueIn: ValueInOption
  sourceCurrency: Currency | undefined
}

// === Card subcomponents ===========================================

interface PositionMetricProps {
  label: string
  value: React.ReactNode
  align?: "left" | "center" | "right"
}

const PositionMetric: React.FC<PositionMetricProps> = ({
  label,
  value,
  align = "left",
}) => {
  const alignClass =
    align === "right" ? "text-right" : align === "center" ? "text-center" : ""
  return (
    <div className={alignClass}>
      <div className="text-gray-900 font-medium">{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  )
}

interface PositionFooterProps {
  quantity: number
  precision: number
  /** Null when not known. */
  price: number | null | undefined
  /** Shown in place of a price that is not known. */
  missingPrice: string
  /** Decimal places for the price; 4 for a currency, see priceDecimals. */
  priceScale?: number
  priceDate?: string
  weight: number | null
  currencySymbol: string
  onPriceClick?: (e: React.MouseEvent) => void
  priceAriaLabel?: string
  /** Accessible name of the chart icon shown beside a clickable price. */
  chartIconAriaLabel?: string
  onQuantityClick?: (e: React.MouseEvent) => void
  quantityAriaLabel?: string
}

const PositionFooter: React.FC<PositionFooterProps> = ({
  quantity,
  precision,
  price,
  missingPrice,
  priceScale = 2,
  priceDate,
  weight,
  currencySymbol,
  onPriceClick,
  priceAriaLabel,
  chartIconAriaLabel,
  onQuantityClick,
  quantityAriaLabel,
}) => {
  const priceText =
    price === null
      ? missingPrice
      : `${currencySymbol}${price?.toFixed(priceScale) || "-"}`
  const priceButton = onPriceClick ? (
    <button
      type="button"
      aria-label={priceAriaLabel}
      className="cursor-pointer hover:text-wealth-700 hover:underline underline-offset-2 decoration-dotted"
      onClick={onPriceClick}
    >
      {priceText}
    </button>
  ) : (
    priceText
  )
  // Surface the price's as-at date on hover (mirrors the table view, which
  // shows priceDate inline beneath the price).
  const priceWithDate = priceDate ? (
    <QuickTooltip text={`Price as at ${priceDate}`}>{priceButton}</QuickTooltip>
  ) : (
    priceButton
  )
  // Clicking the price opens the chart, which nothing on screen says; the icon
  // makes it discoverable.
  const priceValue = onPriceClick ? (
    <span className="inline-flex items-center whitespace-nowrap">
      {priceWithDate}
      <ChartIconButton
        ariaLabel={chartIconAriaLabel ?? "Open price chart"}
        onClick={onPriceClick}
      />
    </span>
  ) : (
    priceWithDate
  )
  const quantityText = (
    <PrivateQuantity value={quantity} precision={precision} />
  )
  const quantityValue = onQuantityClick ? (
    <button
      type="button"
      aria-label={quantityAriaLabel}
      className="cursor-pointer hover:text-wealth-700 hover:underline underline-offset-2 decoration-dotted"
      onClick={onQuantityClick}
    >
      {quantityText}
    </button>
  ) : (
    quantityText
  )
  return (
    <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-3 gap-2 text-sm">
      <PositionMetric label="Quantity" value={quantityValue} />
      <PositionMetric label="Price" align="center" value={<>{priceValue}</>} />
      <PositionMetric
        label="Weight"
        align="right"
        value={
          <>
            <FormatValue value={weight} multiplier={100} suffix="%" isPublic />
          </>
        }
      />
    </div>
  )
}

interface PositionHeaderProps {
  asset: Position["asset"]
  displayName: string
  hasDistinctName: boolean
  truncatedName: string
  changePercent: number | null | undefined
  onShowReview: () => void
  actionsMenu?: React.ReactNode
}

const PositionHeader: React.FC<PositionHeaderProps> = ({
  asset,
  displayName,
  hasDistinctName,
  truncatedName,
  changePercent,
  onShowReview,
  actionsMenu,
}) => (
  <div className="flex justify-between items-center gap-2 mb-3">
    <div className="flex-1 min-w-0">
      <h3 className="font-semibold text-gray-900 text-lg flex items-center gap-1.5">
        {displayName}
        <AssetReviewButton asset={asset} onShow={onShowReview} />
        <WatchIcon assetId={asset.id} scale={priceDecimals(asset)} />
      </h3>
      {hasDistinctName && (
        <p className="text-sm text-gray-500 truncate">{truncatedName}</p>
      )}
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {changePercent != null && (
        <span
          className={`text-sm font-medium tabular-nums ${
            changePercent >= 0 ? "text-emerald-700" : "text-red-600"
          }`}
        >
          {changePercent > 0 ? "+" : ""}
          {(changePercent * 100).toFixed(2)}%
        </span>
      )}
      {actionsMenu}
    </div>
  </div>
)

/** A gain with its sign and currency; a dash when it is not known. */
const SignedGain: React.FC<{
  gain: number | null
  currencySymbol: string
}> = ({ gain, currencySymbol }) =>
  gain === null ? (
    <>{NO_FIGURE}</>
  ) : (
    <>
      {gain > 0 ? "+" : ""}
      <FormatValue symbol={currencySymbol} value={gain} />
    </>
  )

interface PositionPnLProps {
  asset: Position["asset"]
  totalGain: number | null
  /** Why there is no gain, where that is known. */
  missingGain: string | null
  isPositive: boolean
  irr: number | null
  currencySymbol: string
}

const PositionPnL: React.FC<PositionPnLProps> = ({
  asset,
  totalGain,
  missingGain,
  isPositive,
  irr,
  currencySymbol,
}) => (
  <div className="flex justify-between items-center pt-3 border-t border-gray-100">
    <div>
      <div
        className={`text-lg font-semibold ${totalGain === null ? "text-gray-500" : isPositive ? "text-green-700" : "text-red-600"}`}
      >
        <SignedGain gain={totalGain} currencySymbol={currencySymbol} />
      </div>
      <div className="text-sm text-gray-500">
        {totalGain === null
          ? (missingGain ?? "Gain not known")
          : isPositive
            ? "Your Profit"
            : "Your Loss"}
      </div>
    </div>
    {!asset.cashLike && (
      <div className="text-right">
        <div className={`text-lg font-semibold ${gainLossClass(irr)}`}>
          {formatSignedPercent(irr, 1)}
        </div>
        <div className="text-sm text-gray-500">Growth</div>
      </div>
    )}
  </div>
)

const CARD_CLASSNAME =
  "block bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"

export const PositionCard: React.FC<PositionCardProps> = ({
  position,
  portfolio,
  valueIn,
  sourceCurrency,
  onTrade,
  onQuickSell,
  onCorporateActions,
  onSetPrice,
  onSetBalance,
  onSectorWeightings,
  onCostAdjust,
  onMovePosition,
  onRecordIncome,
  onRecordExpense,
  onSetCashBalance,
  onCashTransfer,
  onCashTransaction,
  onPriceChart,
  onPortfolioBreakdown,
  onEditAsset,
  onGoToPortfolio,
}) => {
  const router = useRouter()
  const { popup: reviewPopup, showAsset: openReview } = useAssetReview()
  const {
    popup: analysisPopup,
    enabled: analysisEnabled,
    showAnalysis,
  } = useHoldingAnalysis()
  const {
    asset,
    moneyValues,
    quantityValues,
    dateValues,
    portfolioBreakdown,
    held,
  } = position
  const values = moneyValues[valueIn]

  const positionCurrency =
    valueIn === "TRADE" ? moneyValues.TRADE?.currency : sourceCurrency

  const { convert, currencySymbol } = useDisplayCurrencyConversion({
    sourceCurrency: positionCurrency,
    portfolio,
  })

  const marketValue = convert(values.marketValue)
  const totalGain = convert(values.totalGain)
  const isPositive = (totalGain ?? 0) >= 0

  const displayName = getPositionDisplayName(asset)

  const name = asset.name || ""
  const hasDistinctName = name.length > 0 && name !== asset.code
  const truncatedName = name.length > 30 ? name.substring(0, 30) + "..." : name

  const tradesHref =
    portfolioBreakdown && portfolioBreakdown.length > 0
      ? buildAggregatedTradesHref(
          asset.id,
          portfolioBreakdown.map((b) => b.portfolioId),
        )
      : buildTradesHref(portfolio.id, asset.id)
  const cashLadderHref = `/trns/cash-ladder/${portfolio.id}/${asset.id}`

  const hasActions =
    !asset.cashLike &&
    (!!onTrade ||
      !!onQuickSell ||
      !!onCorporateActions ||
      !!onCostAdjust ||
      !!onMovePosition ||
      !!onRecordIncome ||
      !!onRecordExpense ||
      (!!onSetPrice && asset.market?.code === "PRIVATE") ||
      (!!onSetBalance &&
        asset.market?.code === "PRIVATE" &&
        isConstantPrice(asset)) ||
      (!!onSectorWeightings && isFundLike(asset)) ||
      (asset.assetCategory?.id === "RE" &&
        (!!onRecordIncome || !!onRecordExpense)) ||
      !!onEditAsset ||
      !!onGoToPortfolio)

  const hasCashActions =
    asset.cashLike &&
    (!!onSetCashBalance ||
      !!onCashTransfer ||
      !!onCashTransaction ||
      !!onRecordIncome ||
      !!onRecordExpense ||
      !!onGoToPortfolio ||
      (!!onEditAsset && asset.market?.code === "PRIVATE"))

  const tradeMoney = moneyValues["TRADE"]
  const tradeCurrency = tradeMoney?.currency || portfolio.currency

  const analysisPortfolioCode =
    analysisEnabled && canAnalyseHolding(asset, quantityValues.total)
      ? holdingAnalysisPortfolioCode(portfolio.code, portfolioBreakdown)
      : undefined

  const actionsNode =
    hasActions || hasCashActions ? (
      <div className="flex items-center gap-1">
        {hasActions && (
          <ActionsMenu
            asset={asset}
            portfolioId={portfolio.id}
            portfolioCode={portfolio.code}
            fromDate={dividendsFrom(dateValues)}
            splitsFrom={corporateActionsFrom(dateValues)}
            closedDate={dateValues?.closed ?? undefined}
            quantity={quantityValues.total}
            held={held}
            price={values.priceData?.close || 0}
            costBasis={tradeMoney?.costBasis ?? null}
            tradeCurrency={tradeCurrency}
            valueIn={valueIn}
            onTrade={asset.cashLike ? undefined : onTrade}
            onQuickSell={asset.cashLike ? undefined : onQuickSell}
            onCorporateActions={asset.cashLike ? undefined : onCorporateActions}
            onSetPrice={onSetPrice}
            onSetBalance={onSetBalance}
            onSectorWeightings={onSectorWeightings}
            onCostAdjust={asset.cashLike ? undefined : onCostAdjust}
            onMovePosition={asset.cashLike ? undefined : onMovePosition}
            onRecordIncome={onRecordIncome}
            onRecordExpense={onRecordExpense}
            onEditAsset={onEditAsset}
            onGoToPortfolio={onGoToPortfolio}
            onAnalyseHolding={
              analysisPortfolioCode
                ? () => showAnalysis(asset, analysisPortfolioCode)
                : undefined
            }
          />
        )}
        {hasCashActions && (
          <CashActionsMenu
            asset={asset}
            portfolio={portfolio}
            // Cash is worth its own balance in its own currency.
            marketValue={tradeMoney?.marketValue ?? quantityValues.total}
            tradeCurrency={tradeCurrency}
            onRecordIncome={onRecordIncome}
            onRecordExpense={onRecordExpense}
            onEditAsset={onEditAsset}
            onGoToPortfolio={onGoToPortfolio}
            onSetCashBalance={onSetCashBalance}
            onCashTransfer={onCashTransfer}
            onCashTransaction={onCashTransaction}
          />
        )}
      </div>
    ) : undefined

  const handleDoubleClick = useCallback(() => {
    router.push(asset.cashLike ? cashLadderHref : tradesHref)
  }, [router, asset, cashLadderHref, tradesHref])

  return (
    <div
      id={`asset-${asset.id}`}
      className={`${CARD_CLASSNAME} cursor-pointer`}
      onDoubleClick={handleDoubleClick}
      title="Double-click to open"
    >
      {reviewPopup && (
        // Same portal bubbling as the analysis popup below.
        <div onDoubleClick={(e) => e.stopPropagation()}>{reviewPopup}</div>
      )}
      {analysisPopup && (
        // React events bubble through the dialog's portal to this card, whose
        // double-click opens trades; stop them at the dialog boundary.
        <div onDoubleClick={(e) => e.stopPropagation()}>{analysisPopup}</div>
      )}
      <PositionHeader
        asset={asset}
        displayName={displayName}
        hasDistinctName={hasDistinctName}
        truncatedName={truncatedName}
        changePercent={dayPercentOf(position, valueIn)}
        onShowReview={() => openReview(asset)}
        actionsMenu={actionsNode}
      />

      <div className="mb-3">
        <div className="text-2xl font-bold text-gray-900">
          <FormatValue symbol={currencySymbol} value={marketValue} />
        </div>
        <div className="text-sm text-gray-500">Current Value</div>
        {values.earmarked !== 0 && (
          <div className="mt-1 text-sm text-muted-foreground">
            <div className="flex justify-between">
              <span className="text-xs">Earmarked</span>
              <span>
                <FormatValue
                  symbol={currencySymbol}
                  value={convert(values.earmarked)}
                />
              </span>
            </div>
            <div className="flex justify-between font-medium">
              <span className="text-xs">Nominal</span>
              <span>
                <FormatValue
                  symbol={currencySymbol}
                  value={addKnown(marketValue, convert(values.earmarked))}
                />
              </span>
            </div>
          </div>
        )}
      </div>

      <PositionPnL
        asset={asset}
        totalGain={totalGain}
        missingGain={missingGainLabel(position, valueIn)}
        isPositive={isPositive}
        irr={values.irr}
        currencySymbol={currencySymbol}
      />

      {!asset.cashLike &&
        (() => {
          const isChartable =
            !!onPriceChart && !!values.priceData?.close && asset.chartable
          const handlePriceClick = isChartable
            ? (e: React.MouseEvent) => {
                e.preventDefault()
                e.stopPropagation()
                onPriceChart!({
                  asset,
                  currencySymbol: values.currency.symbol,
                  portfolioId: portfolio.id,
                })
              }
            : undefined
          const isBreakdownable =
            !!onPortfolioBreakdown &&
            !!portfolioBreakdown &&
            portfolioBreakdown.length > 0
          const handleQuantityClick = isBreakdownable
            ? (e: React.MouseEvent) => {
                e.preventDefault()
                e.stopPropagation()
                onPortfolioBreakdown!({
                  asset,
                  breakdown: portfolioBreakdown!,
                })
              }
            : undefined
          return (
            <>
              <PositionFooter
                quantity={quantityValues.total}
                precision={quantityValues.precision}
                price={values.priceData?.close}
                missingPrice={missingPriceLabel(moneyValues)}
                priceScale={priceDecimals(asset)}
                priceDate={values.priceData?.priceDate}
                weight={values.weight}
                currencySymbol={currencySymbol}
                onPriceClick={handlePriceClick}
                priceAriaLabel={
                  isChartable
                    ? `Show price chart for ${asset.displayCode}`
                    : undefined
                }
                chartIconAriaLabel={
                  isChartable
                    ? `Open price chart for ${asset.displayCode}`
                    : undefined
                }
                onQuantityClick={handleQuantityClick}
                quantityAriaLabel={
                  isBreakdownable
                    ? `Show portfolios holding ${asset.displayCode}`
                    : undefined
                }
              />
              {/* Alpha bar — holding period + time-weighted alpha, shared with
                  the table view. Tooltip explains the figure on hover. */}
              <div className="mt-3 pt-3 border-t border-gray-100">
                <AlphaProgress
                  irr={values.irr}
                  lastTradeDate={dateValues?.opened || undefined}
                />
              </div>
            </>
          )
        })()}
    </div>
  )
}

// Helper to sort positions within a group
const sortPositionsWithinGroup = (
  positions: Position[],
  valueIn: ValueInOption,
): Position[] => {
  return [...positions].sort((a, b) => {
    const aIsCash = isNonTradeable(a.asset)
    const bIsCash = isNonTradeable(b.asset)

    // Cash positions go to the end
    if (aIsCash && !bIsCash) return 1
    if (!aIsCash && bIsCash) return -1

    // Otherwise sort by market value descending
    return compareKnown(
      a.moneyValues[valueIn].marketValue,
      b.moneyValues[valueIn].marketValue,
      "desc",
    )
  })
}

interface GroupedPositions {
  groupKey: string
  positions: Position[]
}

const CardView: React.FC<CardViewProps> = ({
  holdings,
  portfolio,
  valueIn,
  groupBy,
  targetAssetId,
  onTrade,
  onQuickSell,
  onCorporateActions,
  onSetPrice,
  onSetBalance,
  onSectorWeightings,
  onCostAdjust,
  onMovePosition,
  onRecordIncome,
  onRecordExpense,
  onSetCashBalance,
  onCashTransfer,
  onCashTransaction,
  onPriceChart,
  onPortfolioBreakdown,
  onEditAsset,
  onGoToPortfolio,
}) => {
  // Group positions by holdingGroups, sorted by group comparator
  const groupedPositions = useMemo((): GroupedPositions[] => {
    return Object.keys(holdings.holdingGroups)
      .sort(getGroupComparator(groupBy ?? ""))
      .map((groupKey) => ({
        groupKey,
        positions: sortPositionsWithinGroup(
          holdings.holdingGroups[groupKey].positions,
          valueIn,
        ),
      }))
  }, [holdings, valueIn, groupBy])

  // Flatten for total count
  const totalPositionCount = useMemo(() => {
    return groupedPositions.reduce(
      (sum, group) => sum + group.positions.length,
      0,
    )
  }, [groupedPositions])

  // Track which groups the user has expanded. Default: everything collapsed.
  // The expanded set is persisted to localStorage (keyed by groupBy) so the
  // choice survives navigation between portfolios and page reloads. Groups the
  // user has never opened stay collapsed. The deep-link target group is
  // force-expanded so anchored scrolls land on a visible card.
  // Parent passes `key={groupBy}` so this component remounts (and the lazy
  // initializer below re-runs) whenever groupBy changes — the stored set is
  // keyed by groupBy to match. CardView renders client-side after the holdings
  // fetch, so reading localStorage in the initializer is hydration-safe.
  const expandedStorageKey = `bc:holdings:expandedGroups:${groupBy ?? ""}`

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
    const next = new Set<string>()
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(expandedStorageKey)
        if (raw) {
          for (const key of JSON.parse(raw) as string[]) next.add(key)
        }
      } catch {
        // Corrupt/blocked storage — fall back to all-collapsed.
      }
    }
    // Force-expand the deep-link target group so anchored scrolls land on a
    // visible card.
    if (targetAssetId) {
      const targetGroupKey = groupedPositions.find((g) =>
        g.positions.some((p) => p.asset.id === targetAssetId),
      )?.groupKey
      if (targetGroupKey) next.add(targetGroupKey)
    }
    return next
  })

  const toggleGroup = useCallback(
    (groupKey: string) => {
      setExpandedGroups((prev) => {
        const next = new Set(prev)
        if (next.has(groupKey)) {
          next.delete(groupKey)
        } else {
          next.add(groupKey)
        }
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              expandedStorageKey,
              JSON.stringify([...next]),
            )
          } catch {
            // Ignore storage write failures (private mode / quota).
          }
        }
        return next
      })
    },
    [expandedStorageKey],
  )

  // Source currency based on valueIn selection
  // For TRADE with mixed currencies, use BASE for header totals
  const sourceCurrency: Currency | undefined = useMemo(() => {
    if (holdings.totalsIn === "PORTFOLIO") return portfolio.currency
    if (holdings.totalsIn === "BASE") return portfolio.base
    const firstPosition = groupedPositions[0]?.positions[0]
    return firstPosition?.moneyValues?.TRADE?.currency || portfolio.currency
  }, [holdings.totalsIn, portfolio, groupedPositions])

  // currencyCode is the effective display currency (custom pick, or the
  // Value In bucket). The header labels converted amounts with it — never
  // with sourceCurrency, which is what the amounts were converted FROM.
  const { convert, currencySymbol, currencyCode } =
    useDisplayCurrencyConversion({
      sourceCurrency,
      portfolio,
    })

  // Calculate totals for summary
  // When in TRADE mode with mixed currencies, sum BASE values instead
  const totals = useMemo(() => {
    const sums = subTotalOf(
      Object.values(holdings.holdingGroups).flatMap((group) => group.positions),
      holdings.totalsIn,
      portfolio.currency,
    )
    return {
      marketValue: convert(sums.marketValue),
      totalGain: convert(sums.totalGain),
      gainOnDay: convert(sums.gainOnDay),
      leftOut: sums.leftOut,
      gainOnDayLeftOut: sums.gainOnDayLeftOut,
    }
  }, [holdings, convert, portfolio.currency])

  const isPositive = (totals.totalGain ?? 0) >= 0
  const isDayPositive = (totals.gainOnDay ?? 0) >= 0
  const overallIrr = holdings.totals.irr

  return (
    <div className="space-y-4">
      {/* Portfolio Summary Card - always at top */}
      <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl px-4 py-2.5 text-white">
        <div className="flex items-center gap-3 flex-wrap gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 min-w-0">
            <div className="text-xl font-bold whitespace-nowrap">
              <ResponsiveFormatValue
                symbol={currencySymbol}
                value={totals.marketValue}
              />
            </div>
            <div className="text-xs opacity-75 whitespace-nowrap">
              {currencyCode} · {totalPositionCount} holding
              {totalPositionCount !== 1 ? "s" : ""}
            </div>
            <LeftOutNote
              leftOut={valueLeftOut(totals.leftOut)}
              className="text-xs"
            />
          </div>
          {/* Each figure keeps its note; the pairs wrap on a phone. */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 sm:ml-auto min-w-0">
            <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
              <span
                className={`text-sm font-semibold whitespace-nowrap ${
                  isPositive ? "text-green-200" : "text-red-200"
                }`}
                title="Total profit"
              >
                <SignedGain
                  gain={totals.totalGain}
                  currencySymbol={currencySymbol}
                />
              </span>
              <LeftOutNote
                leftOut={gainLeftOut(totals.leftOut)}
                className="text-xs"
              />
            </span>
            <span
              className={`text-sm font-semibold whitespace-nowrap ${
                (overallIrr ?? 0) >= 0 ? "text-green-200" : "text-red-200"
              }`}
              title="Growth"
            >
              {formatSignedPercent(overallIrr, 1)}
            </span>
            <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${
                  isDayPositive
                    ? "bg-green-500/20 text-green-100"
                    : "bg-red-500/20 text-red-100"
                }`}
                title="Today's change"
              >
                {isDayPositive && totals.gainOnDay !== null ? "+" : ""}
                <FormatValue symbol={currencySymbol} value={totals.gainOnDay} />
              </span>
              <LeftOutNote
                leftOut={totals.gainOnDayLeftOut}
                className="text-xs"
              />
            </span>
          </div>
        </div>
      </div>

      {/* Grouped Position Cards */}
      {groupedPositions.map((group) => {
        const isCollapsed = !expandedGroups.has(group.groupKey)
        const groupSubTotals = holdings.holdingGroups[group.groupKey].subTotals
        const groupMarketValue = convert(groupSubTotals[valueIn].marketValue)
        const groupGainOnDay = convert(groupSubTotals[valueIn].gainOnDay)
        const groupWeight = groupSubTotals[valueIn].weight
        const isGroupDayPositive = (groupGainOnDay ?? 0) >= 0
        return (
          <div key={group.groupKey} className="space-y-3">
            {/* Group Header - clickable to toggle */}
            <button
              onClick={() => toggleGroup(group.groupKey)}
              className="flex items-center gap-2 px-2 w-full text-left hover:bg-gray-50 rounded-lg py-2 -my-1 transition-colors"
            >
              <svg
                className={`w-4 h-4 text-gray-500 transition-transform shrink-0 ${
                  isCollapsed ? "" : "rotate-90"
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 5l7 7-7 7"
                />
              </svg>
              <h3
                className="text-sm font-semibold text-gray-700 truncate min-w-0"
                title={group.groupKey}
              >
                {group.groupKey}
              </h3>
              {/* Mobile: weight rides beside the name (the right-hand stats
                  block drops it there); desktop shows it on the right. */}
              <span className="sm:hidden shrink-0 text-xs font-medium text-gray-500 tabular-nums">
                <FormatValue
                  value={groupWeight}
                  multiplier={100}
                  suffix="%"
                  isPublic
                />
              </span>
              {/* Fixed-width stats block: trimmed on mobile (no weight, no
                  cents, tighter columns) so the sector name keeps its space. */}
              <span className="ml-auto flex items-center gap-2 sm:gap-3 shrink-0">
                <span className="hidden sm:inline-block w-14 text-right text-xs font-medium text-gray-500 tabular-nums">
                  <FormatValue
                    value={groupWeight}
                    multiplier={100}
                    suffix="%"
                    isPublic
                  />
                </span>
                <span className="w-20 sm:w-24 text-right text-sm font-medium text-gray-900 tabular-nums">
                  <ResponsiveFormatValue
                    symbol={currencySymbol}
                    value={groupMarketValue}
                  />
                </span>
                <span
                  className={`w-16 sm:w-24 text-right text-xs font-medium tabular-nums ${gainLossClass(
                    groupGainOnDay,
                  )}`}
                >
                  {isGroupDayPositive && groupGainOnDay !== null ? "+" : ""}
                  <ResponsiveFormatValue
                    symbol={currencySymbol}
                    value={groupGainOnDay}
                  />
                </span>
              </span>
            </button>

            {/* Cards Grid - collapsible */}
            {!isCollapsed && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {group.positions.map((position, index) => (
                  <PositionCard
                    key={`${position.asset.id}-${index}`}
                    position={position}
                    portfolio={portfolio}
                    valueIn={valueIn}
                    sourceCurrency={sourceCurrency}
                    onTrade={onTrade}
                    onQuickSell={onQuickSell}
                    onCorporateActions={onCorporateActions}
                    onSetPrice={onSetPrice}
                    onSetBalance={onSetBalance}
                    onSectorWeightings={onSectorWeightings}
                    onCostAdjust={onCostAdjust}
                    onMovePosition={onMovePosition}
                    onRecordIncome={onRecordIncome}
                    onRecordExpense={onRecordExpense}
                    onSetCashBalance={onSetCashBalance}
                    onCashTransfer={onCashTransfer}
                    onCashTransaction={onCashTransaction}
                    onPriceChart={onPriceChart}
                    onPortfolioBreakdown={onPortfolioBreakdown}
                    onEditAsset={onEditAsset}
                    onGoToPortfolio={onGoToPortfolio}
                  />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default CardView
