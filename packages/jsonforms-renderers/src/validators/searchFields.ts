import type { JsonSchema } from '@jsonforms/core'
import { searchSelectTargetSchema } from '../renderers/SearchSelectControlTester'
import {
  asSearchSelectValue,
  dependsOnSpec,
  resolveDependsOnValues,
  type SearchSelectValue,
  type XSearchOptions,
} from '../utils/search'

/** An `x-search` field that holds a value, as `useSearchErrors` checks it. */
export interface SearchField {
  /** The field's data path, dot-joined, as JSON Forms writes it: `items.0.country`. */
  path: string
  /** The field's location as AJV reports it, a JSON Pointer: `/items/0/country`. */
  instancePath: string
  /** AJV-style path to the `x-search` keyword: `#/properties/items/items/properties/country/x-search`. */
  schemaPath: string
  /** The field's own schema: the array for a multi-select, otherwise the node that carries `x-search`. */
  schema: JsonSchema
  service: string
  /**
   * What `resolve` receives: `x-search.params` with the current `dependsOn`
   * values, merged as SearchSelectControl merges them. A parent that isn't set
   * yet is left out, replacing a fixed param of the same name as it does in the
   * control, so the value is checked without that filter.
   */
  params: Record<string, unknown> | undefined
  displayTemplate: string
  /** Stores `{ value, label }` rather than the bare value. */
  objectMode: boolean
  /** Every value the field holds: one for a single select, one per item for a multi-select. */
  values: SearchSelectValue[]
}

type SchemaNode = JsonSchema & Record<string, unknown>

// Subschemas that describe the same data as their parent, so a field declared
// in one of them sits at the same place in the data. In the order JSON Forms
// searches them to resolve a control's scope, so where a field is declared in
// more than one, the check reads the declaration the control renders.
const SAME_DATA_KEYWORDS = ['oneOf', 'allOf', 'anyOf', 'then', 'else'] as const

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

// RFC 6901 escaping, then percent-encoding: how AJV writes each token of a path.
const pointerToken = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1')
const fragmentToken = (segment: string) => encodeURIComponent(pointerToken(segment))

// An empty value, such as { value: "", label: "" }, is no selection, as it is to the control.
const selected = (v: SearchSelectValue | undefined): v is SearchSelectValue => v !== undefined && v.value !== ''

function fieldValues(schema: SchemaNode, data: unknown, objectMode: boolean): SearchSelectValue[] {
  if (schema.type === 'array') {
    if (!Array.isArray(data)) return []
    return data.map(asSearchSelectValue).filter(selected)
  }
  const one = asSearchSelectValue(objectMode ? data : typeof data === 'string' ? data : undefined)
  return selected(one) ? [one] : []
}

function fieldParams(xSearch: XSearchOptions, rootData: unknown, dataSegments: string[]) {
  const spec = dependsOnSpec(xSearch.dependsOn)
  if (!spec) return xSearch.params
  const parentPath = dataSegments.slice(0, -1).join('.')
  const merged: Record<string, unknown> = {
    ...xSearch.params,
    ...resolveDependsOnValues(spec, rootData, parentPath),
  }
  return Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined))
}

/**
 * Every `x-search` field in `data` that holds a value, read the way
 * SearchSelectControl reads it.
 *
 * Fields are found through `properties` and array `items`, and through
 * `oneOf`, `allOf`, `anyOf`, `then` and `else`, which describe the same data
 * as the node they sit on, searched in that order as JSON Forms does. A `$ref`
 * isn't followed.
 *
 * A field is the first schema JSON Forms resolves for its path: the first one
 * declared there through `properties` or `items`. Where that one has no
 * `x-search`, the control is not a search select, so an `x-search` declared
 * at the same path later, or in a combinator on the field itself, is not
 * checked. Nothing below a search field is a field of its own: a
 * multi-select's items belong to its control, wherever they are declared again.
 */
export function findSearchFields(schema: JsonSchema, data: unknown): SearchField[] {
  const fields = new Map<string, SearchField>()
  // The data paths a schema has been declared at, by instancePath: a property
  // named "a.b" and a nested a → b share a dot path but not this.
  const declared = new Set<string>()
  // The paths a search field sits at, with or without a value. What's below
  // one belongs to the field's control, as a multi-select's items do, so
  // another declaration there doesn't make a field of its own.
  const searchPaths = new Set<string>()

  // `declares` is true for a node reached through `properties` or `items`,
  // false for one reached through a combinator, which only adds to the node
  // declared at the same path.
  const visit = (
    node: unknown,
    value: unknown,
    dataSegments: string[],
    schemaSegments: string[],
    declares: boolean,
  ) => {
    if (!isObject(node)) return
    const schemaNode = node as SchemaNode
    const instancePath = dataSegments.map((s) => `/${pointerToken(s)}`).join('')
    if (searchPaths.has(instancePath)) return
    const resolved = declares && !declared.has(instancePath)
    if (declares) declared.add(instancePath)

    const target = searchSelectTargetSchema(schemaNode) as SchemaNode | undefined
    if (resolved && target && (target.type === 'string' || target.type === 'object')) {
      searchPaths.add(instancePath)
      const path = dataSegments.join('.')
      const objectMode = target.type === 'object'
      const values = fieldValues(schemaNode, value, objectMode)
      if (values.length === 0) return
      const xSearch = target['x-search'] as XSearchOptions
      const targetSegments = target === schemaNode ? schemaSegments : [...schemaSegments, 'items']
      fields.set(instancePath, {
        path,
        instancePath,
        schemaPath: ['#', ...targetSegments.map(fragmentToken), 'x-search'].join('/'),
        schema: schemaNode,
        service: xSearch.service,
        params: fieldParams(xSearch, data, dataSegments),
        displayTemplate: typeof xSearch.displayTemplate === 'string' ? xSearch.displayTemplate : '',
        objectMode,
        values,
      })
      return
    }

    if (isObject(schemaNode.properties) && isObject(value)) {
      for (const [key, child] of Object.entries(schemaNode.properties)) {
        visit(child, value[key], [...dataSegments, key], [...schemaSegments, 'properties', key], true)
      }
    }
    if (isObject(schemaNode.items) && Array.isArray(value)) {
      value.forEach((item, index) =>
        visit(schemaNode.items, item, [...dataSegments, String(index)], [...schemaSegments, 'items'], true),
      )
    }
    for (const keyword of SAME_DATA_KEYWORDS) {
      const sub = schemaNode[keyword]
      if (Array.isArray(sub)) {
        sub.forEach((child, index) =>
          visit(child, value, dataSegments, [...schemaSegments, keyword, String(index)], false),
        )
      } else {
        visit(sub, value, dataSegments, [...schemaSegments, keyword], false)
      }
    }
  }

  visit(schema, data, [], [], true)
  return [...fields.values()]
}
