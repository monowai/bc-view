import React, { useState } from "react"
import { useSWRConfig } from "swr"
import type { SpendAccountRef } from "types/independence"
import Dialog from "@components/ui/Dialog"
import {
  isSpendKey,
  updateIndependenceSettings,
} from "@utils/api/client/independence"
import type { SpendAccount } from "@components/features/wealth/useSpendLog"
import BankAccountPicker from "@components/features/wealth/BankAccountPicker"

interface SpendAccountStepProps {
  /** The user's bank accounts, in any currency. */
  accounts: SpendAccount[]
  /** The month's spend currency: svc-retire debits only an account in it. */
  currency: string
  /** The account to open on, when changing one already chosen. */
  current: SpendAccountRef | null
  /** Returns to the form without changing the account; absent before one is chosen. */
  onBack?: () => void
  /** The account is saved and the sheets refreshed. */
  onChosen: (account: SpendAccountRef) => void
}

/**
 * Asks which bank account expenses come from, before any are recorded, and
 * keeps it in the user's retirement settings. Shown in place of the month's
 * entry grid, so the History tab stays open.
 */
export default function SpendAccountStep({
  accounts,
  currency,
  current,
  onBack,
  onChosen,
}: SpendAccountStepProps): React.ReactElement {
  const { mutate } = useSWRConfig()
  const usable = accounts.some(
    (a) => a.id === current?.cashAssetId && a.currency === currency,
  )
  const [spendAccount, setSpendAccount] = useState<SpendAccountRef>(
    current && usable ? current : { portfolioId: "", cashAssetId: "" },
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    setSaving(true)
    setError(null)
    try {
      const res = await updateIndependenceSettings({ spendAccount })
      if (!res.ok) throw new Error(`Saving the account failed: ${res.status}`)
      // Every sheet carries the account: refetch before showing the form.
      await mutate(isSpendKey)
      onChosen(spendAccount)
    } catch {
      setError("Could not save the account. Try again later.")
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="font-medium text-gray-900">
        Which bank account do your expenses come from?
      </p>
      <Dialog.ErrorAlert message={error} />
      <BankAccountPicker
        accounts={accounts}
        currency={currency}
        value={spendAccount}
        onChange={setSpendAccount}
      />
      <div className="flex justify-end gap-2">
        {onBack && <Dialog.CancelButton onClick={onBack} label="Back" />}
        <Dialog.SubmitButton
          onClick={save}
          label="Use this account"
          loadingLabel="Saving…"
          isSubmitting={saving}
          disabled={!spendAccount.portfolioId || !spendAccount.cashAssetId}
          variant="green"
        />
      </div>
    </div>
  )
}
