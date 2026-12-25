import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { readRaw } from '@tests/arch/repo-files'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const release = readRaw('.github/workflows/release.yml')
const releaseTs = readRaw('tools/pack/src/release.ts')
const buildTs = readRaw('tools/pack/src/dist/build.ts')
const manifestTs = readRaw('tools/pack/src/dist/manifest.ts')

function jobBlock(name: string): string {
  const jobBlocks = release.slice(release.indexOf('jobs:')).split(/\n  (?=\S)/)
  const block = jobBlocks.find((candidate) => candidate.startsWith(`${name}:`))
  expect(block, `release.yml job block for ${name}`).toBeDefined()
  return testFixture<string>(block)
}

describe('release chain: the draft-release flow stays triggerable', () => {
  it('release.ts pushes the tag BEFORE creating the release (the event the chain rides on)', () => {
    const pushIdx = releaseTs.indexOf('git push origin')
    const createIdx = releaseTs.indexOf('gh release create')
    expect(pushIdx).toBeGreaterThan(-1)
    expect(createIdx).toBeGreaterThan(-1)
    expect(pushIdx).toBeLessThan(createIdx)
  })

  it('release.ts creates the release as a draft (the no-partial-release guarantee)', () => {
    expect(releaseTs).toMatch(/gh release create[^\n]*--draft/)
  })

  it('release.yml triggers on tag pushes (draft releases fire no release events)', () => {
    const onBlock = release.split('jobs:')[0]
    expect(onBlock).toMatch(/push:[\s\S]*tags:/)
  })

  it('release.yml does not trigger release builds on main branch pushes', () => {
    const pushBlock = release.slice(release.indexOf('push:'), release.indexOf('pull_request:'))
    expect(pushBlock).toMatch(/branches: \[develop\]/)
    expect(pushBlock).toMatch(/tags: \['\*'\]/)

    expect(jobBlock('build')).not.toMatch(/github\.ref == 'refs\/heads\/main'/)
  })

  it('release.yml build matrix gate admits tag pushes', () => {
    expect(jobBlock('build')).toMatch(/if:.*startsWith\(github\.ref, 'refs\/tags\/'\)/)
  })

  it('the build matrix covers exactly the two Linux delivery targets on matching runners', () => {
    const build = jobBlock('build')
    expect(build).toMatch(/os: ubuntu-24\.04\n\s+target: linux-x64/)
    expect(build).toMatch(/os: ubuntu-24\.04-arm\n\s+target: linux-arm64/)
    for (const gone of ['darwin-arm64', 'win32-x64', 'win32-arm64', 'macos-', 'windows-']) {
      expect(build, `${gone} left the matrix`).not.toContain(gone)
    }
    expect(build).toMatch(/process\.platform \+ "-" \+ process\.arch/)
  })

  it('release.yml release-upload runs on the tag push and publishes the draft', () => {
    expect(release).toMatch(
      /release-upload:[\s\S]*if: github\.event_name == 'release' \|\| \(github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/'\)/,
    )
    expect(release).toMatch(/gh release edit "[^"]*" --draft=false/)
  })

  it('release.yml release-upload stays gated on the full build matrix and uploads BEFORE publishing (fix-review)', () => {
    expect(release).toMatch(/release-upload:[\s\S]*?needs: build\n/)
    const uploadIdx = release.indexOf('gh release upload')
    const publishIdx = release.indexOf('--draft=false')
    expect(uploadIdx).toBeGreaterThan(-1)
    expect(publishIdx).toBeGreaterThan(-1)
    expect(uploadIdx).toBeLessThan(publishIdx)
  })

  it('release.yml release-upload addresses the release via github.ref_name (release context is null on tag pushes)', () => {
    expect(release).not.toMatch(/github\.event\.release\.tag_name/)
    expect(release).toMatch(/gh release upload "\$\{\{ github\.ref_name \}\}"/)
  })

  it('ships no Debian packages — release assets are the two tar.gz archives and their checksums only', () => {
    const releaseUpload = jobBlock('release-upload')

    expect(jobBlock('build')).not.toMatch(/--deb/)
    expect(jobBlock('build')).not.toMatch(/amd64\.deb/)
    expect(releaseUpload).not.toMatch(/amd64\.deb/)
    expect(release).toMatch(/dist\/kobato-\$\{\{ matrix\.target \}\}\.tar\.gz\*/)
    expect(release).toMatch(/dist\/sayaka-\$\{\{ matrix\.target \}\}\.tar\.gz\*/)
    expect(release).toMatch(/gh release upload "\$\{\{ github\.ref_name \}\}" dist\/kobato-\* dist\/sayaka-\*/)
  })

  it('dist:build owns the packaging (tarball + sha256 sidecar) with no binary renaming step', () => {
    expect(buildTs).toMatch(/writeTarGz\(stageDir, tarballPath/)
    expect(buildTs).toMatch(/distSha256Path\(tarballPath\)/)
    expect(manifestTs).toMatch(/sha256File\(path\)/)
    expect(release).not.toMatch(/sea:package/)
    expect(release).not.toMatch(/sea:/)
  })

  it('every release and CI leg runs the release build, the managed smoke, and the browser journeys over the tarballs', () => {
    for (const name of ['build', 'build-verification']) {
      const block = jobBlock(name)
      expect(block).toMatch(/pnpm run dist:build/)
      expect(block).toMatch(/pnpm run dist:smoke/)
      expect(block).toMatch(/pnpm run dist:e2e/)
      expect(block).toMatch(/pnpm run dist:browser/)
      expect(block).not.toMatch(/patchelf/)
    }
  })

  it('release.yml release-upload deletes the workflow artifacts after the release is published', () => {
    const releaseUpload = jobBlock('release-upload')

    const publishIdx = release.indexOf('--draft=false')
    const deleteIdx = release.indexOf('actions/artifacts/')
    expect(publishIdx).toBeGreaterThan(-1)
    expect(deleteIdx).toBeGreaterThan(-1)
    expect(publishIdx).toBeLessThan(deleteIdx)
    expect(releaseUpload).toMatch(/actions: write/)
    expect(releaseUpload).toMatch(/GITHUB_RUN_ID/)
  })

  it('no workflow consumes the `published` release event — the chain ends at release-upload (M2: the ghcr chain is gone)', () => {
    for (const file of readdirSync(join(REPO_ROOT, '.github/workflows'))) {
      if (!file.endsWith('.yml') && !file.endsWith('.yaml')) {
        continue
      }
      const workflow = readRaw(`.github/workflows/${file}`)
      expect(workflow, `${file} must not trigger on release published`).not.toMatch(
        /release:[\s\S]*?types: \[[^\]]*\bpublished\b/,
      )
    }
  })
})
