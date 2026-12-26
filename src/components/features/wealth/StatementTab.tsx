import React, { Fragment, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import useSwr, { useSWRConfig } from "swr"
import { useDropzone } from "react-dropzone"
import type {
  ManualChoice,
  CategoryLabelsResponse,
  RecordedStatement,
  RecordedStatementLines,
  SpendSheetResponse,
  StatementKind,
  StatementLineRecords,
  StatementProposal,
  StatementRecordResponse,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { countOf, formatCurrency, formatDate } from "@utils/formatters"
import { IMAGE_TYPES } from "@components/features/brokers/statementImport/statementRows"
import {
  expenseCategoriesKey,
  isSpendKey,
  readStatement,
  recordStatement,
  recordedStatement,
  recordedStatementLines,
  spendSheetKey,
  spendStatementsKey,
} from "@utils/api/client/independence"
import { fileHash } from "@lib/fileHash"
import { statementRefusal } from "@lib/agent/statementRefusal"
import { readErrorMessage } from "@utils/api/readErrorMessage"
import { monthLabel, monthOf } from "@lib/independence/spendSummary"
import {
  compareMonth,
  comparisonTotal,
  confirmLines,
  linesToConfirm,
  manualKey,
  countedCard,
  placeMerchant,
  proposalOf,
  type ReviewGroup,
  type StatementMonth,
  type StatementReview,
  statementCategories,
  statementGroups,
  statementMonths,
  recordedReview,
  statementRecord,
  toggleIgnored,
  type UnbalancedCard,
  unbalancedCards,
} from "@lib/independence/statementSpend"
import type { StatementRef } from "@lib/home/homeState"
import Dialog from "@components/ui/Dialog"
import Spinner from "@components/ui/Spinner"
import RecordedStatements, { titleOf } from "./RecordedStatements"
import StatementKindIcon from "./StatementKindIcon"
import ImageConsent from "./ImageConsent"

/** react-dropzone's form of what the reader takes: a PDF, or an image of a page. */
const ACCEPTED: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  ...Object.fromEntries(IMAGE_TYPES.split(",").map((type) => [type, []])),
}

const NOT_PLACED = ""

const NO_REVIEW: StatementReview = {
  choices: {},
  ignored: new Set(),
  confirmed: new Set(),
  manual: {},
}

/**
 * Where a review starts: its choices, the spend of its lines svc-retire already counts
 * (by month, then category), and the recorded statement it already is, if it is one.
 */
interface ReviewStart {
  review: StatementReview
  counted: Record<string, Record<string, number>>
  recordedAs: string | null
}

/** A read none of whose lines were recorded before. */
const UNRECORDED: ReviewStart = {
  review: NO_REVIEW,
  counted: {},
  recordedAs: null,
}

/** What a read is of: svc-agent reads card statements only. */
const READ_KIND: StatementKind = "CARD"

/** A statement is recorded once: to read it again, the user deletes the one recorded. */
const alreadyRecorded = (title: string): string =>
  `This statement is already recorded: ${title}. Delete it below to read it again.`

function money(n: number, currency: string): string {
  return `${n < 0 ? "-" : ""}${currency} ${formatCurrency(Math.abs(n))}`
}

/** An amount, or a dash when there is none. */
const moneyOrDash = (n: number | null, currency: string): string =>
  n === null ? "—" : money(n, currency)

/** `2–4 Nov`: the days of a month the statement's lines cover. */
function days(month: StatementMonth): string {
  const day = (iso: string): number => Number(iso.slice(8, 10))
  const name = formatDate(month.firstDay, { month: "short" })
  const first = day(month.firstDay)
  const last = day(month.lastDay)
  return first === last ? `${first} ${name}` : `${first}–${last} ${name}`
}

/**
 * Read a card statement, or continue one recorded before, and record its lines into
 * the spend log. The lines are grouped by category for the user to check first: a
 * merchant can be moved to another category, and a line ignored (a fraudulent charge
 * counts nowhere). Each line is confirmed, alone or with its category, and the statement's
 * spend counts only once every line is; until then recording saves progress. Nothing is
 * recorded while a card does not come to its printed total, unless the user ignores that
 * check. Then each month the lines fall in shows, per category, the manual spend, the card
 * total with this statement in it, and what of the budget is left. Recording adds each
 * line to its month's card total, each line counted once; recording again applies a
 * changed category or ignore. Once recorded, the first screen comes back, saying what
 * was recorded and showing the file recorded struck through. The statements recorded
 * are listed beneath, each to be continued or deleted.
 */
export default function StatementTab({
  initialStatement,
  onInitialStatementOpened,
  actionSlot,
}: {
  /** A recorded statement to open on the review of, as if continued from the list. */
  initialStatement?: StatementRef
  /** Told once `initialStatement` has been opened, so a later mount is not given it again. */
  onInitialStatementOpened?: () => void
  /** Where the Record button goes, such as the dialog's footer; else it ends the review. */
  actionSlot?: HTMLElement | null
} = {}): React.ReactElement {
  const [file, setFile] = useState<File | null>(null)
  /** The file shown was just recorded: it is not to be read again. */
  const [fileRecorded, setFileRecorded] = useState(false)
  /** The recorded statement under review, when one is continued; null for a read. */
  const [continuing, setContinuing] = useState<string | null>(null)
  /** What the statement under review is of: a read is a card statement. */
  const [kind, setKind] = useState<StatementKind>(READ_KIND)
  const [reading, setReading] = useState(false)
  /** A recorded statement's lines are being fetched, to continue it. */
  const [opening, setOpening] = useState(false)
  /** The statement the tab was opened on is still to be shown: nothing else is, yet. */
  const [openingInitial, setOpeningInitial] = useState(
    initialStatement !== undefined,
  )
  const openedInitial = useRef(false)
  const [error, setError] = useState<string | null>(null)
  // The file is an image, which svc-agent reads only once the user consents to it going whole.
  const [needsConsent, setNeedsConsent] = useState(false)
  const [proposal, setProposal] = useState<StatementProposal | null>(null)
  const [review, setReview] = useState<StatementReview>(NO_REVIEW)
  /** The spend of this statement's lines already in the card totals, by month then category. */
  const [counted, setCounted] = useState<ReviewStart["counted"]>({})
  const [recording, setRecording] = useState(false)
  /** What recording this read did, or why it could not. */
  const [recorded, setRecorded] = useState<
    (StatementRecordResponse & { unrecordable: number }) | null
  >(null)
  const [recordError, setRecordError] = useState<string | null>(null)
  /** The user records this read although a card does not come to its printed total. */
  const [totalsIgnored, setTotalsIgnored] = useState(false)
  const { mutate } = useSWRConfig()
  /** A new read, or a statement continued, starts the review again, from what was recorded before. */
  const startReview = (
    next: StatementProposal | null,
    from: ReviewStart = UNRECORDED,
  ): void => {
    setProposal(next)
    setReview(from.review)
    setCounted(from.counted)
    setTotalsIgnored(false)
    setRecorded(null)
    setRecordError(null)
  }
  const abort = useRef<AbortController | null>(null)
  /** Recording failed: the Record button may sit in the dialog's footer, so bring why into view. */
  const recordErrorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (recordError)
      recordErrorRef.current?.scrollIntoView?.({ block: "nearest" })
  }, [recordError])
  const { data: labelData, error: labelError } = useSwr<CategoryLabelsResponse>(
    expenseCategoriesKey,
    simpleFetcher(expenseCategoriesKey),
  )
  // This month's form lists every category the user spends in, the budget's own too.
  const formKey = spendSheetKey(monthOf(new Date()))
  const { data: form, error: formError } = useSwr<SpendSheetResponse>(
    formKey,
    simpleFetcher(formKey),
  )
  const { data: recordedStatements } = useSwr<{ data: RecordedStatement[] }>(
    spendStatementsKey,
    simpleFetcher(spendStatementsKey),
  )
  const categoryData =
    form && labelData ? statementCategories(form, labelData.data) : undefined
  const categoryError = labelError ?? formError
  const categories = categoryData ?? []
  // Read only with the user's categories: without them every line comes back
  // unplaced, and each read is a paid model call.
  const categoriesReady = categories.length > 0
  // The recorded statements must be known too: the hash check before a read needs them.
  const readReady = categoriesReady && recordedStatements !== undefined
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPTED,
    multiple: false,
    disabled: reading,
    // A file of another type is passed on too: the reader says why it refuses it.
    onDrop: (accepted, rejected) => {
      const dropped = accepted[0] ?? rejected[0]?.file ?? null
      setFile(dropped)
      setFileRecorded(false)
      setRecorded(null)
      setError(null)
      // An image is known to need consent: ask before it is uploaded at all. A
      // scanned PDF is found only by svc-agent, which then asks the same way.
      setNeedsConsent(Boolean(dropped?.type.startsWith("image/")))
    },
  })

  const read = async (consent = false): Promise<void> => {
    if (!file) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setReading(true)
    setError(null)
    setNeedsConsent(false)
    try {
      // A file recorded before is known by its hash, before a paid read. Without Web
      // Crypto (a page not served over HTTPS) the read goes ahead, and svc-retire tells after.
      const hash = await fileHash(file).catch(() => null)
      if (controller.signal.aborted) return
      const same = hash
        ? recordedStatements?.data.find((s) => s.fileHash === hash)
        : undefined
      if (same) {
        setError(alreadyRecorded(titleOf(same)))
        return
      }
      const res = await readStatement(
        file,
        categories,
        controller.signal,
        consent,
      )
      if (!res.ok) {
        const refusal = await statementRefusal(res)
        if ("imageConsent" in refusal) setNeedsConsent(true)
        else setError(refusal.message)
        return
      }
      const next = (await res.json()) as StatementProposal
      const start = await reviewStartOf(next, null)
      if (controller.signal.aborted) return
      if (start.recordedAs) {
        setError(alreadyRecorded(titleOf({ ...next, kind: READ_KIND })))
        return
      }
      setContinuing(null)
      setKind(READ_KIND)
      startReview(next, start)
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be read. Try again.")
    } finally {
      setReading(false)
    }
  }

  /** Continue a recorded statement: its lines, reviewed as they were recorded. No file is read. */
  const continueStatement = async (
    id: string,
    statementKind: StatementKind,
  ): Promise<void> => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setOpening(true)
    setError(null)
    try {
      const res = await recordedStatement(id, controller.signal)
      if (!res.ok) {
        setError(
          await readErrorMessage(res, "The statement could not be opened"),
        )
        return
      }
      const next = proposalOf((await res.json()) as RecordedStatementLines)
      const start = await reviewStartOf(next, id)
      // A later read, continue or Back replaced this request: its answer is dropped.
      if (controller.signal.aborted) return
      setFile(null)
      setFileRecorded(false)
      setNeedsConsent(false)
      setContinuing(id)
      setKind(statementKind)
      startReview(next, start)
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be opened. Try again.")
    } finally {
      setOpening(false)
    }
  }

  /** Back to the first screen: the drop zone and the recorded statements. */
  const back = (): void => {
    abort.current?.abort()
    setFile(null)
    setFileRecorded(false)
    setNeedsConsent(false)
    setError(null)
    startReview(null)
  }

  /**
   * The review a read starts from: its lines as recorded before, if any were; and
   * whether any line is not yet recorded.
   */
  const reviewStartOf = async (
    next: StatementProposal,
    statementId: string | null,
  ): Promise<ReviewStart> => {
    if (!next.currency || !form) return UNRECORDED
    const { request } = statementRecord(
      { ...next, currency: next.currency },
      NO_REVIEW,
      form.rows,
    )
    try {
      const res = await recordedStatementLines({
        ...request,
        statementId: statementId ?? undefined,
      })
      if (!res.ok) return UNRECORDED
      const { data, statementId: recordedAs } =
        (await res.json()) as StatementLineRecords
      return {
        recordedAs: recordedAs ?? null,
        review: data.some((r) => r.recorded)
          ? recordedReview(
              next,
              data,
              form.rows.map((r) => r.categoryName),
            )
          : NO_REVIEW,
        counted: countedCard(next, data),
      }
    } catch {
      // A read with nothing recorded before starts from the reader's suggestions.
      return UNRECORDED
    }
  }

  // The statement the tab was opened on is continued once. It waits for this month's
  // form, which says how its lines were recorded before; a form that cannot be loaded
  // holds it back no longer.
  const formSettled = form !== undefined || formError !== undefined
  useEffect(() => {
    if (!initialStatement || !formSettled || openedInitial.current) return
    openedInitial.current = true
    // The parent forgets it only once it is open: a remount before then opens it again.
    void continueStatement(initialStatement.id, initialStatement.kind).finally(
      () => {
        setOpeningInitial(false)
        onInitialStatementOpened?.()
      },
    )
  })

  // A read with a currency, against this month's form for the category ids.
  const recordable =
    proposal?.currency && form
      ? { proposal: { ...proposal, currency: proposal.currency }, form }
      : null
  const record = async (): Promise<void> => {
    if (!recordable) return
    const { proposal, form } = recordable
    const { request, unrecordable } = statementRecord(
      proposal,
      review,
      form.rows,
    )
    setRecording(true)
    setRecordError(null)
    try {
      // The file read is kept by its hash; a continued statement has no file.
      const hash = file
        ? await fileHash(file).catch(() => undefined)
        : undefined
      const res = await recordStatement({
        ...request,
        statementId: continuing ?? undefined,
        fileHash: hash,
        kind,
      })
      if (!res.ok) {
        setRecordError(
          await readErrorMessage(res, "The statement could not be recorded"),
        )
        return
      }
      const done = (await res.json()) as StatementRecordResponse
      // Back to the first screen, saying what was recorded, the file kept as recorded.
      startReview(null)
      setRecorded({ ...done, unrecordable })
      setFileRecorded(file !== null)
      // Each month the statement touched now holds its card spend.
      void mutate(isSpendKey)
    } catch {
      setRecordError("The statement could not be recorded. Try again.")
    } finally {
      setRecording(false)
    }
  }

  const currency = proposal?.currency ?? ""
  const categoryNames = categories.map((c) => c.name)
  const months = proposal ? statementMonths(proposal, review) : []
  const groups = proposal
    ? statementGroups(proposal, review, categoryNames)
    : []
  const toConfirm = linesToConfirm(groups)
  const unbalanced = proposal ? unbalancedCards(proposal) : []
  const totalsHold = unbalanced.length > 0 && !totalsIgnored
  const recordButton = (
    <Dialog.SubmitButton
      onClick={() => void record()}
      label={toConfirm > 0 ? "Save progress" : "Record statement"}
      loadingLabel="Recording…"
      isSubmitting={recording}
      disabled={!recordable || totalsHold}
    />
  )
  /** A change to the review is not yet recorded. */
  const change = (next: (prev: StatementReview) => StatementReview): void => {
    setReview(next)
    setRecorded(null)
  }
  const choose = (merchantKey: string, category: string | null): void => {
    if (proposal)
      change((prev) => placeMerchant(proposal, prev, merchantKey, category))
  }
  const ignore = (id: string): void => change((prev) => toggleIgnored(prev, id))
  const confirm = (ids: string[], confirmed: boolean): void =>
    change((prev) => confirmLines(prev, ids, confirmed))
  const sayManual = (key: string, choice: ManualChoice): void =>
    change((prev) => ({ ...prev, manual: { ...prev.manual, [key]: choice } }))

  return (
    <div className="flex flex-col gap-4">
      {proposal === null && !openingInitial && (
        <>
          <div
            {...getRootProps()}
            className={`flex cursor-pointer flex-col gap-1 rounded-lg border-2 border-dashed px-5 py-4 text-sm transition-colors ${
              isDragActive
                ? "border-independence-500 bg-independence-50"
                : "border-gray-300 bg-gray-50 hover:border-gray-400"
            } ${reading ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <input {...getInputProps({ "aria-label": "Card statement" })} />
            {file ? (
              <span className="flex items-center gap-2">
                <span
                  className={`font-medium text-gray-900 ${fileRecorded ? "line-through" : ""}`}
                >
                  {file.name}
                </span>
                {fileRecorded && (
                  <span className="text-xs text-gray-600">Recorded</span>
                )}
              </span>
            ) : (
              <span className="font-medium text-gray-900">
                Drop a card statement here, or click to choose
              </span>
            )}
            <span className="text-gray-600">
              A PDF of up to 12 pages, or an image of a page, up to 8 MB.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void read()}
              disabled={
                !file || fileRecorded || reading || !readReady || needsConsent
              }
              className="rounded bg-independence-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-independence-700 disabled:opacity-50"
            >
              Read statement
            </button>
            {reading && <Spinner label="Reading…" />}
            {recorded && (
              <span role="status" className="text-sm text-gray-700">
                {recordedSummary(recorded)}
              </span>
            )}
          </div>
        </>
      )}
      {(opening || openingInitial) && <Spinner label="Opening…" />}
      {categoryError !== undefined && categoryData === undefined && (
        <p role="alert" className="text-sm text-loss">
          Could not load your categories, so a statement cannot be read yet. Try
          again later.
        </p>
      )}
      {categoryData !== undefined && !categoriesReady && (
        <p className="text-sm text-gray-600">
          Add an expense category first: a statement&apos;s lines are placed in
          your categories.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}
      {needsConsent && (
        <ImageConsent
          disabled={reading || !readReady}
          onConsent={() => void read(true)}
        />
      )}
      {proposal && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col text-sm">
              <span className="flex items-center gap-1.5 font-medium text-gray-900">
                <StatementKindIcon kind={kind} />
                {[
                  proposal.issuer,
                  proposal.statementDate &&
                    `statement of ${proposal.statementDate}`,
                  countOf(proposal.cards.length, "card"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <span className="text-xs text-gray-600">
                A line counts once, in the month it is dated.
              </span>
            </div>
            <button
              type="button"
              onClick={back}
              className="whitespace-nowrap rounded px-2 py-1 text-sm text-independence-700 hover:bg-independence-50"
            >
              <span aria-hidden="true">← </span>Back
            </button>
          </div>
          {unbalanced.length > 0 && (
            <TotalCheck
              cards={unbalanced}
              currency={currency}
              ignored={totalsIgnored}
              onIgnore={setTotalsIgnored}
            />
          )}
          <section aria-label="Transactions" className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Transactions
            </h3>
            <p className="text-xs text-gray-600">
              A category applies to every line from that merchant. Ignore a
              line, such as a charge you did not make, to leave it out. Confirm
              each category, or a line at a time, once it is right.
            </p>
            {groups.map((group) => (
              <TransactionGroup
                key={group.key}
                group={group}
                currency={currency}
                categories={categoryNames}
                onChoose={choose}
                onIgnore={ignore}
                onConfirm={confirm}
              />
            ))}
          </section>
          {months.map((month) => (
            <MonthComparison
              key={month.month}
              month={month}
              currency={currency}
              manual={review.manual}
              counted={counted[month.month] ?? {}}
              onManual={sayManual}
            />
          ))}
          {toConfirm > 0 && (
            <p className="text-sm text-amber-700">
              {countOf(toConfirm, "line")} left to confirm. This
              statement&apos;s spend counts once every line is confirmed and
              recorded.
            </p>
          )}
          {actionSlot ? createPortal(recordButton, actionSlot) : recordButton}
          {recordError && (
            <p ref={recordErrorRef} role="alert" className="text-sm text-loss">
              {recordError}
            </p>
          )}
        </>
      )}
      {!proposal && !openingInitial && (
        <RecordedStatements
          onContinue={(id, statementKind) =>
            void continueStatement(id, statementKind)
          }
        />
      )}
    </div>
  )
}

/** The cards that do not come to their printed totals, and the user's choice to record anyway. */
function TotalCheck({
  cards,
  currency,
  ignored,
  onIgnore,
}: {
  cards: UnbalancedCard[]
  currency: string
  ignored: boolean
  onIgnore: (ignored: boolean) => void
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <div role="alert" className="flex flex-col gap-1">
        <p className="font-medium">
          The lines read do not come to the statement&apos;s printed total.
        </p>
        <ul>
          {cards.map((card, i) => (
            <li key={card.lastFour ?? i}>
              {card.lastFour ? `Card ending ${card.lastFour}` : "Card"}: read{" "}
              {money(card.read, currency)}, printed{" "}
              {money(card.total, currency)} (
              {money(Math.abs(card.difference), currency)}{" "}
              {card.difference > 0 ? "too much" : "too little"})
            </li>
          ))}
        </ul>
        <p>
          A line may be missing or misread. Go back and read the statement
          again, or ignore the check to record it as it is.
        </p>
      </div>
      <label className="flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={ignored}
          onChange={(e) => onIgnore(e.target.checked)}
        />
        Ignore the total check
      </label>
    </div>
  )
}

/**
 * `Recorded 3 new lines, 1 line changed category; 1 line without a date or amount left out.`
 * Lines recorded before and unchanged go unsaid. Then, while any is, the lines left to confirm.
 */
function recordedSummary({
  recorded,
  updated,
  months,
  unconfirmed,
  unrecordable,
}: StatementRecordResponse & { unrecordable: number }): string {
  const said = [
    recorded > 0 && `Recorded ${countOf(recorded, "new line")}`,
    updated > 0 && `${countOf(updated, "line")} changed category`,
  ].filter(Boolean)
  const headline = (): string => {
    if (said.length > 0) return said.join(", ")
    if (unconfirmed > 0) return "Progress saved"
    if (months.length > 0) return "Every line confirmed: its spend now counts"
    return "Up to date: every line is recorded as shown"
  }
  return [
    headline(),
    unrecordable > 0 &&
      `; ${countOf(unrecordable, "line")} without a date or amount left out`,
    ".",
    unconfirmed > 0 &&
      ` ${countOf(unconfirmed, "line")} left to confirm: its spend is not counted yet.`,
  ]
    .filter(Boolean)
    .join("")
}

/** One month of the statement against the month's spend form. */
function MonthComparison({
  month,
  currency,
  manual,
  counted,
  onManual,
}: {
  month: StatementMonth
  currency: string
  manual: StatementReview["manual"]
  counted: Record<string, number>
  onManual: (key: string, choice: ManualChoice) => void
}): React.ReactElement {
  const key = spendSheetKey(month.month)
  const { data: sheet, error } = useSwr<SpendSheetResponse>(
    key,
    simpleFetcher(key),
  )
  const title = monthLabel(month.month)
  const headingId = `statement-${month.month}`
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h3 id={headingId} className="text-sm font-semibold text-gray-900">
        {title}
      </h3>
      <p className="text-xs text-gray-600">Lines dated {days(month)}</p>
      <MonthBody
        month={month}
        sheet={sheet}
        failed={error !== undefined}
        currency={currency}
        manual={manual}
        counted={counted}
        onManual={onManual}
      />
      {month.unplaced !== 0 && (
        <p className="text-sm text-amber-700">
          Not placed: {money(month.unplaced, currency)}
        </p>
      )}
      {month.unread > 0 && (
        <p className="text-sm text-amber-700">
          {countOf(month.unread, "line")} read without an amount: not counted.
        </p>
      )}
    </section>
  )
}

/** The month's comparison: loading, failed, in another currency, or the table. */
function MonthBody({
  month,
  sheet,
  failed,
  currency,
  manual,
  counted,
  onManual,
}: {
  month: StatementMonth
  sheet: SpendSheetResponse | undefined
  failed: boolean
  currency: string
  manual: StatementReview["manual"]
  counted: Record<string, number>
  onManual: (key: string, choice: ManualChoice) => void
}): React.ReactElement {
  if (!sheet && failed)
    return (
      <p className="text-sm text-loss">
        Could not load this month&apos;s spend.
      </p>
    )
  if (!sheet) return <Spinner label="Loading…" />
  const choices = Object.fromEntries(
    Object.keys(month.read).flatMap((category) => {
      const choice = manual[manualKey(month.month, category)]
      return choice ? [[category, choice]] : []
    }),
  )
  const compared = compareMonth(month.read, sheet, currency, choices, counted)
  if (compared === null)
    return (
      <p className="text-sm text-gray-600">
        The statement is in {currency}, and this month&apos;s spend in{" "}
        {sheet.currency ?? "no currency yet"}: not compared.
      </p>
    )
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-gray-500">
            <th className="text-left font-normal">Category</th>
            <th className="text-right font-normal">Budget</th>
            <th className="text-right font-normal">Non-statement</th>
            <th className="text-right font-normal">Card</th>
            <th className="text-right font-normal">Total</th>
            <th className="text-right font-normal">Left</th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {compared.map((c) => (
            <Fragment key={c.category}>
              <tr className="border-t border-gray-100">
                <td className="py-1 font-sans text-gray-900">{c.category}</td>
                <td className="py-1 text-right">
                  {moneyOrDash(c.budget, currency)}
                </td>
                <td className="py-1 text-right">
                  {c.manualWas !== undefined && (
                    <s className="mr-2 text-gray-400">
                      {money(c.manualWas, currency)}
                    </s>
                  )}
                  {moneyOrDash(c.manual, currency)}
                </td>
                <td className="py-1 text-right">{money(c.card, currency)}</td>
                <td className="py-1 text-right">{money(c.total, currency)}</td>
                <td className={`py-1 text-right ${leftColour(c.left)}`}>
                  {moneyOrDash(c.left, currency)}
                </td>
              </tr>
              {c.choosable && (
                <tr>
                  <td colSpan={6} className="pb-1.5 font-sans">
                    <ManualChoiceSelect
                      category={c.category}
                      figure={moneyOrDash(c.manualWas ?? c.manual, currency)}
                      coverable={c.coverable}
                      value={c.choice}
                      onChange={(choice) =>
                        onManual(manualKey(month.month, c.category), choice)
                      }
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        <MonthTotal
          total={comparisonTotal(compared, sheet)}
          currency={currency}
        />
      </table>
    </div>
  )
}

const MANUAL_CHOICES: Array<{ value: ManualChoice; label: string }> = [
  { value: "KEEP", label: "No, it is separate: keep both" },
  { value: "REPLACE", label: "Yes, all of it: use the card spend" },
  { value: "COVER", label: "Yes, some of it: keep the rest" },
]

/**
 * Asks whether a category's manual [figure] is the same spending as the card spend the
 * statement adds to it. Covering part of it is offered only when it is [coverable]: the
 * card spend is less than the figure.
 */
function ManualChoiceSelect({
  category,
  figure,
  coverable,
  value,
  onChange,
}: {
  category: string
  figure: string
  coverable: boolean
  value: ManualChoice
  onChange: (choice: ManualChoice) => void
}): React.ReactElement {
  const choices = coverable
    ? MANUAL_CHOICES
    : MANUAL_CHOICES.filter((c) => c.value !== "COVER")
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-amber-50 px-2 py-1 text-xs text-gray-700">
      <span>
        {`You already have ${figure} for ${category} that did not come from a statement. Is it the same spending as the card's?`}
      </span>
      <select
        aria-label={`Non-statement spend for ${category}: is it the same as the card's?`}
        value={value}
        onChange={(e) => onChange(e.target.value as ManualChoice)}
        className="rounded border border-gray-300 px-1 py-0.5 text-xs"
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** A budget overspent shows as a loss. */
const leftColour = (left: number | null): string =>
  left !== null && left < 0 ? "text-loss" : ""

/** The totals over the categories read, and the month's whole budget beneath. */
function MonthTotal({
  total,
  currency,
}: {
  total: ReturnType<typeof comparisonTotal>
  currency: string
}): React.ReactElement {
  return (
    <tfoot className="font-mono font-semibold tabular-nums">
      <tr className="border-t border-gray-300">
        <td className="py-1 font-sans text-gray-900">Total</td>
        <td className="py-1 text-right">{money(total.budget, currency)}</td>
        <td className="py-1 text-right">{money(total.manual, currency)}</td>
        <td className="py-1 text-right">{money(total.card, currency)}</td>
        <td className="py-1 text-right">{money(total.total, currency)}</td>
        <td className={`py-1 text-right ${leftColour(total.left)}`}>
          {money(total.left, currency)}
        </td>
      </tr>
      <tr>
        <td
          colSpan={6}
          className="pt-1 font-sans text-xs font-normal text-gray-600"
        >
          Budget for the whole month: {money(total.monthBudget, currency)}
        </td>
      </tr>
    </tfoot>
  )
}

/** `2 Nov`; "No date" for a line the reader could not date. */
function shortDate(iso: string | null): string {
  if (!iso) return "No date"
  return formatDate(iso, { day: "numeric", month: "short" })
}

/** Whether a category's lines are confirmed: all, some or none of them. */
function ConfirmedStatus({
  group,
}: {
  group: ReviewGroup
}): React.ReactElement | null {
  const of = group.confirmable.length
  if (of === 0) return null
  if (group.toConfirm === 0)
    return (
      <span className="text-xs text-gain">
        <i className="fas fa-check mr-1" aria-hidden="true" />
        Confirmed
      </span>
    )
  return (
    <span className="text-xs text-amber-700">
      {group.toConfirm === of
        ? "Not confirmed"
        : `${of - group.toConfirm} of ${of} confirmed`}
    </span>
  )
}

/** One category's transactions, to be checked and confirmed; or the unplaced, or the ignored. */
function TransactionGroup({
  group,
  currency,
  categories,
  onChoose,
  onIgnore,
  onConfirm,
}: {
  group: ReviewGroup
  currency: string
  categories: string[]
  onChoose: (merchantKey: string, category: string | null) => void
  onIgnore: (id: string) => void
  onConfirm: (ids: string[], confirmed: boolean) => void
}): React.ReactElement {
  const unplaced = group.kind === "unplaced"
  const confirmAll = group.toConfirm > 0
  const ignored = group.kind === "ignored"
  return (
    <details
      aria-label={group.label}
      open={unplaced}
      className={`rounded border ${unplaced ? "border-amber-300" : "border-gray-200"}`}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm">
        <span className="font-medium text-gray-900">
          {group.label}
          <span className="font-normal text-gray-500">
            {" "}
            · {countOf(group.lines.length, "line")}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <ConfirmedStatus group={group} />
          {group.confirmable.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                // In the heading: confirming the group leaves it open or closed as it was.
                e.preventDefault()
                onConfirm(group.confirmable, confirmAll)
              }}
              aria-label={`${confirmAll ? "Confirm" : "Unconfirm"} all ${group.label}`}
              className="rounded border border-independence-500 px-2 py-0.5 text-xs font-medium text-independence-700 hover:bg-independence-50"
            >
              {confirmAll ? "Confirm all" : "Unconfirm all"}
            </button>
          )}
          <span
            className={`font-mono tabular-nums ${ignored ? "text-gray-500" : "text-gray-900"}`}
          >
            {money(group.total, currency)}
          </span>
        </span>
      </summary>
      <table className="w-full text-sm">
        <tbody>
          {group.lines.map((line) => {
            const label = `${line.description} of ${line.date ?? "no date"}`
            return (
              <tr
                key={line.id}
                className={`border-t border-gray-100 ${ignored ? "text-gray-400" : ""}`}
              >
                <td className="whitespace-nowrap px-3 py-1 text-xs text-gray-500">
                  {shortDate(line.date)}
                </td>
                <td className={`py-1 pr-2 ${ignored ? "line-through" : ""}`}>
                  {line.name}
                  <span className="block text-xs text-gray-500">
                    {[
                      line.name !== line.merchantKey && line.merchantKey,
                      line.lastFour && `card ${line.lastFour}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </td>
                <td
                  className={`py-1 pr-2 text-right font-mono tabular-nums ${ignored ? "line-through" : ""}`}
                >
                  {line.amount === null
                    ? "No amount"
                    : money(line.amount, currency)}
                </td>
                <td className="py-1 pr-2">
                  {!ignored && (
                    <select
                      aria-label={`Category for ${line.description}`}
                      value={group.category ?? NOT_PLACED}
                      onChange={(e) =>
                        onChoose(line.merchantKey, e.target.value || null)
                      }
                      className="rounded border border-gray-300 px-1 py-0.5 text-sm"
                    >
                      <option value={NOT_PLACED}>Not placed</option>
                      {categories.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="py-1 pr-2 text-xs">
                  {line.confirmed !== null && (
                    <label className="flex items-center gap-1 text-gray-600">
                      <input
                        type="checkbox"
                        checked={line.confirmed}
                        onChange={(e) => onConfirm([line.id], e.target.checked)}
                        aria-label={`Confirm ${label}`}
                      />
                      Confirm
                    </label>
                  )}
                </td>
                <td className="py-1 pr-3 text-xs">
                  <label className="flex items-center gap-1 text-gray-600">
                    <input
                      type="checkbox"
                      checked={ignored}
                      onChange={() => onIgnore(line.id)}
                      aria-label={`Ignore ${label}`}
                    />
                    Ignore
                  </label>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </details>
  )
}
