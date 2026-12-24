import { describe, expect, it } from 'vitest'

import {
  canEditImage,
  canEditPost,
  isAdmin,
  isCommentOwner,
  type ViewerIdentity,
} from '../../../../../src/domains/auth/rbac'

function viewer(role: 'admin' | 'author' | 'visitor', id = '1'): ViewerIdentity {
  return { id, role }
}

describe('auth/rbac', () => {
  it('checks admin role via isAdmin', () => {
    expect(isAdmin(viewer('admin'))).toBe(true)
    expect(isAdmin(viewer('author'))).toBe(false)
  })

  it('checks ownership by string id and rejects null owners', () => {
    expect(isCommentOwner(viewer('author', '5'), { userId: 5 })).toBe(true)
    expect(isCommentOwner(viewer('author', '5'), { userId: 6 })).toBe(false)
    expect(isCommentOwner(viewer('author', '5'), { userId: null })).toBe(false)
  })

  it('allows admins or owners to edit posts and images', () => {
    expect(canEditPost(viewer('admin', '9'), { authorId: 1 })).toBe(true)
    expect(canEditPost(viewer('author', '1'), { authorId: 1 })).toBe(true)
    expect(canEditPost(viewer('author', '2'), { authorId: 1 })).toBe(false)
    expect(canEditImage(viewer('admin', '9'), { uploaderId: 1 })).toBe(true)
    expect(canEditImage(viewer('author', '1'), { uploaderId: 1 })).toBe(true)
    expect(canEditImage(viewer('author', '2'), { uploaderId: 1 })).toBe(false)
  })
})
