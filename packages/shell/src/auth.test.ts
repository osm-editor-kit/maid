import { describe, expect, it } from 'bun:test'
import { createAuth } from './auth.ts'

describe("createAuth on the mock's upload trial", () => {
  const options = { id: 'maid', envFile: 'apps/maid/.env.local', server: 'dev' as const }

  it('has the made-up mapper logged in, with nothing to log in to', () => {
    const auth = createAuth({
      ...options,
      apiUrl: 'http://localhost:8090/u/small',
      pretendUser: 'Mock mapper',
    })
    expect(auth.getState()).toMatchObject({ user: 'Mock mapper', busy: false })
    expect(auth.getState().unavailable).toBeUndefined()
    expect(auth.authHeader()).toBeUndefined()
  })

  it('without it, nobody is logged in', () => {
    const auth = createAuth({ ...options, apiUrl: 'https://api.example' })
    expect(auth.getState().user).toBeUndefined()
  })
})
