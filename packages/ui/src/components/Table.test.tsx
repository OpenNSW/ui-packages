import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LinkRow, RowLink } from './LinkRow.tsx'
import { Table } from './Table.tsx'

function List() {
  return (
    <Table>
      <Table.Header>
        <Table.HeaderCell>ID</Table.HeaderCell>
        <Table.HeaderCell>State</Table.HeaderCell>
      </Table.Header>
      <Table.Body>
        <LinkRow to="/projects/PRJ-1">
          <Table.Cell>
            <RowLink to="/projects/PRJ-1">PRJ-1</RowLink>
          </Table.Cell>
          <Table.Cell>In progress</Table.Cell>
        </LinkRow>
      </Table.Body>
    </Table>
  )
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects" element={<List />} />
        <Route path="/projects/:id" element={<p>Opened</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Table', () => {
  it('is a table with its column headers', () => {
    renderAt('/projects')

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['ID', 'State'])
    expect(screen.getByRole('cell', { name: 'In progress' })).toBeTruthy()
  })

  it("opens a LinkRow's page from a click anywhere on the row", () => {
    renderAt('/projects')

    fireEvent.click(screen.getByRole('cell', { name: 'In progress' }))
    expect(screen.getByText('Opened')).toBeTruthy()
  })

  it("opens a LinkRow's page from the keyboard: Tab to its RowLink, then Enter", async () => {
    const user = userEvent.setup()
    renderAt('/projects')

    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'PRJ-1' }))
    await user.keyboard('{Enter}')
    expect(screen.getByText('Opened')).toBeTruthy()
  })
})
