import type { CardMenuSource } from '../cards/card-menu-build'

import TableCardIcon from '../../assets/icons/inkling-card-type-table.svg?react'
import { INSERT_TABLE_COMMAND } from '../../plugins/behaviour/table'
import { TABLE_MENU_COPY } from './table-menu-copy'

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
