import type { SessionUser } from '@kobato/server/domains/auth/session-storage'

import { hasAtLeast, type Role } from '@kobato/api/floor/auth/roles'
import { ActionFailure, descriptorFor } from '@kobato/server/infra/http/errors'

export interface ViewerIdentity {
  id: string
  role: Role
}

export function requireUserRole(user: SessionUser | undefined, min: Role): asserts user is SessionUser {
  if (!user || !hasAtLeast(user.role, min)) {
    throw new ActionFailure(403, descriptorFor('error.api.forbidden'))
  }
}

export function requireRole(user: SessionUser | undefined, min: Role): asserts user is SessionUser {
  requireUserRole(user, min)
}

function ownerOf<K extends string>(field: K) {
  return (viewer: ViewerIdentity, row: Record<K, number | null>): boolean => {
    const owner = row[field]
    if (owner === null) {
      return false
    }
    return owner.toString() === viewer.id
  }
}

export const isPostOwner = ownerOf('authorId')
export const isImageOwner = ownerOf('uploaderId')
export const isMusicOwner = ownerOf('uploaderId')
export const isCommentOwner = ownerOf('userId')

export function isAdmin(viewer: { role: Role }): boolean {
  return viewer.role === 'admin'
}

export function canEditPost(viewer: ViewerIdentity, post: { authorId: number | null }): boolean {
  return isAdmin(viewer) || isPostOwner(viewer, post)
}

export function canEditImage(viewer: ViewerIdentity, img: { uploaderId: number | null }): boolean {
  return isAdmin(viewer) || isImageOwner(viewer, img)
}
