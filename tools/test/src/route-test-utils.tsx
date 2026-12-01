import type { FC } from 'react'

function isRouteComponent(value: unknown): value is FC<Record<string, unknown>> {
  return typeof value === 'function'
}

export function asRoute(component: unknown): FC<Record<string, unknown>> {
  if (!isRouteComponent(component)) {
    throw new TypeError('asRoute expects a React component function')
  }
  return component
}
