/* eslint-disable no-constant-binary-expression */
import type { ClassValue } from 'cn'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { describe, expect, test } from 'vitest'

// @vitest-environment happy-dom
import type { VariantProps } from '@/ui/design/lib/cva'

import { cva, cx } from '@/ui/design/lib/cva'

describe('cx', () => {
  describe.each<[ClassValue, string]>([
    [null, ''],
    [undefined, ''],
    [false && 'flex', ''],
    [true && 'flex', 'flex'],
    [['flex', null, 'italic', undefined, 'truncate'], 'flex italic truncate'],
    [
      [
        'flex',
        [
          null,
          ['italic'],
          [
            undefined,
            ['truncate', 'underline', 'line-through', 'isolate', [[[[[[[[['static', 'sticky']]]]], 'fixed']]]]],
          ],
        ],
      ],
      'flex italic truncate underline line-through isolate static sticky fixed',
    ],
    [
      ['flex', [1 && 'italic', { truncate: false, underline: null }, ['font-medium', ['font-semibold']]], 'uppercase'],
      'flex italic font-medium font-semibold uppercase',
    ],
  ])('cx(%o)', (options, expected) => {
    test(`returns ${expected}`, () => {
      expect(cx(options)).toBe(expected)
    })
  })
})

describe('cva', () => {
  describe('without base', () => {
    describe('without anything', () => {
      test('empty', () => {
        const example = cva()
        expect(example()).toBe('')
        expect(
          example({
            // @ts-expect-error: testing invalid prop
            aCheekyInvalidProp: 'lol',
          }),
        ).toBe('')
        expect(example({ class: 'truncate' })).toBe('truncate')
        expect(example({ className: 'underline' })).toBe('underline')
        expect(
          example({
            class: 'truncate',
            // @ts-expect-error: testing invalid prop
            className: 'underline',
          }),
        ).toBe('truncate underline')
      })

      test('undefined', () => {
        const example = cva(undefined)
        expect(example()).toBe('')
        expect(
          example({
            // @ts-expect-error: testing invalid prop
            aCheekyInvalidProp: 'lol',
          }),
        ).toBe('')
        expect(example({ class: 'truncate' })).toBe('truncate')
        expect(example({ className: 'underline' })).toBe('underline')
        expect(
          example({
            class: 'truncate',
            // @ts-expect-error: testing invalid prop
            className: 'underline',
          }),
        ).toBe('truncate underline')
      })

      test('null', () => {
        const example = cva(null)
        expect(example()).toBe('')
        expect(
          example({
            // @ts-expect-error: testing invalid prop
            aCheekyInvalidProp: 'lol',
          }),
        ).toBe('')
        expect(example({ class: 'truncate' })).toBe('truncate')
        expect(example({ className: 'underline' })).toBe('underline')
        expect(
          example({
            class: 'truncate',
            // @ts-expect-error: testing invalid prop
            className: 'underline',
          }),
        ).toBe('truncate underline')
      })
    })

    describe('without defaults', () => {
      const buttonWithoutBaseWithoutDefaultsString = cva(null, {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            class: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
        ],
      })
      const buttonWithoutBaseWithoutDefaultsWithClassNameString = cva(null, {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            className: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
        ],
      })

      const buttonWithoutBaseWithoutDefaultsArray = cva(null, {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            class: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
        ],
      })
      const buttonWithoutBaseWithoutDefaultsWithClassNameArray = cva(null, {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            className: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
        ],
      })

      type ButtonWithoutDefaultsWithoutBaseProps =
        | VariantProps<typeof buttonWithoutBaseWithoutDefaultsString>
        | VariantProps<typeof buttonWithoutBaseWithoutDefaultsWithClassNameString>
        | VariantProps<typeof buttonWithoutBaseWithoutDefaultsArray>
        | VariantProps<typeof buttonWithoutBaseWithoutDefaultsWithClassNameArray>

      describe.each<[ButtonWithoutDefaultsWithoutBaseProps | undefined, string]>([
        [undefined, ''],
        [{}, ''],
        [
          unsafeCast<ButtonWithoutDefaultsWithoutBaseProps>({
            aCheekyInvalidProp: 'lol',
          }),
          '',
        ],
        [{ intent: 'secondary' }, 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100'],
        [{ size: 'small' }, 'px-2 py-1 text-sm'],
        [{ disabled: true }, 'cursor-not-allowed opacity-50'],
        [
          {
            intent: 'secondary',
            size: null,
          },
          'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
        ],
        [
          { intent: 'secondary', size: undefined },
          'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
        ],
        [
          { intent: 'danger', size: 'medium' },
          'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 px-4 py-2 text-base',
        ],
        [
          { intent: 'warning', size: 'large' },
          'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 px-4 py-2.5 text-lg',
        ],
        [
          { intent: 'warning', size: 'large', disabled: true },
          'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-not-allowed opacity-50 px-4 py-2.5 text-lg line-through opacity-50',
        ],
        [{ intent: 'primary', m: 0 }, 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 m-0'],
        [{ intent: 'primary', m: 1 }, 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 m-1'],
        [
          unsafeCast<ButtonWithoutDefaultsWithoutBaseProps>({
            intent: 'primary',
            m: 1,
            class: 'truncate',
          }),
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 m-1 truncate',
        ],
        [
          unsafeCast<ButtonWithoutDefaultsWithoutBaseProps>({
            intent: 'primary',
            m: 1,
            className: 'underline',
          }),
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 m-1 underline',
        ],
      ])('button(%o)', (options, expected) => {
        test(`returns ${expected}`, () => {
          expect(buttonWithoutBaseWithoutDefaultsString(options)).toBe(expected)
          expect(buttonWithoutBaseWithoutDefaultsWithClassNameString(options)).toBe(expected)
          expect(buttonWithoutBaseWithoutDefaultsArray(options)).toBe(expected)
          expect(buttonWithoutBaseWithoutDefaultsWithClassNameArray(options)).toBe(expected)
        })
      })
    })

    describe('with defaults', () => {
      const buttonWithoutBaseWithDefaultsString = cva(null, {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            class: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: 'shadow-md',
          },
        ],
        defaultVariants: {
          m: 0,
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })
      const buttonWithoutBaseWithDefaultsWithClassNameString = cva(null, {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            className: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: 'shadow-md',
          },
        ],
        defaultVariants: {
          m: 0,
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })

      const buttonWithoutBaseWithDefaultsArray = cva(null, {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            class: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: ['shadow-md'],
          },
        ],
        defaultVariants: {
          m: 0,
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })
      const buttonWithoutBaseWithDefaultsWithClassNameArray = cva(null, {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
          m: {
            0: 'm-0',
            1: 'm-1',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            className: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: ['shadow-md'],
          },
        ],
        defaultVariants: {
          m: 0,
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })

      type ButtonWithoutBaseWithDefaultsProps =
        | VariantProps<typeof buttonWithoutBaseWithDefaultsString>
        | VariantProps<typeof buttonWithoutBaseWithDefaultsWithClassNameString>
        | VariantProps<typeof buttonWithoutBaseWithDefaultsArray>
        | VariantProps<typeof buttonWithoutBaseWithDefaultsWithClassNameArray>

      describe.each<[ButtonWithoutBaseWithDefaultsProps | undefined, string]>([
        [
          undefined,
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-0 uppercase',
        ],
        [
          {},
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-0 uppercase',
        ],
        [
          unsafeCast<ButtonWithoutBaseWithDefaultsProps>({
            aCheekyInvalidProp: 'lol',
          }),
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-0 uppercase',
        ],
        [
          { intent: 'secondary' },
          'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer px-4 py-2 text-base m-0',
        ],

        [
          { size: 'small' },
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-2 py-1 text-sm m-0',
        ],
        [
          { disabled: true },
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-not-allowed opacity-50 px-4 py-2 text-base m-0 uppercase',
        ],
        [
          {
            intent: 'secondary',
            size: null,
          },
          'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer m-0',
        ],
        [
          { intent: 'secondary', size: undefined },
          'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer px-4 py-2 text-base m-0',
        ],
        [
          { intent: 'danger', size: 'medium' },
          'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer px-4 py-2 text-base m-0 border-brand! shadow-md',
        ],
        [
          { intent: 'warning', size: 'large' },
          'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-pointer px-4 py-2.5 text-lg m-0 ring-2 border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: true },
          'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-not-allowed opacity-50 px-4 py-2.5 text-lg m-0 line-through opacity-50 border-brand!',
        ],
        [
          { intent: 'primary', m: 0 },
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-0 uppercase',
        ],
        [
          { intent: 'primary', m: 1 },
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-1 uppercase',
        ],
        [
          unsafeCast<ButtonWithoutBaseWithDefaultsProps>({
            intent: 'primary',
            m: 0,
            class: 'truncate',
          }),
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-0 uppercase truncate',
        ],
        [
          unsafeCast<ButtonWithoutBaseWithDefaultsProps>({
            intent: 'primary',
            m: 1,
            className: 'underline',
          }),
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base m-1 uppercase underline',
        ],
      ])('button(%o)', (options, expected) => {
        test(`returns ${expected}`, () => {
          expect(buttonWithoutBaseWithDefaultsString(options)).toBe(expected)
          expect(buttonWithoutBaseWithDefaultsWithClassNameString(options)).toBe(expected)
          expect(buttonWithoutBaseWithDefaultsArray(options)).toBe(expected)
          expect(buttonWithoutBaseWithDefaultsWithClassNameArray(options)).toBe(expected)
        })
      })
    })
  })

  describe('with base', () => {
    describe('without defaults', () => {
      const buttonWithBaseWithoutDefaultsString = cva('rounded-md border font-semibold', {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            class: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: 'shadow-md',
          },
        ],
      })
      const buttonWithBaseWithoutDefaultsWithClassNameString = cva('rounded-md border font-semibold', {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            className: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: 'shadow-md',
          },
        ],
      })

      const buttonWithBaseWithoutDefaultsArray = cva(['rounded-md', 'border', 'font-semibold'], {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            class: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: ['shadow-md'],
          },
        ],
      })
      const buttonWithBaseWithoutDefaultsWithClassNameArray = cva(['rounded-md', 'border', 'font-semibold'], {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            className: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: ['shadow-md'],
          },
        ],
      })

      type ButtonWithBaseWithoutDefaultsProps =
        | VariantProps<typeof buttonWithBaseWithoutDefaultsString>
        | VariantProps<typeof buttonWithBaseWithoutDefaultsWithClassNameString>
        | VariantProps<typeof buttonWithBaseWithoutDefaultsArray>
        | VariantProps<typeof buttonWithBaseWithoutDefaultsWithClassNameArray>

      describe.each<[ButtonWithBaseWithoutDefaultsProps | undefined, string]>([
        [undefined, 'rounded-md border font-semibold'],
        [{}, 'rounded-md border font-semibold'],
        [
          {
            // @ts-expect-error: testing invalid prop
            aCheekyInvalidProp: 'lol',
          },
          'rounded-md border font-semibold',
        ],
        [
          { intent: 'secondary' },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
        ],

        [{ size: 'small' }, 'rounded-md border font-semibold px-2 py-1 text-sm'],
        [{ disabled: false }, 'rounded-md border font-semibold cursor-pointer'],
        [{ disabled: true }, 'rounded-md border font-semibold cursor-not-allowed opacity-50'],
        [
          { intent: 'secondary', size: null },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
        ],
        [
          { intent: 'secondary', size: undefined },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
        ],
        [
          { intent: 'danger', size: 'medium' },
          'rounded-md border font-semibold border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 px-4 py-2 text-base border-brand! shadow-md',
        ],
        [
          { intent: 'warning', size: 'large' },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 px-4 py-2.5 text-lg border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: null },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 px-4 py-2.5 text-lg border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: true },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-not-allowed opacity-50 px-4 py-2.5 text-lg line-through opacity-50 border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: false },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-pointer px-4 py-2.5 text-lg ring-2 border-brand!',
        ],
        [
          unsafeCast<ButtonWithBaseWithoutDefaultsProps>({
            intent: 'primary',
            class: 'truncate',
          }),
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 truncate',
        ],
        [
          unsafeCast<ButtonWithBaseWithoutDefaultsProps>({
            intent: 'primary',
            className: 'underline',
          }),
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 underline',
        ],
      ])('button(%o)', (options, expected) => {
        test(`returns ${expected}`, () => {
          expect(buttonWithBaseWithoutDefaultsString(options)).toBe(expected)
          expect(buttonWithBaseWithoutDefaultsWithClassNameString(options)).toBe(expected)
          expect(buttonWithBaseWithoutDefaultsArray(options)).toBe(expected)
          expect(buttonWithBaseWithoutDefaultsWithClassNameArray(options)).toBe(expected)
        })
      })
    })

    describe('with defaults', () => {
      const buttonWithBaseWithDefaultsString = cva('rounded-md border font-semibold', {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            class: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: 'shadow-md',
          },
        ],
        defaultVariants: {
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })
      const buttonWithBaseWithDefaultsWithClassNameString = cva('rounded-md border font-semibold', {
        variants: {
          intent: {
            primary: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/90',
            secondary: 'border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100',
            warning: 'border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200',
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: 'cursor-not-allowed opacity-50',
            false: 'cursor-pointer',
          },
          size: {
            small: 'px-2 py-1 text-sm',
            medium: 'px-4 py-2 text-base',
            large: 'px-4 py-2.5 text-lg',
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: 'uppercase',
          },
          {
            intent: 'warning',
            disabled: false,
            className: 'ring-2',
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: 'border-brand!',
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: 'shadow-md',
          },
        ],
        defaultVariants: {
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })

      const buttonWithBaseWithDefaultsArray = cva(['rounded-md', 'border', 'font-semibold'], {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            class: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            class: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            class: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            class: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            class: ['shadow-md'],
          },
        ],
        defaultVariants: {
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })
      const buttonWithBaseWithDefaultsWithClassNameArray = cva(['rounded-md', 'border', 'font-semibold'], {
        variants: {
          intent: {
            primary: ['border-transparent', 'bg-primary', 'text-primary-foreground', 'hover:bg-primary/90'],
            secondary: ['border-line-muted', 'bg-secondary', 'text-secondary-foreground', 'hover:bg-ga-100'],
            warning: ['border-status-warn-border', 'bg-ga-100', 'text-status-warn-fg', 'hover:bg-ga-200'],
            danger: [
              'border-destructive',
              [1 && 'bg-destructive', { baz: false, bat: null }, ['text-destructive-foreground']],
              'hover:bg-destructive/90',
            ],
          },
          disabled: {
            true: ['cursor-not-allowed', 'opacity-50'],
            false: ['cursor-pointer'],
          },
          size: {
            small: ['px-2', 'py-1', 'text-sm'],
            medium: ['px-4', 'py-2', 'text-base'],
            large: ['px-4', 'py-2.5', 'text-lg'],
          },
        },
        compoundVariants: [
          {
            intent: 'primary',
            size: 'medium',
            className: ['uppercase'],
          },
          {
            intent: 'warning',
            disabled: false,
            className: ['ring-2'],
          },
          {
            intent: 'warning',
            disabled: true,
            className: ['line-through', [1 && 'opacity-50', { baz: false, bat: null }]],
          },
          {
            intent: ['warning', 'danger'],
            className: ['border-brand!'],
          },
          {
            intent: ['warning', 'danger'],
            size: 'medium',
            className: ['shadow-md'],
          },
        ],
        defaultVariants: {
          disabled: false,
          intent: 'primary',
          size: 'medium',
        },
      })

      type ButtonWithBaseWithDefaultsProps =
        | VariantProps<typeof buttonWithBaseWithDefaultsString>
        | VariantProps<typeof buttonWithBaseWithDefaultsWithClassNameString>
        | VariantProps<typeof buttonWithBaseWithDefaultsArray>
        | VariantProps<typeof buttonWithBaseWithDefaultsWithClassNameArray>

      describe.each<[ButtonWithBaseWithDefaultsProps | undefined, string]>([
        [
          undefined,
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase',
        ],
        [
          {},
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase',
        ],
        [
          unsafeCast<ButtonWithBaseWithDefaultsProps>({
            aCheekyInvalidProp: 'lol',
          }),
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase',
        ],
        [
          { intent: 'secondary' },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer px-4 py-2 text-base',
        ],

        [
          { size: 'small' },
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-2 py-1 text-sm',
        ],
        [
          { disabled: null },
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 px-4 py-2 text-base uppercase',
        ],
        [
          { disabled: false },
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase',
        ],
        [
          { disabled: true },
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-not-allowed opacity-50 px-4 py-2 text-base uppercase',
        ],
        [
          { intent: 'secondary', size: null },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer',
        ],
        [
          { intent: 'secondary', size: undefined },
          'rounded-md border font-semibold border-line-muted bg-secondary text-secondary-foreground hover:bg-ga-100 cursor-pointer px-4 py-2 text-base',
        ],
        [
          { intent: 'danger', size: 'medium' },
          'rounded-md border font-semibold border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer px-4 py-2 text-base border-brand! shadow-md',
        ],
        [
          { intent: 'warning', size: 'large' },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-pointer px-4 py-2.5 text-lg ring-2 border-brand!',
        ],
        [
          {
            intent: 'warning',
            size: 'large',
            disabled: null,
          },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 px-4 py-2.5 text-lg border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: true },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-not-allowed opacity-50 px-4 py-2.5 text-lg line-through opacity-50 border-brand!',
        ],
        [
          { intent: 'warning', size: 'large', disabled: false },
          'rounded-md border font-semibold border-status-warn-border bg-ga-100 text-status-warn-fg hover:bg-ga-200 cursor-pointer px-4 py-2.5 text-lg ring-2 border-brand!',
        ],
        [
          unsafeCast<ButtonWithBaseWithDefaultsProps>({
            intent: 'primary',
            class: 'truncate',
          }),
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase truncate',
        ],
        [
          unsafeCast<ButtonWithBaseWithDefaultsProps>({
            intent: 'primary',
            className: 'underline',
          }),
          'rounded-md border font-semibold border-transparent bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer px-4 py-2 text-base uppercase underline',
        ],
      ])('button(%o)', (options, expected) => {
        test(`returns ${expected}`, () => {
          expect(buttonWithBaseWithDefaultsString(options)).toBe(expected)
          expect(buttonWithBaseWithDefaultsWithClassNameString(options)).toBe(expected)
          expect(buttonWithBaseWithDefaultsArray(options)).toBe(expected)
          expect(buttonWithBaseWithDefaultsWithClassNameArray(options)).toBe(expected)
        })
      })
    })
  })

  describe('composing classes', () => {
    type BoxProps = VariantProps<typeof box>
    const box = cva(['isolate', 'truncate'], {
      variants: {
        margin: { 0: 'm-0', 2: 'm-2', 4: 'm-4', 8: 'm-8' },
        padding: { 0: 'p-0', 2: 'p-2', 4: 'p-4', 8: 'p-8' },
      },
      defaultVariants: {
        margin: 0,
        padding: 0,
      },
    })

    type CardBaseProps = VariantProps<typeof cardBase>
    const cardBase = cva(['rounded-md', 'border', 'shadow-xs'], {
      variants: {
        shadow: {
          md: 'shadow-md',
          lg: 'shadow-lg',
          xl: 'shadow-xl',
        },
      },
    })

    interface CardProps extends BoxProps, CardBaseProps {}
    const card = ({ margin, padding, shadow }: CardProps = {}) => cx(box({ margin, padding }), cardBase({ shadow }))

    describe.each<[CardProps | undefined, string]>([
      [undefined, 'isolate truncate m-0 p-0 rounded-md border shadow-xs'],
      [{}, 'isolate truncate m-0 p-0 rounded-md border shadow-xs'],
      [{ margin: 4 }, 'isolate truncate m-4 p-0 rounded-md border shadow-xs'],
      [{ padding: 4 }, 'isolate truncate m-0 p-4 rounded-md border shadow-xs'],
      [{ margin: 2, padding: 4 }, 'isolate truncate m-2 p-4 rounded-md border shadow-xs'],
      [{ shadow: 'md' }, 'isolate truncate m-0 p-0 rounded-md border shadow-xs shadow-md'],
    ])('card(%o)', (options, expected) => {
      test(`returns ${expected}`, () => {
        expect(card(options)).toBe(expected)
      })
    })
  })
})
