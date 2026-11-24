import type { PointerEvent } from 'react'
import { usesMyChuLayout } from '../mychu/host.js'
import './liquidGlass.css'

const lensId = 'mychu-liquid-lens'

const positionGlassLight = ({
  currentTarget,
  clientX,
  clientY,
}: PointerEvent<HTMLElement>) => {
  if (
    !document.body.hasAttribute('data-mychu-glass') ||
    (currentTarget instanceof HTMLButtonElement && currentTarget.disabled)
  ) {
    return
  }
  const { left, top, width, height } = currentTarget.getBoundingClientRect()
  const x = Math.round(((clientX - left) / width) * 100)
  const y = Math.round(((clientY - top) / height) * 100)
  currentTarget.style.setProperty('--glass-pointer-position', `${x}% ${y}%`)
}

const resetGlassLight = ({ currentTarget }: PointerEvent<HTMLElement>) => {
  currentTarget.style.removeProperty('--glass-pointer-position')
}

export const glassLensProps = {
  'data-glass-lens': true,
  onPointerDown: positionGlassLight,
  onPointerMove: positionGlassLight,
  onPointerLeave: resetGlassLight,
  onPointerCancel: resetGlassLight,
  onPointerUp: (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') {
      resetGlassLight(event)
    }
  },
}

const createDisplacementMap = () => {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }

  const image = context.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (2 * (x + 0.5)) / size - 1
      const dy = (2 * (y + 0.5)) / size - 1
      const radius = Math.hypot(dx, dy)
      // A neutral center keeps the backdrop stable. Bend it most near the rounded rim.
      const edge = Math.max(0, Math.min(1, (radius - 0.55) / 0.45))
      const deflection = (100 * edge * edge) / (radius || 1)
      const index = (y * size + x) * 4
      image.data[index] = 128 - dx * deflection
      image.data[index + 1] = 128 - dy * deflection
      image.data[index + 2] = 128
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

let displacementMap: string | null = null

export const setupLiquidGlass = () => {
  if (!usesMyChuLayout()) {
    return
  }
  document.body.setAttribute('data-mychu-glass', '')

  // Other engines can accept the CSS syntax without applying the SVG displacement.
  if (!navigator.userAgent.includes('Chrome/') || !CSS.supports('backdrop-filter', 'url(#x)')) {
    return
  }
  displacementMap = createDisplacementMap()
  if (displacementMap) {
    document.body.style.setProperty('--glass-refraction', `url(#${lensId})`)
  }
}

export const LiquidGlassFilters = () =>
  displacementMap ? (
    <svg aria-hidden="true" focusable="false" width="0" height="0" className="glass-filters">
      <filter
        id={lensId}
        x="0%"
        y="0%"
        width="100%"
        height="100%"
        primitiveUnits="objectBoundingBox"
        colorInterpolationFilters="sRGB"
      >
        <feImage
          href={displacementMap}
          width="1"
          height="1"
          preserveAspectRatio="none"
          result="rim"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="rim"
          scale="0.18"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  ) : null
