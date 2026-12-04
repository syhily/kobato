import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import z from 'zod'

export const RELEASE_LAYOUT_ID = 'kobato-release'

export const MIN_NODE_VERSION = '26.0.0'

export const RELEASE_LAYOUT = {
  manifest: 'manifest.json',
  server: 'server',
  serverEntry: 'server/index.js',
  serverCli: 'server/cli.js',
  worker: 'server/process-worker.js',
  client: 'client',
  drizzle: 'drizzle',
  observability: 'observability',
  natives: 'natives',
} as const

export const releaseApps = ['kobato', 'sayaka'] as const

export type ReleaseApp = (typeof releaseApps)[number]

export const releaseAppSchema = z.enum(releaseApps)

function isSafeRelativePath(path: string): boolean {
  return !path.startsWith('/') && !path.includes('\\') && !path.split('/').includes('..') && !path.includes('\0')
}

const releaseFileSchema = z.object({
  path: z.string().trim().min(1).refine(isSafeRelativePath, 'path must be a safe relative path'),
  sha256: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/),
  size: z.int().nonnegative(),
})

export const releaseManifestSchema = z.object({
  layout: z.literal(RELEASE_LAYOUT_ID),
  app: releaseAppSchema,
  version: z.string().trim().min(1),
  target: z.string().trim().min(1),
  minNodeVersion: z.string().trim().min(1),
  files: z.array(releaseFileSchema),
})

export type ReleaseManifest = z.output<typeof releaseManifestSchema>

export function releaseTarget(): string {
  return `${process.platform}-${process.arch}`
}

export function releaseName(app: ReleaseApp, version: string): string {
  return `${app}-${version}`
}

export function parseReleaseManifest(raw: string): ReleaseManifest | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const result = releaseManifestSchema.safeParse(parsed)
  return result.success ? result.data : null
}

export function readReleaseManifest(dir: string): ReleaseManifest | null {
  let raw: string
  try {
    raw = readFileSync(join(dir, RELEASE_LAYOUT.manifest), 'utf-8')
  } catch {
    return null
  }
  return parseReleaseManifest(raw)
}

const RELEASE_DIR_SEARCH_DEPTH = 2

export function releaseDir(entryPath: string | undefined = process.argv[1]): string | null {
  if (entryPath === undefined || entryPath === '') {
    return null
  }
  let dir = dirname(entryPath)
  for (let depth = 0; depth < RELEASE_DIR_SEARCH_DEPTH; depth += 1) {
    if (existsSync(join(dir, RELEASE_LAYOUT.manifest))) {
      return readReleaseManifest(dir) === null ? null : realpathSync(dir)
    }
    const parent = dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
  return null
}

export function releaseResource(...segments: string[]): string | null {
  const dir = releaseDir()
  return dir === null ? null : join(dir, ...segments)
}

export type ReleaseIntegrityStatus = 'not-installed' | 'ok' | 'failed'

export interface ReleaseIntegrity {
  dir: string | null
  status: ReleaseIntegrityStatus
  version: string | null
  target: string | null
  issues: string[]
}

export async function sha256File(path: string): Promise<string | null> {
  const hash = createHash('sha256')
  const stream: AsyncIterable<Buffer> = createReadStream(path)
  try {
    for await (const chunk of stream) {
      hash.update(chunk)
    }
  } catch {
    return null
  }
  return hash.digest('hex')
}

function listFilesRecursive(root: string, prefix: string, out: string[]): void {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) {
      listFilesRecursive(join(root, entry.name), relative, out)
    } else {
      out.push(relative)
    }
  }
}

export async function verifyReleaseIntegrity(dir: string | null = releaseDir()): Promise<ReleaseIntegrity> {
  if (dir === null) {
    return { dir: null, status: 'not-installed', version: null, target: null, issues: [] }
  }
  const manifest = readReleaseManifest(dir)
  if (manifest === null) {
    return { dir, status: 'failed', version: null, target: null, issues: [`${RELEASE_LAYOUT.manifest}: unreadable`] }
  }
  const issues: string[] = []
  for (const file of manifest.files) {
    const actual = await sha256File(join(dir, file.path))
    if (actual === null) {
      issues.push(`${file.path}: missing`)
    } else if (actual !== file.sha256) {
      issues.push(`${file.path}: sha256 mismatch`)
    }
  }
  const described = new Set(manifest.files.map((file) => file.path))
  const present: string[] = []
  listFilesRecursive(dir, '', present)
  for (const path of present) {
    if (path !== RELEASE_LAYOUT.manifest && !described.has(path)) {
      issues.push(`${path}: not described by the manifest`)
    }
  }
  return {
    dir,
    status: issues.length === 0 ? 'ok' : 'failed',
    version: manifest.version,
    target: manifest.target,
    issues,
  }
}

export type VersionTriple = [number, number, number]

export function parseVersionTriple(version: string): VersionTriple {
  const core = version.replace(/^v/, '').split('-', 1)[0] ?? ''
  const parts = core.split('.')
  const nums: number[] = []
  for (let i = 0; i < 3; i++) {
    const n = Number.parseInt(parts[i] ?? '', 10)
    nums.push(Number.isNaN(n) ? 0 : n)
  }
  return [nums[0]!, nums[1]!, nums[2]!]
}

export function compareVersionTriples(left: VersionTriple, right: VersionTriple): number {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index]! - right[index]!
    }
  }
  return 0
}

export function satisfiesMinNodeVersion(version: string, minimum: string = MIN_NODE_VERSION): boolean {
  return compareVersionTriples(parseVersionTriple(version), parseVersionTriple(minimum)) >= 0
}
