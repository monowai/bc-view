import React, { useState } from "react"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import PayslipModal from "@components/features/independence/PayslipModal"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import type { HomeDialog } from "./HomeActionControl"
import HomePath from "./HomePath"
import HomeTwoQuestions from "./HomeTwoQuestions"
import { useHomeState } from "./useHomeState"

/**
 * The signed-in home page's answer to "what do I do next?": the path while
 * setting up, then the two questions. It owns only which dialog is open.
 */
export default function HomeNextStep({
  portfolioCount,
  portfoliosFailed,
  greeting,
}: {
  /** Undefined while the portfolios are loading: not loaded is not none. */
  portfolioCount: number | undefined
  /** The portfolios request failed, so the count will never arrive. */
  portfoliosFailed: boolean
  greeting: string
}): React.ReactElement {
  const { view, unavailable } = useHomeState(portfolioCount, portfoliosFailed)
  const [dialog, setDialog] = useState<HomeDialog | null>(null)
  const close = (): void => setDialog(null)

  if (unavailable)
    return <Alert>Could not load where you are up to. Try again later.</Alert>
  if (!view)
    return (
      <p role="status" className="text-sm text-gray-600">
        <Spinner label="Loading…" />
      </p>
    )
  return (
    <>
      {view.kind === "path" ? (
        <HomePath view={view} greeting={greeting} onOpen={setDialog} />
      ) : (
        <HomeTwoQuestions view={view} greeting={greeting} onOpen={setDialog} />
      )}
      <PayslipModal modalOpen={dialog === "payslip"} onClose={close} />
      {(dialog === "spend" || dialog === "statement") && (
        <SpendLogDialog
          onClose={close}
          initialTab={dialog === "statement" ? "statement" : undefined}
        />
      )}
    </>
  )
}
