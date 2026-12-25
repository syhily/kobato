import { Card, CardContent } from '@kobato/sdk/document/ui/card'
import { type ReactNode } from 'react'

function AdminListPageRoot({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6">{children}</div>
}

interface HeaderFilters {
  bar: ReactNode
  expanded: boolean
}

interface HeaderProps {
  title: ReactNode
  description?: string
  meta?: ReactNode
  filters?: HeaderFilters
  children?: ReactNode
}

function AdminListPageHeader({ title, description, meta, filters, children }: HeaderProps) {
  const collapsedBar = filters && !filters.expanded ? filters.bar : null
  return (
    <>
      <header className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div>
          {meta != null ? (
            <div className="flex items-baseline gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
              <span className="text-sm font-normal text-muted-foreground">{meta}</span>
            </div>
          ) : (
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          )}
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {children || collapsedBar ? (
          <div className="flex flex-wrap gap-2">
            {collapsedBar}
            {children}
          </div>
        ) : null}
      </header>
      {filters?.expanded ? filters.bar : null}
    </>
  )
}

interface ToolbarProps {
  children: ReactNode
}

function AdminListPageToolbar({ children }: ToolbarProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  )
}

interface BodyProps {
  children: ReactNode
}

function AdminListPageBody({ children }: BodyProps) {
  return <>{children}</>
}

export const AdminListPage = Object.assign(AdminListPageRoot, {
  Header: AdminListPageHeader,
  Toolbar: AdminListPageToolbar,
  Body: AdminListPageBody,
})
