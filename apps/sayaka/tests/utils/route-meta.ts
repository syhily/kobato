import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

export function routeArgsOf<TFn extends (args: never) => unknown>(
  fn: TFn,
  args: Record<string, unknown>,
): Parameters<TFn>[0] {
  return unsafeCast<Parameters<TFn>[0]>(args)
}
