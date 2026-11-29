import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

export function workspacePackagePaths(root: string): string[] {
  const paths: string[] = []
  const collect = (base: string, nest: number): void => {
    for (const entry of readdirSync(resolve(root, base), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules') {
        continue
      }
      const dir = `${base}/${entry.name}`
      if (existsSync(resolve(root, dir, 'package.json'))) {
        paths.push(`${dir}/package.json`)
      } else if (nest > 0) {
        collect(dir, nest - 1)
      }
    }
  }
  for (const base of ['apps', 'packages', 'sdks', 'shared', 'tools']) {
    if (existsSync(resolve(root, base, 'package.json'))) {
      paths.push(`${base}/package.json`)
    }
    collect(base, 1)
  }
  return paths.sort()
}
