// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { JsonForms } from '@jsonforms/react'
import { Theme } from '@radix-ui/themes'
import type { JsonSchema, UISchemaElement } from '@jsonforms/core'
import { useState } from 'react'
import { radixRenderers } from './index'

afterEach(cleanup)

// Radix's dialogs measure themselves with ResizeObserver, which jsdom lacks.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

type Row = { grade?: string; bags?: number; kg?: number }
type Data = { rows: Row[] }

const schema: JsonSchema = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      title: 'DC Grades',
      items: {
        type: 'object',
        required: ['grade'],
        properties: {
          grade: {
            type: 'string',
            title: 'Grade',
            oneOf: [
              { const: 'FINE', title: 'Fine' },
              { const: 'MEDIUM', title: 'Medium' },
            ],
          },
          bags: { type: 'number', title: 'Bags' },
          kg: { type: 'number', title: 'Weight' },
        },
      },
    },
  },
}

const control = (options: Record<string, unknown> = {}) =>
  ({ type: 'Control', scope: '#/properties/rows', options }) as UISchemaElement

const cards = {
  display: 'cards',
  summary: '{grade} · {bags} bags',
  summaryDetail: '{kg} kg total',
  totals: [
    { field: 'bags', label: '{sum} bags' },
    { field: 'kg', label: '{sum} kg total' },
  ],
}

function renderList(seed: Data, uischema: UISchemaElement, readonly = false) {
  const writes: Data[] = []
  function Harness() {
    const [initial] = useState(seed)
    return (
      <Theme>
        <JsonForms
          schema={schema}
          uischema={uischema}
          data={initial}
          renderers={radixRenderers}
          readonly={readonly}
          onChange={({ data }) => writes.push(data as Data)}
        />
      </Theme>
    )
  }
  render(<Harness />)
  return () => writes.at(-1)?.rows ?? []
}

const two: Data = {
  rows: [
    { grade: 'FINE', bags: 500, kg: 12500 },
    { grade: 'MEDIUM', bags: 240, kg: 6000 },
  ],
}

describe('removing a list item', () => {
  it('asks first, naming the item, and keeps it when the trader chooses Keep item', async () => {
    const rows = renderList(two, control())

    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 2' }))
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText('Remove Item 2?')).toBeTruthy()
    // Focus starts on the safe choice.
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Keep item' }))

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep item' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(rows()).toHaveLength(2)
  })

  it('removes it on Remove item, says so, and moves focus to the item now in its place', async () => {
    const rows = renderList({ rows: [...two.rows, { grade: 'FINE', bags: 1, kg: 25 }] }, control())

    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove item' }))

    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(screen.getByRole('status').textContent).toBe('Item 2 removed.')
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Item 2'))
  })

  it('hides the visible row heading when itemHeading is false, and keeps Remove named Item N', async () => {
    const rows = renderList(two, control({ itemHeading: false }))

    expect(screen.queryByText('Item 1')).toBeNull()
    expect(screen.queryByText('Item 2')).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Item 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove Item 2' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 2' }))
    expect(screen.getByText('Remove Item 2?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove item' }))
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.getByRole('status').textContent).toBe('Item 2 removed.')
  })

  it('keeps a custom itemLabel in the confirm dialog when the heading is hidden', () => {
    renderList(two, control({ itemLabel: 'Container', itemHeading: false }))

    expect(screen.queryByText('Container 2')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Container 2' }))
    expect(screen.getByText('Remove Container 2?')).toBeTruthy()
  })

  it('leaves out the row header when itemHeading is false and the row cannot be removed', () => {
    renderList(two, control({ itemHeading: false, removable: false }))

    expect(screen.queryByText('Item 1')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull()
  })

  it('hides the N items count without cards when itemCount is false, and keeps custom totals', () => {
    renderList(two, control({ itemCount: false, totals: cards.totals }))

    expect(screen.getByText('740 bags · 18,500 kg total')).toBeTruthy()
    expect(screen.queryByText(/2 items/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove Item 1' })).toBeTruthy()
  })
})

describe('a list shown as cards', () => {
  it('shows each item as a one-line summary under a running total', () => {
    renderList(two, control(cards))

    expect(screen.getByText('2 items · 740 bags · 18,500 kg total')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' })).toBeTruthy()
    expect(screen.getByText('12,500 kg total')).toBeTruthy()
    // The fields themselves are not on the page until an item is opened.
    expect(document.querySelectorAll('input')).toHaveLength(0)
  })

  it('hides the N items count when itemCount is false, and keeps custom totals', async () => {
    const rows = renderList(two, control({ ...cards, itemCount: false }))

    expect(screen.getByText('740 bags · 18,500 kg total')).toBeTruthy()
    expect(screen.queryByText(/2 items/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 2 (Medium · 240 bags)' }))
    expect(screen.getByText('Remove Item 2 (Medium · 240 bags)?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove item' }))

    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.getByRole('status').textContent).toBe(
      'Item 2 (Medium · 240 bags) removed. Now 500 bags · 12,500 kg total.',
    )
    expect(screen.queryByText(/1 item/)).toBeNull()
  })

  it('hides the N items count on cards without custom totals when itemCount is false', () => {
    renderList(
      two,
      control({
        display: 'cards',
        summary: '{grade} · {bags} bags',
        summaryDetail: '{kg} kg total',
        itemCount: false,
      }),
    )

    expect(screen.queryByText('2 items')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' })).toBeTruthy()
    expect(screen.getByText('12,500 kg total')).toBeTruthy()
  })

  it('opens with the row name as title and the summary as description by default', () => {
    renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Item 1' })).toBeTruthy()
    expect(within(dialog).getByText('Fine · 500 bags')).toBeTruthy()
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
  })

  it('leaves the summary out of the dialog when summaryInDialog is false', () => {
    renderList(two, control({ ...cards, summaryInDialog: false }))

    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Item 1' })).toBeTruthy()
    expect(within(dialog).queryByText('Fine · 500 bags')).toBeNull()
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
  })

  it('uses the summary as the dialog title when itemHeading is false', () => {
    renderList(two, control({ ...cards, itemHeading: false }))

    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Fine · 500 bags' })).toBeTruthy()
    expect(within(dialog).queryByRole('heading', { name: 'Item 1' })).toBeNull()
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
  })

  it('keeps a screen-reader-only title when heading and summary are both hidden in the dialog', () => {
    renderList(two, control({ ...cards, itemHeading: false, summaryInDialog: false }))

    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    const title = within(dialog).getByRole('heading', { name: 'Item 1 (Fine · 500 bags)' })
    expect(title).toBeTruthy()
    expect((title as HTMLElement).style.clip).toMatch(/rect\(0(px)?, 0(px)?, 0(px)?, 0(px)?\)/)
    expect(within(dialog).queryByText('Fine · 500 bags')).toBeNull()
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
  })

  it('keeps a custom itemLabel in Add dialog titles when the heading is hidden', async () => {
    renderList(two, control({ ...cards, itemLabel: 'Container', itemHeading: false }))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() =>
      expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Container 3' })).toBeTruthy(),
    )
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
  })

  it('names the item with its summary when asking, and reports the new total', async () => {
    const rows = renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Remove Item 2 (Medium · 240 bags)' }))
    expect(screen.getByText('Remove Item 2 (Medium · 240 bags)?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove item' }))

    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.getByRole('status').textContent).toBe(
      'Item 2 (Medium · 240 bags) removed. Now 1 item · 500 bags · 12,500 kg total.',
    )
  })

  it('opens an item in a dialog to edit it', async () => {
    const rows = renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Bags'), { target: { value: '520' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(rows()[0].bags).toBe(520))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Open Item 1 (Fine · 520 bags)' })).toBeTruthy()
  })

  it('adds an item through the same dialog, and Cancel discards it', async () => {
    const rows = renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(within(screen.getByRole('dialog')).getByText('Item 3')).toBeTruthy()

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(rows()).toHaveLength(2))
  })

  it('drops a new item the trader closed without filling in, whichever way the dialog closes', async () => {
    const rows = renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(rows()).toHaveLength(3))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(rows()).toHaveLength(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(rows()).toHaveLength(3))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(rows()).toHaveLength(2))
  })

  it('keeps a new item the trader filled in when the dialog is dismissed', async () => {
    const rows = renderList(two, control(cards))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(rows()).toHaveLength(3))
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('Bags'), { target: { value: '30' } })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(rows()).toHaveLength(3)
    expect(rows()[2].bags).toBe(30)
  })

  it('removes nothing on close when the data was replaced and the opened row cannot be confirmed', async () => {
    const writes: Data[] = []
    const form = (data: Data) => (
      <Theme>
        <JsonForms
          schema={schema}
          uischema={control(cards)}
          data={data}
          renderers={radixRenderers}
          onChange={({ data }) => writes.push(data as Data)}
        />
      </Theme>
    )
    const { rerender } = render(form({ rows: [{}] }))

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    await waitFor(() => expect(writes.at(-1)?.rows).toHaveLength(2))

    // The host replaces the list; position 1 now holds a different, equal-looking empty row.
    rerender(form({ rows: [{ bags: 5 }, {}] }))
    await waitFor(() => expect(writes.at(-1)?.rows[0]).toEqual({ bags: 5 }))

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // Read the page, not `writes`: JSON Forms debounces onChange, so the last write can still be the one from before the close.
    expect(screen.getAllByRole('button', { name: /^Open Item/ })).toHaveLength(2)
  })

  it('keeps a new scalar item edited back to its default when the dialog closes', async () => {
    const tagsSchema: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string', default: 'draft' } } },
    }
    render(
      <Theme>
        <JsonForms
          schema={tagsSchema}
          uischema={{ type: 'Control', scope: '#/properties/tags', options: { display: 'cards' } } as UISchemaElement}
          data={{ tags: ['a'] }}
          renderers={radixRenderers}
        />
      </Theme>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Item' }))
    const input = await within(await screen.findByRole('dialog')).findByRole('textbox')
    fireEvent.change(input, { target: { value: 'done' } })
    fireEvent.change(input, { target: { value: 'draft' } })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getAllByRole('button', { name: /^Open Item/ })).toHaveLength(2)
  })

  it('opens an item read-only, with no way to remove it, in a read-only form', () => {
    renderList(two, control(cards), true)

    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open Item 1 (Fine · 500 bags)' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText<HTMLInputElement>('Bags').disabled).toBe(true)
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Remove' })).toBeNull()
  })
})
