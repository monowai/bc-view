import React, { useId, useState } from "react"

interface ImageConsentProps {
  disabled: boolean
  onConsent: () => void
}

/**
 * Asks before an image of a statement is read. A PDF's text has the card
 * holder's name, address and card number taken out before it leaves
 * Beancounter; an image cannot be, so the page goes whole to the AI service
 * that reads it. The user redacts it themselves and agrees to that first.
 */
export default function ImageConsent({
  disabled,
  onConsent,
}: ImageConsentProps): React.ReactElement {
  const id = useId()
  const [agreed, setAgreed] = useState(false)
  return (
    <div
      role="region"
      aria-label="Consent to send an image"
      className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-gray-900"
    >
      <p>
        This statement is an image, so Beancounter cannot remove your personal
        details from it. The whole page will be sent to a third-party AI service
        to be read.
      </p>
      <p>
        Before you send it, black out your name, address and card or account
        number. To send no image at all, upload the PDF your bank issued.
      </p>
      <div className="flex items-start gap-2">
        <input
          id={id}
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          className="mt-0.5"
        />
        <label htmlFor={id}>
          I have blacked out my name, address and card or account number, and
          agree to this image being sent to a third-party AI service to be read.
        </label>
      </div>
      <div>
        <button
          type="button"
          onClick={onConsent}
          disabled={!agreed || disabled}
          className="rounded bg-independence-600 px-3 py-1.5 font-medium text-white hover:bg-independence-700 disabled:opacity-50"
        >
          Send image to be read
        </button>
      </div>
    </div>
  )
}
