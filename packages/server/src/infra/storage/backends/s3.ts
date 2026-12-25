import type { GetObjectCommandOutput, ServiceInputTypes, ServiceOutputTypes, _Object } from '@aws-sdk/client-s3'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { AssetsSettings } from '@kobato/api/floor/settings/types'
import type {
  PutObjectInput,
  PutStreamInput,
  StorageBackend,
  StoredObjectMeta,
  StreamWithMeta,
} from '@kobato/server/infra/storage/backend'
import type { FinalizeRequestMiddleware, HandlerExecutionContext } from '@smithy/types'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { ASSETS_STORAGE_TARGET_KEYS } from '@kobato/server/infra/storage/assets-storage-config'
import { MAX_OBJECT_BUFFER_SIZE, StorageObjectNotFound } from '@kobato/server/infra/storage/backend'
import { cacheControlForVisibility } from '@kobato/server/infra/storage/key-policy'
import { createHash } from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { ReadableStream as NodeReadableStream } from 'node:stream/web'

const log = getLogger('storage.s3')

type AwsSdk = typeof import('@aws-sdk/client-s3')
type S3ClientInstance = InstanceType<AwsSdk['S3Client']>

type S3StorageConfig = AssetsSettings['storage']

let awsSdk: AwsSdk | undefined

async function getAwsSdk(): Promise<AwsSdk> {
  if (awsSdk === undefined) {
    awsSdk = await import('@aws-sdk/client-s3')
  }
  return awsSdk
}

interface S3StorageContext {
  client: S3ClientInstance
  bucket: string
}

async function newS3Client(sdk: AwsSdk, storage: S3StorageConfig): Promise<S3ClientInstance> {
  const config = {
    endpoint: storage.endpoint,
    region: storage.region,
    forcePathStyle: storage.forcePathStyle,
    credentials: {
      accessKeyId: storage.accessKeyId,
      secretAccessKey: storage.secretAccessKey ?? '',
    },
    responseChecksumValidation: 'WHEN_REQUIRED' as const,
    requestChecksumCalculation: 'WHEN_REQUIRED' as const,
  }
  const client = new sdk.S3Client(config)
  installDeleteObjectsMd5Fallback(sdk, client)
  return client
}

interface CachedClient {
  fingerprint: string
  client: S3ClientInstance
}

export function fingerprintFor(storage: S3StorageConfig): string {
  return JSON.stringify({
    ...Object.fromEntries(ASSETS_STORAGE_TARGET_KEYS.map((key): [string, unknown] => [key, storage[key]])),
    secretFingerprint: storage.secretAccessKey === '' ? '<empty>' : 'present',
  })
}

function createS3ContextResolver(getStorage: () => S3StorageConfig | undefined) {
  let cachedClient: CachedClient | undefined
  return async (options?: { requireEnabled?: boolean }): Promise<S3StorageContext> => {
    const storage = getStorage()
    if (!storage) {
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('storage.error.disabled'))
    }
    if (options?.requireEnabled !== false && !storage.enabled) {
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('storage.error.disabled'))
    }
    if ((storage.secretAccessKey ?? '') === '') {
      throw new DomainError('SERVICE_UNAVAILABLE', descriptorFor('storage.error.credentialsMissing'))
    }
    const fingerprint = fingerprintFor(storage)
    if (cachedClient?.fingerprint === fingerprint) {
      return { client: cachedClient.client, bucket: storage.bucket }
    }
    if (cachedClient !== undefined) {
      try {
        cachedClient.client.destroy()
      } catch (error) {
        log.warn('Failed to destroy stale S3 client', { error })
      }
    }
    const sdk = await getAwsSdk()
    const client = await newS3Client(sdk, storage)
    cachedClient = { fingerprint, client }
    return { client, bucket: storage.bucket }
  }
}

function installDeleteObjectsMd5Fallback(_sdk: AwsSdk, client: S3ClientInstance): void {
  const middleware: FinalizeRequestMiddleware<ServiceInputTypes, ServiceOutputTypes> =
    (next, context: HandlerExecutionContext) => async (args) => {
      if (context.commandName !== 'DeleteObjectsCommand') {
        return next(args)
      }
      if (!isRecord(args.request)) {
        return next(args)
      }
      const request = args.request
      const headers: Record<string, unknown> = isRecord(request.headers) ? { ...request.headers } : {}
      for (const header of Object.keys(headers)) {
        const lower = header.toLowerCase()
        if (lower.startsWith('x-amz-checksum-') || lower.startsWith('x-amz-sdk-checksum-')) {
          delete headers[header]
        }
      }
      if (request.body !== undefined && request.body !== null) {
        if (typeof request.body === 'string' || request.body instanceof Uint8Array) {
          const body = Buffer.from(request.body)
          headers['Content-MD5'] = createHash('md5').update(body).digest('base64')
        }
      }
      args.request = { ...request, headers }
      return next(args)
    }
  client.middlewareStack.addRelativeTo(middleware, {
    relation: 'before',
    toMiddleware: 'httpSigningMiddleware',
    name: 'addMD5ChecksumForDeleteObjects',
    tags: ['MD5_FALLBACK'],
  })
}

async function putObject(
  ctx: S3StorageContext,
  key: string,
  body: Buffer | Readable,
  contentType: string,
  cacheControl: string,
): Promise<void> {
  const sdk = await getAwsSdk()
  await ctx.client.send(
    new sdk.PutObjectCommand({
      Bucket: ctx.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    }),
  )
}

function parseS3Contents(contents: _Object[] | undefined): StoredObjectMeta[] {
  const objects: StoredObjectMeta[] = []
  for (const item of contents ?? []) {
    if (item.Key && item.LastModified && item.Size !== undefined) {
      objects.push({ key: item.Key, size: item.Size, lastModified: item.LastModified })
    }
  }
  return objects
}

function s3ErrorMetadata(error: unknown): {
  name: string
  statusCode: number | undefined
  causeCode: string | undefined
} {
  if (!isRecord(error)) {
    return { name: '', statusCode: undefined, causeCode: undefined }
  }
  const meta = isRecord(error.$metadata) ? error.$metadata : undefined
  const cause = isRecord(error.cause) ? error.cause : undefined
  return {
    name: typeof error.name === 'string' ? error.name : '',
    statusCode: typeof meta?.httpStatusCode === 'number' ? meta.httpStatusCode : undefined,
    causeCode: typeof cause?.code === 'string' ? cause.code : undefined,
  }
}

function asReadableBody(body: unknown): Readable {
  if (body instanceof Readable) {
    return body
  }
  if (body instanceof NodeReadableStream) {
    return Readable.fromWeb(body)
  }
  throw new Error('S3 response body is not a readable stream')
}

function isS3NotFoundError(error: unknown): boolean {
  const { name, statusCode } = s3ErrorMetadata(error)
  return name === 'NoSuchKey' || name === 'NotFound' || statusCode === 404
}

async function objectExists(ctx: S3StorageContext, key: string): Promise<boolean> {
  const sdk = await getAwsSdk()
  try {
    await ctx.client.send(new sdk.HeadObjectCommand({ Bucket: ctx.bucket, Key: key }))
    return true
  } catch (error) {
    if (isS3NotFoundError(error)) {
      return false
    }
    log.warn('HeadObject failed; treating key as absent', { key, error: String(error) })
    return false
  }
}

async function listObjects(
  ctx: S3StorageContext,
  prefix: string,
  opts?: { maxKeys?: number; startAfter?: string },
): Promise<StoredObjectMeta[]> {
  const sdk = await getAwsSdk()
  const maxKeys = opts?.maxKeys ?? 10_000
  const objects: StoredObjectMeta[] = []
  let continuationToken: string | undefined
  do {
    const response = await ctx.client.send(
      new sdk.ListObjectsV2Command({
        Bucket: ctx.bucket,
        Prefix: prefix,
        MaxKeys: Math.min(1000, maxKeys - objects.length),
        ContinuationToken: continuationToken,
        StartAfter: continuationToken === undefined ? opts?.startAfter : undefined,
      }),
    )
    objects.push(...parseS3Contents(response.Contents))
    continuationToken = response.NextContinuationToken
  } while (continuationToken && objects.length < maxKeys)
  return objects
}

async function sendGetObject(
  sdk: AwsSdk,
  client: S3ClientInstance,
  bucket: string,
  key: string,
): Promise<GetObjectCommandOutput> {
  try {
    return await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }))
  } catch (error) {
    throw isS3NotFoundError(error) ? new StorageObjectNotFound(key) : error
  }
}

async function getObjectBuffer(ctx: S3StorageContext, key: string, maxSize = MAX_OBJECT_BUFFER_SIZE): Promise<Buffer> {
  const sdk = await getAwsSdk()
  const response = await sendGetObject(sdk, ctx.client, ctx.bucket, key)
  if (response.Body === undefined) {
    throw new StorageObjectNotFound(key)
  }
  const contentLength = response.ContentLength
  if (contentLength !== undefined && contentLength > maxSize) {
    throw new DomainError(
      'PAYLOAD_TOO_LARGE',
      descriptorFor('storage.error.objectTooLarge', { size: contentLength, max: maxSize }),
    )
  }
  const stream = asReadableBody(response.Body)
  const chunks: Buffer[] = []
  let received = 0
  return new Promise((resolve, reject) => {
    stream.on('data', (chunk: Buffer) => {
      received += chunk.length
      if (received > maxSize) {
        stream.destroy()
        reject(
          new DomainError('PAYLOAD_TOO_LARGE', descriptorFor('storage.error.objectStreamTooLarge', { max: maxSize })),
        )
        return
      }
      chunks.push(chunk)
    })
    stream.on('end', () => resolve(Buffer.concat(chunks)))
    stream.on('error', (err: Error) => reject(err))
  })
}

async function getObjectStream(ctx: S3StorageContext, key: string): Promise<Readable> {
  const sdk = await getAwsSdk()
  const response = await sendGetObject(sdk, ctx.client, ctx.bucket, key)
  if (response.Body === undefined) {
    throw new StorageObjectNotFound(key)
  }
  return asReadableBody(response.Body)
}

async function getObjectStreamWithMeta(ctx: S3StorageContext, key: string): Promise<StreamWithMeta> {
  const sdk = await getAwsSdk()
  const response = await sendGetObject(sdk, ctx.client, ctx.bucket, key)
  if (response.Body === undefined) {
    throw new StorageObjectNotFound(key)
  }
  return {
    body: asReadableBody(response.Body),
    contentType: response.ContentType,
    cacheControl: response.CacheControl,
  }
}

async function deleteObject(ctx: S3StorageContext, key: string): Promise<void> {
  const sdk = await getAwsSdk()
  await ctx.client.send(new sdk.DeleteObjectCommand({ Bucket: ctx.bucket, Key: key }))
}

async function deleteObjects(ctx: S3StorageContext, keys: string[]): Promise<void> {
  if (keys.length === 0) {
    return
  }
  const sdk = await getAwsSdk()
  await ctx.client.send(
    new sdk.DeleteObjectsCommand({
      Bucket: ctx.bucket,
      Delete: { Objects: keys.map((key) => ({ Key: key })) },
    }),
  )
}

function isS3ConfigComplete(storage: S3StorageConfig): boolean {
  return (
    storage.endpoint.trim() !== '' &&
    storage.bucket.trim() !== '' &&
    storage.accessKeyId.trim() !== '' &&
    (storage.secretAccessKey ?? '').trim() !== ''
  )
}

function makeS3Backend(
  resolveContext: (options?: { requireEnabled?: boolean }) => Promise<S3StorageContext>,
  readStorageSettings: () => S3StorageConfig | undefined,
): StorageBackend {
  return {
    driver: 's3',

    isAvailable(): boolean {
      const s = readStorageSettings()
      return s !== undefined && s.enabled && isS3ConfigComplete(s)
    },

    async put(input: PutObjectInput): Promise<StoredObjectMeta> {
      const cacheControl = input.cacheControl ?? cacheControlForVisibility(input.visibility ?? 'public')
      const ctx = await resolveContext()
      await putObject(ctx, input.key, input.body, input.contentType, cacheControl)
      return { key: input.key, size: input.body.length, lastModified: new Date() }
    },

    async putStream(input: PutStreamInput): Promise<StoredObjectMeta> {
      let size = 0
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += chunk.length
          callback(null, chunk)
        },
      })
      const ctx = await resolveContext()
      await putObject(
        ctx,
        input.key,
        input.body.pipe(meter),
        input.contentType,
        input.cacheControl ?? cacheControlForVisibility(input.visibility ?? 'private'),
      )
      return { key: input.key, size, lastModified: new Date() }
    },

    async get(key: string): Promise<Buffer> {
      return getObjectBuffer(await resolveContext({ requireEnabled: false }), key)
    },

    async getStream(key: string): Promise<Readable> {
      return getObjectStream(await resolveContext({ requireEnabled: false }), key)
    },

    async getStreamWithMeta(key: string): Promise<StreamWithMeta> {
      return getObjectStreamWithMeta(await resolveContext({ requireEnabled: false }), key)
    },

    async exists(key: string): Promise<boolean> {
      return objectExists(await resolveContext({ requireEnabled: false }), key)
    },

    async delete(key: string): Promise<void> {
      await deleteObject(await resolveContext({ requireEnabled: false }), key)
    },

    async deleteMany(keys: string[]): Promise<void> {
      await deleteObjects(await resolveContext(), keys)
    },

    async deletePrefix(prefix: string): Promise<void> {
      const ctx = await resolveContext({ requireEnabled: false })
      const objects = await listObjects(ctx, prefix)
      if (objects.length > 0) {
        await deleteObjects(
          ctx,
          objects.map((o) => o.key),
        )
      }
      if (prefix.endsWith('/')) {
        try {
          await deleteObject(ctx, prefix)
        } catch (error) {
          log.warn('Failed to delete prefix folder marker', { prefix, error })
        }
      }
    },

    async list(prefix: string, opts?: { maxKeys?: number; startAfter?: string }): Promise<StoredObjectMeta[]> {
      return listObjects(await resolveContext({ requireEnabled: false }), prefix, opts)
    },
  }
}

export function createS3Backend(getStorage: () => S3StorageConfig | undefined): StorageBackend {
  const resolveContext = createS3ContextResolver(getStorage)
  const backend = makeS3Backend((options) => resolveContext(options), getStorage)
  return backend
}

export function createS3BackendFromConfig(storage: S3StorageConfig): StorageBackend {
  let ctxPromise: Promise<S3StorageContext> | undefined
  const resolveContext = (): Promise<S3StorageContext> => {
    ctxPromise ??= (async () => {
      const sdk = await getAwsSdk()
      return { client: await newS3Client(sdk, storage), bucket: storage.bucket }
    })()
    return ctxPromise
  }
  const backend = makeS3Backend(resolveContext, () => storage)
  return {
    ...backend,
    isAvailable(): boolean {
      return isS3ConfigComplete(storage)
    },
  }
}

export type S3ValidationResult = { ok: true } | { ok: false; descriptor: ErrorMessageDescriptor }

export async function validateS3Config(storage: S3StorageConfig): Promise<S3ValidationResult> {
  const sdk = await getAwsSdk()
  const client = await newS3Client(sdk, storage)
  try {
    await client.send(new sdk.HeadBucketCommand({ Bucket: storage.bucket }))
    return { ok: true }
  } catch (error) {
    const { statusCode } = s3ErrorMetadata(error)
    if (statusCode === 403) {
      try {
        await client.send(new sdk.ListObjectsV2Command({ Bucket: storage.bucket, MaxKeys: 1 }))
        return { ok: true }
      } catch (fallbackError) {
        return { ok: false, descriptor: classifyS3ValidationError(fallbackError) }
      }
    }
    return { ok: false, descriptor: classifyS3ValidationError(error) }
  } finally {
    try {
      client.destroy()
    } catch {}
  }
}

function classifyS3ValidationError(error: unknown): ErrorMessageDescriptor {
  const { name, statusCode, causeCode } = s3ErrorMetadata(error)
  if (statusCode === 404 || name === 'NotFound' || name === 'NoSuchBucket') {
    return descriptorFor('storage.error.bucketMissing')
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    name === 'AccessDenied' ||
    name === 'InvalidAccessKeyId' ||
    name === 'SignatureDoesNotMatch'
  ) {
    return descriptorFor('storage.error.credentialsInvalid')
  }
  if (name === 'TimeoutError' || name === 'ECONNREFUSED' || name === 'ENOTFOUND' || name === 'ETIMEDOUT') {
    return descriptorFor('storage.error.endpointUnreachable')
  }
  if (
    causeCode === 'ECONNREFUSED' ||
    causeCode === 'ENOTFOUND' ||
    causeCode === 'ETIMEDOUT' ||
    causeCode === 'UND_ERR_CONNECT_TIMEOUT'
  ) {
    return descriptorFor('storage.error.endpointUnreachable')
  }
  log.warn('S3 connectivity probe failed', { error })
  return descriptorFor('storage.error.connectivityFailed')
}

import { getSettingsReader } from '@kobato/server/infra/settings-holder'

export const s3Backend: StorageBackend = createS3Backend(() => getSettingsReader().bundle()?.assets?.storage)
