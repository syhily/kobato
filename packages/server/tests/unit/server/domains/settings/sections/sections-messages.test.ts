import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'admin.settings.comments.error.mirrorInvalid',
  },
  {
    key: 'admin.settings.comments.error.duplicateSource',
  },
  {
    key: 'admin.settings.socials.error.fixedType',
    params: { network: 'GitHub', type: 'link' },
  },
  {
    key: 'admin.settings.socials.error.duplicateNetwork',
    params: { network: 'GitHub' },
  },
  {
    key: 'admin.settings.cache.error.prefixFormat',
  },
  {
    key: 'admin.settings.cache.error.prefixOverlap',
    params: { right: 'posts', rightPrefix: 'post:', left: 'pages', leftPrefix: 'page:' },
  },
  {
    key: 'admin.settings.cache.error.reservedPrefix',
    params: { prefix: 'session:x', reserved: 'session:' },
  },
  {
    key: 'admin.settings.backup.error.dayOfWeekRequired',
  },
  {
    key: 'admin.settings.backup.error.dayOfMonthRequired',
  },
  {
    key: 'admin.settings.backup.error.encryptionPasswordRequired',
  },
  {
    key: 'admin.settings.backup.error.encryptionPasswordTooShort',
    params: { min: 8 },
  },
  {
    key: 'admin.settings.sidebar.error.customQuotesTooFew',
    params: { min: 10 },
  },
  {
    key: 'admin.settings.mail.error.hostnameInvalid',
  },
  {
    key: 'admin.settings.observability.error.endpointInvalid',
  },
  {
    key: 'admin.settings.observability.error.endpointHttps',
  },
  {
    key: 'admin.settings.observability.error.organizationInvalid',
  },
  {
    key: 'admin.settings.fonts.error.familyInvalid',
  },
]

registerMessageLocaleSuite('sections messages', CASES)
