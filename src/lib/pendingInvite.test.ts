import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetInvite, pendingInvite, rememberInvite } from './pendingInvite'

const LINK = `/join/${'a1'.repeat(16)}`

describe('pendingInvite', () => {
  beforeEach(() => sessionStorage.clear())

  it('brings back the invite someone opened before signing in', () => {
    rememberInvite(LINK)
    expect(pendingInvite()).toBe(LINK)
  })

  it('keeps the invite when sign-in is started again from the front page', () => {
    rememberInvite(LINK)
    rememberInvite('/')
    expect(pendingInvite()).toBe(LINK)
  })

  it('is used once', () => {
    rememberInvite(LINK)
    forgetInvite()
    expect(pendingInvite()).toBeNull()
  })

  it('never leads anywhere but an invite', () => {
    for (const path of ['/money', '/join', '//evil.example/join/x', '/join/../money', 'https://evil.example/join/x']) {
      rememberInvite(path)
      sessionStorage.setItem('trippin.pendingInvite', path)
      expect(pendingInvite()).toBeNull()
    }
  })

  it('stays quiet in a browser without storage', () => {
    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(pendingInvite()).toBeNull()
    blocked.mockRestore()
  })
})
