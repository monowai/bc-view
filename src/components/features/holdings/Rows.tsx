import React, { useEffect } from "react"
import {
  corporateActionsFrom,
  dividendsFrom,
} from "@lib/holdings/corporateActionsFrom"
import {
  Asset,
  HoldingValues,
  PriceData,
  QuickSellData,
  WeightClickData,
  SetCashBalanceData,
  SetPriceData,
  SetBalanceData,
  CashTransferData,
  CostAdjustData,
  MoneyValues,
  MovePositionData,
  PortfolioBreakdown,
  Position,
  PortfolioBreakdownData,
  PriceChartData,
} from "types/beancounter"
import {
  FormatValue,
  ResponsiveFormatValue,
  PrivateQuantity,
} from "@components/ui/MoneyUtils"
import {
  buildTradesHref,
  buildAggregatedTradesHref,
  getPositionDisplayName,
  isCash,
  isConstantPrice,
  priceDecimals,
} from "@lib/assets/assetUtils"
import Link from "next/link"
import { useRouter } from "next/router"
import AssetReviewButton from "@components/features/assets/AssetReviewButton"
import { useAssetReview } from "@components/features/assets/useAssetReview"
import { useHoldingAnalysis } from "@components/features/assets/useHoldingAnalysis"
import {
  canAnalyseHolding,
  holdingAnalysisPortfolioCode,
} from "@lib/holdings/holdingAnalysis"
import { AlphaProgress } from "@components/ui/ProgressBar"
import ChartIconButton from "@components/features/holdings/ChartIconButton"
import WatchIcon from "@components/features/watchlists/WatchIcon"
import {
  type DisplayCurrencyConversion,
  useDisplayCurrencyConversion,
} from "@lib/hooks/useDisplayCurrencyConversion"
import { getCellClasses } from "@lib/holdings/cellClasses"
import {
  ActionsMenu,
  CashActionsMenu,
  CorporateActionsData,
  SectorWeightingsData,
} from "./ActionsMenus"
import { deriveTradeToPortfolioFxRate } from "@lib/trns/tradeFormHelpers"
import {
  formatCurrency,
  formatKnown,
  formatPercent,
  formatSignedPercent,
  NO_FIGURE,
} from "@lib/formatters"
import { addKnown, timesKnown } from "@lib/known"
import { dayPercentOf, missingGainLabel, missingPriceLabel } from "@lib/leftOut"
import { COPYABLE_HOLDING_COLUMNS } from "./constants"

export type { CorporateActionsData, SectorWeightingsData }

interface RowsProps extends HoldingValues {
  onColumnsChange: (columns: string[]) => void
  onTrade?: (data: QuickSellData) => void
  onQuickSell?: (data: QuickSellData) => void
  onCorporateActions?: (data: CorporateActionsData) => void
  onWeightClick?: (data: WeightClickData) => void
  onSetCashBalance?: (data: SetCashBalanceData) => void
  onSetPrice?: (data: SetPriceData) => void
  onSetBalance?: (data: SetBalanceData) => void
  onSectorWeightings?: (data: SectorWeightingsData) => void
  onCashTransfer?: (data: CashTransferData) => void
  onCashTransaction?: (assetCode: string, initialType?: string) => void
  onCostAdjust?: (data: CostAdjustData) => void
  onMovePosition?: (data: MovePositionData) => void
  onRecordIncome?: (data: QuickSellData) => void
  onRecordExpense?: (data: QuickSellData) => void
  onPriceChart?: (data: PriceChartData) => void
  onPortfolioBreakdown?: (data: PortfolioBreakdownData) => void
  onEditAsset?: (asset: Asset) => void
  onGoToPortfolio?: (asset: Asset) => void
}

/** How far a holding moved on the day, with the amount on hover. */
const DayPercent: React.FC<{
  percent: number | null | undefined
  gain: number | null
  currencySymbol: string
  isCash?: boolean
}> = ({ percent, gain, currencySymbol, isCash }) => {
  if (percent === null && !isCash) return <>{NO_FIGURE}</>
  if (!percent) return <> </>
  return (
    <span
      className={`relative group tabular-nums ${
        percent < 0 ? "text-red-600" : "text-emerald-700"
      }`}
    >
      <FormatValue
        value={Math.abs(percent)}
        multiplier={100}
        suffix="%"
        isPublic
      />
      <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
        Change:{" "}
        {formatKnown(
          gain,
          (known) => `${currencySymbol}${formatCurrency(known)}`,
        )}
      </span>
    </span>
  )
}

/**
 * Returns behind a holding's IRR. The IRR covers the current holding only, so a
 * holding re-bought after a sell-out adds the lifetime ROI and IRR of every cycle,
 * under one "Lifetime" row label.
 */
function IrrTooltipLines({
  moneyValues,
}: {
  moneyValues: MoneyValues
}): React.ReactElement {
  const { roi, irr, lifetimeIrr } = moneyValues
  const lifetime = lifetimeIrr !== undefined && lifetimeIrr !== irr
  return (
    <span
      className={`grid items-baseline gap-x-2 gap-y-0.5 ${
        lifetime ? "grid-cols-[auto_auto_auto]" : "grid-cols-[auto_auto]"
      }`}
    >
      {lifetime && <span className="row-span-2 text-slate-400">Lifetime</span>}
      <span>ROI</span>
      <span
        className="text-right font-mono tabular-nums"
        data-testid="tooltip-roi"
      >
        {formatSignedPercent(roi)}
      </span>
      {lifetime && (
        <>
          <span>IRR</span>
          <span
            className="text-right font-mono tabular-nums"
            data-testid="tooltip-irr"
          >
            {formatSignedPercent(lifetimeIrr)}
          </span>
        </>
      )}
    </span>
  )
}

const signTone = (value: number | null): string =>
  value === null || value === 0
    ? "text-slate-600"
    : value < 0
      ? "text-red-600"
      : "text-emerald-700"

/** A holding's weight; with [onRebalance], a click sets a target for it. */
const Weight: React.FC<{
  weight: number | null
  onRebalance: ((e: React.MouseEvent) => void) | undefined
}> = ({ weight, onRebalance }) => (
  <span
    className={`tabular-nums ${signTone(weight)} ${onRebalance ? "cursor-pointer hover:underline decoration-dotted underline-offset-2" : ""}`}
    onClick={onRebalance}
    title={onRebalance ? "Rebalance" : undefined}
  >
    <FormatValue value={weight} multiplier={100} suffix="%" isPublic />
  </span>
)

const twoPlaces = (value: number | null): string =>
  formatKnown(value, (known) => known.toFixed(2))

// Helper function to truncate text with ellipsis
const truncateText = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) return text
  return text.substring(0, maxLength) + "..."
}

/** Gives each holding a conversion of its own: in trade currency they differ. */
function InDisplayCurrency({
  children,
  ...from
}: Parameters<typeof useDisplayCurrencyConversion>[0] & {
  children: (conversion: DisplayCurrencyConversion) => React.ReactElement
}): React.ReactElement {
  return children(useDisplayCurrencyConversion(from))
}

export default function Rows({
  portfolio,
  holdingGroup,
  groupBy,
  valueIn,
  onColumnsChange,
  onTrade,
  onQuickSell,
  onCorporateActions,
  onWeightClick,
  onSetCashBalance,
  onSetPrice,
  onSetBalance,
  onSectorWeightings,
  onCashTransfer,
  onCashTransaction,
  onCostAdjust,
  onMovePosition,
  onRecordIncome,
  onRecordExpense,
  onPriceChart,
  onPortfolioBreakdown,
  onEditAsset,
  onGoToPortfolio,
}: RowsProps): React.ReactElement {
  const router = useRouter()
  const { popup: reviewPopup, showAsset: openReview } = useAssetReview()
  const {
    popup: analysisPopup,
    enabled: analysisEnabled,
    showAnalysis,
  } = useHoldingAnalysis()

  // Undefined (no menu item) unless this row is one holding we can analyse.
  const analyseHandler = (
    asset: Asset,
    quantity: number,
    breakdown: PortfolioBreakdown[] | undefined,
  ): (() => void) | undefined => {
    if (!analysisEnabled || !canAnalyseHolding(asset, quantity))
      return undefined
    const code = holdingAnalysisPortfolioCode(portfolio.code, breakdown)
    return code ? () => showAnalysis(asset, code) : undefined
  }

  // Undefined for cash, and for a holding with no known weight to start from.
  const rebalanceHandler = ({
    asset,
    moneyValues,
    quantityValues,
  }: Pick<Position, "asset" | "moneyValues" | "quantityValues">):
    ((e: React.MouseEvent) => void) | undefined => {
    const currentWeight = timesKnown(moneyValues[valueIn].weight, 100)
    if (!onWeightClick || asset.cashLike || currentWeight === null)
      return undefined
    return (e) => {
      e.stopPropagation()
      onWeightClick({
        asset,
        currentWeight,
        currentQuantity: quantityValues.total,
        // A trade is denominated in the asset's own currency, so the dialog
        // gets the trade-currency price — not the row's display-converted one
        // (mirrors the ActionsMenu price prop below; #1156).
        currentPrice:
          moneyValues["TRADE"]?.priceData?.close ||
          moneyValues[valueIn].priceData?.close ||
          0,
        fxRate: deriveTradeToPortfolioFxRate(moneyValues),
      })
    }
  }

  const columns = COPYABLE_HOLDING_COLUMNS

  useEffect(() => {
    onColumnsChange([...columns])
  }, [columns, onColumnsChange])

  const hideValue = (priceData: PriceData | undefined): boolean => !priceData

  return (
    <tbody>
      {holdingGroup.positions.map(
        (
          {
            asset,
            moneyValues,
            quantityValues,
            dateValues,
            held,
            portfolioBreakdown,
            restatedOnDay,
          },
          index,
        ) => (
          <InDisplayCurrency
            key={`${groupBy}-${valueIn}-${index}`}
            sourceCurrency={moneyValues[valueIn].currency}
            portfolio={portfolio}
          >
            {({ convert, currencySymbol: effectiveCurrencySymbol }) => (
              <tr
                id={`asset-${asset.id}`}
                className={`holding-row text-sm cursor-pointer border-l-2 border-l-transparent ${
                  index % 2 === 0 ? "bg-white" : "bg-slate-50/40"
                }`}
                onDoubleClick={() =>
                  asset.cashLike
                    ? router.push(
                        `/trns/cash-ladder/${portfolio.id}/${asset.id}`,
                      )
                    : portfolioBreakdown && portfolioBreakdown.length > 0
                      ? router.push(
                          buildAggregatedTradesHref(
                            asset.id,
                            portfolioBreakdown.map((b) => b.portfolioId),
                          ),
                        )
                      : router.push(buildTradesHref(portfolio.id, asset.id))
                }
                title={"Double-click to open"}
              >
                <td className="px-1 py-1.5 sm:px-2 md:px-3 text-ellipsis min-w-0">
                  {/* Unified layout: code on top, name below for both mobile and desktop */}
                  <div className="flex items-start gap-1">
                    <div className="flex-1 min-w-0">
                      <div
                        className="font-semibold text-sm sm:text-base text-slate-900 flex items-center gap-1"
                        title={asset.displayCode}
                      >
                        {getPositionDisplayName(asset)}
                        <AssetReviewButton
                          asset={asset}
                          onShow={() => openReview(asset)}
                          iconClassName="text-micro"
                        />
                        <WatchIcon
                          assetId={asset.id}
                          scale={priceDecimals(asset)}
                          iconClassName="text-micro"
                        />
                      </div>
                      {!isCash(asset) && asset.name && (
                        <div
                          className="text-micro xl:text-xs text-slate-500 truncate max-w-[100px] sm:max-w-[180px] xl:max-w-none"
                          title={asset.name}
                        >
                          {truncateText(asset.name, 18)}
                        </div>
                      )}
                      <div className="text-micro xl:text-xs text-slate-500">
                        {missingGainLabel({ asset, moneyValues }, valueIn)}
                      </div>
                    </div>
                    {!asset.cashLike &&
                    (onTrade ||
                      onQuickSell ||
                      onCorporateActions ||
                      onCostAdjust ||
                      onRecordIncome ||
                      onRecordExpense ||
                      (onSetPrice && asset.market?.code === "PRIVATE") ||
                      (onSetBalance &&
                        asset.market?.code === "PRIVATE" &&
                        isConstantPrice(asset)) ||
                      (asset.assetCategory?.id === "RE" &&
                        (onRecordIncome || onRecordExpense)) ||
                      onEditAsset ||
                      onGoToPortfolio) ? (
                      <div className="flex items-center">
                        <ActionsMenu
                          asset={asset}
                          portfolioId={portfolio.id}
                          portfolioCode={portfolio.code}
                          fromDate={dividendsFrom(dateValues)}
                          splitsFrom={corporateActionsFrom(dateValues)}
                          closedDate={dateValues?.closed ?? undefined}
                          quantity={quantityValues.total}
                          price={
                            // A trade is denominated in the asset's own currency,
                            // so the dialog gets the trade-currency price — not
                            // the row's display-converted one.
                            moneyValues["TRADE"]?.priceData?.close ||
                            moneyValues[valueIn].priceData?.close ||
                            0
                          }
                          costBasis={moneyValues["TRADE"]?.costBasis ?? null}
                          tradeCurrency={
                            moneyValues["TRADE"]?.currency || portfolio.currency
                          }
                          valueIn={valueIn}
                          held={held}
                          fxRate={deriveTradeToPortfolioFxRate(moneyValues)}
                          currentWeight={
                            timesKnown(moneyValues[valueIn].weight, 100) ??
                            undefined
                          }
                          onTrade={asset.cashLike ? undefined : onTrade}
                          onQuickSell={asset.cashLike ? undefined : onQuickSell}
                          onCorporateActions={
                            asset.cashLike ? undefined : onCorporateActions
                          }
                          onSetPrice={onSetPrice}
                          onSetBalance={onSetBalance}
                          onSectorWeightings={onSectorWeightings}
                          onCostAdjust={
                            asset.cashLike ? undefined : onCostAdjust
                          }
                          onMovePosition={
                            asset.cashLike ? undefined : onMovePosition
                          }
                          onRecordIncome={onRecordIncome}
                          onRecordExpense={onRecordExpense}
                          onEditAsset={onEditAsset}
                          onGoToPortfolio={onGoToPortfolio}
                          onAnalyseHolding={analyseHandler(
                            asset,
                            quantityValues.total,
                            portfolioBreakdown,
                          )}
                        />
                      </div>
                    ) : null}
                    {asset.cashLike &&
                      (onSetCashBalance ||
                        onCashTransfer ||
                        onCashTransaction ||
                        onRecordIncome ||
                        onRecordExpense ||
                        onGoToPortfolio ||
                        (onEditAsset && asset.market?.code === "PRIVATE")) && (
                        <div className="flex items-center">
                          <CashActionsMenu
                            asset={asset}
                            portfolio={portfolio}
                            // Cash is worth its own balance in its own currency.
                            marketValue={
                              moneyValues["TRADE"].marketValue ??
                              quantityValues.total
                            }
                            tradeCurrency={
                              moneyValues["TRADE"]?.currency ||
                              portfolio.currency
                            }
                            onSetCashBalance={onSetCashBalance}
                            onCashTransfer={onCashTransfer}
                            onCashTransaction={onCashTransaction}
                            onRecordIncome={onRecordIncome}
                            onRecordExpense={onRecordExpense}
                            onEditAsset={onEditAsset}
                            onGoToPortfolio={onGoToPortfolio}
                          />
                        </div>
                      )}
                  </div>
                </td>
                <td className={getCellClasses(0)}>
                  {moneyValues[valueIn].priceData?.close === null ? (
                    <span className="text-slate-500">
                      {missingPriceLabel(moneyValues)}
                    </span>
                  ) : !moneyValues[valueIn].priceData?.close ? (
                    " "
                  ) : (
                    <>
                      {(() => {
                        const isChartable = !!onPriceChart && asset.chartable
                        const priceContent = (
                          <>
                            <span className="text-xs text-slate-500">
                              {moneyValues[valueIn].currency.symbol}
                            </span>
                            <FormatValue
                              value={moneyValues[valueIn].priceData.close}
                              scale={priceDecimals(asset)}
                              isPublic
                            />
                            <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                              {moneyValues[valueIn].priceData.priceDate}
                            </span>
                          </>
                        )
                        if (!isChartable) {
                          return (
                            <span className="relative group">
                              {priceContent}
                            </span>
                          )
                        }
                        const openChart = (e: React.MouseEvent): void => {
                          e.stopPropagation()
                          onPriceChart({
                            asset,
                            currencySymbol:
                              moneyValues[valueIn].currency.symbol,
                            portfolioId: portfolio.id,
                          })
                        }
                        return (
                          <span className="inline-flex items-center whitespace-nowrap">
                            <button
                              type="button"
                              aria-label={`Show price chart for ${asset.displayCode}`}
                              className="relative group text-left cursor-pointer hover:text-wealth-700 hover:underline underline-offset-2 decoration-dotted"
                              onClick={openChart}
                            >
                              {priceContent}
                            </button>
                            <ChartIconButton
                              ariaLabel={`Open price chart for ${asset.displayCode}`}
                              onClick={openChart}
                            />
                          </span>
                        )
                      })()}
                    </>
                  )}
                </td>
                <td className={getCellClasses(1)}>
                  <DayPercent
                    percent={dayPercentOf(
                      { moneyValues, restatedOnDay },
                      valueIn,
                    )}
                    gain={convert(moneyValues[valueIn].gainOnDay)}
                    currencySymbol={effectiveCurrencySymbol}
                    isCash={asset.cashLike}
                  />
                </td>
                <td className={getCellClasses(2)}>
                  {hideValue(moneyValues[valueIn].priceData) ? (
                    " "
                  ) : (
                    <ResponsiveFormatValue
                      value={convert(moneyValues[valueIn].gainOnDay)}
                    />
                  )}
                </td>

                <td className={getCellClasses(3)}>
                  {(() => {
                    if (
                      asset.cashLike ||
                      hideValue(moneyValues[valueIn].priceData)
                    ) {
                      return " "
                    }
                    const quantity = (
                      <PrivateQuantity
                        value={quantityValues.total}
                        precision={quantityValues.precision}
                      />
                    )
                    const isBreakdownable =
                      !!onPortfolioBreakdown &&
                      !!portfolioBreakdown &&
                      portfolioBreakdown.length > 0
                    if (isBreakdownable) {
                      return (
                        <button
                          type="button"
                          aria-label={`Show portfolios holding ${asset.displayCode}`}
                          className="cursor-pointer hover:text-wealth-700 hover:underline underline-offset-2 decoration-dotted"
                          onClick={(e) => {
                            e.stopPropagation()
                            onPortfolioBreakdown!({
                              asset,
                              breakdown: portfolioBreakdown!,
                            })
                          }}
                        >
                          {quantity}
                        </button>
                      )
                    }
                    if (held && Object.keys(held).length > 1) {
                      return (
                        <span className="relative group cursor-help">
                          {quantity}
                          <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                            {Object.entries(held).map(([broker, qty]) => (
                              <div key={broker}>
                                <i className="fas fa-university mr-1"></i>
                                {broker}: {qty.toLocaleString()}
                              </div>
                            ))}
                          </span>
                        </span>
                      )
                    }
                    return quantity
                  })()}
                </td>
                <td className={getCellClasses(4)}>
                  <span className="relative group">
                    <ResponsiveFormatValue
                      value={convert(moneyValues[valueIn].costValue)}
                    />
                    <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                      Average:{" "}
                      {formatKnown(
                        convert(moneyValues[valueIn].averageCost),
                        (cost) => cost.toLocaleString(),
                      )}
                    </span>
                  </span>
                </td>
                <td className={getCellClasses(5)}>
                  {moneyValues[valueIn].earmarked !== 0 ? (
                    <span className="relative group cursor-help">
                      <ResponsiveFormatValue
                        value={convert(moneyValues[valueIn].marketValue)}
                      />
                      <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                        Current {effectiveCurrencySymbol}
                        {twoPlaces(convert(moneyValues[valueIn].marketValue))} +
                        Earmarked {effectiveCurrencySymbol}
                        {twoPlaces(convert(moneyValues[valueIn].earmarked))} =
                        Nominal {effectiveCurrencySymbol}
                        {twoPlaces(
                          addKnown(
                            convert(moneyValues[valueIn].marketValue),
                            convert(moneyValues[valueIn].earmarked),
                          ),
                        )}
                      </span>
                    </span>
                  ) : (
                    <ResponsiveFormatValue
                      value={convert(moneyValues[valueIn].marketValue)}
                    />
                  )}
                </td>
                <td className={getCellClasses(6)}>
                  {!asset.cashLike && (
                    <span
                      className={`relative group tabular-nums ${signTone(moneyValues[valueIn].irr)}`}
                    >
                      {moneyValues[valueIn].irr === null
                        ? NO_FIGURE
                        : formatPercent(Math.abs(moneyValues[valueIn].irr))}
                      <span
                        data-testid="irr-tooltip"
                        className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg"
                      >
                        <IrrTooltipLines moneyValues={moneyValues[valueIn]} />
                      </span>
                    </span>
                  )}
                </td>
                <td className={getCellClasses(7)}>
                  <span className="relative group">
                    <Link
                      href={`/trns/events`}
                      as={`/trns/events/${portfolio.id}/${asset.id}`}
                      className="text-blue-600 hover:text-blue-800 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ResponsiveFormatValue
                        value={convert(moneyValues[valueIn].dividends)}
                      />
                    </Link>
                    <span className="absolute right-0 transform -translate-y-full mb-1 bg-slate-800 text-white text-xs rounded py-1 px-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none whitespace-nowrap z-50 shadow-lg">
                      Last Event: {dateValues?.lastDividend || "N/A"}
                    </span>
                  </span>
                </td>
                <td className={getCellClasses(8)}>
                  <ResponsiveFormatValue
                    value={convert(moneyValues[valueIn].unrealisedGain)}
                  />
                </td>
                <td className={getCellClasses(9)}>
                  <ResponsiveFormatValue
                    value={convert(moneyValues[valueIn].realisedGain)}
                  />
                </td>
                <td className={getCellClasses(10)}>
                  <Weight
                    weight={moneyValues[valueIn].weight}
                    onRebalance={rebalanceHandler({
                      asset,
                      moneyValues,
                      quantityValues,
                    })}
                  />
                </td>
                <td
                  className={`${getCellClasses(11)} relative overflow-visible`}
                >
                  <AlphaProgress
                    irr={moneyValues[valueIn].irr}
                    lastTradeDate={dateValues?.opened || undefined}
                    className="min-w-[80px]"
                  />
                </td>
                <td className={getCellClasses(12)}>
                  <ResponsiveFormatValue
                    value={convert(moneyValues[valueIn].totalGain)}
                  />
                </td>
              </tr>
            )}
          </InDisplayCurrency>
        ),
      )}
      {reviewPopup && (
        <tr>
          <td>{reviewPopup}</td>
        </tr>
      )}
      {analysisPopup && (
        <tr>
          <td>{analysisPopup}</td>
        </tr>
      )}
    </tbody>
  )
}
