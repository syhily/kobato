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
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const ADMIN_MUSIC_PROXY_COVER_RPC_PATH = '/rpc/admin/music/proxyCover'
export const ADMIN_MUSIC_PROXY_AUDIO_RPC_PATH = '/rpc/admin/music/proxyAudio'

export const adminMusicContract = {
  list: defineQuery({ access: 'author' }).input(adminMusicListInput).output(listMusicOutputDto),
  search: defineQuery({ access: 'author' }).input(adminMusicSearchInput).output(searchMusicOutputDto),
  add: defineMutation({ access: 'author' }).input(adminMusicAddInput).output(addMusicOutputDto),
  get: defineQuery({ access: 'author' }).input(adminMusicIdInput).output(getMusicOutputDto),
  update: defineMutation({ access: 'author' }).input(adminMusicUpdateInput).output(updateMusicOutputDto),
  delete: defineMutation({ access: 'author' }).input(adminMusicIdInput).output(voidOutput),
  proxyCover: defineQuery({ access: 'author', csrfExempt: true })
    .input(adminMusicProxyInput)
    .output(adminMusicProxyOutput),
  proxyAudio: defineQuery({ access: 'author', csrfExempt: true })
    .input(adminMusicProxyInput)
    .output(adminMusicProxyOutput),
}
