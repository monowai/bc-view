import type { InputHTMLAttributes } from "react"

/** Keys that would leave a thumb at the start where it is, or say "this one". */
const TAKES_START = new Set([
  "Enter",
  " ",
  "Home",
  "PageDown",
  "ArrowLeft",
  "ArrowDown",
])

/**
 * Value and handlers of a range input whose value may not be set.
 *
 * The thumb has to rest somewhere, so unset it rests at the start. The browser
 * reports no change for a click or a key that leaves it there, so those are
 * read here: they choose the value it rests on. A move reports itself.
 */
export function restingSlider(
  value: number | null,
  min: number,
  onChange: (value: number) => void,
): Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onClick" | "onKeyDown"
> {
  const report = (e: { currentTarget: HTMLInputElement }): void =>
    onChange(Number(e.currentTarget.value))
  if (value !== null) return { value, onChange: report }
  return {
    value: min,
    onChange: report,
    onClick: report,
    onKeyDown: (e) => {
      if (!TAKES_START.has(e.key)) return
      // A range leaves the space bar to the page, which would scroll.
      if (e.key === " ") e.preventDefault()
      report(e)
    },
  }
}
