import type { Locale } from '../settings.js'
import { formatDate } from '../../utils/format.js'
import { translate } from '../../i18n/index.js'

const formatLocalTime = (date: Date): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

/** 模型约定的四项时间与语言信息；日期、星期与时间均使用本地时区。 */
export const createLatestReminder = (
  { locale }: { locale: Locale },
  now = new Date()
): string =>
  [
    formatDate(now),
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now),
    formatLocalTime(now),
    translate('latestReminderLanguage'),
  ].join(',')
