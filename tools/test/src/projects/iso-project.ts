import { testProject } from '@kobato/test/projects/test-project'

type IsoProjectOptions = {
  name: string
  tree: string
  setupFiles: string[]
  testTimeout?: number
  hookTimeout?: number
}

export function isoTestGlob(tree: string): string {
  return `${tree}/**/*.iso.test.{ts,tsx}`
}

export function isoProject(options: IsoProjectOptions) {
  return testProject({
    name: options.name,
    isolate: true,
    include: [isoTestGlob(options.tree)],
    setupFiles: options.setupFiles,
    ...(options.testTimeout === undefined ? {} : { testTimeout: options.testTimeout }),
    ...(options.hookTimeout === undefined ? {} : { hookTimeout: options.hookTimeout }),
  })
}
