import '@kobato/inkling-demo/styles/demo.css'
import '@kobato/inkling/styles/variants.css'
import '@kobato/inkling/styles/index.css'
import '@kobato/ui/styles/ui.css'
import '@kobato/inkling-demo/styles/public.css'
import type { ReactNode } from 'react'

import { uiMessagesEnUS } from '@kobato/i18n/messages/ui/en-US'
import Navigator from '@kobato/inkling-demo/components/Navigator'
import { I18nProvider } from '@kobato/ui/lib/I18nProvider'
import { Links, Outlet, Scripts } from 'react-router'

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
  return <div className="inkling-lexical top" />
}

export default function App() {
  return (
    <I18nProvider locale="en-US" messages={uiMessagesEnUS}>
      <Navigator />
      <Outlet />
    </I18nProvider>
  )
}
