import { lazy, Suspense, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import type { SurfaceValue } from '../../services/intelligentUi/surfaceData.js'
import {
  gallerySchema,
  mapSchema,
  plotSchema,
  sceneSchema,
  type GalleryData,
} from '../../services/intelligentUi/visualSchema.js'
import { Button } from '../base/Button.js'
import styles from './IntelligentUi.module.css'

const Plot = lazy(() =>
  import('./SurfacePlot.js').then(({ SurfacePlot }) => ({ default: SurfacePlot }))
)
const MapView = lazy(() =>
  import('./SurfaceMap.js').then(({ SurfaceMap }) => ({ default: SurfaceMap }))
)
const Scene = lazy(() =>
  import('./SurfaceScene.js').then(({ SurfaceScene }) => ({ default: SurfaceScene }))
)

function Gallery({ items, label }: { items: GalleryData; label: string }) {
  const t = useTranslate()
  const [index, setIndex] = useState(0)
  const current = Math.min(index, items.length - 1)
  const item = items[current]
  return (
    <section aria-label={label} className={styles.surfaceStack}>
      <strong className={styles.widgetHeading}>{label}</strong>
      <figure className={styles.surfaceMedia}>
        <div className={styles.mediaViewport}>
          {item.type === 'image' ? (
            <img src={item.url} alt={item.label} loading="lazy" referrerPolicy="no-referrer" />
          ) : (
            <video src={item.url} aria-label={item.label} controls preload="none" playsInline />
          )}
        </div>
        <figcaption>
          <span>{item.label}</span>
          {item.credit && <small>{item.credit}</small>}
        </figcaption>
      </figure>
      {items.length > 1 && (
        <div className={styles.actions}>
          <Button
            size="s"
            variant="outlined"
            disabled={current === 0}
            onClick={() => setIndex(current - 1)}
          >
            {t('intelligentUiPrevious')}
          </Button>
          <Button
            size="s"
            variant="outlined"
            disabled={current === items.length - 1}
            onClick={() => setIndex(current + 1)}
          >
            {t('intelligentUiNext')}
          </Button>
          <span role="status" className={styles.mediaPosition}>
            {current + 1} / {items.length}
          </span>
        </div>
      )}
    </section>
  )
}

export function SurfaceVisual({
  kind,
  label,
  data,
}: {
  kind: 'plot' | 'map' | 'scene' | 'gallery'
  label: string
  data: SurfaceValue | undefined
}) {
  const t = useTranslate()
  const signature = JSON.stringify(data)
  const validated = useMemo(() => {
    const input: unknown = signature === undefined ? null : JSON.parse(signature)
    switch (kind) {
      case 'plot':
        return { kind, result: plotSchema.safeParse(input) }
      case 'map':
        return { kind, result: mapSchema.safeParse(input) }
      case 'scene':
        return { kind, result: sceneSchema.safeParse(input) }
      case 'gallery':
        return { kind, result: gallerySchema.safeParse(input) }
    }
  }, [kind, signature])
  if (!validated.result.success) {
    return <p className={styles.description}>{t('intelligentUiUnavailable')}</p>
  }
  return (
    <Suspense fallback={<p className={styles.description}>{t('intelligentUiGenerating')}</p>}>
      {validated.kind === 'plot' && <Plot label={label} data={validated.result.data} />}
      {validated.kind === 'map' && <MapView label={label} data={validated.result.data} />}
      {validated.kind === 'scene' && <Scene label={label} data={validated.result.data} />}
      {validated.kind === 'gallery' && <Gallery label={label} items={validated.result.data} />}
    </Suspense>
  )
}
