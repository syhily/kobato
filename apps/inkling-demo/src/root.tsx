import '@kobato/inkling-demo/styles/demo.css'
import '@kobato/inkling/styles/variants.css'
import '@kobato/inkling/styles/index.css'
import '@kobato/inkling-demo/styles/public.css'
import type { InklingHostValue, InklingTranslate } from '@kobato/sdk/context/InklingHostContext'
import type { ReactNode } from 'react'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import Navigator from '@kobato/inkling-demo/components/Navigator'
import { InklingHostProvider } from '@kobato/sdk/context/InklingHostContext'
import { createIntl, createIntlCache } from 'react-intl'
import { Links, Outlet, Scripts } from 'react-router'

const uiMessagesEnUS = uiMessagesFor('en-US')

const intl = createIntl({ locale: 'en-US', messages: uiMessagesEnUS }, createIntlCache())
const t: InklingTranslate = (id, params) => {
  const formatted = intl.formatMessage({ id }, params)
  return typeof formatted === 'string' ? formatted : String(formatted)
}
const hostValue: InklingHostValue = { locale: 'en-US', t, resolvedTheme: 'light' }

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <title>Inkling Lexical Demo</title>
        <Links />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

export function HydrateFallback() {
  return <div className="relative flex size-full overflow-x-hidden" />
}

export default function App() {
  return (
    <InklingHostProvider value={hostValue}>
      <Navigator />
      <Outlet />
    </InklingHostProvider>
  )
}
