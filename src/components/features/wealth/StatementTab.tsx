import React, {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import useSwr, { useSWRConfig } from "swr"
import { useDropzone } from "react-dropzone"
import type {
  BankStatementProposal,
  CardSpendLine,
  LinePurpose,
  ManualChoice,
  CategoryLabelsResponse,
  RecordedStatement,
  RecordedStatementLines,
  SpendSheetResponse,
  StatementAccount,
  StatementKind,
  StatementLineRecords,
  StatementProposal,
  StatementRecordResponse,
  SpendAccountRef,
} from "types/independence"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { countOf, formatDate, toErrorMessage } from "@utils/formatters"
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
import {
  ACCOUNT_CHECK_FAILED,
  accountStatementKey,
  commitAccountStatement,
  previewAccountStatement,
  readBankStatement,
} from "@utils/api/client/accountStatement"
import { ApiError } from "@utils/api/client/request"
import { isProposedTrnsKey } from "@utils/api/client/trns"
import { isHoldingsKey, isNetWorthKey } from "@utils/api/client/holdings"
import {
  type BankRead,
  bankReadsOf,
  commitRequest,
  confirmedLines,
  calculatedClosing,
  closingOf,
  entriesToPost,
  matchedAgainst,
  type LinePicks,
  ownEntries,
  previewRequest,
  replacedCash,
  uploadIdOf,
} from "@lib/independence/bankStatement"
import { fileHash } from "@lib/fileHash"
import { statementRefusal } from "@lib/agent/statementRefusal"
import { readErrorMessage } from "@utils/api/readErrorMessage"
import { monthLabel, monthOf } from "@lib/independence/spendSummary"
import {
  lacksCard,
  compareMonth,
  comparisonTotal,
  confirmLines,
  linesToConfirm,
  manualChoices,
  manualKey,
  countedCard,
  movedLines,
  placeMerchant,
  proposalOf,
  PURPOSE_LABELS,
  purposesOf,
  type ReviewGroup,
  type ReviewLine,
  type StatementMonth,
  type StatementReview,
  statementCategories,
  statementGroups,
  statementMonths,
  recordedReview,
  statementRecord,
  toggleIgnored,
  withCard,
  withoutBilled,
  type UnbalancedCard,
  unbalancedCards,
} from "@lib/independence/statementSpend"
import type { StatementRef } from "@lib/home/homeState"
import Dialog from "@components/ui/Dialog"
import SavedWithWarnings from "@components/ui/SavedWithWarnings"
import Spinner from "@components/ui/Spinner"
import AccountMatch from "./AccountMatch"
import AccountRecording, { StatementAccountList } from "./AccountRecording"
import { useStatementAccounts } from "./useStatementAccounts"
import ClosingBalance from "./ClosingBalance"
import StatementAccounts, { type AccountRead } from "./StatementAccounts"
import RecordedStatements, { titleOf } from "./RecordedStatements"
import { money, shortDate } from "./statementFormat"
import type { SpendAccount } from "./useSpendLog"
import BankAccountPicker from "./BankAccountPicker"
import { useAccountNumbers } from "@hooks/useAccountNumbers"
import { numberCheck } from "@lib/assets/accountNumber"
import StatementKindIcon, { kindName } from "./StatementKindIcon"
import ImageConsent from "./ImageConsent"
import UnknownCard from "./UnknownCard"

/** react-dropzone's form of what the reader takes: a PDF or an image of a page. */
const ACCEPTED: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  ...Object.fromEntries(IMAGE_TYPES.split(",").map((type) => [type, []])),
}

/** Of a card, also its transactions as CSV. */
const ACCEPTED_FOR_CARD = { ...ACCEPTED, "text/csv": [".csv"] }

const NOT_PLACED = ""

const NO_ACCOUNT: StatementAccount = {
  portfolioId: "",
  cashAssetId: "",
  closingBalance: null,
}

const NO_LINES = "Beancounter found no transactions on that statement."

const NOTHING_NEW =
  "Every transaction in that file is already on a statement you recorded: there is nothing new to add."

const NO_REVIEW: StatementReview = {
  choices: {},
  purposes: {},
  ignored: new Set(),
  confirmed: new Set(),
  cardsPaid: new Set(),
  manual: {},
}

/**
 * Where a review starts: its choices, the spend of its lines svc-retire already counts
 * (by month, then category), and the recorded statement it already is, if it is one.
 */
interface ReviewStart {
  /** The read, less any unbilled line a recorded statement already has. */
  proposal: StatementProposal
  review: StatementReview
  counted: Record<string, Record<string, number>>
  recordedAs: string | null
  /** The recorded bank lines, counted as spend, that paid this card statement. */
  paidBy: CardSpendLine[]
}

/** A read none of whose lines were recorded before. */
const UNRECORDED: Omit<ReviewStart, "proposal"> = {
  review: NO_REVIEW,
  counted: {},
  recordedAs: null,
  paidBy: [],
}

/** A statement is recorded once: to read it again, the user deletes the one recorded. */
const alreadyRecorded = (title: string): string =>
  `This statement is already recorded: ${title}. Delete it below to read it again.`

/** The same, of a statement just read. A bank read has one account, which its title names. */
const proposalRecorded = (
  proposal: StatementProposal,
  kind: StatementKind,
): string =>
  alreadyRecorded(
    titleOf({
      ...proposal,
      kind,
      lastFour:
        kind === "BANK" || proposal.unbilled
          ? proposal.cards[0].lastFour
          : null,
    }),
  )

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
 * Read a card or bank account statement, or continue one recorded before, and record its lines into
 * the spend log. A bank statement's cash account is chosen first. The lines are then grouped
 * by category for the user to check: a
 * merchant can be moved to another category, and a line ignored (a fraudulent charge
 * counts nowhere). Each line is confirmed, alone, with its category or by choosing one (a card payment starts so), and the statement's
 * spend counts only once every line is; until then recording saves progress. A card's unbilled
 * transactions count as soon as they are placed. Nothing is
 * recorded while a card does not come to its printed total, unless the user ignores that
 * check. Then each month the lines fall in shows, per category, the manual spend, the card
 * total with this statement in it, and what of the budget is left. Recording adds each
 * line of spend to its month's card total, each line counted once; recording again applies a
 * changed category or ignore. Once every account read is recorded, the first screen comes back, saying what
 * was recorded and showing the file recorded struck through. The statements recorded
 * are listed beneath, each to be continued or deleted. A bank statement's lines are
 * also posted to its cash account, once every one is confirmed, when the user has that account post every
 * line; else only the closing balance and one expenses entry are kept there. One that covers several
 * accounts is read once, and each account reviewed and recorded on its own.
 */
export default function StatementTab({
  accounts,
  initialStatement,
  onInitialStatementOpened,
  actionSlot,
}: {
  /** The user's bank accounts, one of which a bank statement is of. */
  accounts: SpendAccount[]
  /** A recorded statement to open on the review of, as if continued from the list. */
  initialStatement?: StatementRef
  /** Told once `initialStatement` has been opened, so a later mount is not given it again. */
  onInitialStatementOpened?: () => void
  /** Where the Record button goes, such as the dialog's footer; else it ends the review. */
  actionSlot?: HTMLElement | null
}): React.ReactElement {
  const [file, setFile] = useState<File | null>(null)
  /** The file shown was just recorded: it is not to be read again. */
  const [fileRecorded, setFileRecorded] = useState(false)
  /** The recorded statement under review, when one is continued; null for a read. */
  const [continuing, setContinuing] = useState<string | null>(null)
  /** What the file to read is a statement of, as the user says. */
  const [readKind, setReadKind] = useState<StatementKind>("CARD")
  /** What the statement under review is of. */
  const [kind, setKind] = useState<StatementKind>("CARD")
  const bank = kind === "BANK"
  /** The cash account a bank statement is of, once chosen. */
  const [account, setAccount] = useState<StatementAccount>(NO_ACCOUNT)
  /** No currency was read: the statement takes that of the account chosen. */
  const [currencyUnread, setCurrencyUnread] = useState(false)
  /** The closing balance as the user typed it; null until they do. */
  const [typedClosing, setTypedClosing] = useState<string | null>(null)
  const [picks, setPicks] = useState<LinePicks>({})
  /** The adjustment the user agreed to post, as they saw it. */
  const [adjustment, setAdjustment] = useState<number | null>(null)
  const [paidBy, setPaidBy] = useState<CardSpendLine[]>([])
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
  /** The accounts a bank statement read covers, when it covers several: reviewed one at a time. */
  const [reads, setReads] = useState<AccountRead[]>([])
  /** An unbilled read that waits on the user for the card or currency its file does not say. */
  const [unknownCard, setUnknownCard] = useState<StatementProposal | null>(null)
  /** Which of [reads] is under review. */
  const [reviewing, setReviewing] = useState(0)
  /** The file was recorded before, for one account at least: the user may read it for another. */
  const [readBefore, setReadBefore] = useState(false)
  /** The user asked for that, whatever consent the read then waits on. */
  const [readAgain, setReadAgain] = useState(false)
  const [review, setReview] = useState<StatementReview>(NO_REVIEW)
  /** The spend of this statement's lines already in the card totals, by month then category. */
  const [counted, setCounted] = useState<ReviewStart["counted"]>({})
  const [recording, setRecording] = useState(false)
  /** What recording this read did, or why it could not. */
  const [recorded, setRecorded] = useState<Recorded | null>(null)
  /** What posting the lines to the cash account said to check there. */
  const [accountWarnings, setAccountWarnings] = useState<string[]>([])
  const [recordError, setRecordError] = useState<string | null>(null)
  /** The user records this read although a card does not come to its printed total. */
  const [totalsIgnored, setTotalsIgnored] = useState(false)
  const { mutate } = useSWRConfig()
  /** A new read, or a statement continued, starts the review again, from what was recorded before. */
  const startReview = (
    start: ReviewStart | null,
    of: StatementAccount = NO_ACCOUNT,
  ): void => {
    const from = start ?? UNRECORDED
    setProposal(start?.proposal ?? null)
    setUnknownCard(null)
    setCurrencyUnread(start !== null && !start.proposal.currency)
    setAccount(of)
    setTypedClosing(null)
    setPicks({})
    setAdjustment(null)
    setPaidBy(from.paidBy)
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
  const {
    settings: accountSettings,
    settingOf,
    unavailable: settingsUnavailable,
  } = useStatementAccounts()
  const statementNumber = bank ? proposal?.cards[0]?.accountNumber : null
  const { numbers, save: saveNumber } = useAccountNumbers(
    Boolean(statementNumber),
  )
  const nameOfAccount = (id: string): string | undefined =>
    accounts.find((a) => a.id === id)?.name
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
    accept: readKind === "BANK" ? ACCEPTED : ACCEPTED_FOR_CARD,
    multiple: false,
    disabled: reading,
    // A file of another type is passed on too: the reader says why it refuses it.
    onDrop: (accepted, rejected) => {
      const dropped = accepted[0] ?? rejected[0]?.file ?? null
      setFile(dropped)
      setFileRecorded(false)
      setReadBefore(false)
      setReadAgain(false)
      setUnknownCard(null)
      setRecorded(null)
      setError(null)
      // An image is known to need consent: ask before it is uploaded at all. A
      // scanned PDF is found only by svc-agent, which then asks the same way.
      setNeedsConsent(Boolean(dropped?.type.startsWith("image/")))
    },
  })

  const read = async (consent = false, again = readAgain): Promise<void> => {
    if (!file) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setReading(true)
    setError(null)
    setNeedsConsent(false)
    setReadBefore(false)
    setUnknownCard(null)
    try {
      // A file recorded before is known by its hash, before a paid read. Without Web
      // Crypto (a page not served over HTTPS) the read goes ahead, and svc-retire tells after.
      const hash = await fileHash(file).catch(() => null)
      if (controller.signal.aborted) return
      const same = hash
        ? recordedStatements?.data.find((s) => s.fileHash === hash)
        : undefined
      if (same && !again) {
        // Another account of a bank statement can still be to import.
        if (readKind === "BANK") setReadBefore(true)
        else setError(alreadyRecorded(titleOf(same)))
        return
      }
      const res = await (
        readKind === "BANK" ? readBankStatement : readStatement
      )(file, categories, controller.signal, consent)
      if (!res.ok) {
        const refusal = await statementRefusal(res)
        if ("imageConsent" in refusal) setNeedsConsent(true)
        else setError(refusal.message)
        return
      }
      // Asked for once: the next read of this file is checked again.
      setReadAgain(false)
      const body: unknown = await res.json()
      const accounts: BankRead[] =
        readKind === "BANK"
          ? bankReadsOf(body as BankStatementProposal)
          : [{ proposal: body as StatementProposal, closingBalance: null }]
      if (accounts.some((account) => lacksCard(account.proposal))) {
        if (!controller.signal.aborted) setUnknownCard(accounts[0].proposal)
        return
      }
      await reviewReads(accounts, controller.signal)
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be read. Try again.")
    } finally {
      setReading(false)
    }
  }

  /** Go on with the unbilled read, now that the user has said what its file does not. */
  const takeCard = async (card: {
    lastFour: string
    currency: string
  }): Promise<void> => {
    if (!unknownCard) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setReading(true)
    setError(null)
    try {
      const proposal = withCard(unknownCard, card)
      await reviewReads([{ proposal, closingBalance: null }], controller.signal)
      if (!controller.signal.aborted) setUnknownCard(null)
    } catch {
      if (!controller.signal.aborted)
        setError("The transactions could not be opened. Try again.")
    } finally {
      setReading(false)
    }
  }

  /** Review what was read: at once when it is one account, else from a list of them. */
  const reviewReads = async (
    accounts: BankRead[],
    signal: AbortSignal,
  ): Promise<void> => {
    const found = await Promise.all(
      accounts.map(async (account) => ({
        ...account,
        start: await reviewStartOf(account.proposal, null, readKind),
      })),
    )
    if (signal.aborted) return
    if (found.length === 0) {
      setError(NO_LINES)
      return
    }
    if (found.length > 1) {
      setReads(
        found.map(({ start, ...account }) => ({
          ...account,
          recorded: start.recordedAs !== null,
        })),
      )
      return
    }
    const [{ start, ...account }] = found
    if (start.recordedAs) {
      setError(proposalRecorded(account.proposal, readKind))
      return
    }
    if (start.proposal.cards.every((card) => card.lines.length === 0)) {
      setError(NOTHING_NEW)
      return
    }
    reviewRead(account.closingBalance, start)
  }

  /** Review a read, or one account of it, from [start]. */
  const reviewRead = (
    closingBalance: BankRead["closingBalance"],
    start: ReviewStart,
  ): void => {
    setContinuing(null)
    setKind(readKind)
    startReview(start, { ...NO_ACCOUNT, closingBalance })
  }

  /** Drops the request in flight: its answer will not come, so nothing is opening. */
  const cancelOpening = (): void => {
    abort.current?.abort()
    setOpening(false)
  }

  /**
   * The statement read without a currency is in [chosen], that of its account: its review starts
   * again, as only now can it be told how its lines were recorded before.
   */
  const takeCurrency = async (chosen: string): Promise<void> => {
    if (!proposal) return
    // A lookup for the account chosen before this one is dropped, even when none follows.
    cancelOpening()
    if (proposal.currency === chosen) return
    const controller = new AbortController()
    abort.current = controller
    const next = { ...proposal, currency: chosen }
    setOpening(true)
    const start = await reviewStartOf(next, null, kind)
    if (controller.signal.aborted) return
    setOpening(false)
    if (start.recordedAs) {
      startReview(null)
      setError(proposalRecorded(next, kind))
      return
    }
    setProposal(next)
    setReview(start.review)
    setCounted(start.counted)
  }

  /** Review one of the accounts read, from what the ones before it have recorded since. */
  const reviewAccount = async (index: number): Promise<void> => {
    setOpening(true)
    try {
      const start = await reviewStartOf(reads[index].proposal, null, "BANK")
      setReviewing(index)
      reviewRead(reads[index].closingBalance, start)
    } finally {
      setOpening(false)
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
      const lines = (await res.json()) as RecordedStatementLines
      const next = proposalOf(lines)
      const start = await reviewStartOf(next, id, statementKind)
      // A later read, continue or Back replaced this request: its answer is dropped.
      if (controller.signal.aborted) return
      setFile(null)
      setFileRecorded(false)
      setNeedsConsent(false)
      setReads([])
      setReadBefore(false)
      setContinuing(id)
      setKind(statementKind)
      startReview(start, lines.account ?? NO_ACCOUNT)
    } catch {
      if (!controller.signal.aborted)
        setError("The statement could not be opened. Try again.")
    } finally {
      setOpening(false)
    }
  }

  /** Back to the accounts read, when they are several; else to the drop zone and the recorded statements. */
  const back = (): void => {
    cancelOpening()
    // From one account of several, back to the accounts.
    if (proposal && reads.length > 0) {
      startReview(null)
      return
    }
    setReads([])
    setReadBefore(false)
    setFile(null)
    setFileRecorded(false)
    setNeedsConsent(false)
    setError(null)
    startReview(null)
  }

  /**
   * The review a read starts from: its lines as recorded before, if any were,
   * and the choices remembered for the rest.
   */
  const reviewStartOf = async (
    next: StatementProposal,
    statementId: string | null,
    of: StatementKind,
  ): Promise<ReviewStart> => {
    const unrecorded = {
      ...UNRECORDED,
      proposal: next,
      review: recordedReview(next, [], []),
    }
    if (!next.currency || !form) return unrecorded
    const { request } = statementRecord(
      { ...next, currency: next.currency },
      NO_REVIEW,
      form.rows,
      of,
    )
    try {
      const res = await recordedStatementLines({
        ...request,
        statementId: statementId ?? undefined,
      })
      if (!res.ok) return unrecorded
      const {
        data,
        statementId: recordedAs,
        paidBy,
      } = (await res.json()) as StatementLineRecords
      const { proposal: left, records } = withoutBilled(next, data)
      return {
        proposal: left,
        recordedAs: recordedAs ?? null,
        paidBy: paidBy ?? [],
        review: recordedReview(
          left,
          records,
          form.rows.map((r) => r.categoryName),
        ),
        counted: countedCard(left, records),
      }
    } catch {
      // A read with nothing recorded or remembered starts from the reader's suggestions.
      return unrecorded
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
  const currency = proposal?.currency ?? ""
  const moved = proposal && bank ? movedLines(proposal, review) : []
  // A bank statement is saved with its account, so that is chosen, and its currency taken,
  // before the lines are shown or matched.
  const accountChosen =
    !bank ||
    Boolean(account.portfolioId && account.cashAssetId && currency && !opening)
  const { everyLine } = settingOf(account.cashAssetId)
  const continued = recordedStatements?.data.find((s) => s.id === continuing)
  // Matched as the review stands: a line's purpose and whether it is ignored change its match.
  const toMatch =
    accountChosen && moved.length > 0
      ? matchedAgainst(
          previewRequest(
            moved,
            account,
            currency,
            proposal?.statementDate ?? null,
          ),
          everyLine,
          continued,
        )
      : null
  const {
    data: match,
    error: matchError,
    isLoading: matching,
    mutate: matchAgain,
  } = useSwr(
    toMatch && accountStatementKey(toMatch),
    () => (toMatch ? previewAccountStatement(toMatch) : undefined),
    { keepPreviousData: true, shouldRetryOnError: false },
  )

  // The months' forms, for the spend entered by hand that this statement replaces.
  const months = proposal ? statementMonths(proposal, review) : []
  const sheetKeys = months.map((m) => spendSheetKey(m.month))
  const {
    data: sheets,
    error: sheetsError,
    isValidating: sheetsLoading,
  } = useSwr(toMatch && ["statement-sheets", ...sheetKeys], () =>
    Promise.all(
      sheetKeys.map(
        (key) => simpleFetcher(key)() as Promise<SpendSheetResponse>,
      ),
    ),
  )
  const replaced =
    toMatch && sheets && !sheetsError
      ? replacedCash(months, sheets, review, counted, toMatch)
      : null

  const calculated = calculatedClosing(
    proposal,
    account.cashAssetId,
    // An earlier answer is kept until a new one comes, but its balance is not to be recorded.
    matching || matchError ? undefined : match,
    recordedStatements?.data.filter((s) => s.id !== continuing) ?? [],
  )
  const closingBalance = everyLine
    ? account.closingBalance
    : closingOf(account, typedClosing, calculated)

  /**
   * Posts to the cash account what of the confirmed lines goes there, matched against it afresh, so
   * lines it came to hold meanwhile (this statement's, when recording failed after posting) are not
   * posted again. The lines with an entry of their own there; null when the user has first to say what
   * a line is. Throws when refused.
   */
  const postToAccount = async (
    uploadId: string,
  ): Promise<ReadonlySet<string> | null> => {
    if (!toMatch) return new Set()
    const fresh = await previewAccountStatement(toMatch)
    const every = commitRequest(toMatch, uploadId, moved, fresh, {
      picks,
      adjustment,
      replaced,
    })
    if (!every) {
      void matchAgain(fresh, { revalidate: false })
      setRecordError(
        "The cash account has changed. Check its lines and balance again.",
      )
      return null
    }
    const own = ownEntries(moved, every.lines)
    const request = entriesToPost(every, everyLine)
    if (request) {
      const said = await commitAccountStatement(request)
      // Another account's may still be waiting to be read.
      setAccountWarnings((prev) => [...new Set([...prev, ...said])])
      void mutate(isProposedTrnsKey)
    }
    return own
  }

  const record = async (): Promise<void> => {
    if (!recordable) return
    const { proposal, form } = recordable
    setRecording(true)
    setRecordError(null)
    try {
      // The file read is kept by its hash; a continued statement has no file.
      const hash = file
        ? await fileHash(file).catch(() => undefined)
        : undefined
      let own: ReadonlySet<string> = new Set()
      if (bank && toConfirm === 0) {
        const statement = hash ?? continued?.fileHash ?? proposal.statementDate
        const posted = await postToAccount(uploadIdOf(statement, account))
        if (!posted) return
        own = posted
      }
      const { request, unrecordable } = statementRecord(
        proposal,
        review,
        form.rows,
        kind,
        own,
      )
      const res = await recordStatement({
        ...request,
        statementId: continuing ?? undefined,
        fileHash: hash,
        ...(bank && {
          account: {
            ...account,
            // One worked out from the lines waits until the user has been asked about it.
            closingBalance:
              toConfirm === 0 || typedClosing !== null
                ? closingBalance
                : account.closingBalance,
          },
        }),
      })
      if (!res.ok) {
        setRecordError(
          await readErrorMessage(res, "The statement could not be recorded"),
        )
        return
      }
      const done = (await res.json()) as StatementRecordResponse
      // The statement's number is the account's when it has none. Not kept, the next statement brings it again.
      const kept = numbers?.[account.cashAssetId]
      if (
        statementNumber &&
        numbers &&
        numberCheck(statementNumber, kept) === "keep"
      )
        void saveNumber(account.cashAssetId, statementNumber).catch(() => {})
      // Back to the accounts still to record, else to the first screen, the file kept as recorded.
      startReview(null)
      setRecorded({
        ...done,
        unrecordable,
      })
      const left = reads.map((r, i) =>
        i === reviewing ? { ...r, recorded: true } : r,
      )
      const more = left.some((r) => !r.recorded)
      setReads(more ? left : [])
      setFileRecorded(file !== null && !more)
      // Each month the statement touched now holds its card spend.
      void mutate(isSpendKey)
      if (bank) {
        void mutate(isHoldingsKey)
        void mutate(isNetWorthKey)
      }
    } catch (e) {
      setRecordError(
        e instanceof ApiError
          ? e.message
          : "The statement could not be recorded. Try again.",
      )
    } finally {
      setRecording(false)
    }
  }

  const categoryNames = categories.map((c) => c.name)
  const groups = proposal
    ? statementGroups(proposal, review, categoryNames)
    : []
  const toConfirm = linesToConfirm(groups)
  const unbalanced = proposal ? unbalancedCards(proposal) : []
  const totalsHold = unbalanced.length > 0 && !totalsIgnored
  // Each line's entry in the account must be known to post them.
  const accountHold =
    bank &&
    toConfirm === 0 &&
    moved.length > 0 &&
    (!match || sheetsLoading || confirmedLines(moved, match, picks) === null)
  // Asked last, and only where the account is set to it.
  const asksClosing = bank && accountSettings && !everyLine && toConfirm === 0
  // How the account is recorded must be known, and the balance once asked for.
  const balanceHold =
    bank && (!accountSettings || (asksClosing && closingBalance === null))
  const unbilled = Boolean(proposal?.unbilled)
  const statementLabel = toConfirm > 0 ? "Save progress" : "Record statement"
  const recordButton = (
    <Dialog.SubmitButton
      onClick={() => void record()}
      label={unbilled ? "Record transactions" : statementLabel}
      loadingLabel="Recording…"
      isSubmitting={recording}
      disabled={!recordable || totalsHold || accountHold || balanceHold}
    />
  )
  /** A change to the review is not yet recorded. */
  const change = (next: (prev: StatementReview) => StatementReview): void => {
    setReview(next)
    setRecorded(null)
  }
  const choose = (
    merchantKey: string,
    category: string | null,
    purpose: LinePurpose,
  ): void => {
    if (proposal)
      change((prev) =>
        placeMerchant(proposal, prev, merchantKey, category, purpose),
      )
  }
  const chooseAccount = useCallback(
    (choice: SpendAccountRef): void => setAccount((a) => ({ ...a, ...choice })),
    [],
  )
  const ignore = (id: string): void => change((prev) => toggleIgnored(prev, id))
  const confirm = (ids: string[], confirmed: boolean): void =>
    change((prev) => confirmLines(prev, ids, confirmed))
  const sayManual = (key: string, choice: ManualChoice): void =>
    change((prev) => ({ ...prev, manual: { ...prev.manual, [key]: choice } }))

  return (
    <div className="flex flex-col gap-4">
      <SavedWithWarnings
        warnings={accountWarnings}
        dismissLabel="Done"
        onDismiss={() => setAccountWarnings([])}
      />
      {proposal === null && reads.length > 0 && (
        <>
          {recorded && (
            <p role="status" className="text-sm text-gray-700">
              {recordedSummary(recorded)}
            </p>
          )}
          <StatementAccounts
            reads={reads}
            disabled={opening}
            onReview={(index) => void reviewAccount(index)}
            onBack={back}
          />
        </>
      )}
      {proposal === null && reads.length === 0 && !openingInitial && (
        <>
          <KindChoice
            kind={readKind}
            disabled={reading}
            onChange={(next) => {
              setReadKind(next)
              setUnknownCard(null)
            }}
          />
          <div
            {...getRootProps()}
            className={`flex cursor-pointer flex-col gap-1 rounded-lg border-2 border-dashed px-5 py-4 text-sm transition-colors ${
              isDragActive
                ? "border-independence-500 bg-independence-50"
                : "border-gray-300 bg-gray-50 hover:border-gray-400"
            } ${reading ? "cursor-not-allowed opacity-60" : ""}`}
          >
            <input {...getInputProps({ "aria-label": kindName(readKind) })} />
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
                Drop a {readKind === "BANK" ? "bank" : "card"} statement here,
                or click to choose
              </span>
            )}
            <span className="text-gray-600">
              A PDF of up to 12 pages, or an image of a page, up to 8 MB.
              {readKind === "CARD" &&
                " Or a card's transactions so far, as a CSV you download from your bank before the statement is made."}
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
      {unknownCard && (
        <UnknownCard
          proposal={unknownCard}
          defaultCurrency={form?.currency ?? ""}
          disabled={reading}
          onSubmit={(card) => void takeCard(card)}
        />
      )}
      {readBefore && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-amber-700">
          <p>
            An account on this statement is already recorded. Read it again only
            to import another.
          </p>
          <button
            type="button"
            onClick={() => {
              setReadAgain(true)
              void read(false, true)
            }}
            className="rounded border border-independence-500 px-3 py-1 text-independence-700 hover:bg-independence-50"
          >
            Read it for another account
          </button>
        </div>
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
                    (unbilled
                      ? `unbilled to ${proposal.statementDate}`
                      : `statement of ${proposal.statementDate}`),
                  bank
                    ? proposal.cards[0]?.lastFour &&
                      `account ending ${proposal.cards[0].lastFour}`
                    : countOf(proposal.cards.length, "card"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <span className="text-xs text-gray-600">
                A line counts once, in the month it is dated.
                {unbilled &&
                  " The card's statement takes the place of these once you record it, with the categories you choose here."}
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
              noun={bank ? "Account" : "Card"}
              cards={unbalanced}
              currency={currency}
              ignored={totalsIgnored}
              onIgnore={setTotalsIgnored}
            />
          )}
          {paidBy.length > 0 && <PaidBy lines={paidBy} currency={currency} />}
          {bank && (
            <>
              {!accountChosen && (
                <div className="flex flex-col gap-0.5 text-sm">
                  <h3 className="font-semibold text-gray-900">
                    Choose the account
                  </h3>
                  <p className="text-gray-600">
                    Which of your cash accounts is this statement of? Its lines
                    come next.
                  </p>
                </div>
              )}
              <BankAccountPicker
                accounts={accounts}
                currency={currencyUnread ? null : currency}
                value={account}
                fixed={continuing !== null && account.cashAssetId !== ""}
                suggestedName={[proposal.issuer, proposal.cards[0]?.lastFour]
                  .filter(Boolean)
                  .join(" ")}
                accountNumber={statementNumber}
                onChange={chooseAccount}
                onCurrency={(chosen) => void takeCurrency(chosen)}
              />
            </>
          )}
          {bank && settingsUnavailable && (
            <p role="alert" className="text-sm text-loss">
              Could not load how this account is recorded. Try again later.
            </p>
          )}
          {accountChosen && (
            <>
              {bank && accountSettings && (
                <AccountRecording
                  name={nameOfAccount(account.cashAssetId) ?? "This account"}
                  setting={settingOf(account.cashAssetId)}
                />
              )}
              <section
                aria-label="Transactions"
                className="flex flex-col gap-2"
              >
                <h3 className="text-sm font-semibold text-gray-900">
                  Transactions
                </h3>
                <p className="text-xs text-gray-600">
                  A category applies to every line from that merchant. Ignore a
                  line, such as a charge you did not make, to leave it out.
                  Choosing a category confirms its lines. Confirm the rest, by
                  category or a line at a time, once they are right.
                  {bank &&
                    " A payment to a card you import is not spend: its own statement holds what it bought."}
                </p>
                {groups.map((group) => (
                  <TransactionGroup
                    key={group.key}
                    group={group}
                    currency={currency}
                    categories={categoryNames}
                    bank={bank}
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
                  noun={bank ? "Bank" : "Card"}
                  manual={review.manual}
                  counted={counted[month.month] ?? {}}
                  onManual={sayManual}
                />
              ))}
              {toMatch && accountSettings && (
                <AccountMatch
                  everyLine={everyLine}
                  lines={moved}
                  preview={sheetsLoading ? undefined : match}
                  replaced={replaced}
                  error={
                    matchError
                      ? toErrorMessage(matchError, ACCOUNT_CHECK_FAILED)
                      : null
                  }
                  currency={currency}
                  picks={picks}
                  onPick={(id, pick) => setPicks((p) => ({ ...p, [id]: pick }))}
                  adjustment={adjustment}
                  onAdjust={setAdjustment}
                  onPayslipChanged={() => void matchAgain()}
                />
              )}
              {asksClosing && (
                <ClosingBalance
                  typed={typedClosing}
                  printed={account.closingBalance}
                  closing={closingBalance}
                  onChange={setTypedClosing}
                />
              )}
              {toConfirm > 0 && (
                <p className="text-sm text-amber-700">
                  {countOf(toConfirm, "line")} left to confirm.{" "}
                  {unbilled
                    ? "Each line in a category counts once recorded, confirmed or not."
                    : "This statement's spend counts once every line is confirmed and recorded."}
                </p>
              )}
              {actionSlot
                ? createPortal(recordButton, actionSlot)
                : recordButton}
            </>
          )}
          {recordError && (
            <p ref={recordErrorRef} role="alert" className="text-sm text-loss">
              {recordError}
            </p>
          )}
        </>
      )}
      {!proposal && reads.length === 0 && !openingInitial && (
        <RecordedStatements
          onContinue={(id, statementKind) =>
            void continueStatement(id, statementKind)
          }
        />
      )}
      {!proposal && reads.length === 0 && !openingInitial && (
        <StatementAccountList
          settings={accountSettings ?? []}
          nameOf={nameOfAccount}
        />
      )}
    </div>
  )
}

/** What the file to be read is a statement of. */
function KindChoice({
  kind,
  disabled,
  onChange,
}: {
  kind: StatementKind
  disabled: boolean
  onChange: (kind: StatementKind) => void
}): React.ReactElement {
  const kinds: StatementKind[] = ["CARD", "BANK"]
  return (
    <div
      role="radiogroup"
      aria-label="What the statement is of"
      className="flex gap-4 text-sm text-gray-900"
    >
      {kinds.map((k) => (
        <label key={k} className="flex items-center gap-1.5">
          <input
            type="radio"
            name="statement-kind"
            checked={kind === k}
            disabled={disabled}
            onChange={() => onChange(k)}
          />
          {k === "BANK" ? "Bank account" : "Credit card"}
        </label>
      ))}
    </div>
  )
}

/** The bank lines counted as spend that paid this card: counted beside its lines, they count twice. */
function PaidBy({
  lines,
  currency,
}: {
  lines: CardSpendLine[]
  currency: string
}): React.ReactElement {
  return (
    <div
      role="alert"
      className="flex flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <p className="font-medium">
        A bank statement you recorded counts the payment of this card as spend.
      </p>
      <ul>
        {lines.map((l) => (
          <li key={`${l.date} ${l.description} ${l.amount}`}>
            {shortDate(l.date)} {l.description}: {money(l.amount, currency)}
          </li>
        ))}
      </ul>
      <p>
        Continue that statement and mark it as {PURPOSE_LABELS.TRANSFER}, or it
        counts twice.
      </p>
    </div>
  )
}

/** The cards, or the account, that do not come to the printed total, and the user's choice to record anyway. */
function TotalCheck({
  noun,
  cards,
  currency,
  ignored,
  onIgnore,
}: {
  noun: "Card" | "Account"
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
              {card.lastFour ? `${noun} ending ${card.lastFour}` : noun}: read{" "}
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

/** What recording did, and the lines left out for want of a date or amount. */
type Recorded = StatementRecordResponse & {
  unrecordable: number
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
  counted,
}: Recorded): string {
  const said = [
    recorded > 0 && `Recorded ${countOf(recorded, "new line")}`,
    updated > 0 && `${countOf(updated, "line")} changed category`,
  ].filter(Boolean)
  const headline = (): string => {
    if (said.length > 0) return said.join(", ")
    if (unconfirmed > 0 && !counted) return "Progress saved"
    if (months.length > 0) return "Every line confirmed: its spend now counts"
    return "Up to date: every line is recorded as shown"
  }
  return [
    headline(),
    unrecordable > 0 &&
      `; ${countOf(unrecordable, "line")} without a date or amount left out`,
    ".",
    unconfirmed > 0 &&
      ` ${countOf(unconfirmed, "line")} left to confirm: ${counted ? "those in a category count already" : "its spend is not counted yet"}.`,
  ]
    .filter(Boolean)
    .join("")
}

/** One month of the statement against the month's spend form. */
function MonthComparison({
  month,
  currency,
  noun,
  manual,
  counted,
  onManual,
}: {
  month: StatementMonth
  currency: string
  /** What the statement is of, as its spend is headed. */
  noun: "Card" | "Bank"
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
        noun={noun}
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
  noun,
  manual,
  counted,
  onManual,
}: {
  month: StatementMonth
  sheet: SpendSheetResponse | undefined
  failed: boolean
  currency: string
  /** What the statement is of, as its spend is headed. */
  noun: "Card" | "Bank"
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
  const compared = compareMonth(
    month.read,
    sheet,
    currency,
    manualChoices(month, manual),
    counted,
  )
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
            <th className="text-right font-normal">
              {noun === "Card" ? "Card" : "Statements"}
            </th>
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
                      noun={noun === "Card" ? "card" : "bank"}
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
  noun,
  figure,
  coverable,
  value,
  onChange,
}: {
  category: string
  noun: "card" | "bank"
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
        {`You already have ${figure} for ${category} that did not come from a statement. Is it the same spending as the ${noun}'s?`}
      </span>
      <select
        aria-label={`Non-statement spend for ${category}: is it the same as the ${noun}'s?`}
        value={value}
        onChange={(e) => onChange(e.target.value as ManualChoice)}
        className="rounded border border-gray-300 px-1 py-0.5 text-xs"
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label.replace("card", noun)}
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

/**
 * Confirms a line or a whole category, and says whether it is: one button, which undoes it once
 * done. As wide either way, so that nothing beside it moves.
 */
function ConfirmButton({
  confirmed,
  label,
  of,
  onToggle,
}: {
  confirmed: boolean
  /** What it does while there is something to confirm: "Confirm", or "Confirm 3" for some. */
  label: string
  /** What is confirmed, for a screen reader. */
  of: string
  onToggle: () => void
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={(e) => {
        // In a group's heading: confirming it leaves the group open or closed as it was.
        e.preventDefault()
        onToggle()
      }}
      aria-label={confirmed ? `Confirmed ${of}. Undo` : `${label} ${of}`}
      title={confirmed ? "Undo" : undefined}
      className={`min-w-24 whitespace-nowrap rounded border px-2 py-0.5 text-center text-xs font-medium ${
        confirmed
          ? "border-transparent text-gain hover:border-gray-300 hover:bg-gray-50"
          : "border-independence-500 text-independence-700 hover:bg-independence-50"
      }`}
    >
      {confirmed && <i className="fas fa-check mr-1" aria-hidden="true" />}
      {confirmed ? "Confirmed" : label}
    </button>
  )
}

/** Marks a choice that is a purpose, beside the categories, which go by name. */
const PURPOSE_VALUE = "purpose:"

const chosen = (value: string): [string | null, LinePurpose] =>
  value.startsWith(PURPOSE_VALUE)
    ? [null, value.slice(PURPOSE_VALUE.length) as LinePurpose]
    : [value || null, "SPEND"]

/** What a card payment means for the budget: it is no spend itself, the card's statement has that. */
const CARD_PAYMENT_NOTES: Record<
  NonNullable<ReviewLine["paysCard"]>,
  string
> = {
  RECORDED:
    "Pays a card you import: its purchases count from the card's statement.",
  UNRECORDED:
    "Pays a card. Import this card's statement, or its purchases will be missing from your budget.",
}

/** One category's transactions, to be checked and confirmed; or the unplaced, or the ignored. */
function TransactionGroup({
  group,
  currency,
  categories,
  bank,
  onChoose,
  onIgnore,
  onConfirm,
}: {
  group: ReviewGroup
  currency: string
  categories: string[]
  /** A bank account's line can be other than spend. */
  bank: boolean
  onChoose: (
    merchantKey: string,
    category: string | null,
    purpose: LinePurpose,
  ) => void
  onIgnore: (id: string) => void
  onConfirm: (ids: string[], confirmed: boolean) => void
}): React.ReactElement {
  const unplaced = group.kind === "unplaced"
  const confirmAll = group.toConfirm > 0
  const ignored = group.kind === "ignored"
  // Spend is shown as spend; what is not, as it moved the account: money in positive.
  const shown = (spend: number): number =>
    group.kind === "purpose" && spend !== 0 ? -spend : spend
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
          {group.confirmable.length > 0 && (
            <ConfirmButton
              confirmed={!confirmAll}
              // The heading counts the lines: this counts those left only once some are done.
              label={
                group.toConfirm < group.lines.length
                  ? `Confirm ${group.toConfirm}`
                  : "Confirm"
              }
              of={group.label}
              onToggle={() => onConfirm(group.confirmable, confirmAll)}
            />
          )}
          <span
            className={`font-mono tabular-nums ${ignored ? "text-gray-500" : "text-gray-900"}`}
          >
            {money(shown(group.total), currency)}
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
                      !bank && line.lastFour && `card ${line.lastFour}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {line.paysCard && (
                    <span className="block text-xs text-gray-600">
                      {CARD_PAYMENT_NOTES[line.paysCard]}
                    </span>
                  )}
                </td>
                <td
                  className={`py-1 pr-2 text-right font-mono tabular-nums ${ignored ? "line-through" : ""}`}
                >
                  {line.amount === null
                    ? "No amount"
                    : money(shown(line.amount), currency)}
                </td>
                <td className="py-1 pr-2">
                  {!ignored && (
                    <select
                      aria-label={`Category for ${line.description}`}
                      value={
                        group.kind === "purpose"
                          ? PURPOSE_VALUE + group.purpose
                          : (group.category ?? NOT_PLACED)
                      }
                      onChange={(e) =>
                        onChoose(line.merchantKey, ...chosen(e.target.value))
                      }
                      className="rounded border border-gray-300 px-1 py-0.5 text-sm"
                    >
                      <option value={NOT_PLACED}>Not placed</option>
                      {categories.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                      {bank && (
                        <optgroup label="Not spending">
                          {purposesOf(line.credit).map((p) => (
                            <option key={p} value={PURPOSE_VALUE + p}>
                              {PURPOSE_LABELS[p]}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  )}
                </td>
                <td className="py-1 pr-2 text-xs">
                  {/* The only one is confirmed from the heading. */}
                  {line.confirmed !== null && group.confirmable.length > 1 && (
                    <ConfirmButton
                      confirmed={line.confirmed}
                      label="Confirm"
                      of={label}
                      onToggle={() => onConfirm([line.id], !line.confirmed)}
                    />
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
