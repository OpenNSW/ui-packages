import { createContext, useContext } from 'react'

export interface SearchOption {
  id: string
  name: string
}

export interface SearchResult {
  options: SearchOption[]
  nextCursor?: unknown // opaque pagination token — the control passes it back as `cursor` on "load more"; unknown intentionally so consumers don't need to inspect it
}

export interface SearchService {
  // `signal` aborts when the query changes or the dropdown closes — must be honored to avoid stale results
  // `params` carries the field's `x-search.params` (if any), letting one registered service back several fields that hit the same endpoint with different fixed filters
  search(args: {
    query: string
    cursor?: unknown
    signal: AbortSignal
    params?: Record<string, unknown>
  }): Promise<SearchResult>
  // `resolve` is optional — turns a single stored id to its display name for the selected option; if not provided, the control will use the raw id as the display name
  // `params` is the same object `search` receives, `dependsOn` values included: return undefined for a value outside that scope, so useSearchErrors reports it
  resolve?(value: string, params?: Record<string, unknown>): Promise<SearchOption | undefined>
}

export type SearchServiceRegistry = Record<string, SearchService>

/** The search services a form's `x-search` fields use, given by SearchServiceProvider. */
export const SearchServiceContext = createContext<SearchServiceRegistry | null>(null)

/** Every registered service, or null outside a SearchServiceProvider. */
export function useSearchServices(): SearchServiceRegistry | null {
  return useContext(SearchServiceContext)
}

export function useSearchService(name: string | undefined): SearchService | null {
  const registry = useContext(SearchServiceContext)
  if (!registry || !name) return null
  return registry[name] ?? null
}
