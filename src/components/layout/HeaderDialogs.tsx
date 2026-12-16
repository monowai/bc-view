import React, { createContext, useContext, useState } from "react"
import { useUser } from "@auth0/nextjs-auth0/client"
import PayslipModal from "@components/features/independence/PayslipModal"
import PayslipTemplateDialog from "@components/features/independence/PayslipTemplateDialog"
import BudgetDialog from "@components/features/independence/BudgetDialog"
import SpendLogDialog from "@components/features/wealth/SpendLogDialog"
import RecordTrnDialog from "@components/features/transactions/RecordTrnDialog"
import type { NavAction } from "./headerMenu"

type OpenDialog = (action: NavAction) => void

// Every action a nav entry can name has its dialog here: a new NavAction that
// is not added fails to compile rather than opening nothing.
const DIALOGS: Record<NavAction, (close: () => void) => React.ReactElement> = {
  trade: (close) => <RecordTrnDialog form="trade" onClose={close} />,
  cash: (close) => <RecordTrnDialog form="cash" onClose={close} />,
  payslip: (close) => <PayslipModal modalOpen onClose={close} />,
  payslipSetup: (close) => <PayslipTemplateDialog onClose={close} />,
  spend: (close) => <SpendLogDialog onClose={close} />,
  statement: (close) => (
    <SpendLogDialog onClose={close} initialTab="statement" />
  ),
  budget: (close) => <BudgetDialog onClose={close} />,
}

const HeaderDialogsContext = createContext<OpenDialog | null>(null)

/** Opens one of the header's dialogs, from anywhere in the bar. */
export function useHeaderDialogs(): OpenDialog {
  const open = useContext(HeaderDialogsContext)
  if (!open) throw new Error("useHeaderDialogs needs a HeaderDialogsProvider")
  return open
}

/**
 * The dialogs the header's menus open, rendered once for the whole bar so the
 * lists of places, the Record button and the mobile drawer share them. Each
 * loads its own data, so it is mounted only while open.
 */
export function HeaderDialogsProvider({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  const { user } = useUser()
  const [dialog, setDialog] = useState<NavAction | null>(null)
  const close = (): void => setDialog(null)
  const shown = user ? dialog : null

  return (
    <HeaderDialogsContext.Provider value={setDialog}>
      {children}
      {/* Keyed by action, so spend and statement never share one mount. */}
      {shown && (
        <React.Fragment key={shown}>{DIALOGS[shown](close)}</React.Fragment>
      )}
    </HeaderDialogsContext.Provider>
  )
}
