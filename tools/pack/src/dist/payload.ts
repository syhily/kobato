import { deploymentManualPath } from '@kobato/pack/dist/paths'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { chmod, copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const PAYLOAD_DIR = join(import.meta.dirname, 'payload')

export const PAYLOAD_FILES = {
  launcher: 'bin',
  scripts: 'scripts',
  systemd: 'systemd',
} as const

export const PAYLOAD_SCRIPTS = ['install.sh', 'uninstall.sh'] as const

export const EXECUTABLE_MODE = 0o755
export const REGULAR_MODE = 0o644

export async function stagePayload(
  stageDir: string,
  app: 'kobato' | 'sayaka',
  context: { version: string },
): Promise<void> {
  const binDir = join(stageDir, PAYLOAD_FILES.launcher)
  const scriptsDir = join(stageDir, PAYLOAD_FILES.scripts)
  const systemdDir = join(stageDir, PAYLOAD_FILES.systemd)
  await mkdir(binDir, { recursive: true })
  await mkdir(scriptsDir, { recursive: true })
  await mkdir(systemdDir, { recursive: true })

  const launcher = join(binDir, app)
  await copyFile(join(PAYLOAD_DIR, PAYLOAD_FILES.launcher, app), launcher)
  await chmod(launcher, EXECUTABLE_MODE)

  for (const script of PAYLOAD_SCRIPTS) {
    const target = join(scriptsDir, script)
    await copyFile(join(PAYLOAD_DIR, PAYLOAD_FILES.scripts, script), target)
    await chmod(target, EXECUTABLE_MODE)
  }

  await copyFile(join(PAYLOAD_DIR, PAYLOAD_FILES.systemd, `${app}.service`), join(systemdDir, `${app}.service`))

  await copyFile(join(REPO_ROOT, 'LICENSE'), join(stageDir, 'LICENSE'))
  await copyFile(deploymentManualPath(), join(stageDir, 'DEPLOYMENT.md'))

  await writeFile(
    join(stageDir, 'package.json'),
    `${JSON.stringify({ name: app, version: context.version, private: true, type: 'module' }, null, 2)}\n`,
  )
}
