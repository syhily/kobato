import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { readRaw, walkFiles } from '@tests/arch/repo-scan'

const IGNORE_DIRS = new Set(['node_modules', '.git', 'build', 'dist', '.react-router'])

export interface WorkspacePackage {
  name: string
  dir: string
}

function collectPackages(root: string): WorkspacePackage[] {
  return walkFiles(root, { extensions: null, ignore: IGNORE_DIRS })
    .filter((file) => file.endsWith('/package.json'))
    .map((file) => {
      const manifest = unsafeCast<{ name: string }>(JSON.parse(readRaw(file)))
      return { name: manifest.name, dir: file.slice(0, -'/package.json'.length) }
    })
}

export const REPO_PACKAGES: readonly WorkspacePackage[] = ['apps', 'packages', 'tools']
  .flatMap((root) => collectPackages(root))
  .sort((a, b) => a.dir.localeCompare(b.dir))
