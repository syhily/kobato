import { injectWarmupChunks } from '@kobato/warmup/inject'
/// <reference path="./compiled-script.d.ts" />
import compiledScript, { CHUNKS_SENTINEL } from 'virtual:kobato-route-warmup'

interface RouteWarmupScriptProps {
  chunks: string[]
  nonce?: string
}

export function RouteWarmupScript({ chunks, nonce }: RouteWarmupScriptProps) {
  if (import.meta.env.DEV) {
    return null
  }
  if (!compiledScript || chunks.length === 0) {
    return null
  }

  const html = injectWarmupChunks(compiledScript, chunks, CHUNKS_SENTINEL)
  return <script nonce={nonce} dangerouslySetInnerHTML={{ __html: html }} />
}
