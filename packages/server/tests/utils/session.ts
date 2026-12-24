import type { Actor } from '@kobato/server/domains/identity/service'
import type { BlogSession, BlogSessionData, SessionUser } from '@kobato/server/domains/identity/types'

import { createSession } from '@kobato/server/domains/identity/session-storage'

export function makeSession(data: Partial<BlogSessionData> = {}): BlogSession {
  const session = createSession('test-session', data)
  session.markClean()
  return session
}

export function adminUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: '1',
    name: 'admin',
    email: 'admin@example.com',
    website: null,
    role: 'admin',
    ...overrides,
  }
}

export function regularUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: '2',
    name: 'reader',
    email: 'reader@example.com',
    website: null,
    role: 'visitor',
    ...overrides,
  }
}

export function authorUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: '3',
    name: 'author',
    email: 'author@example.com',
    website: null,
    role: 'author',
    ...overrides,
  }
}

export function adminSession(): BlogSession {
  return makeSession({ user: adminUser() })
}

export function authorSession(): BlogSession {
  return makeSession({ user: authorUser() })
}

export function regularSession(): BlogSession {
  return makeSession({ user: regularUser() })
}

export function emptySession(): BlogSession {
  return makeSession({})
}

export function adminActor(overrides: Partial<Actor> = {}): Actor {
  return { id: 1, role: 'admin', ...overrides }
}
