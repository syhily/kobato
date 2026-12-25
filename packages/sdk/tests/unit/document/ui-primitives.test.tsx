import { Button } from '@kobato/sdk/document/ui/button'
import { Input } from '@kobato/sdk/document/ui/input'
import { Select, SelectTrigger } from '@kobato/sdk/document/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@kobato/sdk/document/ui/tabs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

describe('document ui primitives contract', () => {
  it('keeps Button relatively positioned so absolute icon children anchor to the button', () => {
    for (const size of ['default', 'icon', 'icon-sm', 'icon-xs', 'icon-lg'] as const) {
      const html = renderToStaticMarkup(<Button size={size}>icon</Button>)
      expect(html, `size=${size}`).toContain('relative')
    }
  })

  it('gives outline Button a visible border and no default transparent border override', () => {
    const outline = renderToStaticMarkup(<Button variant="outline">ok</Button>)
    expect(outline).toContain('border-input')
    expect(outline).not.toContain('border-transparent')

    const solid = renderToStaticMarkup(<Button variant="default">ok</Button>)
    expect(solid).not.toContain('border-transparent')
  })

  it('keeps data-icon sm/lg overrides more specific than the default svg size-4 fallback', () => {
    const html = renderToStaticMarkup(<Button>icon</Button>)
    expect(html).toContain('[&amp;_[data-icon=sm]:not([class*=size-])]:size-3')
    expect(html).toContain('[&amp;_[data-icon=lg]:not([class*=size-])]:size-5')
  })

  it('keeps small Input mobile font size at 16px to prevent iOS focus zoom', () => {
    for (const size of ['xs', 'sm', 'default'] as const) {
      const html = renderToStaticMarkup(<Input size={size} />)
      const classes = /class="([^"]*)"/.exec(html)?.[1]?.split(/\s+/) ?? []
      expect(classes, `size=${size}`).toContain('text-base')
      expect(classes, `size=${size}`).not.toContain('text-xs')
      expect(classes, `size=${size}`).not.toContain('text-sm')
    }
  })

  it('merges TabsTrigger size variants over the default text-sm typography', () => {
    const renderTabClasses = (size?: 'sm' | 'xs'): string[] => {
      const html = renderToStaticMarkup(
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a" size={size}>
              tab
            </TabsTrigger>
          </TabsList>
        </Tabs>,
      )
      const tabTag = /<[^>]*data-slot="tabs-trigger"[^>]*>/.exec(html)?.[0] ?? ''
      return (/\bclass="([^"]*)"/.exec(tabTag)?.[1] ?? '').split(/\s+/)
    }

    const smClasses = renderTabClasses('sm')
    expect(smClasses).toContain('text-xs')
    expect(smClasses).not.toContain('text-sm')

    const xsClasses = renderTabClasses('xs')
    expect(xsClasses).toContain('text-xs')
    expect(xsClasses).not.toContain('text-sm')
    expect(xsClasses).toContain('px-2')

    const defaultClasses = renderTabClasses(undefined)
    expect(defaultClasses).toContain('text-sm')
    expect(defaultClasses).not.toContain('text-xs')
  })

  it('keeps Button destructive-row variant styling text transparent until its group parent is hovered', () => {
    const html = renderToStaticMarkup(<Button variant="destructive-row">delete</Button>)
    const classes = (/class="([^"]*)"/.exec(html)?.[1] ?? '').split(/\s+/)
    expect(classes).toContain('text-destructive')
    expect(classes).toContain('group-hover/delete:text-white')
    expect(classes).not.toContain('bg-destructive/10')
  })

  it('merges SelectTrigger outline variant with sm size without losing height or background fill', () => {
    const html = renderToStaticMarkup(
      <Select items={[{ value: 'a', label: 'A' }]} value="a">
        <SelectTrigger size="sm" variant="outline">
          <span>A</span>
        </SelectTrigger>
      </Select>,
    )
    const classes = (/class="([^"]*)"/.exec(html)?.[1] ?? '').split(/\s+/)
    expect(classes).toContain('h-9')
    expect(classes).toContain('bg-background')
    expect(classes).toContain('font-medium')
    expect(classes).toContain('hover:bg-accent')
    expect(classes).not.toContain('bg-transparent')
    expect(classes).not.toContain('h-10')
    expect(html).toContain('data-size="sm"')
  })
})
