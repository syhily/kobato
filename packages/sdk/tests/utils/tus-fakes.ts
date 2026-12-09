export interface FakeResponseSpec {
  status: number
  headers?: Record<string, string>
  body?: string
}

export class FakeHttpResponse {
  private readonly status: number
  private readonly headers: Record<string, string>
  private readonly body: string

  constructor(spec: FakeResponseSpec) {
    this.status = spec.status
    this.headers = {}
    for (const [name, value] of Object.entries(spec.headers ?? {})) {
      this.headers[name.toLowerCase()] = value
    }
    this.body = spec.body ?? ''
  }

  getStatus(): number {
    return this.status
  }

  getHeader(header: string): string | undefined {
    return this.headers[header.toLowerCase()]
  }

  getBody(): string {
    return this.body
  }

  getUnderlyingObject(): null {
    return null
  }
}

export class FakeHttpRequest {
  readonly method: string
  readonly url: string
  readonly headers = new Map<string, string>()
  progressHandler: ((bytesSent: number) => void) | null = null
  body: unknown = null
  sent = false
  aborted = false

  private settle: ((response: FakeHttpResponse) => void) | null = null

  constructor(
    private readonly stack: FakeHttpStack,
    method: string,
    url: string,
  ) {
    this.method = method
    this.url = url
  }

  getMethod(): string {
    return this.method
  }

  getURL(): string {
    return this.url
  }

  setHeader(header: string, value: string): void {
    const existing = this.headers.get(header)
    this.headers.set(header, existing === undefined ? value : `${existing}, ${value}`)
  }

  getHeader(header: string): string | undefined {
    return this.headers.get(header)
  }

  setProgressHandler(progressHandler: (bytesSent: number) => void): void {
    this.progressHandler = progressHandler
  }

  send(body: unknown = null): Promise<FakeHttpResponse> {
    this.body = body
    this.sent = true
    return new Promise((resolve) => {
      this.settle = resolve
    })
  }

  abort(): Promise<void> {
    this.aborted = true
    return Promise.resolve()
  }

  getUnderlyingObject(): null {
    return null
  }

  respond(spec: FakeResponseSpec): void {
    if (this.settle === null) {
      return
    }
    const response = new FakeHttpResponse(spec)
    const settle = this.settle
    this.settle = null
    settle(response)
  }

  emitProgress(bytesSent: number): void {
    if (!this.aborted && this.progressHandler !== null) {
      this.progressHandler(bytesSent)
    }
  }
}

export class FakeHttpStack {
  readonly requests: FakeHttpRequest[] = []

  createRequest(method: string, url: string): FakeHttpRequest {
    const request = new FakeHttpRequest(this, method, url)
    this.requests.push(request)
    return request
  }

  getName(): string {
    return 'FakeHttpStack'
  }

  get last(): FakeHttpRequest | undefined {
    return this.requests.at(-1)
  }

  ofMethod(method: string): FakeHttpRequest[] {
    return this.requests.filter((request) => request.method === method)
  }
}

let openedFile: unknown = null

export function lastOpenedFile(): unknown {
  return openedFile
}

export function blobFileReader(): {
  openFile(input: { size: number; slice(start: number, end: number): Blob }): Promise<{
    size: number
    slice(start: number, end: number): Promise<{ value: Blob; done: boolean }>
    close(): void
  }>
} {
  return {
    openFile: async (input) => {
      openedFile = input
      return {
        size: input.size,
        slice: async (start: number, end: number) => ({ value: input.slice(start, end), done: end >= input.size }),
        close: () => undefined,
      }
    },
  }
}

type TusDefaults = { httpStack: unknown; fileReader: unknown }

let originalDefaults: TusDefaults | null = null
let tusDefaults: TusDefaults | null = null

export async function primeTusFakes(): Promise<void> {
  const tus = await import('tus-js-client')
  tusDefaults ??= tus.defaultOptions
}

export function installTusFakes(stack: FakeHttpStack): void {
  if (tusDefaults === null) {
    throw new Error('call primeTusFakes before installing tus fakes')
  }
  originalDefaults ??= { httpStack: tusDefaults.httpStack, fileReader: tusDefaults.fileReader }
  tusDefaults.httpStack = stack
  openedFile = null
  tusDefaults.fileReader = blobFileReader()
}

export async function restoreTusDefaults(): Promise<void> {
  if (originalDefaults === null || tusDefaults === null) {
    return
  }
  tusDefaults.httpStack = originalDefaults.httpStack
  tusDefaults.fileReader = originalDefaults.fileReader
}
