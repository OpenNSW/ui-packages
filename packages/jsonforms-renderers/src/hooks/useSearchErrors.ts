import type { JsonSchema, Translator } from '@jsonforms/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchServices, type SearchOption, type SearchServiceRegistry } from '../contexts/SearchServiceContext'
import { searchText } from '../utils/messages'
import { presentOption } from '../utils/search'
import { findSearchFields, type SearchField } from '../utils/searchFields'

/**
 * An `x-search` field whose value its search service doesn't know, shaped like
 * an AJV error so JSON Forms shows it on the field when it's passed in
 * `additionalErrors`.
 */
export interface SearchValueError {
  instancePath: string
  /** Ends in the `x-search` keyword, so the field's `x-error-message` replaces `message` in `schemaErrorMessage`. */
  schemaPath: string
  keyword: 'x-search'
  /**
   * `notFound`: the service doesn't return the value, or, in object mode, the
   * stored label isn't the option's name. `lookupFailed`: `resolve` threw, so
   * the value couldn't be checked.
   */
  params: { reason: SearchErrorReason }
  message: string
  parentSchema: JsonSchema
  data: unknown
}

export type SearchErrorReason = 'notFound' | 'lookupFailed'

export interface SearchErrors {
  errors: SearchValueError[]
  /** True while a value hasn't been checked yet. The form isn't known to be valid until it's false. */
  pending: boolean
}

export interface UseSearchErrorsOptions {
  /** The form's JSON Forms translator, to word the errors (`search.notFound`, `search.notFoundMulti`, `search.lookupFailed`). */
  translate?: Translator
}

type Lookup = { status: 'found'; option: SearchOption } | { status: 'missing' } | { status: 'failed' }

/** Answers so far, from one registry: another registry may answer differently. */
interface Answers {
  services: SearchServiceRegistry | null
  results: ReadonlyMap<string, Lookup>
}

const NO_RESULTS: ReadonlyMap<string, Lookup> = new Map()

const lookupKey = (field: SearchField, value: string) => JSON.stringify([field.service, value, field.params ?? null])

function reasonFor(
  field: SearchField,
  results: ReadonlyMap<string, Lookup>,
): SearchErrorReason | 'pending' | undefined {
  let reason: SearchErrorReason | undefined
  let pending = false
  for (const { value, label } of field.values) {
    const result = results.get(lookupKey(field, value))
    if (!result) pending = true
    else if (result.status === 'missing') return 'notFound'
    else if (result.status === 'failed') reason = 'lookupFailed'
    else if (field.objectMode && label && field.displayTemplate) {
      if (label !== presentOption(result.option, field.displayTemplate).name) return 'notFound'
    }
  }
  return reason ?? (pending ? 'pending' : undefined)
}

/**
 * Checks every `x-search` value in `data` with its field's own service, and
 * reports the ones the service doesn't know. Schema validation can't do this:
 * an `x-search` field's options come from the service, not from the schema.
 *
 * Pass `errors` to JSON Forms as `additionalErrors`, and treat the form as
 * invalid while there are any or while `pending` is true. A field is checked
 * by calling its service's `resolve` with the params SearchSelectControl uses,
 * `dependsOn` values included:
 *
 * - `resolve` returns nothing: `notFound`.
 * - Object mode, and the stored label isn't the option's name as
 *   `displayTemplate` presents it: `notFound`.
 * - `resolve` throws: `lookupFailed`. It's tried again the next time `data`
 *   changes.
 * - The service isn't registered, or has no `resolve`: not checked.
 *
 * Answers are kept per service, value and params, so a value is looked up once
 * however often the form changes. Call it inside the SearchServiceProvider the
 * form's controls use.
 */
export function useSearchErrors(
  schema: JsonSchema | undefined,
  data: unknown,
  { translate }: UseSearchErrorsOptions = {},
): SearchErrors {
  const services = useSearchServices()
  const fields = useMemo(() => (schema ? findSearchFields(schema, data) : []), [schema, data])
  const [answers, setAnswers] = useState<Answers>(() => ({ services, results: new Map() }))
  const results = answers.services === services ? answers.results : NO_RESULTS
  // Lookups started and not yet answered, so a value isn't looked up twice at once.
  const inFlight = useRef(new Set<string>())
  // The `fields` each value was last looked up for. A failed lookup is tried
  // again only once `data` has changed since, not each time an answer lands.
  const triedFor = useRef(new Map<string, SearchField[]>())
  const current = useRef(services)

  useEffect(() => {
    if (current.current !== services) {
      current.current = services
      inFlight.current = new Set()
      triedFor.current = new Map()
    }
    for (const field of fields) {
      const service = services?.[field.service]
      if (!service?.resolve) continue
      const resolve = service.resolve.bind(service)
      for (const { value } of field.values) {
        const key = lookupKey(field, value)
        if (inFlight.current.has(key)) continue
        const known = results.get(key)
        if (known && known.status !== 'failed') continue
        // A failed lookup is tried again after a change; its error stays shown until the new answer.
        if (known && triedFor.current.get(key) === fields) continue
        triedFor.current.set(key, fields)
        const pending = inFlight.current
        pending.add(key)
        void Promise.resolve()
          .then(() => resolve(value, field.params))
          .then(
            (option): Lookup => (option ? { status: 'found', option } : { status: 'missing' }),
            (): Lookup => ({ status: 'failed' }),
          )
          .then((result) => {
            pending.delete(key)
            // An answer from a registry that has since been replaced is dropped.
            if (current.current !== services) return
            setAnswers((prev) => {
              const next = new Map(prev.services === services ? prev.results : NO_RESULTS)
              next.set(key, result)
              return { services, results: next }
            })
          })
      }
    }
  }, [fields, services, results])

  return useMemo(() => {
    const errors: SearchValueError[] = []
    let pending = false
    for (const field of fields) {
      if (!services?.[field.service]?.resolve) continue
      const reason = reasonFor(field, results)
      if (reason === 'pending') pending = true
      else if (reason) {
        const multi = field.schema.type === 'array'
        errors.push({
          instancePath: field.instancePath,
          schemaPath: field.schemaPath,
          keyword: 'x-search',
          params: { reason },
          message: searchText(translate, reason === 'notFound' && multi ? 'notFoundMulti' : reason),
          parentSchema: field.schema,
          data: multi ? field.values : field.values[0],
        })
      }
    }
    return { errors, pending }
  }, [fields, services, results, translate])
}
