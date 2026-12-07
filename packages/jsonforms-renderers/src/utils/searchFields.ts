import type { JsonSchema } from '@jsonforms/core'
import { searchSelectTargetSchema } from '../renderers/SearchSelectControlTester'
import {
  asSearchSelectValue,
  dependsOnSpec,
  resolveDependsOnValues,
  type SearchSelectValue,
  type XSearchOptions,
} from './search'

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
   * values, the same object SearchSelectControl builds. A parent that isn't set
   * yet is left out, so the value is checked without that filter.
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
// in one of them sits at the same place in the data.
const SAME_DATA_LISTS = ['allOf', 'anyOf', 'oneOf'] as const
const SAME_DATA_NODES = ['then', 'else'] as const

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

// RFC 6901 escaping, then percent-encoding: how AJV writes each token of a path.
const pointerToken = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1')
const fragmentToken = (segment: string) => encodeURIComponent(pointerToken(segment))

function fieldValues(schema: SchemaNode, data: unknown, objectMode: boolean): SearchSelectValue[] {
  if (schema.type === 'array') {
    if (!Array.isArray(data)) return []
    return data.map(asSearchSelectValue).filter((v): v is SearchSelectValue => v !== undefined)
  }
  const one = asSearchSelectValue(objectMode ? data : typeof data === 'string' ? data : undefined)
  return one ? [one] : []
}

function fieldParams(xSearch: XSearchOptions, rootData: unknown, dataSegments: string[]) {
  const spec = dependsOnSpec(xSearch.dependsOn)
  if (!spec) return xSearch.params
  const parentPath = dataSegments.slice(0, -1).join('.')
  const parents = Object.entries(resolveDependsOnValues(spec, rootData, parentPath)).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  )
  if (parents.length === 0) return xSearch.params
  return { ...xSearch.params, ...Object.fromEntries(parents) }
}

/**
 * Every `x-search` field in `data` that holds a value, read the way
 * SearchSelectControl reads it.
 *
 * Fields are found through `properties` and array `items`, and through
 * `then`, `else`, `allOf`, `anyOf` and `oneOf`, which describe the same data
 * as the node they sit on. A `$ref` isn't followed.
 */
export function findSearchFields(schema: JsonSchema, data: unknown): SearchField[] {
  const fields = new Map<string, SearchField>()

  const visit = (node: unknown, value: unknown, dataSegments: string[], schemaSegments: string[]) => {
    if (!isObject(node)) return
    const schemaNode = node as SchemaNode

    const target = searchSelectTargetSchema(schemaNode) as SchemaNode | undefined
    if (target && (target.type === 'string' || target.type === 'object')) {
      const path = dataSegments.join('.')
      if (fields.has(path)) return
      const objectMode = target.type === 'object'
      const values = fieldValues(schemaNode, value, objectMode)
      if (values.length === 0) return
      const xSearch = target['x-search'] as XSearchOptions
      const targetSegments = target === schemaNode ? schemaSegments : [...schemaSegments, 'items']
      fields.set(path, {
        path,
        instancePath: dataSegments.map((s) => `/${pointerToken(s)}`).join(''),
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
        visit(child, value[key], [...dataSegments, key], [...schemaSegments, 'properties', key])
      }
    }
    if (isObject(schemaNode.items) && Array.isArray(value)) {
      value.forEach((item, index) =>
        visit(schemaNode.items, item, [...dataSegments, String(index)], [...schemaSegments, 'items']),
      )
    }
    for (const keyword of SAME_DATA_NODES) {
      visit(schemaNode[keyword], value, dataSegments, [...schemaSegments, keyword])
    }
    for (const keyword of SAME_DATA_LISTS) {
      const list = schemaNode[keyword]
      if (Array.isArray(list)) {
        list.forEach((child, index) => visit(child, value, dataSegments, [...schemaSegments, keyword, String(index)]))
      }
    }
  }

  visit(schema, data, [], [])
  return [...fields.values()]
}
