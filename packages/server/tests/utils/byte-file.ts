import { open } from 'node:fs/promises'

export async function writeFileBytes(target: string, bytes: Buffer): Promise<void> {
  const handle = await open(target, 'w')
  try {
    await handle.write(bytes, 0, bytes.length, 0)
  } finally {
    await handle.close()
  }
}
