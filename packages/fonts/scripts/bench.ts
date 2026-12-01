import { parseOptions, UsageError, USAGE } from '@kobato/fonts/scripts/bench/suite/options'
import { runFontSplitBenchmark } from '@kobato/fonts/scripts/bench/suite/run'

const argv = process.argv.slice(2)
if (argv.includes('--help') || argv.includes('-h')) {
  process.stdout.write(`${USAGE}\n`)
  process.exit(0)
}

try {
  await runFontSplitBenchmark(parseOptions(argv))
} catch (error) {
  if (error instanceof UsageError) {
    console.error(error.message)
    process.exit(2)
  }
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
