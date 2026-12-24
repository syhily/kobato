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
  list: defineQuery().input(adminMusicListInput).output(listMusicOutputDto),
  search: defineQuery().input(adminMusicSearchInput).output(searchMusicOutputDto),
  add: defineMutation().input(adminMusicAddInput).output(addMusicOutputDto),
  get: defineQuery().input(adminMusicIdInput).output(getMusicOutputDto),
  update: defineMutation().input(adminMusicUpdateInput).output(updateMusicOutputDto),
  delete: defineMutation().input(adminMusicIdInput).output(voidOutput),
  proxyCover: defineQuery({ csrfExempt: true }).input(adminMusicProxyInput).output(adminMusicProxyOutput),
  proxyAudio: defineQuery({ csrfExempt: true }).input(adminMusicProxyInput).output(adminMusicProxyOutput),
}
