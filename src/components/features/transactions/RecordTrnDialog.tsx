import React, { useState } from "react"
import Link from "next/link"
import type { Portfolio } from "types/beancounter"
import { usePortfolioList } from "@hooks/usePortfolios"
import { activePortfolios, solePortfolio } from "@lib/user/zenMode"
import {
  NEW_PORTFOLIO_LABEL,
  NEW_PORTFOLIO_PATH,
} from "@lib/portfolio/newPortfolioPath"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import PortfolioPickerDialog from "@components/features/portfolios/PortfolioPickerDialog"
import TradeInputForm from "@components/features/transactions/TradeInputForm"
import CashInputForm from "@components/features/transactions/CashInputForm"

/** What is recorded: each has its form, and its own words. */
export type RecordTrnForm = "trade" | "cash"

const FORMS: Record<
  RecordTrnForm,
  { title: string; noPortfolio: string; Form: typeof CashInputForm }
> = {
  trade: {
    title: "Record a trade",
    noPortfolio: "A trade is recorded in a portfolio.",
    Form: TradeInputForm,
  },
  cash: {
    title: "Record a cash movement",
    noPortfolio: "A cash movement is recorded in a portfolio.",
    Form: CashInputForm,
  },
}

/**
 * Record a trade or a cash movement from anywhere: the form needs a portfolio,
 * so the user is asked which one first. With one active portfolio there is
 * nothing to ask; with none, the way to add one is offered. Mounted only while
 * open: it loads the portfolios itself.
 */
export default function RecordTrnDialog({
  form,
  onClose,
}: {
  form: RecordTrnForm
  onClose: () => void
}): React.ReactElement {
  const { portfolios, isLoading, error } = usePortfolioList()
  const [chosen, setChosen] = useState<Portfolio | null>(null)
  const { title, noPortfolio, Form } = FORMS[form]
  const active = activePortfolios(portfolios)
  const portfolio = chosen ?? solePortfolio(portfolios)

  if (portfolio)
    return (
      <Form
        portfolio={portfolio}
        modalOpen
        setModalOpen={(open) => {
          if (!open) onClose()
        }}
      />
    )
  if (active.length > 0)
    return (
      <PortfolioPickerDialog
        title={title}
        prompt="Which portfolio is it in?"
        portfolios={active}
        onSelect={setChosen}
        onClose={onClose}
      />
    )
  return (
    <Dialog title={title} onClose={onClose}>
      {isLoading ? (
        <Spinner label="Loading…" />
      ) : error ? (
        <p className="text-sm text-loss">
          Could not load your portfolios. Try again later.
        </p>
      ) : (
        <>
          <p className="text-sm text-gray-700">
            You have no portfolio yet. {noPortfolio}
          </p>
          <Link
            href={NEW_PORTFOLIO_PATH}
            onClick={onClose}
            className="btn-primary btn-primary--sm"
          >
            {NEW_PORTFOLIO_LABEL}
          </Link>
        </>
      )}
    </Dialog>
  )
}
