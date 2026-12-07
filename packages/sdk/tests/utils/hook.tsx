import { renderToStaticMarkup } from 'react-dom/server'

export function renderHookValue<T>(hook: () => T): T {
  const box: { current: T | undefined } = { current: undefined }
  function Harness() {
    box.current = hook()
    return null
  }
  renderToStaticMarkup(<Harness />)
  return box.current!
}
