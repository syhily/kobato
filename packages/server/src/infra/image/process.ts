import type {
  ProcessImageInput,
  ProcessedImage,
  TransformImageInput,
  TransformedImage,
} from '@kobato/server/infra/image/process-worker'
import type { ImageOperation } from '@kobato/server/infra/trace/sanitize'

import { domainErrorFromWire } from '@kobato/server/infra/http/errors'
import { getProcessPool } from '@kobato/server/infra/image/process-pool'
import {
  processImageInWorker,
  transformImageInWorker,
  WorkerDomainError,
} from '@kobato/server/infra/image/process-worker'
import { startSpan } from '@kobato/server/infra/trace/facade'
import { imageSizeBucket, recordImageExecution, recordImageQueue } from '@kobato/server/infra/trace/metrics'

export async function processImageBuffer(
  input: ProcessImageInput,
  operation: ImageOperation = 'unspecified',
): Promise<ProcessedImage> {
  if (import.meta.env.DEV) {
    return runDirect(() => processImageInWorker(input), input.buffer.byteLength, operation)
  }
  const pool = await getProcessPool()
  return pool.process(input, operation)
}

export async function transformImageBuffer(
  input: TransformImageInput,
  operation: ImageOperation,
): Promise<TransformedImage> {
  if (import.meta.env.DEV) {
    return runDirect(() => transformImageInWorker(input), input.buffer.byteLength, operation)
  }
  const pool = await getProcessPool()
  return pool.transform(input, operation)
}

async function runDirect<T>(run: () => Promise<T>, byteLength: number, operation: ImageOperation): Promise<T> {
  const sizeBucket = imageSizeBucket(byteLength)
  recordImageQueue(operation, sizeBucket, 0)
  const startedAt = performance.now()
  const span = startSpan('image.worker', {
    attributes: { 'image.operation': operation, 'image.size_bucket': sizeBucket },
  })
  try {
    const result = await run()
    span.setAttribute('image.outcome', 'success')
    span.setStatus('ok')
    span.end()
    recordImageExecution(operation, sizeBucket, performance.now() - startedAt, 'success')
    return result
  } catch (err) {
    span.setAttribute('image.outcome', 'error')
    span.setStatus('error')
    span.end()
    recordImageExecution(operation, sizeBucket, performance.now() - startedAt, 'error')
    throw rehydrateDomainError(err)
  }
}

function rehydrateDomainError(err: unknown): unknown {
  if (err instanceof WorkerDomainError) {
    return domainErrorFromWire(err) ?? err
  }
  return err
}
