import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCANNED_DIRS = [join('sdks', 'inkling', 'src', 'nodes'), join('sdks', 'inkling', 'src', 'plugins')]
const OBJECT_URL_CALL = /URL\.(?:createObjectURL|revokeObjectURL)\(/g

const ALLOWED_DIRECT_CALLERS: string[] = []

const ALLOWED_OBJECT_URL_FILES = ['sdks/inkling/src/utils/preview-lease.ts']

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
}

function callsObjectUrl(file: string): boolean {
  return readFileSync(file, 'utf8').match(OBJECT_URL_CALL) !== null
}

describe('upload preview import guard', () => {
  it('no card or plugin source calls URL.createObjectURL / URL.revokeObjectURL directly', () => {
    const offenders: string[] = []

    for (const dir of SCANNED_DIRS) {
      for (const name of listSourceFiles(dir)) {
        if (callsObjectUrl(join(dir, name))) {
          offenders.push(`${dir}/${name.split(sep).join('/')}`)
        }
      }
    }

    expect(offenders.sort()).toEqual(ALLOWED_DIRECT_CALLERS)
  })

  it('the lease owner is the only object-URL caller', () => {
    const callers = listSourceFiles(join('sdks', 'inkling', 'src'))
      .map((name) => `sdks/inkling/src/${name.split(sep).join('/')}`)
      .filter(callsObjectUrl)
      .sort()

    expect(callers).toEqual(ALLOWED_OBJECT_URL_FILES)
  })
})
