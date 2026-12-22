import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { apiAvailable, PracticePreview } from './PracticePreview'

describe('public practice preview', () => {
  it('shows only fictional, read-only examples', () => {
    render(<PracticePreview />)
    expect(screen.getAllByRole('article')).toHaveLength(26)
    expect(screen.getByText(/fictional/)).toBeVisible()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Retry connection' })).toBeEnabled()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('detects API outages without sending member credentials', async () => {
    const request = vi.fn()
      .mockRejectedValueOnce(new Error('connection timeout'))
      .mockResolvedValueOnce(new Response('<html>unavailable</html>'))
      .mockResolvedValueOnce(Response.json({errors: [{message: 'unavailable'}]}))
      .mockResolvedValueOnce(Response.json({data: {events: {items: []}}}))
    for (const result of [false, false, false, true]) {
      expect(await apiAvailable(request)).toBe(result)
    }
    expect(request).toHaveBeenCalledWith('/graphql', expect.objectContaining({credentials: 'omit'}))
  })
})
