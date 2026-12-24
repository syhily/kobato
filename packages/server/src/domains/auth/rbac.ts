import type { Role } from '@kobato/api/floor/auth/roles'

export interface ViewerIdentity {
  id: string
  role: Role
}

function isOwner(viewer: ViewerIdentity, owner: number | null): boolean {
  return owner !== null && owner.toString() === viewer.id
}

export function isAdmin(viewer: { role: Role }): boolean {
  return viewer.role === 'admin'
}

export function isCommentOwner(viewer: ViewerIdentity, row: { userId: number | null }): boolean {
  return isOwner(viewer, row.userId)
}

export function canEditPost(viewer: ViewerIdentity, post: { authorId: number | null }): boolean {
  return isAdmin(viewer) || isOwner(viewer, post.authorId)
}

export function canEditImage(viewer: ViewerIdentity, img: { uploaderId: number | null }): boolean {
  return isAdmin(viewer) || isOwner(viewer, img.uploaderId)
}
