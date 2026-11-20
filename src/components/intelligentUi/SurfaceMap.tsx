import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { materialColor } from '../../app/materialTheme.js'
import { useTheme } from '../../app/theme.js'
import { useTranslate } from '../../i18n/index.js'
import type { MapData } from '../../services/intelligentUi/visualSchema.js'
import { Button } from '../base/Button.js'
import { ViewZoom } from './ViewZoom.js'
import styles from './IntelligentUi.module.css'

const TILE_URL =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'

const MIN_ZOOM = 0
const MAX_ZOOM = 16
const FIT_VIEW: L.FitBoundsOptions = { padding: [22, 22], maxZoom: 15, animate: false }

export function SurfaceMap({ label, data }: { label: string; data: MapData }) {
  const t = useTranslate()
  const theme = useTheme()
  const accent = materialColor('primary')
  const markerFill = materialColor('tertiary')
  const markerStroke = materialColor('surface')
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markers = useRef<L.CircleMarker[]>([])
  const bounds = useRef<L.LatLngBounds | null>(null)
  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [online, setOnline] = useState(false)
  const [tileError, setTileError] = useState(false)

  useEffect(() => {
    if (!host.current) {
      return undefined
    }
    const instance = L.map(host.current, {
      dragging: !window.matchMedia('(pointer: coarse)').matches,
      scrollWheelZoom: false,
      worldCopyJump: true,
      zoomControl: false,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    })
    instance.on('zoomend', () => setZoom(instance.getZoom()))
    instance.on('popupopen', ({ popup }: L.PopupEvent) => {
      popup
        .getElement()
        ?.querySelector('.leaflet-popup-close-button')
        ?.setAttribute('aria-label', t('close'))
    })
    map.current = instance
    const observer = new ResizeObserver(() => instance.invalidateSize())
    observer.observe(host.current)
    return () => {
      observer.disconnect()
      instance.remove()
      map.current = null
    }
  }, [t])

  useEffect(() => {
    const instance = map.current
    if (!instance) {
      return undefined
    }
    const layer = L.layerGroup().addTo(instance)
    const points = L.latLngBounds(data.points.map(({ at }) => at))
    bounds.current = points
    if (data.route) {
      L.polyline(data.route, { weight: 3, color: accent }).addTo(layer)
      points.extend(L.latLngBounds(data.route))
    }
    markers.current = data.points.map(({ at, label: title, detail }) => {
      const content = document.createElement('div')
      const heading = document.createElement('strong')
      heading.textContent = title
      content.append(heading)
      if (detail) {
        const body = document.createElement('p')
        body.className = styles.surfacePopupDetail
        body.textContent = detail
        content.append(body)
      }
      return L.circleMarker(at, {
        radius: 7,
        color: markerStroke,
        fillColor: markerFill,
        fillOpacity: 1,
      })
        .bindPopup(content, { maxWidth: 224, maxHeight: 120, autoPanPadding: [8, 8] })
        .addTo(layer)
    })
    instance.fitBounds(points, FIT_VIEW)
    setZoom(instance.getZoom())
    return () => {
      layer.remove()
    }
  }, [data, theme, t, accent, markerFill, markerStroke])

  useEffect(() => {
    const instance = map.current
    if (!online || !instance) {
      return undefined
    }
    setTileError(false)
    const tiles = L.tileLayer(TILE_URL, {
      attribution: 'USGS The National Map',
      maxZoom: MAX_ZOOM,
      referrerPolicy: 'no-referrer',
    })
      .on('tileerror', () => setTileError(true))
      .addTo(instance)
    return () => {
      tiles.remove()
    }
  }, [online, t])

  return (
    <section className={styles.surfaceStack} aria-label={label}>
      <strong className={styles.widgetHeading}>{label}</strong>
      <div className={styles.surfaceMap} ref={host} aria-label={label} />
      <div className={styles.actions}>
        <ViewZoom
          zoomIn={() => map.current?.zoomIn()}
          zoomOut={() => map.current?.zoomOut()}
          canZoomIn={zoom < MAX_ZOOM}
          canZoomOut={zoom > MIN_ZOOM}
        />
        <Button
          size="s"
          variant="outlined"
          onClick={() => {
            if (bounds.current) {
              map.current?.fitBounds(bounds.current, FIT_VIEW)
            }
          }}
        >
          {t('intelligentUiResetView')}
        </Button>
        <Button
          size="s"
          variant="outlined"
          aria-pressed={online}
          onClick={() => setOnline(!online)}
        >
          {t('intelligentUiBaseMap')}
        </Button>
      </div>
      {online && tileError && (
        <p className={styles.description}>{t('intelligentUiBaseMapError')}</p>
      )}
      <ul className={styles.surfacePoints}>
        {data.points.map((point, index) => (
          <li key={index}>
            <Button
              size="s"
              variant="outlined"
              onClick={() => {
                map.current?.panTo(point.at, { animate: false })
                markers.current[index]?.openPopup()
              }}
            >
              {point.label}
            </Button>
          </li>
        ))}
      </ul>
      {data.source && <p className={styles.description}>{data.source}</p>}
    </section>
  )
}
