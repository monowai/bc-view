import React, { useId, useRef } from "react"
import Spinner from "@components/ui/Spinner"
import { useModalFocus } from "@hooks/useModalFocus"

interface DialogProps {
  title: string | React.ReactNode
  onClose: () => void
  children: React.ReactNode
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl"
  scrollable?: boolean
  footer?: React.ReactNode
  /** Header controls (copy, delete) that sit beside the close button. */
  actions?: React.ReactNode
  /** Fixed band under the title bar, such as tabs; it never scrolls. */
  subheader?: React.ReactNode
  // Stacking layer for the overlay. Default sits at z-50; raise it (e.g.
  // "z-[60]") when this Dialog opens on top of another z-50 modal.
  zClass?: string
}

const maxWidthClasses: Record<string, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl",
}

export default function Dialog({
  title,
  onClose,
  children,
  maxWidth = "md",
  scrollable = false,
  footer,
  actions,
  subheader,
  zClass = "z-50",
}: DialogProps): React.ReactElement {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  useModalFocus(panelRef, onClose)

  return (
    <div className={`fixed inset-0 ${zClass} flex items-center justify-center`}>
      <div
        className="fixed inset-0 bg-black opacity-50"
        onClick={onClose}
      ></div>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bg-white text-gray-900 rounded-lg shadow-lg w-full min-w-0 ${maxWidthClasses[maxWidth]} mx-4 z-50 focus:outline-none ${scrollable ? "max-h-[90vh] overflow-hidden flex flex-col" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex justify-between items-center border-b border-gray-200 p-4">
          <h2 id={titleId} className="text-xl font-semibold min-w-0 flex-1">
            {title}
          </h2>
          {actions && (
            <div className="ml-2 flex items-center gap-0.5">{actions}</div>
          )}
          <button
            type="button"
            aria-label="Close dialog"
            className="ml-4 -mr-2 inline-flex h-9 w-9 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            onClick={onClose}
          >
            <i className="fas fa-xmark text-lg" aria-hidden="true"></i>
          </button>
        </header>

        {subheader && (
          <div className="shrink-0 border-b border-gray-200 px-4">
            {subheader}
          </div>
        )}

        <div
          data-modal-body
          className={`p-4 space-y-4 ${scrollable ? "overflow-y-auto flex-1" : ""}`}
        >
          {children}
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 p-4 border-t border-gray-200">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

interface CancelButtonProps {
  onClick: () => void
  label?: string
}

Dialog.CancelButton = function CancelButton({
  onClick,
  label = "Cancel",
}: CancelButtonProps): React.ReactElement {
  return (
    <button
      type="button"
      className="bg-gray-300 text-gray-700 px-4 py-2 rounded hover:bg-gray-400 transition-colors"
      onClick={onClick}
    >
      {label}
    </button>
  )
}

interface SubmitButtonProps {
  onClick: () => void
  label: string
  loadingLabel?: string
  isSubmitting?: boolean
  disabled?: boolean
  variant?: "green" | "red" | "amber" | "blue" | "purple"
}

const variantClasses: Record<string, { active: string; disabled: string }> = {
  green: {
    active: "bg-green-600 hover:bg-green-700",
    disabled: "bg-gray-400 cursor-not-allowed",
  },
  red: {
    active: "bg-red-600 hover:bg-red-700",
    disabled: "bg-gray-400 cursor-not-allowed",
  },
  amber: {
    active: "bg-amber-600 hover:bg-amber-700",
    disabled: "bg-gray-400 cursor-not-allowed",
  },
  blue: {
    active: "bg-blue-600 hover:bg-blue-700",
    disabled: "bg-gray-400 cursor-not-allowed",
  },
  purple: {
    active: "bg-purple-600 hover:bg-purple-700",
    disabled: "bg-gray-400 cursor-not-allowed",
  },
}

Dialog.SubmitButton = function SubmitButton({
  onClick,
  label,
  loadingLabel,
  isSubmitting = false,
  disabled = false,
  variant = "green",
}: SubmitButtonProps): React.ReactElement {
  const isDisabled = disabled || isSubmitting
  const classes = variantClasses[variant]
  return (
    <button
      type="button"
      className={`px-4 py-2 rounded transition-colors text-white ${
        isDisabled ? classes.disabled : classes.active
      }`}
      onClick={onClick}
      disabled={isDisabled}
    >
      {isSubmitting ? (
        <span className="flex items-center">
          <Spinner className="mr-2" />
          {loadingLabel || label}
        </span>
      ) : (
        label
      )}
    </button>
  )
}

interface ErrorAlertProps {
  message: string | null
  /** Optional bold lead-in above the message. */
  title?: string
  /**
   * `error` (default) is a red failure. `service` is an amber notice for a
   * backend/administration outage the reader did not cause and cannot fix —
   * red there reads as "you broke something".
   */
  tone?: "error" | "service"
}

Dialog.ErrorAlert = function ErrorAlert({
  message,
  title,
  tone = "error",
}: ErrorAlertProps): React.ReactElement | null {
  if (!message) return null
  // DESIGN.md "Alerts": four variants on the 50/200/700 ramp of their hue.
  // A service outage is the warning variant, not error.
  const palette =
    tone === "service"
      ? "bg-yellow-50 border-yellow-200 text-yellow-700"
      : "bg-red-50 border-red-200 text-red-700"
  return (
    <div className={`${palette} border rounded-lg p-3 text-sm`}>
      {title ? <p className="font-semibold mb-1">{title}</p> : null}
      {message}
    </div>
  )
}

interface SuccessAlertProps {
  message: string | null
}

Dialog.SuccessAlert = function SuccessAlert({
  message,
}: SuccessAlertProps): React.ReactElement | null {
  if (!message) return null
  return (
    <div
      role="status"
      className="bg-green-50 border border-green-200 rounded-lg p-3 text-green-700 text-sm"
    >
      {message}
    </div>
  )
}
