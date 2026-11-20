import { MdAdd, MdRemove } from 'react-icons/md'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import styles from './IntelligentUi.module.css'

export function ViewZoom({
  zoomIn,
  zoomOut,
  canZoomIn = true,
  canZoomOut = true,
}: {
  zoomIn: () => void
  zoomOut: () => void
  canZoomIn?: boolean
  canZoomOut?: boolean
}) {
  const t = useTranslate()
  const inLabel = t('intelligentUiZoomIn')
  const outLabel = t('intelligentUiZoomOut')

  return (
    <>
      <Button
        size="s"
        variant="outlined"
        className={styles.viewZoomButton}
        aria-label={inLabel}
        title={inLabel}
        disabled={!canZoomIn}
        onClick={zoomIn}
      >
        <MdAdd aria-hidden="true" />
      </Button>
      <Button
        size="s"
        variant="outlined"
        className={styles.viewZoomButton}
        aria-label={outLabel}
        title={outLabel}
        disabled={!canZoomOut}
        onClick={zoomOut}
      >
        <MdRemove aria-hidden="true" />
      </Button>
    </>
  )
}
