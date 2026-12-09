import React, { useMemo } from 'react';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { InlineLoading, InlineNotification } from '@carbon/react';
import { formatDate, useConfig } from '@openmrs/esm-framework';
import { type ConfigObject } from '../config-schema';
import { useQuotaEvaluation } from '../quota/use-quota-evaluation';
import type { QuotaLevel, QuotaLimitResult } from '../types';
import type { AppointmentService } from './types';
import { addMinutesToTime, to24HourTime } from './booking-time';
import styles from './booking-capacity.scss';

interface BookingCapacityProps {
  serviceName?: string;
  services?: Array<AppointmentService>;
  startDate?: Date | null;
  startTime?: string;
  timeFormat?: 'AM' | 'PM';
  duration?: number | null;
  isAllDay?: boolean;
  isRecurring?: boolean;
}

function getLevelClassName(level: QuotaLevel): string {
  switch (level) {
    case 'ok':
      return styles.levelOk;
    case 'warn':
      return styles.levelWarn;
    case 'full':
      return styles.levelFull;
    default:
      return styles.levelNone;
  }
}

function getLevelNotificationKind(level: QuotaLevel): 'info' | 'warning' | 'error' | undefined {
  switch (level) {
    case 'warn':
      return 'warning';
    case 'full':
      return 'error';
    default:
      return undefined;
  }
}

const QuotaLimitRow: React.FC<{ limit: QuotaLimitResult }> = ({ limit }) => {
  const { t } = useTranslation();
  const percentUsed = limit.limit > 0 ? Math.round((limit.booked / limit.limit) * 100) : 0;

  return (
    <div className={classNames(styles.limitRow, getLevelClassName(limit.level))}>
      <div className={styles.limitHeader}>{limit.label}</div>
      <div className={styles.limitMeta}>
        {t('quotaBookedOfLimit', '{{booked}} / {{limit}} booked ({{percent}}%)', {
          booked: limit.booked,
          limit: limit.limit,
          percent: percentUsed,
        })}
      </div>
    </div>
  );
};

/**
 * Capacity for the service, date, and time already entered on the booking form.
 */
const BookingCapacity: React.FC<BookingCapacityProps> = ({
  serviceName,
  services,
  startDate,
  startTime,
  timeFormat,
  duration,
  isAllDay,
  isRecurring,
}) => {
  const { t } = useTranslation();
  const config = useConfig<ConfigObject>();
  const serviceUuid = useMemo(
    () => services?.find((service) => service.name === serviceName)?.uuid,
    [serviceName, services],
  );
  const startTime24 = !isAllDay && startTime && timeFormat ? to24HourTime(startTime, timeFormat) : null;
  const endTime24 =
    startTime24 && duration != null && Number.isFinite(duration) ? addMinutesToTime(startTime24, duration) : null;

  const { evaluation, isLoading, error } = useQuotaEvaluation({
    serviceUuid,
    date: startDate ?? null,
    startTime: startTime24 ?? undefined,
    endTime: endTime24 ?? undefined,
    enabled: config.enabled && Boolean(serviceUuid && startDate),
  });

  if (!config.enabled) {
    return null;
  }

  const primaryNotificationKind = evaluation ? getLevelNotificationKind(evaluation.primaryLevel) : undefined;

  return (
    <section className={styles.capacity} aria-label={t('quotaPanelTitle', 'Check service capacity')}>
      <div className={styles.sectionTitle}>{t('quotaResults', 'Capacity status')}</div>

      {isRecurring && (
        <InlineNotification
          kind="info"
          lowContrast
          subtitle={t(
            'recurringQuotaNote',
            'Showing capacity for the first appointment date only. Check each date in the series individually.',
          )}
          title={t('recurringAppointment', 'Recurring appointment')}
        />
      )}

      {!serviceUuid || !startDate ? (
        <InlineNotification
          kind="info"
          lowContrast
          subtitle={t('quotaSelectServiceAndDate', 'Choose a service and date to check capacity.')}
          title={t('quotaAwaitingInput', 'Waiting for input')}
        />
      ) : isLoading ? (
        <InlineLoading description={t('quotaLoading', 'Checking capacity...')} />
      ) : error ? (
        <InlineNotification
          kind="error"
          lowContrast
          subtitle={t('quotaLoadError', 'Could not load capacity data. Try again.')}
          title={t('error', 'Error')}
        />
      ) : evaluation ? (
        <>
          {primaryNotificationKind && (
            <InlineNotification
              kind={primaryNotificationKind}
              lowContrast
              subtitle={
                evaluation.primaryLevel === 'full'
                  ? t('quotaFullMessage', 'This service is at or over its configured limit for the selected scope.')
                  : t('quotaWarnMessage', 'This service is nearing its configured limit for the selected scope.')
              }
              title={
                evaluation.primaryLevel === 'full'
                  ? t('quotaFull', 'At capacity')
                  : t('quotaNearCapacity', 'Near capacity')
              }
            />
          )}

          {evaluation.limits.length === 0 ? (
            <InlineNotification
              kind="info"
              lowContrast
              subtitle={t(
                'quotaNoLimitsConfigured',
                'No day or service limits are configured for this service on the selected date.',
              )}
              title={t('quotaNoLimits', 'No limits apply')}
            />
          ) : (
            evaluation.limits.map((limit) => <QuotaLimitRow key={`${limit.type}-${limit.label}`} limit={limit} />)
          )}

          <div className={styles.limitMeta}>
            {t('quotaCheckedForDate', 'Checked for {{date}}', {
              date: formatDate(startDate, { mode: 'standard', time: false }),
            })}
          </div>
        </>
      ) : null}
    </section>
  );
};

export default BookingCapacity;
