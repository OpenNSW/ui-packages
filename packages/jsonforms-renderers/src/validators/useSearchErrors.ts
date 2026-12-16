import type { JsonSchema, Translator } from '@jsonforms/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchServices, type SearchOption, type SearchServiceRegistry } from '../contexts/searchServices'
import { searchText } from '../utils/messages'
import { presentOption } from '../utils/search'
import { findSearchFields, type SearchField } from './searchFields'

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
  /**
   * Tries every failed lookup again, for a host to call from a Retry button or
   * before submitting. A `lookupFailed` error stays shown until the new answer.
   */
  retry: () => void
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
const NO_ERRORS: SearchValueError[] = []

// Compared by content: a host may build its schema afresh on each render, and
// the field's schema carries the x-error-message an app shows in place of `message`.
const sameError = (a: SearchValueError, b: SearchValueError) =>
  a.instancePath === b.instancePath &&
  a.schemaPath === b.schemaPath &&
  a.params.reason === b.params.reason &&
  a.message === b.message &&
  JSON.stringify(a.data) === JSON.stringify(b.data) &&
  JSON.stringify(a.parentSchema) === JSON.stringify(b.parentSchema)

const sameErrors = (a: SearchValueError[], b: SearchValueError[]) =>
  a.length === b.length && a.every((error, i) => sameError(error, b[i]))

const lookupKey = (field: SearchField, value: string) => JSON.stringify([field.service, value, field.params ?? null])

/**
 * What the answers so far say about a field: why it's invalid, if it is, and
 * whether any of its values is still unanswered. The two are independent: a
 * multi-select can hold one unknown value and one still being looked up.
 */
function checkField(
  field: SearchField,
  results: ReadonlyMap<string, Lookup>,
): { reason?: SearchErrorReason; pending: boolean } {
  let notFound = false
  let failed = false
  let pending = false
  for (const { value, label } of field.values) {
    const result = results.get(lookupKey(field, value))
    if (!result) pending = true
    else if (result.status === 'missing') notFound = true
    else if (result.status === 'failed') failed = true
    else if (field.objectMode && label && field.displayTemplate) {
      if (label !== presentOption(result.option, field.displayTemplate).name) notFound = true
    }
  }
  return { reason: notFound ? 'notFound' : failed ? 'lookupFailed' : undefined, pending }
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
 *   changes, when the browser comes back online, or when the host calls
 *   `retry`.
 * - The service isn't registered, or has no `resolve`: not checked.
 *
 * Answers are kept per service, value and params, so a value is looked up once
 * however often the form changes. Call it inside the SearchServiceProvider the
 * form's controls use.
 *
 * Pass the data object the form holds, and a new one only when the form
 * changes. A change is told by the object, not its content: data built afresh
 * on each render, such as `{ ...data }`, counts as a change every render, so a
 * failed lookup is retried on every render while the service fails.
 *
 * `errors` is the same array from one render to the next until the errors
 * change, so JSON Forms, which reloads its `data` prop whenever
 * `additionalErrors` changes, doesn't reload on every edit.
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
  // The `data` each value was last looked up for. A failed lookup is tried
  // again only once `data` has changed since: not each time an answer lands,
  // and not each time the host passes a new but identical schema.
  const triedFor = useRef(new Map<string, unknown>())
  const current = useRef(services)
  // Counts calls to `retry`, so the effect below runs again after each.
  const [retries, setRetries] = useState(0)

  const retry = useCallback(() => {
    // Forgetting what each value was tried for lets every failed lookup run again.
    triedFor.current = new Map()
    setRetries((n) => n + 1)
  }, [])

  // A lookup that failed while the network was down is tried again once it's back.
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [retry])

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
        if (known && triedFor.current.get(key) === data) continue
        triedFor.current.set(key, data)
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
            // An answer from a registry that has since been replaced is dropped, and so is
            // one from an earlier time this same registry was in use: each replaces the set.
            if (current.current !== services || inFlight.current !== pending) return
            setAnswers((prev) => {
              const next = new Map(prev.services === services ? prev.results : NO_RESULTS)
              next.set(key, result)
              return { services, results: next }
            })
          })
      }
    }
  }, [fields, services, results, data, retries])

  const checked = useMemo(() => {
    const errors: SearchValueError[] = []
    let pending = false
    for (const field of fields) {
      if (!services?.[field.service]?.resolve) continue
      const { reason, pending: unanswered } = checkField(field, results)
      if (unanswered) pending = true
      if (reason) {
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

  // The errors last returned, kept while new ones read the same.
  const [shown, setShown] = useState<SearchValueError[]>(NO_ERRORS)
  const unchanged = sameErrors(shown, checked.errors)
  if (!unchanged) setShown(checked.errors)

  return { errors: unchanged ? shown : checked.errors, pending: checked.pending, retry }
}
