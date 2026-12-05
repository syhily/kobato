import type { CardMenuSource } from '@kobato/inkling/nodes/cards/card-menu-build'

import TableCardIcon from '@kobato/inkling/assets/icons/inkling-card-type-table.svg?react'
import { TABLE_MENU_COPY } from '@kobato/inkling/nodes/table/table-menu-copy'
import { INSERT_TABLE_COMMAND } from '@kobato/inkling/plugins/behaviour/table'

export const TABLE_MENU_SOURCE: [string, CardMenuSource] = [
  'table',
  {
    cardMenu: [
      {
        ...TABLE_MENU_COPY,
        Icon: TableCardIcon,
        insertCommand: INSERT_TABLE_COMMAND,
        matches: ['table', 'grid'],
        priority: 3,
        shortcut: '/table',
      },
    ],
  },
]
