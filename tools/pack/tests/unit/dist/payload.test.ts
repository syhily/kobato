import { PAYLOAD_DIR, stagePayload } from '@kobato/pack/dist/payload'
import { RELEASE_LAYOUT } from '@kobato/server/infra/distribution/layout'
import { RELEASE_STORE } from '@kobato/server/infra/distribution/release-store'
import { MANAGED_SERVICES_ENV } from '@kobato/server/infra/distribution/restart'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kobato-dist-payload-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function text(path: string): Promise<string> {
  return readFile(path, 'utf-8')
}

async function isFile(path: string): Promise<boolean> {
  const info = await stat(path)
  return info.isFile()
}

async function modeOf(path: string): Promise<number> {
  const info = await stat(path)
  return info.mode & 0o777
}

async function sorted(dir: string): Promise<string[]> {
  const entries = await readdir(dir)
  return entries.sort()
}

describe('dist/payload — static files', () => {
  it('ships a launcher, two scripts, and a unit per app', async () => {
    for (const app of ['kobato', 'sayaka'] as const) {
      expect(await isFile(join(PAYLOAD_DIR, 'bin', app))).toBe(true)
      expect(await isFile(join(PAYLOAD_DIR, 'systemd', `${app}.service`))).toBe(true)
    }
    for (const script of ['install.sh', 'uninstall.sh']) {
      expect(await isFile(join(PAYLOAD_DIR, 'scripts', script))).toBe(true)
    }
  })

  it('parses as /bin/sh and declares the release store the server opens', async () => {
    for (const script of ['install.sh', 'uninstall.sh']) {
      execFileSync('sh', ['-n', join(PAYLOAD_DIR, 'scripts', script)])
    }
    const install = await text(join(PAYLOAD_DIR, 'scripts', 'install.sh'))
    expect(install).toContain(`releases_dir="$prefix/${RELEASE_STORE.releasesDir}"`)
    expect(install).toContain(`ln -sfn "${RELEASE_STORE.releasesDir}/$name" "$prefix/current"`)
    expect(install).toContain(`previous_file="$prefix/${RELEASE_STORE.previousFile}"`)
    expect(install.indexOf('printf \'{"name":"%s"}\\n\' "$previous_name" > "$previous_file"')).toBeLessThan(
      install.indexOf(
        'ln -sfn "${RELEASE_STORE.releasesDir}/$name" "$prefix/current"'.replace(
          '${RELEASE_STORE.releasesDir}',
          'releases',
        ),
      ),
    )
    expect(install).toContain(`KEEP_RELEASES=${RELEASE_STORE.keep}`)
    expect(install).toContain('if [ "$index" -le "$KEEP_RELEASES" ] || [ "$entry" = "$pinned_previous" ]; then')
    expect(install).toContain('.*|*.replaced-*) continue ;;')
    expect(install).toContain('pinned_previous="$(node -e')
    expect(install).toContain('could not remove the superseded release')
    expect(install.indexOf('mv "$staging" "$target"')).toBeLessThan(install.indexOf('touch "$target"'))
    expect(install).toContain('--data-dir applies to kobato only')
    const guard = install.indexOf('if ! mv "$staging" "$target"; then')
    expect(guard).toBeGreaterThan(-1)
    expect(install.slice(guard, guard + 200)).toContain('mv "$replaced" "$target"')
    expect(install).toContain('removed superseded release')
    expect(install).toContain('m.layout !== "kobato-release"')
    expect(install).toContain('minNodeVersion')
    expect(install).toContain('visudo -cf')
    expect(install).toContain('NOPASSWD:')
    expect(install).toContain('systemctl restart "$service"')
    expect(install).toContain('chown -R "$service_user:$service_group" "$releases_dir"')
    expect(install.startsWith('#!/bin/sh\n')).toBe(true)
    expect(install).not.toMatch(/\bsed\b/)
    expect(install).not.toMatch(/mv -T/)
  })

  it('renders the unit by substituting every placeholder and refusing an unresolved one', async () => {
    const install = await text(join(PAYLOAD_DIR, 'scripts', 'install.sh'))
    expect(install).toContain('process.env["UNIT_" + key]')
    expect(install).toContain('unresolved placeholder')
    for (const unit of ['kobato.service', 'sayaka.service']) {
      const template = await text(join(PAYLOAD_DIR, 'systemd', unit))
      const placeholders = [...template.matchAll(/@([A-Z_]+)@/g)].map((m) => m[1])
      for (const key of placeholders) {
        expect(install, `UNIT_${key}`).toContain(`UNIT_${key}=`)
      }
    }
  })

  it('refuses a current that is not a symlink and keeps the replaced release aside until the new one is in place', async () => {
    const install = await text(join(PAYLOAD_DIR, 'scripts', 'install.sh'))
    expect(install).toContain('exists but is not a symlink')
    const replaced = install.indexOf('replaced="$releases_dir/$name.replaced-$$"')
    const moved = install.indexOf('mv "$staging" "$target"')
    expect(replaced).toBeGreaterThan(-1)
    expect(replaced).toBeLessThan(moved)
  })

  it('launchers run the server entries the layout names', async () => {
    const kobato = await text(join(PAYLOAD_DIR, 'bin', 'kobato'))
    expect(kobato).toContain('$release_dir/server/cli.js')
    expect(kobato.startsWith('#!/bin/sh\n')).toBe(true)
    const sayaka = await text(join(PAYLOAD_DIR, 'bin', 'sayaka'))
    expect(sayaka).toContain(`$release_dir/${RELEASE_LAYOUT.serverEntry}`)
    expect(sayaka).toContain('--version')
    expect(sayaka).toContain('--help')
  })

  it('launchers find the release through a chain of symlinks', async () => {
    const prefix = join(dir, 'prefix')
    const release = join(prefix, 'releases', 'kobato-1.0.0')
    await mkdir(join(release, 'bin'), { recursive: true })
    await mkdir(join(release, 'server'), { recursive: true })
    await copyFile(join(PAYLOAD_DIR, 'bin', 'kobato'), join(release, 'bin', 'kobato'))
    await writeFile(join(release, 'server', 'cli.js'), 'process.stdout.write(`entry ${process.argv[2]}\\n`)')
    const binDir = join(prefix, 'bin')
    await mkdir(binDir, { recursive: true })
    await symlink('../current/bin/kobato', join(binDir, 'kobato'))
    await symlink('releases/kobato-1.0.0', join(prefix, 'current'), 'dir')
    const usrLocalBin = join(dir, 'usr-local-bin')
    await mkdir(usrLocalBin, { recursive: true })
    await symlink(join(binDir, 'kobato'), join(usrLocalBin, 'kobato'))

    const output = execFileSync('sh', [join(usrLocalBin, 'kobato'), '--version'], { encoding: 'utf-8' })

    expect(output.trim()).toBe('entry --version')
  })

  it('renders the systemd units around the store and the managed-services seam', async () => {
    const kobato = await text(join(PAYLOAD_DIR, 'systemd', 'kobato.service'))
    expect(kobato).toContain(
      'ExecStart=@NODE_BIN@ @PREFIX@/current/server/cli.js --config @CONFIG_DIR@/kobato.config.json',
    )
    expect(kobato).toContain(`Environment=${MANAGED_SERVICES_ENV}=@SERVICE@`)
    expect(kobato).toContain('ReadWritePaths=@CONFIG_DIR@ @DATA_DIR@ @PREFIX@')
    expect(kobato).toContain('Restart=always')
    const sayaka = await text(join(PAYLOAD_DIR, 'systemd', 'sayaka.service'))
    expect(sayaka).toContain('ExecStart=@NODE_BIN@ @PREFIX@/current/server/index.js')
    expect(sayaka).toContain('EnvironmentFile=@CONFIG_DIR@/sayaka.env')
    expect(sayaka).toContain('After=network-online.target kobato.service')
  })
})

describe('dist/payload — stagePayload', () => {
  it('copies the app payload with executable launchers and scripts, the licence, the manual, and an ESM package.json', async () => {
    await stagePayload(dir, 'kobato', { version: '1.2.3' })

    expect(await sorted(dir)).toEqual(['DEPLOYMENT.md', 'LICENSE', 'bin', 'package.json', 'scripts', 'systemd'])
    expect(await modeOf(join(dir, 'bin', 'kobato'))).toBe(0o755)
    expect(await modeOf(join(dir, 'scripts', 'install.sh'))).toBe(0o755)
    expect(await modeOf(join(dir, 'scripts', 'uninstall.sh'))).toBe(0o755)
    expect(await sorted(join(dir, 'systemd'))).toEqual(['kobato.service'])
    expect(JSON.parse(await text(join(dir, 'package.json')))).toEqual({
      name: 'kobato',
      version: '1.2.3',
      private: true,
      type: 'module',
    })
    const manual = await text(join(dir, 'DEPLOYMENT.md'))
    expect(manual.length).toBeGreaterThan(100)
  })

  it('stages the sayaka payload beside its own unit', async () => {
    await stagePayload(dir, 'sayaka', { version: '2.0.0' })
    expect(await sorted(join(dir, 'bin'))).toEqual(['sayaka'])
    expect(await sorted(join(dir, 'systemd'))).toEqual(['sayaka.service'])
  })
})
