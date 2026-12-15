import { describe, expect, it } from 'vitest'
import type { JsonSchema } from '@jsonforms/core'
import { findSearchFields } from './searchFields'

const country = {
  type: 'string',
  'x-search': { service: 'countries', displayTemplate: '{name}', params: { region: 'south' } },
}

const schemaOf = (properties: Record<string, unknown>) => ({ type: 'object', properties }) as unknown as JsonSchema

describe('findSearchFields', () => {
  it('finds a string-mode field with its paths, service and params', () => {
    const [field, ...rest] = findSearchFields(schemaOf({ country }), { country: 'LK' })
    expect(rest).toEqual([])
    expect(field).toMatchObject({
      path: 'country',
      instancePath: '/country',
      schemaPath: '#/properties/country/x-search',
      service: 'countries',
      params: { region: 'south' },
      displayTemplate: '{name}',
      objectMode: false,
      values: [{ value: 'LK' }],
    })
    expect(field.schema).toBe(country)
  })

  it('reads an object-mode field as value and label', () => {
    const schema = schemaOf({ country: { ...country, type: 'object' } })
    const [field] = findSearchFields(schema, { country: { value: 'LK', label: 'Sri Lanka' } })
    expect(field.objectMode).toBe(true)
    expect(field.values).toEqual([{ value: 'LK', label: 'Sri Lanka' }])
  })

  it('reads every item of a multi-select, with x-search on its items', () => {
    const countries = { type: 'array', items: country }
    const [field] = findSearchFields(schemaOf({ countries }), { countries: ['LK', 'IN', ''] })
    expect(field).toMatchObject({
      path: 'countries',
      instancePath: '/countries',
      schemaPath: '#/properties/countries/items/x-search',
      values: [{ value: 'LK' }, { value: 'IN' }],
    })
    expect(field.schema).toBe(countries)
  })

  it('finds a field in each array item at its own path', () => {
    const schema = schemaOf({
      rows: {
        type: 'array',
        items: { type: 'object', properties: { origin: { type: 'object', properties: { country } } } },
      },
    })
    const fields = findSearchFields(schema, {
      rows: [{ origin: { country: 'LK' } }, {}, { origin: { country: 'IN' } }],
    })
    expect(fields.map((f) => [f.path, f.instancePath, f.schemaPath])).toEqual([
      [
        'rows.0.origin.country',
        '/rows/0/origin/country',
        '#/properties/rows/items/properties/origin/properties/country/x-search',
      ],
      [
        'rows.2.origin.country',
        '/rows/2/origin/country',
        '#/properties/rows/items/properties/origin/properties/country/x-search',
      ],
    ])
  })

  it('leaves out fields with no value', () => {
    const schema = schemaOf({
      a: country,
      b: country,
      c: { type: 'array', items: country },
      d: { ...country, type: 'object' },
    })
    expect(findSearchFields(schema, { a: '', b: 42, c: [], d: { label: 'No value' } })).toEqual([])
    expect(findSearchFields(schema, undefined)).toEqual([])
  })

  it('ignores a string-mode field holding an object, as the control does', () => {
    expect(findSearchFields(schemaOf({ country }), { country: { value: 'LK' } })).toEqual([])
  })

  it('reads a bare string in an object-mode field as its value', () => {
    const [field] = findSearchFields(schemaOf({ country: { ...country, type: 'object' } }), { country: 'LK' })
    expect(field.values).toEqual([{ value: 'LK' }])
  })

  it('adds the dependsOn values to params, read from the field’s own record', () => {
    const district = {
      type: 'string',
      'x-search': { service: 'districts', displayTemplate: '{name}', params: { kind: 'admin' }, dependsOn: 'province' },
    }
    const schema = schemaOf({
      province: { type: 'object' },
      rows: { type: 'array', items: { type: 'object', properties: { province: { type: 'string' }, district } } },
    })
    const [field] = findSearchFields(schema, {
      province: { value: 'top-level' },
      rows: [{ province: { value: 'WP', label: 'Western' }, district: 'CMB' }],
    })
    expect(field.params).toEqual({ kind: 'admin', parent: 'WP' })
  })

  it('maps several dependsOn siblings to their own params', () => {
    const port = {
      type: 'string',
      'x-search': { service: 'ports', displayTemplate: '{name}', dependsOn: { country: 'country', kind: 'kind' } },
    }
    const fields = findSearchFields(schemaOf({ country, kind: { type: 'string' }, port }), {
      country: 'LK',
      kind: 'sea',
      port: 'LKCMB',
    })
    expect(fields.find((f) => f.path === 'port')?.params).toEqual({ country: 'LK', kind: 'sea' })
  })

  it('leaves out a dependsOn parent that is not set, so the value is checked without it', () => {
    const district = {
      type: 'string',
      'x-search': { service: 'districts', displayTemplate: '{name}', dependsOn: 'province' },
    }
    const [field] = findSearchFields(schemaOf({ province: { type: 'string' }, district }), { district: 'CMB' })
    expect(field.params).toEqual({})
  })

  it('drops a fixed param that an unset dependsOn parent shares its name with, as the control does', () => {
    const district = {
      type: 'string',
      'x-search': {
        service: 'districts',
        displayTemplate: '{name}',
        params: { parent: 'WP', kind: 'admin' },
        dependsOn: 'province',
      },
    }
    const schema = schemaOf({ province: { type: 'string' }, district })
    expect(findSearchFields(schema, { district: 'CMB' })[0].params).toEqual({ kind: 'admin' })
    const set = findSearchFields(schema, { province: 'SP', district: 'GAL' }).find((f) => f.path === 'district')
    expect(set?.params).toEqual({ parent: 'SP', kind: 'admin' })
  })

  it('leaves out empty object-mode values, as the control treats them as no selection', () => {
    const schema = schemaOf({
      country: { ...country, type: 'object' },
      transit: { type: 'array', items: { ...country, type: 'object' } },
    })
    const data = {
      country: { value: '', label: '' },
      transit: [
        { value: '', label: '' },
        { value: 'IN', label: 'India' },
      ],
    }
    const fields = findSearchFields(schema, data)
    expect(fields.map((f) => [f.path, f.values])).toEqual([['transit', [{ value: 'IN', label: 'India' }]]])
  })

  it('reads the declaration JSON Forms renders when a property has x-search in more than one combinator', () => {
    const declared = (continent: string) => ({
      properties: {
        country: {
          type: 'string',
          'x-search': { service: 'countries', displayTemplate: '{name}', params: { continent } },
        },
      },
    })
    const schema = {
      type: 'object',
      then: declared('africa'),
      anyOf: [declared('asia')],
      allOf: [declared('oceania')],
      oneOf: [declared('europe')],
    } as unknown as JsonSchema
    const [field] = findSearchFields(schema, { country: 'FR' })
    expect(field.params).toEqual({ continent: 'europe' })
    expect(field.schemaPath).toBe('#/oneOf/0/properties/country/x-search')
  })

  it('tells a property named with a dot from a nested property of the same dot path', () => {
    const schema = schemaOf({ 'a.b': country, a: { type: 'object', properties: { b: country } } })
    const fields = findSearchFields(schema, { 'a.b': 'LK', a: { b: 'IN' } })
    expect(fields.map((f) => [f.instancePath, f.values[0].value])).toEqual([
      ['/a.b', 'LK'],
      ['/a/b', 'IN'],
    ])
  })

  it('finds fields declared in then, else and allOf at the same data path, once', () => {
    const schema = {
      type: 'object',
      properties: { kind: { type: 'string' }, origin: country },
      if: { properties: { kind: { const: 'sea' } } },
      then: { properties: { port: { ...country, 'x-search': { service: 'ports', displayTemplate: '{name}' } } } },
      else: { properties: { airport: country } },
      allOf: [{ properties: { origin: country } }],
    } as unknown as JsonSchema
    const fields = findSearchFields(schema, { kind: 'sea', origin: 'LK', port: 'LKCMB', airport: 'CMB' })
    expect(fields.map((f) => [f.path, f.schemaPath])).toEqual([
      ['origin', '#/properties/origin/x-search'],
      ['port', '#/then/properties/port/x-search'],
      ['airport', '#/else/properties/airport/x-search'],
    ])
  })

  it('skips x-search declared again at a path whose first declaration has none, as JSON Forms renders a text field', () => {
    const schema = {
      type: 'object',
      properties: { port: { type: 'string' } },
      then: { properties: { port: country } },
    } as unknown as JsonSchema
    expect(findSearchFields(schema, { port: 'XX' })).toEqual([])
  })

  it('skips x-search in a combinator on the field itself, as JSON Forms renders the field', () => {
    const schema = schemaOf({ port: { type: 'string', oneOf: [country] } })
    expect(findSearchFields(schema, { port: 'XX' })).toEqual([])
  })

  it('finds a field a later declaration adds below a path declared earlier without it', () => {
    const schema = {
      type: 'object',
      properties: { shipment: { type: 'object', properties: { mode: { type: 'string' } } } },
      then: { properties: { shipment: { type: 'object', properties: { origin: country } } } },
    } as unknown as JsonSchema
    const fields = findSearchFields(schema, { shipment: { mode: 'sea', origin: 'LK' } })
    expect(fields.map((f) => [f.path, f.schemaPath])).toEqual([
      ['shipment.origin', '#/then/properties/shipment/properties/origin/x-search'],
    ])
  })

  it('finds a multi-select declared again in then once, at the array, not at its items', () => {
    const multi = { type: 'array', items: country }
    const schema = {
      type: 'object',
      properties: { c: multi },
      then: { properties: { c: multi } },
    } as unknown as JsonSchema
    expect(findSearchFields(schema, { c: ['LK'] }).map((f) => f.instancePath)).toEqual(['/c'])
  })

  it('escapes property names in both paths the way AJV does', () => {
    const [field] = findSearchFields(schemaOf({ 'a/b~c d': country }), { 'a/b~c d': 'LK' })
    expect(field.instancePath).toBe('/a~1b~0c d')
    expect(field.schemaPath).toBe('#/properties/a~1b~0c%20d/x-search')
  })

  it('ignores x-search without a service, or on a field that is neither string nor object', () => {
    const schema = schemaOf({
      a: { type: 'string', 'x-search': { displayTemplate: '{name}' } },
      b: { type: 'number', 'x-search': { service: 'numbers', displayTemplate: '{name}' } },
    })
    expect(findSearchFields(schema, { a: 'LK', b: 1 })).toEqual([])
  })
})
