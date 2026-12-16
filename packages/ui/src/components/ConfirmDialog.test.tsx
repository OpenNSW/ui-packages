import { useState } from 'react'
import { Theme } from '@radix-ui/themes'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog.tsx'

function Harness({
  busy = false,
  confirmDisabled = false,
  onConfirm = () => {},
}: {
  busy?: boolean
  confirmDisabled?: boolean
  onConfirm?: () => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <Theme>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Archive this project?"
        description="An archived project cannot be edited."
        confirmLabel="Archive"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
        busy={busy}
        confirmDisabled={confirmDisabled}
      >
        <p>Project Apollo</p>
      </ConfirmDialog>
    </Theme>
  )
}

describe('ConfirmDialog', () => {
  it('shows its title, description and details, and confirms', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)

    const dialog = screen.getByRole('alertdialog', { name: 'Archive this project?' })
    expect(dialog.textContent).toContain('An archived project cannot be edited.')
    expect(dialog.textContent).toContain('Project Apollo')

    await user.click(screen.getByRole('button', { name: 'Archive' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('closes on Cancel', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('cannot be closed while busy', async () => {
    const user = userEvent.setup()
    render(<Harness busy />)

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cancel' }).disabled).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.getByRole('alertdialog')).toBeTruthy()
  })

  it('cannot be confirmed while confirmDisabled is set, as a required field is empty', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness confirmDisabled onConfirm={onConfirm} />)

    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: 'Archive' })
    expect(confirm.disabled).toBe(true)
    await user.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
