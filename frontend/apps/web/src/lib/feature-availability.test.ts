import { describe, expect, it } from 'vitest'
import { enabledWhenExplicit } from './feature-availability'

describe('deferred public features', () => {
  it('stay closed by default and require an explicit opt-in', () => {
    expect(enabledWhenExplicit(undefined)).toBe(false)
    expect(enabledWhenExplicit('false')).toBe(false)
    expect(enabledWhenExplicit('true')).toBe(true)
  })
})
