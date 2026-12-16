// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { JsonForms } from '@jsonforms/react'
import { defaultErrorTranslator, type ErrorTranslator, type JsonSchema, type Translator } from '@jsonforms/core'
import { Theme } from '@radix-ui/themes'
import { SearchServiceProvider } from '../contexts/SearchServiceContext'
import type { SearchOption, SearchService, SearchServiceRegistry } from '../contexts/searchServices'
import { radixRenderers } from '../renderers'
import { schemaErrorMessage } from '../utils/schemaErrorMessage'
import { SEARCH_MESSAGES } from '../utils/messages'
import { useSearchErrors } from './useSearchErrors'

afterEach(cleanup)

const COUNTRIES: SearchOption[] = [
  { id: 'LK', name: 'Sri Lanka' },
  { id: 'IN', name: 'India' },
]

const countries = (): SearchService & { resolve: ReturnType<typeof vi.fn> } => ({
  search: () => Promise.resolve({ options: COUNTRIES }),
  resolve: vi.fn((value: string) => Promise.resolve(COUNTRIES.find((c) => c.id === value))),
})

const field = (type: 'string' | 'object', extra: Record<string, unknown> = {}) => ({
  type,
  title: 'Country',
  'x-search': { service: 'countries', displayTemplate: '{name}', ...extra },
})

const schemaOf = (properties: Record<string, unknown>) => ({ type: 'object', properties }) as unknown as JsonSchema

function setup(services: SearchServiceRegistry, schema: JsonSchema, data: unknown) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SearchServiceProvider services={services}>{children}</SearchServiceProvider>
  )
  return renderHook(({ data }: { data: unknown }) => useSearchErrors(schema, data), {
    wrapper,
    initialProps: { data },
  })
}

describe('useSearchErrors', () => {
  it('reports nothing for a value the service knows, and is pending until it answers', async () => {
    const services = { countries: countries() }
    const { result } = setup(services, schemaOf({ country: field('string') }), { country: 'LK' })
    expect(result.current).toMatchObject({ errors: [], pending: true })
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.errors).toEqual([])
  })

  it('reports a value the service does not know, shaped as an AJV error on the field', async () => {
    const schema = schemaOf({ country: field('string') })
    const { result } = setup({ countries: countries() }, schema, { country: 'XX' })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    expect(result.current.pending).toBe(false)
    expect(result.current.errors[0]).toEqual({
      instancePath: '/country',
      schemaPath: '#/properties/country/x-search',
      keyword: 'x-search',
      params: { reason: 'notFound' },
      message: SEARCH_MESSAGES.notFound,
      parentSchema: (schema.properties as Record<string, unknown>).country,
      data: { value: 'XX' },
    })
  })

  it('passes x-search.params and the dependsOn values to resolve', async () => {
    const service = countries()
    const schema = schemaOf({
      region: { type: 'string' },
      country: field('string', { params: { kind: 'sea' }, dependsOn: 'region' }),
    })
    setup({ countries: service }, schema, { region: 'south', country: 'LK' })
    await waitFor(() => expect(service.resolve).toHaveBeenCalledWith('LK', { kind: 'sea', parent: 'south' }))
  })

  it('reports a value outside its dependsOn scope when resolve applies the params', async () => {
    const service = countries()
    service.resolve.mockImplementation((value: string, params?: Record<string, unknown>) =>
      Promise.resolve(params?.parent === 'europe' ? undefined : COUNTRIES.find((c) => c.id === value)),
    )
    const schema = schemaOf({ region: { type: 'string' }, country: field('string', { dependsOn: 'region' }) })
    const { result } = setup({ countries: service }, schema, { region: 'europe', country: 'LK' })
    await waitFor(() => expect(result.current.errors.map((e) => e.params.reason)).toEqual(['notFound']))
  })

  it('looks a value up again when its dependsOn parent changes', async () => {
    const service = countries()
    service.resolve.mockImplementation((value: string, params?: Record<string, unknown>) =>
      Promise.resolve(params?.parent === 'europe' ? undefined : COUNTRIES.find((c) => c.id === value)),
    )
    const schema = schemaOf({ region: { type: 'string' }, country: field('string', { dependsOn: 'region' }) })
    const { result, rerender } = setup({ countries: service }, schema, { region: 'asia', country: 'LK' })
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.errors).toEqual([])

    rerender({ data: { region: 'europe', country: 'LK' } })
    await waitFor(() => expect(result.current.errors.map((e) => e.params.reason)).toEqual(['notFound']))
    expect(service.resolve).toHaveBeenLastCalledWith('LK', { parent: 'europe' })
  })

  it('stays pending for an unanswered value while another value of the field is already an error', async () => {
    let answerLK: (option: SearchOption | undefined) => void = () => {}
    const service = countries()
    service.resolve.mockImplementation((value: string) =>
      value === 'LK' ? new Promise((resolve) => (answerLK = resolve)) : Promise.resolve(undefined),
    )
    const schema = schemaOf({ countries: { type: 'array', items: field('string') } })
    const { result } = setup({ countries: service }, schema, { countries: ['XX', 'LK'] })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    expect(result.current.pending).toBe(true)

    act(() => answerLK(COUNTRIES[0]))
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.errors.map((e) => e.params.reason)).toEqual(['notFound'])
  })

  describe('object mode', () => {
    const schema = schemaOf({ country: field('object', { displayTemplate: '{id} - {name}' }) })

    it('accepts a label that is the option as displayTemplate presents it', async () => {
      const { result } = setup({ countries: countries() }, schema, {
        country: { value: 'LK', label: 'LK - Sri Lanka' },
      })
      await waitFor(() => expect(result.current.pending).toBe(false))
      expect(result.current.errors).toEqual([])
    })

    it('reports a label that differs from the option, even only in case', async () => {
      const { result } = setup({ countries: countries() }, schema, {
        country: { value: 'LK', label: 'LK - Sri lanka' },
      })
      await waitFor(() => expect(result.current.errors.map((e) => e.params.reason)).toEqual(['notFound']))
    })

    it('checks only the value when no label is stored', async () => {
      const { result } = setup({ countries: countries() }, schema, { country: { value: 'LK' } })
      await waitFor(() => expect(result.current.pending).toBe(false))
      expect(result.current.errors).toEqual([])
    })
  })

  it('reports a multi-select once, at the array, when any item is unknown', async () => {
    const schema = schemaOf({ countries: { type: 'array', items: field('string') } })
    const { result } = setup({ countries: countries() }, schema, { countries: ['LK', 'XX', 'IN'] })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    expect(result.current.errors[0]).toMatchObject({
      instancePath: '/countries',
      schemaPath: '#/properties/countries/items/x-search',
      params: { reason: 'notFound' },
      message: SEARCH_MESSAGES.notFoundMulti,
      data: [{ value: 'LK' }, { value: 'XX' }, { value: 'IN' }],
    })
  })

  it('keeps the lookupFailed message on a multi-select', async () => {
    const service = countries()
    service.resolve.mockRejectedValue(new Error('offline'))
    const schema = schemaOf({ countries: { type: 'array', items: field('string') } })
    const { result } = setup({ countries: service }, schema, { countries: ['LK'] })
    await waitFor(() => expect(result.current.errors[0]?.message).toBe(SEARCH_MESSAGES.lookupFailed))
  })

  it('reports each array row at its own path', async () => {
    const schema = schemaOf({
      rows: { type: 'array', items: { type: 'object', properties: { country: field('string') } } },
    })
    const { result } = setup({ countries: countries() }, schema, { rows: [{ country: 'LK' }, { country: 'XX' }] })
    await waitFor(() => expect(result.current.errors.map((e) => e.instancePath)).toEqual(['/rows/1/country']))
  })

  describe('a lookup that fails', () => {
    it('reports lookupFailed, for a rejected or a thrown error', async () => {
      const rejecting = countries()
      rejecting.resolve.mockRejectedValue(new Error('offline'))
      const throwing = countries()
      throwing.resolve.mockImplementation(() => {
        throw new Error('offline')
      })
      for (const service of [rejecting, throwing]) {
        const { result } = setup({ countries: service }, schemaOf({ country: field('string') }), { country: 'LK' })
        await waitFor(() => expect(result.current.errors.map((e) => e.params.reason)).toEqual(['lookupFailed']))
        expect(result.current.errors[0].message).toBe(SEARCH_MESSAGES.lookupFailed)
        expect(result.current.pending).toBe(false)
      }
    })

    it('tries again once the data changes, not each time an answer lands', async () => {
      const service = countries()
      service.resolve.mockRejectedValueOnce(new Error('offline'))
      const schema = schemaOf({ country: field('string'), note: { type: 'string' } })
      const { result, rerender } = setup({ countries: service }, schema, { country: 'LK' })
      await waitFor(() => expect(result.current.errors).toHaveLength(1))
      // Let any further answer land: none must start another lookup.
      await act(() => Promise.resolve())
      expect(service.resolve).toHaveBeenCalledTimes(1)

      rerender({ data: { country: 'LK', note: 'typed' } })
      // The earlier error stays shown until the new answer.
      expect(result.current.errors).toHaveLength(1)
      await waitFor(() => expect(result.current.errors).toEqual([]))
      expect(service.resolve).toHaveBeenCalledTimes(2)
    })

    it('tries again when the browser comes back online, without an edit', async () => {
      const service = countries()
      service.resolve.mockRejectedValueOnce(new Error('offline'))
      const { result } = setup({ countries: service }, schemaOf({ country: field('string') }), { country: 'LK' })
      await waitFor(() => expect(result.current.errors).toHaveLength(1))

      act(() => {
        window.dispatchEvent(new Event('online'))
      })
      await waitFor(() => expect(result.current.errors).toEqual([]))
      expect(service.resolve).toHaveBeenCalledTimes(2)
    })

    it('tries again when the host calls retry, and only the lookups that failed', async () => {
      const service = countries()
      service.resolve.mockImplementation((value: string) =>
        value === 'IN' ? Promise.reject(new Error('down')) : Promise.resolve(COUNTRIES.find((c) => c.id === value)),
      )
      const schema = schemaOf({ a: field('string'), b: field('string') })
      const { result } = setup({ countries: service }, schema, { a: 'LK', b: 'IN' })
      await waitFor(() => expect(result.current.errors.map((e) => e.instancePath)).toEqual(['/b']))
      expect(service.resolve).toHaveBeenCalledTimes(2)

      service.resolve.mockImplementation((value: string) => Promise.resolve(COUNTRIES.find((c) => c.id === value)))
      const retry = result.current.retry
      act(() => retry())
      // The error stays shown until the new answer.
      expect(result.current.errors).toHaveLength(1)
      await waitFor(() => expect(result.current.errors).toEqual([]))
      expect(service.resolve).toHaveBeenCalledTimes(3)
      expect(service.resolve).toHaveBeenLastCalledWith('IN', undefined)
      // The same function every render, so a host can pass it on without causing renders.
      expect(result.current.retry).toBe(retry)
    })
  })

  it('returns the same errors array until the errors change, so JSON Forms does not reload on each edit', async () => {
    const schema = schemaOf({ country: field('string'), note: { type: 'string' } })
    const { result, rerender } = setup({ countries: countries() }, schema, { country: 'LK' })
    await waitFor(() => expect(result.current.pending).toBe(false))
    const none = result.current.errors
    rerender({ data: { country: 'LK', note: 'a' } })
    expect(result.current.errors).toBe(none)

    rerender({ data: { country: 'XX', note: 'a' } })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    const one = result.current.errors
    expect(one).not.toBe(none)
    rerender({ data: { country: 'XX', note: 'ab' } })
    expect(result.current.errors).toBe(one)
  })

  it('does not retry a failed lookup when only the schema object is new', async () => {
    const service = countries()
    service.resolve.mockRejectedValue(new Error('offline'))
    const data = { country: 'LK' }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SearchServiceProvider services={{ countries: service }}>{children}</SearchServiceProvider>
    )
    // A host that builds its schema while rendering hands the hook a new object every time.
    const { result } = renderHook(() => useSearchErrors(schemaOf({ country: field('string') }), data), { wrapper })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(service.resolve).toHaveBeenCalledTimes(1)
  })

  it('drops an answer from an earlier time the same registry was in use', async () => {
    let answerFirst: (option: SearchOption | undefined) => void = () => {}
    const first = countries()
    first.resolve.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
    const registryA = { countries: first }
    const registryB = { countries: countries() }
    const schema = schemaOf({ country: field('string') })
    const seen: { current?: ReturnType<typeof useSearchErrors> } = {}
    function Probe() {
      seen.current = useSearchErrors(schema, { country: 'LK' })
      return null
    }
    const view = (services: SearchServiceRegistry) => (
      <SearchServiceProvider services={services}>
        <Probe />
      </SearchServiceProvider>
    )
    const { rerender } = render(view(registryA))
    rerender(view(registryB))
    rerender(view(registryA))
    // The lookup made the second time A is in use answers first: LK is valid.
    await waitFor(() => expect(seen.current?.pending).toBe(false))
    expect(seen.current?.errors).toEqual([])
    // The first one answers late, and says otherwise. It's dropped.
    act(() => answerFirst(undefined))
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(seen.current?.errors).toEqual([])
    expect(first.resolve).toHaveBeenCalledTimes(2)
  })

  it('does not check a field whose service is not registered or has no resolve', () => {
    const schema = schemaOf({ a: field('string'), b: { ...field('string'), 'x-search': { service: 'nowhere' } } })
    const { result } = setup({ countries: { search: () => Promise.resolve({ options: [] }) } }, schema, {
      a: 'XX',
      b: 'XX',
    })
    expect(result.current).toMatchObject({ errors: [], pending: false })
  })

  it('looks a value up once however often the data changes', async () => {
    const service = countries()
    const schema = schemaOf({ country: field('string'), note: { type: 'string' } })
    const { result, rerender } = setup({ countries: service }, schema, { country: 'LK' })
    await waitFor(() => expect(result.current.pending).toBe(false))
    rerender({ data: { country: 'LK', note: 'a' } })
    rerender({ data: { country: 'LK', note: 'ab' } })
    expect(result.current.pending).toBe(false)
    expect(service.resolve).toHaveBeenCalledTimes(1)
  })

  it('checks a changed value afresh, pending until it answers', async () => {
    const { result, rerender } = setup({ countries: countries() }, schemaOf({ country: field('string') }), {
      country: 'XX',
    })
    await waitFor(() => expect(result.current.errors).toHaveLength(1))
    rerender({ data: { country: 'LK' } })
    expect(result.current).toMatchObject({ errors: [], pending: true })
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.errors).toEqual([])
  })

  it('words the errors through the translator it is given', async () => {
    const translate = ((id: string, fallback?: string) =>
      id === 'search.notFound' ? 'Kies een optie' : fallback) as Translator
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SearchServiceProvider services={{ countries: countries() }}>{children}</SearchServiceProvider>
    )
    const { result } = renderHook(
      () => useSearchErrors(schemaOf({ country: field('string') }), { country: 'XX' }, { translate }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.errors[0]?.message).toBe('Kies een optie'))
  })

  it('reports nothing without a schema or outside a SearchServiceProvider', () => {
    expect(renderHook(() => useSearchErrors(undefined, { country: 'XX' })).result.current).toMatchObject({
      errors: [],
      pending: false,
    })
    const schema = schemaOf({ country: field('string') })
    expect(renderHook(() => useSearchErrors(schema, { country: 'XX' })).result.current).toMatchObject({
      errors: [],
      pending: false,
    })
  })

  it('shows its error on the SearchSelect control when passed as additionalErrors, with x-error-message', async () => {
    const schema = schemaOf({ country: field('string', { mode: 'small-list' }) })
    ;(schema.properties as Record<string, Record<string, unknown>>).country['x-error-message'] =
      'Pick a listed country.'
    const translateError: ErrorTranslator = (error, translate, uischema) =>
      schemaErrorMessage(error, schema) ?? defaultErrorTranslator(error, translate, uischema)
    const services = { countries: countries() }

    function Form({ data }: { data: Record<string, unknown> }) {
      const { errors } = useSearchErrors(schema, data)
      return (
        <JsonForms
          schema={schema}
          uischema={{ type: 'Control', scope: '#/properties/country' } as never}
          data={data}
          renderers={radixRenderers}
          additionalErrors={errors as never}
          i18n={{ translateError }}
        />
      )
    }

    render(
      <Theme>
        <SearchServiceProvider services={services}>
          <Form data={{ country: 'XX' }} />
        </SearchServiceProvider>
      </Theme>,
    )
    expect(await screen.findByText('Pick a listed country.')).toBeTruthy()
  })
})
