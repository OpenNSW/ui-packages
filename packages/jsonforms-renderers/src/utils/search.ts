import { Resolve } from '@jsonforms/core'
import type { SearchOption } from '../contexts/SearchServiceContext'
import { renderTemplate } from './template'

export type SearchSelectMode = 'small-list' | 'large-searchable-list' | 'large-paginated-list'

export interface XSearchOptions {
  service: string
  mode?: SearchSelectMode
  // fixed extra arguments forwarded to the service's search/resolve calls — lets one registered service back
  // several fields hitting the same endpoint with different filters (e.g. category: 'books' vs category: 'movies')
  params?: Record<string, unknown>
  // sibling property name (sent as params.parent), or param-key → sibling property for several live filters
  dependsOn?: string | Record<string, string>
  // `{id}` / `{name}` string used as the dropdown / selected label. Required —
  // a missing or empty value shows a config error instead of falling back to `name`.
  displayTemplate: string
}

function dependsOnConst(raw: unknown): string | undefined {
  if (typeof raw === 'string' && raw.length > 0) return raw
  if (raw && typeof raw === 'object' && typeof (raw as { value?: unknown }).value === 'string') {
    const v = (raw as { value: string }).value
    return v.length > 0 ? v : undefined
  }
  return undefined
}

// string form is the original one-sibling API: dependsOn: "commodity" → { parent: "commodity" }.
// An empty object means the map was declared but had no usable entries — still "configured",
// so the control gates forever instead of treating dependsOn as absent and fetching immediately.
export function dependsOnSpec(raw: XSearchOptions['dependsOn']): Record<string, string> | undefined {
  if (typeof raw === 'string') return raw.length > 0 ? { parent: raw } : undefined
  if (!raw || typeof raw !== 'object') return undefined

  const entries = Object.entries(raw)
  if (entries.length === 0) return undefined

  const spec: Record<string, string> = {}
  const dropped: string[] = []
  for (const [key, sibling] of entries) {
    if (typeof sibling === 'string' && sibling.length > 0) spec[key] = sibling
    else dropped.push(key)
  }
  if (dropped.length > 0) {
    console.warn(`x-search.dependsOn: ignoring invalid entries [${dropped.join(', ')}]`)
  }
  if (Object.keys(spec).length === 0) {
    console.warn('x-search.dependsOn: map has no valid entries; search will not fetch until fixed')
    return {}
  }
  return spec
}

// Same Resolve.data / parentPath convention as resolveComputedInputs, but keeps per-key
// unset values (compute short-circuits the whole map) and unwraps search-select { value, label }.
export function resolveDependsOnValues(
  spec: Record<string, string>,
  data: unknown,
  parentPath: string,
): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {}
  for (const [paramKey, siblingProp] of Object.entries(spec)) {
    values[paramKey] = dependsOnConst(Resolve.data(data, parentPath ? `${parentPath}.${siblingProp}` : siblingProp))
  }
  return values
}

// shape of `data` for an object-typed `x-search` field (`type: "object"`); string-typed fields keep `data` as the raw id
export interface SearchSelectValue {
  value: string
  label?: string
}

export function asSearchSelectValue(raw: unknown): SearchSelectValue | undefined {
  if (typeof raw === 'string' && raw.length > 0) return { value: raw }
  if (raw && typeof raw === 'object' && typeof (raw as SearchSelectValue).value === 'string') {
    const v = raw as SearchSelectValue
    return { value: v.value, label: v.label }
  }
  return undefined
}

export function presentOption(option: SearchOption, displayTemplate: string): SearchOption {
  // configError already blocks the dropdown; skip interpolation so resolve
  // cannot blank a selected label when the schema forgot the key.
  if (!displayTemplate) return option
  return { ...option, name: renderTemplate(displayTemplate, option) }
}
