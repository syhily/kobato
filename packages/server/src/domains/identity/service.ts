import type { Role } from '@kobato/api/floor/auth/roles'

import { idFromString } from '@kobato/api/floor/utils/id'

export interface Actor {
  readonly id: number
  readonly role: Role
}

export interface ActorSource {
  readonly id: string | number
  readonly role: Role
}

export function toActor(user: ActorSource): Actor {
  return { id: idFromString(user.id), role: user.role }
}

export function isAdmin(user: { role: Role }): boolean {
  return user.role === 'admin'
}

function isOwner(actor: Actor, ownerId: number | null): boolean {
  return ownerId !== null && ownerId === actor.id
}

export function isCommentOwner(actor: Actor, row: { userId: number | null }): boolean {
  return isOwner(actor, row.userId)
}

export function canEditPost(actor: Actor, post: { authorId: number | null }): boolean {
  return isAdmin(actor) || isOwner(actor, post.authorId)
}

export function canEditImage(actor: Actor, img: { uploaderId: number | null }): boolean {
  return isAdmin(actor) || isOwner(actor, img.uploaderId)
}

import type { BlogSession, SessionUser } from '@kobato/server/domains/identity/types'

export function userSession(session: BlogSession): SessionUser | undefined {
  return session.get('user')
}
