import type { QueryFilters } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@renderer/components/IconButton'
import { Tooltip } from '@renderer/components/Tooltip'

import { DateHelper } from '@renderer/helpers/DateHelper'
import { StyleHelper } from '@renderer/helpers/StyleHelper'

import { useLastUpdated, useRefetch } from '@renderer/hooks/useQuery'
import { useLanguageSelector } from '@renderer/hooks/useSettingsSelector'

import TbRefresh from '@renderer/assets/images/tb-refresh.svg?react'

type TProps = {
  filters?: QueryFilters
}

export const RefreshAction = ({ filters }: TProps) => {
  const { t } = useTranslation('components', { keyPrefix: 'refreshAction' })
  const { refetch, isRefetching } = useRefetch(filters)
  const lastUpdated = useLastUpdated(filters)
  const { language } = useLanguageSelector()

  return (
    <div className="flex items-center gap-x-2">
      {lastUpdated && (
        <p className="text-xs text-gray-300 italic">
          {t('lastUpdated', {
            date: isRefetching ? t('emptyDate') : DateHelper.formatLocalized(lastUpdated, { language, format: 'p' }),
          })}
        </p>
      )}

      <Tooltip title={isRefetching ? '' : t('refreshLabel')}>
        <IconButton
          aria-label={t('refreshLabel')}
          size="sm"
          colorSchema="neon"
          compacted
          disabled={isRefetching}
          icon={<TbRefresh className={StyleHelper.mergeStyles({ 'animate-spin': isRefetching })} />}
          onClick={refetch}
        />
      </Tooltip>
    </div>
  )
}
