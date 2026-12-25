import type { ReactNode } from 'react'

import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Card, CardContent, CardHeader, CardTitle } from '@kobato/sdk/document/ui/card'
import { Label } from '@kobato/sdk/document/ui/label'
import { Textarea } from '@kobato/sdk/document/ui/textarea'

import type {
  SidebarPublishStatus,
  SidebarRevisionSummary,
  SidebarSaveStatus,
} from '@/ui/editor-shell/editor-shell-types'

import { PublishStatusRow } from '@/ui/editor-meta/PublishStatusRow'

interface BasicInfoCardProps {
  summaryId: string
  summary: string
  onSummaryChange: (value: string) => void
  publishStatus?: SidebarPublishStatus | null
  revisionSummary?: SidebarRevisionSummary | null
  saveStatus: SidebarSaveStatus
  publishedAt: string
  onChangePublishedAt: (value: string) => void
  disabled?: boolean
  children?: ReactNode
}

export function BasicInfoCard({
  summaryId,
  summary,
  onSummaryChange,
  publishStatus,
  revisionSummary,
  saveStatus,
  publishedAt,
  onChangePublishedAt,
  disabled,
  children,
}: BasicInfoCardProps) {
  const { t } = useI18n()
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('admin.editor.basicInfo')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <PublishStatusRow
          status={publishStatus ?? 'never-saved'}
          revisionSummary={revisionSummary ?? null}
          saveStatus={saveStatus}
          publishedAt={publishedAt}
          onChangePublishedAt={onChangePublishedAt}
          disabled={disabled}
        />
        <div className="grid gap-2">
          <Label htmlFor={summaryId}>{t('admin.editor.summary')}</Label>
          <Textarea
            id={summaryId}
            value={summary}
            onChange={(e) => onSummaryChange(e.target.value)}
            rows={3}
            maxLength={500}
            disabled={disabled}
            placeholder={t('admin.editor.summaryPlaceholder')}
          />
        </div>
        {children}
      </CardContent>
    </Card>
  )
}
