import {
  addMusicOutputDto,
  adminMusicAddInput,
  adminMusicIdInput,
  adminMusicListInput,
  adminMusicProxyInput,
  adminMusicProxyOutput,
  adminMusicSearchInput,
  adminMusicUpdateInput,
  getMusicOutputDto,
  listMusicOutputDto,
  searchMusicOutputDto,
  updateMusicOutputDto,
} from '@kobato/api/contracts/admin/music'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const ADMIN_MUSIC_PROXY_COVER_RPC_PATH = '/rpc/admin/music/proxyCover'
export const ADMIN_MUSIC_PROXY_AUDIO_RPC_PATH = '/rpc/admin/music/proxyAudio'

export const adminMusicContract = {
  list: defineQuery({ access: 'author' }).input(adminMusicListInput).output(listMusicOutputDto),
  search: defineQuery({ access: 'author' }).input(adminMusicSearchInput).output(searchMusicOutputDto),
  add: defineMutation({ access: 'author' })
    .input(adminMusicAddInput)
    .output(addMusicOutputDto)
    .meta(
      auditMeta(adminMusicAddInput, addMusicOutputDto, {
        resourceType: 'music',
        action: 'music_added',
        resourceId: (_input, output) => output.music.id,
      }),
    ),
  get: defineQuery({ access: 'author' }).input(adminMusicIdInput).output(getMusicOutputDto),
  update: defineMutation({ access: 'author' })
    .input(adminMusicUpdateInput)
    .output(updateMusicOutputDto)
    .meta(
      auditMeta(adminMusicUpdateInput, updateMusicOutputDto, {
        resourceType: 'music',
        action: 'music_updated',
        resourceId: (input) => input.id,
      }),
    ),
  delete: defineMutation({ access: 'author' })
    .input(adminMusicIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminMusicIdInput, voidOutput, {
        resourceType: 'music',
        action: 'music_deleted',
        resourceId: (input) => input.id,
      }),
    ),
  proxyCover: defineQuery({ access: 'author', csrfExempt: true })
    .input(adminMusicProxyInput)
    .output(adminMusicProxyOutput),
  proxyAudio: defineQuery({ access: 'author', csrfExempt: true })
    .input(adminMusicProxyInput)
    .output(adminMusicProxyOutput),
}
