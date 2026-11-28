import http from 'node:http'

export interface ChunkedAnswer {
  status: number
  body: string
}

export function postChunked(origin: string, path: string, payload: string): Promise<ChunkedAnswer> {
  return new Promise((resolve, reject) => {
    const req = http.request(`${origin}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    })
    req.on('response', (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    const bytes = Buffer.from(payload, 'utf8')
    const mid = Math.floor(bytes.length / 2)
    req.write(bytes.subarray(0, mid))
    req.end(bytes.subarray(mid))
  })
}
