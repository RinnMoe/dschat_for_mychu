import type { Locale } from '../settings.js'
import { formatDate } from '../../utils/format.js'
import { translate } from '../../i18n/index.js'
import { isEmbedded } from '../../mychu/host.js'

/** DeepSeek 服务端要求的五段元信息：<日期>,<星期>,,<平台>,<语言>（地区留空）。 */
export const createLatestReminder = (
  { locale }: { locale: Locale },
  now = new Date(),
  embedded = isEmbedded()
): string =>
  [
    formatDate(now),
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now),
    '',
    embedded ? 'App' : 'Web',
    translate('latestReminderLanguage'),
  ].join(',')
