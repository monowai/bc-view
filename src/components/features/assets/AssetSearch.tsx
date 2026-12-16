import React, { useCallback, useRef, useState } from "react"
import { Controller, Control } from "react-hook-form"
import AsyncSelect, { useAsync, type AsyncProps } from "react-select/async"
import Select, { GroupBase } from "react-select"
import { AssetOption, AssetSearchResult } from "types/beancounter"
import { stripOwnerPrefix } from "@lib/assets/assetUtils"
import { parseSearchInput } from "./parseSearchInput"
import { searchAssets } from "@utils/api/client/assets"

/**
 * An option that is not an asset, such as a page of the app. `extra` marks it:
 * no asset has it.
 */
export interface ExtraOption {
  extra: true
  value: string
  label: string
  /** Said after the label, muted: what tells it from another of the same name. */
  hint?: string
}

/** The options beside the assets, for what is typed. */
export interface ExtraOptions {
  /** The heading of their group, which sits above the assets. */
  label: string
  /** Those to show for this input, upper-cased as the search holds it. */
  optionsFor: (input: string) => ExtraOption[]
  /** A picked extra comes here, never to `onSelect`. */
  onSelect: (option: ExtraOption) => void
}

type SearchOption = AssetOption | ExtraOption
type SearchGroup = GroupBase<SearchOption>

const isExtra = (option: SearchOption): option is ExtraOption =>
  "extra" in option

/**
 * AsyncSelect, with groups put above whatever it has loaded. The groups are
 * given on each render and never pass through `loadOptions`, so they do not
 * wait for its debounce or its request, and its cache holds none of them.
 */
function AsyncSelectWithLeading({
  leading,
  ...props
}: AsyncProps<SearchOption, false, SearchGroup> & {
  leading: SearchGroup[]
}): React.ReactElement {
  const selectProps = useAsync(props)
  return (
    <Select<SearchOption, false, SearchGroup>
      {...selectProps}
      options={[...leading, ...(selectProps.options ?? [])]}
    />
  )
}

interface AssetSearchProps {
  onSelect: (option: AssetOption | null) => void
  market?: string
  knownMarkets?: string[]
  name?: string
  control?: Control<any>
  value?: AssetOption | null
  defaultValue?: string
  placeholder?: string
  isClearable?: boolean
  filterResults?: (results: AssetOption[]) => AssetOption[]
  noResultsHref?: string
  inputId?: string
  /**
   * Render the dropdown via a fixed-position body portal. Required when the
   * search lives inside an element with `overflow: hidden` (e.g. a Dialog).
   * Avoid in plain page layouts on mobile — iOS Safari positions
   * `position: fixed` against the layout viewport, so when the keyboard
   * shrinks the visual viewport the menu drifts up over the input.
   */
  usePortal?: boolean
  /**
   * Options to show immediately when the dropdown opens (before the user
   * types). Used by the header search to surface recent picks on focus.
   */
  defaultOptions?: AssetOption[] | boolean
  /**
   * Whether AsyncSelect should cache loaded options by input value.
   * Default false to keep behaviour aligned with the previous implementation.
   */
  cacheOptions?: boolean
  /**
   * Options surfaced when the user's keyword is too short for a server
   * search (< 2 chars). Use for recent-search lists so the dropdown
   * never feels empty.
   */
  fallbackOptions?: AssetOption[]
  /**
   * A control shown at the end of each option in the open menu, such as the
   * header search's watchlist star. It must stop its own clicks, so using it
   * does not also pick the option.
   */
  optionAction?: (option: AssetOption) => React.ReactNode
  /**
   * Options that are not assets, worked out from what is typed and shown in a
   * group above the assets as soon as it is typed: input too short to search
   * assets with shows them too. Standalone mode only. Without it the search
   * holds assets alone.
   */
  extraOptions?: ExtraOptions
}

/**
 * Group flat results under a market heading, preserving each market's
 * first-appearance order (backend already sorts US-first for null-market
 * fan-out searches).
 */
function groupByMarket(options: AssetOption[]): GroupBase<AssetOption>[] {
  const groups: GroupBase<AssetOption>[] = []
  const indexByMarket = new Map<string, number>()
  for (const option of options) {
    const label = option.market || "Other"
    let index = indexByMarket.get(label)
    if (index === undefined) {
      index = groups.length
      indexByMarket.set(label, index)
      groups.push({ label, options: [] })
    }
    ;(groups[index].options as AssetOption[]).push(option)
  }
  return groups
}

function toOption(result: AssetSearchResult): AssetOption {
  const market = result.market || result.region
  const details = [market, result.type].filter(Boolean).join(", ")
  const label = details
    ? `${result.symbol} - ${result.name} (${details})`
    : `${result.symbol} - ${result.name}`
  return {
    value: result.assetId || result.symbol,
    label,
    symbol: result.symbol,
    name: result.name,
    market,
    assetId: result.assetId,
    currency: result.currency,
    type: result.type,
    region: result.region,
    chartable: result.chartable,
    watchable: result.watchable,
    hasNews: result.hasNews,
    displayCode: result.displayCode,
  }
}

/**
 * Asset search component wrapping react-select/async.
 *
 * Search behaviour:
 * - User types keyword (or MARKET:KEYWORD) → backend returns results → display.
 * - Backend handles local DB + external provider merge.
 * - Cross-market search: use FIGI:keyword syntax.
 */
export default function AssetSearch({
  onSelect,
  market,
  knownMarkets,
  name,
  control,
  value,
  defaultValue,
  placeholder,
  isClearable = true,
  filterResults,
  noResultsHref,
  inputId,
  usePortal = false,
  defaultOptions,
  cacheOptions = true,
  fallbackOptions,
  optionAction,
  extraOptions,
}: AssetSearchProps): React.ReactElement {
  const debounceRef = useRef<NodeJS.Timeout | null>(null)
  const [inputText, setInputText] = useState("")
  const isControlled = value !== undefined
  const [internalValue, setInternalValue] = useState<AssetOption | null>(null)
  const lastSelectedRef = useRef<AssetOption | null>(null)
  const displayValue = isControlled ? value : internalValue
  // Explicit search-in-flight flag. AsyncSelect only flips its internal
  // isLoading while the loadOptions promise is pending, so the 300ms debounce
  // + backend round-trip (up to ~3s with the per-provider coroutine cap)
  // would otherwise show no spinner. Drive isLoading from this so the user
  // sees feedback the moment they type.
  const [isSearching, setIsSearching] = useState(false)

  const isSpecificMarket = market !== undefined && market !== ""

  const doFetch = useCallback(
    async (
      keyword: string,
      searchMarket: string,
    ): Promise<AssetSearchResult[]> => {
      const params = new URLSearchParams({ keyword })
      if (searchMarket) {
        params.set("market", searchMarket)
      }
      const response = await searchAssets(params)
      if (!response.ok) return []
      const data = await response.json()
      return data.data || []
    },
    [],
  )

  const loadOptions = useCallback(
    (
      inputValue: string,
      callback: (options: AssetOption[] | GroupBase<AssetOption>[]) => void,
    ): void => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current)
      }

      const parsed = parseSearchInput(
        inputValue,
        knownMarkets,
        isSpecificMarket ? market : "",
      )

      if (!parsed.validMarket || parsed.keyword.length < 2) {
        setIsSearching(false)
        callback(
          fallbackOptions && fallbackOptions.length > 0 ? fallbackOptions : [],
        )
        return
      }

      setIsSearching(true)
      debounceRef.current = setTimeout(async () => {
        try {
          const results = await doFetch(parsed.keyword, parsed.market)
          let options = results.map((r) => toOption(r))
          if (filterResults) {
            options = filterResults(options)
          }
          // Header search (no market prop) fans out across markets — group
          // results under a market heading. A market-scoped search (Asset
          // Lookup page) is already single-market, so keep it flat.
          callback(isSpecificMarket ? options : groupByMarket(options))
        } catch {
          callback([])
        } finally {
          setIsSearching(false)
        }
      }, 300)
    },
    [
      market,
      knownMarkets,
      isSpecificMarket,
      doFetch,
      filterResults,
      fallbackOptions,
    ],
  )

  const handleChange = useCallback(
    (selected: SearchOption | null): void => {
      setInputText("")
      if (selected && isExtra(selected)) {
        extraOptions?.onSelect(selected)
        return
      }
      lastSelectedRef.current = selected
      if (!isControlled) setInternalValue(selected)
      onSelect(selected)
    },
    [onSelect, isControlled, extraOptions],
  )

  const handleInputChange = useCallback(
    (newValue: string, meta: { action: string }): void => {
      if (meta.action === "input-change") {
        setInputText(newValue.toUpperCase())
      }
    },
    [],
  )

  const noOptionsMessage = useCallback(
    ({ inputValue }: { inputValue: string }): React.ReactNode => {
      if (knownMarkets) {
        const parsed = parseSearchInput(inputValue, knownMarkets)
        if (!parsed.validMarket) {
          return `Market "${parsed.market}" is not supported`
        }
      }
      if (inputValue.length < 2) {
        return "Type at least 2 characters"
      }
      if (noResultsHref) {
        return (
          <span>
            No results found.{" "}
            <a href={noResultsHref} className="text-blue-600 hover:underline">
              Create a private asset?
            </a>
          </span>
        )
      }
      return "No assets found"
    },
    [knownMarkets, noResultsHref],
  )

  const sharedProps = {
    inputId,
    placeholder: placeholder || "Search for asset...",
    noOptionsMessage,
    loadingMessage: () => "Searching...",
    ...((optionAction || extraOptions) && {
      formatOptionLabel: (
        option: SearchOption,
        { context }: { context: "menu" | "value" },
      ) => {
        if (isExtra(option))
          return (
            <span className="block truncate">
              {option.label}
              {option.hint && (
                <span className="text-gray-500"> · {option.hint}</span>
              )}
            </span>
          )
        return context === "menu" && optionAction ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{option.label}</span>
            {optionAction(option)}
          </div>
        ) : (
          option.label
        )
      },
    }),
    formatGroupLabel: (group: SearchGroup) => (
      <div className="px-4 pb-1 pt-4 text-xs font-semibold tracking-wide text-gray-500">
        {group.label}
      </div>
    ),
    // Drive the spinner from our own flag so it shows from the first keystroke
    // through the debounce window, not just while the fetch promise is alive.
    isLoading: isSearching,
    onChange: handleChange,
    isClearable,
    inputValue: inputText,
    onInputChange: handleInputChange,
    menuPortalTarget:
      usePortal && typeof document !== "undefined" ? document.body : null,
    menuPosition: (usePortal ? "fixed" : "absolute") as "fixed" | "absolute",
    menuPlacement: "bottom" as const,
    menuShouldScrollIntoView: false,
    styles: {
      control: (base: Record<string, unknown>) => ({
        ...base,
        // Matches .input-height, so it lines up with the inputs beside it.
        minHeight: "40px",
      }),
      menu: (base: Record<string, unknown>) => ({
        ...base,
        backgroundColor: "#ffffff",
        color: "#111827",
        // Inline (non-portal) menu defaults to react-select z-index 1, which
        // loses to the page's sticky header/toolbar (z-10) and z-50 chrome,
        // leaving options painted behind them. Lift above all page chrome.
        zIndex: 60,
      }),
      menuList: (base: Record<string, unknown>) => ({
        ...base,
        backgroundColor: "#ffffff",
      }),
      menuPortal: (base: Record<string, unknown>) => ({
        ...base,
        zIndex: 9999,
      }),
      option: (
        base: Record<string, unknown>,
        state: { isFocused: boolean; isSelected: boolean },
      ) => ({
        ...base,
        backgroundColor: state.isSelected
          ? "#2563eb"
          : state.isFocused
            ? "#dbeafe"
            : "#ffffff",
        color: state.isSelected ? "#ffffff" : "#111827",
        cursor: "pointer",
        borderLeft: state.isFocused
          ? "3px solid #2563eb"
          : "3px solid transparent",
      }),
      singleValue: (base: Record<string, unknown>) => ({
        ...base,
        color: "#111827",
      }),
      input: (base: Record<string, unknown>) => ({
        ...base,
        color: "#111827",
      }),
      placeholder: (base: Record<string, unknown>) => ({
        ...base,
        color: "#6b7280",
      }),
      noOptionsMessage: (base: Record<string, unknown>) => ({
        ...base,
        color: "#6b7280",
      }),
      loadingMessage: (base: Record<string, unknown>) => ({
        ...base,
        color: "#6b7280",
      }),
      loadingIndicator: (base: Record<string, unknown>) => ({
        ...base,
        // Default DotLoader uses currentColor which inherits the muted control
        // text — invisible against the white input. Brand-blue makes it stand
        // out so users know a search is in flight.
        color: "#2563eb",
        fontSize: "8px",
      }),
    },
  }

  // Form mode: wrap in Controller
  if (name && control) {
    return (
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <AsyncSelect<AssetOption>
            {...sharedProps}
            cacheOptions={cacheOptions}
            defaultOptions={defaultOptions}
            loadOptions={loadOptions}
            {...field}
            onChange={(selected: AssetOption | null) => {
              handleChange(selected)
              field.onChange(selected?.symbol || selected?.value || "")
            }}
            value={
              field.value
                ? lastSelectedRef.current?.symbol === field.value
                  ? lastSelectedRef.current
                  : {
                      value: field.value,
                      label: stripOwnerPrefix(field.value),
                      symbol: field.value,
                    }
                : defaultValue
                  ? {
                      value: defaultValue,
                      label: stripOwnerPrefix(defaultValue),
                      symbol: defaultValue,
                    }
                  : null
            }
          />
        )}
      />
    )
  }

  if (extraOptions) {
    const extras = inputText ? extraOptions.optionsFor(inputText) : []
    return (
      <AsyncSelectWithLeading
        {...sharedProps}
        cacheOptions={cacheOptions}
        loadOptions={loadOptions}
        value={displayValue}
        leading={
          extras.length > 0
            ? [{ label: extraOptions.label, options: extras }]
            : []
        }
      />
    )
  }

  // Standalone mode: async search
  return (
    <AsyncSelect<AssetOption>
      {...sharedProps}
      cacheOptions={cacheOptions}
      loadOptions={loadOptions}
      value={displayValue}
    />
  )
}
