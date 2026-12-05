import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { fetchManual } from '@kobato/pack/instance/process'
import { waitForHttp } from '@kobato/pack/instance/release-instance'
import { seedInstalledInstance } from '@kobato/pack/instance/seed'
import { bootKobato, stopServer } from '@kobato/pack/instance/split-smoke-boot'
import { check } from '@kobato/pack/instance/split-smoke-context'
import bcrypt from 'bcryptjs'

export async function runWorkspaceShellPhase(ctx: SmokeContext): Promise<void> {
  const previous = ctx.kobato
  if (previous === null) {
    throw new Error('kobato never booted')
  }
  await stopServer(previous)
  await seedInstalledInstance(ctx.databases.database, {
    email: ctx.adminEmail,
    passwordHash: bcrypt.hashSync(ctx.adminPassword, 10),
  })
  const kobato = await bootKobato(ctx)
  const seededHealth = await waitForHttp(`${ctx.kobatoOrigin}/health`, kobato.exitState)
  if (seededHealth.status !== 200) {
    throw new Error(`expected kobato /health 200 after seeding, got ${seededHealth.status}`)
  }

  await check(ctx, "kobato's own origin answers 404 for every former public document and resource URL", async () => {
    for (const path of [
      '/',
      '/archives',
      '/posts/anything',
      '/feed',
      '/feed/atom',
      '/sitemap.xml',
      '/robots.txt',
      '/manifest.webmanifest',
      '/tags',
      '/search',
      '/cats/anything/feed',
      '/webmention',
      '/api/rum/intake/rum',
    ]) {
      const res = await fetchManual(`${ctx.kobatoOrigin}${path}`)
      if (res.status !== 404) {
        throw new Error(`${path} answered ${res.status} on kobato's origin, expected 404`)
      }
    }
    return '13 paths, all 404'
  })
  await check(
    ctx,
    "kobato's /admin/signin SPA shell: no-store CSP whose nonce matches its inline scripts, assets reachable",
    async () => {
      const res = await fetchManual(`${ctx.kobatoOrigin}/admin/signin`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      if (res.headers.get('cache-control') !== 'no-store') {
        throw new Error(`Cache-Control is ${res.headers.get('cache-control') ?? '(none)'}, expected no-store`)
      }
      const body = await res.text()
      const csp = res.headers.get('content-security-policy')
      const headerNonce = /'nonce-([^']+)'/.exec(csp ?? '')?.[1]
      if (headerNonce === undefined) {
        throw new Error(`no nonce in CSP: ${csp ?? '(none)'}`)
      }
      const scriptNonces = [...body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((match) => match[1])
      if (scriptNonces.length === 0) {
        throw new Error('no nonce-bearing <script> tag in the shell document')
      }
      if (!scriptNonces.every((nonce) => nonce === headerNonce)) {
        throw new Error(`script nonces ${scriptNonces.join(',')} do not match CSP nonce ${headerNonce}`)
      }
      const urls = [
        ...new Set([...body.matchAll(/(?:src|href)="(\/admin\/assets\/[^"]+)"/g)].map((match) => match[1]!)),
      ]
      if (urls.length === 0) {
        throw new Error('no /admin/assets/* references in the shell document')
      }
      for (const url of urls) {
        const asset = await fetchManual(`${ctx.kobatoOrigin}${url}`)
        if (asset.status !== 200) {
          throw new Error(`${url} answered ${asset.status} on kobato's own origin`)
        }
      }
      return `nonce ${headerNonce}, ${urls.length} asset(s) 200 from kobato`
    },
  )
  await check(ctx, "kobato's /editor/post/new answers the SPA shell", async () => {
    const res = await fetchManual(`${ctx.kobatoOrigin}/editor/post/new`)
    if (res.status !== 200) {
      throw new Error(`got ${res.status}`)
    }
    if (!/<!DOCTYPE html>/i.test(await res.text())) {
      throw new Error('/editor/post/new did not answer an HTML shell')
    }
    return '200 shell'
  })
  await check(
    ctx,
    'through sayaka: /admin/signin answers the shell and every referenced asset answers 200',
    async () => {
      const res = await fetchManual(`${ctx.sayakaOrigin}/admin/signin`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      const body = await res.text()
      if (!/<!DOCTYPE html>/i.test(body)) {
        throw new Error('sayaka-forwarded /admin/signin did not answer an HTML shell')
      }
      const urls = [
        ...new Set([...body.matchAll(/(?:src|href)="(\/admin\/assets\/[^"]+)"/g)].map((match) => match[1]!)),
      ]
      if (urls.length === 0) {
        throw new Error('no /admin/assets/* references in the forwarded shell')
      }
      for (const url of urls) {
        const asset = await fetchManual(`${ctx.sayakaOrigin}${url}`)
        if (asset.status !== 200) {
          throw new Error(`${url} answered ${asset.status} through sayaka`)
        }
      }
      return `shell + ${urls.length} asset(s) 200 through sayaka`
    },
  )
}
