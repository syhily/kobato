import { registerJob } from '@kobato/server/infra/job-registry'
import { sweepStagedUploads } from '@kobato/server/infra/uploads/staged-uploads'

registerJob({
  name: 'uploads.staged-sweep',
  nextDelayMs: () => 60 * 60_000,
  run: async () => {
    await sweepStagedUploads(new Date())
  },
})
