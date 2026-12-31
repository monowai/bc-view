import React, { useState } from "react"
import useSWR from "swr"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import { adminUserUrl } from "@utils/api/client/adminUsers"
import { dataOrThrow, throwIfFailed } from "@utils/api/client/request"
import { AdminUser, UserOffboarding } from "types/admin"

interface OffboardUserDialogProps {
  user: AdminUser
  onClose: () => void
  onOffboarded: () => void
}

function counted(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? "" : "s"}`
}

/** Says what closing [user]'s account deletes, and does it once their email is typed. */
export default function OffboardUserDialog({
  user,
  onClose,
  onOffboarded,
}: OffboardUserDialogProps): React.ReactElement {
  const userUrl = adminUserUrl(user.id)
  const previewUrl = `${userUrl}/offboarding`
  const preview = useSWR<UserOffboarding, Error>(
    previewUrl,
    async (url: string) =>
      dataOrThrow(await fetch(url), "The user's data could not be read"),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const [typed, setTyped] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const summary = preview.data?.summary
  const confirmed =
    typed.trim().toLowerCase() === user.email.toLowerCase() && !!summary

  const handleOffboard = async (): Promise<void> => {
    setIsSubmitting(true)
    setError(null)
    try {
      const response = await fetch(userUrl, { method: "DELETE" })
      await throwIfFailed(response, "The account could not be closed")
      onOffboarded()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The account could not be closed",
      )
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog
      title="Offboard user"
      onClose={onClose}
      footer={
        <>
          <Dialog.CancelButton onClick={onClose} />
          <Dialog.SubmitButton
            onClick={handleOffboard}
            label="Delete data and close account"
            loadingLabel="Closing account..."
            isSubmitting={isSubmitting}
            disabled={!confirmed}
            variant="red"
          />
        </>
      }
    >
      <p className="font-medium break-words">{user.email}</p>
      {preview.error ? (
        <Dialog.ErrorAlert message={preview.error.message} />
      ) : !summary ? (
        <Spinner label="Loading..." />
      ) : (
        <>
          <p className="text-gray-600">
            {`Deletes ${counted(summary.portfolioCount, "portfolio")} with their transactions, ${counted(summary.assetCount, "private asset")}, ${counted(summary.brokerCount, "broker")}, and all their plans, models and AI chats. This cannot be undone.`}
          </p>
          <p className="text-gray-600">
            {
              "Their login is kept. If they sign up again they start with an empty account."
            }
          </p>
          <label className="block text-sm text-gray-700">
            {"Type their email to confirm"}
            <input
              type="text"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
        </>
      )}
      <Dialog.ErrorAlert message={error} />
    </Dialog>
  )
}
