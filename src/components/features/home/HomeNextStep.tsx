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
  greeting,
}: {
  greeting: string
}): React.ReactElement {
  const { view, unavailable } = useHomeState()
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
      {/* Each dialog loads its own data, so it is mounted only while open. */}
      {dialog?.kind === "payslip" && <PayslipModal modalOpen onClose={close} />}
      {dialog?.kind === "spend" && (
        <SpendLogDialog onClose={close} initialTab={dialog.tab} />
      )}
    </>
  )
}
