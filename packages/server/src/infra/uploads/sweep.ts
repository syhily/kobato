import { registerJob } from '../job-registry'
import { sweepStagedUploads } from './staged-uploads'

registerJob({
  name: 'uploads.staged-sweep',
  nextDelayMs: () => 60 * 60_000,
  run: async () => {
    await sweepStagedUploads(new Date())
  },
})
