import { REPO_ROOT } from '@kobato/test/repo-root'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import z from 'zod'

const appPackageSchema = z.object({
  name: z.string().trim(),
  version: z.string().trim(),
  description: z.string().trim(),
  author: z.object({ name: z.string().trim() }),
  homepage: z.string().trim(),
  repository: z.object({ url: z.string().trim() }),
  dependencies: z.record(z.string(), z.string().trim()).optional(),
  devDependencies: z.record(z.string(), z.string().trim()).optional(),
})

export type AppPackage = z.output<typeof appPackageSchema>

export function readAppPackage(appDir = 'apps/kobato'): AppPackage {
  const raw = readFileSync(resolve(REPO_ROOT, appDir, 'package.json'), 'utf-8')
  return appPackageSchema.parse(JSON.parse(raw))
}

export function appDefines(pkg: AppPackage): Record<string, string> {
  return {
    __APP_NAME__: JSON.stringify(pkg.name),
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_DESCRIPTION__: JSON.stringify(pkg.description),
    __APP_AUTHOR_NAME__: JSON.stringify(pkg.author.name),
    __APP_HOMEPAGE__: JSON.stringify(pkg.homepage),
    __APP_REPOSITORY__: JSON.stringify(pkg.repository.url),
  }
}
