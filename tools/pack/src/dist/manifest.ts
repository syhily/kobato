import {
  MIN_NODE_VERSION,
  RELEASE_LAYOUT,
  RELEASE_LAYOUT_ID,
  releaseTarget,
  sha256File,
  type ReleaseApp,
  type ReleaseManifest,
} from '@kobato/server/infra/distribution/layout'
import { readdir, stat, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'

export interface ManifestFile {
  path: string
  sha256: string
  size: number
}

export async function listFiles(root: string, prefix = ''): Promise<ManifestFile[]> {
  const files: ManifestFile[] = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const source = join(root, entry.name)
    const path = posix.join(prefix, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listFiles(source, path)))
      continue
    }
    if (!entry.isFile()) {
      throw new Error(`unsupported file system entry in the release: ${source}`)
    }
    const info = await stat(source)
    const digest = await sha256File(source)
    if (digest === null) {
      throw new Error(`could not hash ${source}`)
    }
    files.push({ path, sha256: digest, size: info.size })
  }
  return files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
}

export async function writeReleaseManifest(
  stageDir: string,
  context: { app: ReleaseApp; version: string },
): Promise<ReleaseManifest> {
  const listed = await listFiles(stageDir)
  const files = listed.filter((file) => file.path !== RELEASE_LAYOUT.manifest)
  const manifest: ReleaseManifest = {
    layout: RELEASE_LAYOUT_ID,
    app: context.app,
    version: context.version,
    target: releaseTarget(),
    minNodeVersion: MIN_NODE_VERSION,
    files,
  }
  await writeFile(join(stageDir, RELEASE_LAYOUT.manifest), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}

export async function readTarballSha256(path: string): Promise<string> {
  const digest = await sha256File(path)
  if (digest === null) {
    throw new Error(`could not hash ${path}`)
  }
  return digest
}
