import { testFixture } from '@kobato/api/tests/utils/type-fixture'

export function routeArgsOf<TFn extends (args: never) => unknown>(
  fn: TFn,
  args: Record<string, unknown>,
): Parameters<TFn>[0] {
  return testFixture<Parameters<TFn>[0]>(args)
}
