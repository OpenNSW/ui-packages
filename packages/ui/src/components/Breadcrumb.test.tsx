import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Breadcrumb } from './Breadcrumb.tsx'

describe('Breadcrumb', () => {
  it('links each level above the current page and marks the last as current', () => {
    render(
      <MemoryRouter>
        <Breadcrumb items={[{ label: 'Projects', to: '/projects' }, { label: 'Apollo' }]} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Projects' }).getAttribute('href')).toBe('/projects')
    expect(screen.queryByRole('link', { name: 'Apollo' })).toBeNull()
    expect(screen.getByText('Apollo').getAttribute('aria-current')).toBe('page')
  })
})
