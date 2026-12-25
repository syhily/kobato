import {
  canEditImage,
  canEditPost,
  canSetBadge,
  isAdmin,
  isCommentOwner,
  actorOf,
  type Actor,
} from '@kobato/server/domains/identity/types'
import { describe, expect, it } from 'vitest'

function actor(role: Actor['role'], id = 1): Actor {
  return { id, role }
}

describe('auth/rbac', () => {
  it('builds a numeric Actor once at the boundary', () => {
    expect(actorOf({ id: '42', role: 'author' })).toEqual({ id: 42, role: 'author' })
    expect(actorOf({ id: 7, role: 'admin' })).toEqual({ id: 7, role: 'admin' })
  })

  it('checks admin role via isAdmin', () => {
    expect(isAdmin(actor('admin'))).toBe(true)
    expect(isAdmin(actor('author'))).toBe(false)
  })

  it('checks ownership by numeric id and rejects null owners', () => {
    expect(isCommentOwner(actor('author', 5), { userId: 5 })).toBe(true)
    expect(isCommentOwner(actor('author', 5), { userId: 6 })).toBe(false)
    expect(isCommentOwner(actor('author', 5), { userId: null })).toBe(false)
  })

  it('allows only author and admin roles to set badges', () => {
    expect(canSetBadge(actor('admin'))).toBe(true)
    expect(canSetBadge(actor('author'))).toBe(true)
    expect(canSetBadge(actor('visitor'))).toBe(false)
  })

  it('allows admins or owners to edit posts and images', () => {
    expect(canEditPost(actor('admin', 9), { authorId: 1 })).toBe(true)
    expect(canEditPost(actor('author', 1), { authorId: 1 })).toBe(true)
    expect(canEditPost(actor('author', 2), { authorId: 1 })).toBe(false)
    expect(canEditImage(actor('admin', 9), { uploaderId: 1 })).toBe(true)
    expect(canEditImage(actor('author', 1), { uploaderId: 1 })).toBe(true)
    expect(canEditImage(actor('author', 2), { uploaderId: 1 })).toBe(false)
  })
})
