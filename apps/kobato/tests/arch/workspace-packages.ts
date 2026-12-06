import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { WORKSPACE_WALK_IGNORE_DIRS, readRaw, walkFiles } from '@tests/arch/repo-scan'

export interface WorkspacePackage {
  name: string
  dir: string
}

function collectPackages(root: string): WorkspacePackage[] {
  return walkFiles(root, { extensions: null, ignore: WORKSPACE_WALK_IGNORE_DIRS })
    .filter((file) => file.endsWith('/package.json'))
    .map((file) => {
      const manifest = unsafeCast<{ name: string }>(JSON.parse(readRaw(file)))
      return { name: manifest.name, dir: file.slice(0, -'/package.json'.length) }
    })
}

export const REPO_PACKAGES: readonly WorkspacePackage[] = ['apps', 'packages', 'tools']
  .flatMap((root) => collectPackages(root))
  .sort((a, b) => a.dir.localeCompare(b.dir))
