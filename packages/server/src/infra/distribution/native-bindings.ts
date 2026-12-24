const SHARP_BINDING_PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm',
  'linux-arm64',
  'linux-ppc64',
  'linux-riscv64',
  'linux-s390x',
  'linux-x64',
  'linuxmusl-arm64',
  'linuxmusl-x64',
  'win32-arm64',
  'win32-ia32',
  'win32-x64',
] as const

const SHARP_FALLBACK_SPECIFIERS = [
  '@img/sharp-freebsd-wasm32/sharp.node',
  '@img/sharp-libvips-dev/cplusplus',
  '@img/sharp-libvips-dev/include',
  '@img/sharp-wasm32/sharp.node',
  '@img/sharp-wasm32/versions',
  '@img/sharp-webcontainers-wasm32/sharp.node',
] as const

const CANVAS_BINDING_TRIPLES = [
  'android-arm-eabi',
  'android-arm64',
  'darwin-arm64',
  'darwin-universal',
  'darwin-x64',
  'freebsd-arm64',
  'freebsd-x64',
  'linux-arm-gnueabihf',
  'linux-arm-musleabihf',
  'linux-arm64-gnu',
  'linux-arm64-musl',
  'linux-loong64-gnu',
  'linux-loong64-musl',
  'linux-ppc64-gnu',
  'linux-riscv64-gnu',
  'linux-riscv64-musl',
  'linux-s390x-gnu',
  'linux-x64-gnu',
  'linux-x64-musl',
  'openharmony-arm',
  'openharmony-arm64',
  'openharmony-x64',
  'win32-arm64-msvc',
  'win32-ia32-msvc',
  'win32-x64-gnu',
  'win32-x64-msvc',
] as const

const CANVAS_FALLBACK_SPECIFIERS = ['@napi-rs/canvas-wasm32-wasi', './skia.wasi.cjs'] as const

const DUCKDB_BINDING_PLATFORMS = [
  'darwin-arm64',
  'darwin-x64',
  'linux-arm64',
  'linux-arm64-musl',
  'linux-x64',
  'linux-x64-musl',
  'win32-arm64',
  'win32-x64',
] as const

function isMuslLinux(): boolean {
  if (typeof process.report?.getReport !== 'function') {
    return false
  }
  const report = process.report.getReport()
  if (typeof report !== 'object' || report === null || !('header' in report)) {
    return true
  }
  const header = report.header
  if (typeof header !== 'object' || header === null || !('glibcVersionRuntime' in header)) {
    return true
  }
  return header.glibcVersionRuntime === undefined
}

function napiTriple(): string {
  if (process.platform === 'linux') {
    return `linux-${process.arch}-${isMuslLinux() ? 'musl' : 'gnu'}`
  }
  if (process.platform === 'win32') {
    return `win32-${process.arch}-msvc`
  }
  return `${process.platform}-${process.arch}`
}

export function sharpPlatform(): string {
  const libcSuffix = process.platform === 'linux' && isMuslLinux() ? 'musl' : ''
  return `${process.platform}${libcSuffix}-${process.arch}`
}

export function canvasTriple(): string {
  return napiTriple()
}

export function fontShardBindingSpec(): string {
  return `font-shard-${napiTriple()}`
}

export function duckdbPlatformArch(): string {
  return process.platform === 'linux' && isMuslLinux()
    ? `linux-${process.arch}-musl`
    : `${process.platform}-${process.arch}`
}

export function requiredPlatformPackages(): string[] {
  const required = [
    `@img/sharp-${sharpPlatform()}`,
    `@napi-rs/canvas-${canvasTriple()}`,
    `@duckdb/node-bindings-${duckdbPlatformArch()}`,
    fontShardBindingSpec(),
  ]
  if (process.platform === 'linux' || process.platform === 'darwin') {
    required.push(`@img/sharp-libvips-${sharpPlatform()}`)
  }
  return required
}

export interface NativeBindingRoute {
  specifier: string
  path: string
}

export function releaseNativeBindingRoutes(): NativeBindingRoute[] {
  return [
    { specifier: `@img/sharp-${sharpPlatform()}/sharp.node`, path: 'sharp/lib/sharp.node' },
    { specifier: `@napi-rs/canvas-${canvasTriple()}`, path: 'canvas.node' },
    { specifier: `@duckdb/node-bindings-${duckdbPlatformArch()}/duckdb.node`, path: 'duckdb/duckdb.node' },
    { specifier: fontShardBindingSpec(), path: 'font-shard.node' },
  ]
}

export const NATIVE_BINDING_SPECIFIERS: readonly string[] = [
  ...SHARP_BINDING_PLATFORMS.map((platform) => `@img/sharp-${platform}/sharp.node`),
  ...SHARP_FALLBACK_SPECIFIERS,
  ...CANVAS_BINDING_TRIPLES.flatMap((triple) => [`@napi-rs/canvas-${triple}`, `./skia.${triple}.node`]),
  ...CANVAS_FALLBACK_SPECIFIERS,
  ...DUCKDB_BINDING_PLATFORMS.map((platform) => `@duckdb/node-bindings-${platform}/duckdb.node`),
].sort()
