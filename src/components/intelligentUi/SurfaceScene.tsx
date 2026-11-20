import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { useTranslate } from '../../i18n/index.js'
import { materialColor } from '../../app/materialTheme.js'
import { useTheme } from '../../app/theme.js'
import type { SceneData } from '../../services/intelligentUi/visualSchema.js'
import { Button } from '../base/Button.js'
import { ViewZoom } from './ViewZoom.js'
import styles from './IntelligentUi.module.css'

type ObjectSpec = SceneData['objects'][number]
const geometry = ({ shape, vertices, faces }: ObjectSpec) => {
  switch (shape) {
    case 'box':
      return new THREE.BoxGeometry(1, 1, 1)
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 20, 14)
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 20)
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
    case 'plane':
      return new THREE.PlaneGeometry(1, 1)
    case 'mesh': {
      const mesh = new THREE.BufferGeometry()
      mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices?.flat() ?? [], 3))
      mesh.setIndex(faces?.flat() ?? [])
      mesh.computeVertexNormals()
      return mesh
    }
  }
}

export function SurfaceScene({ label, data }: { label: string; data: SceneData }) {
  const t = useTranslate()
  const theme = useTheme()
  const host = useRef<HTMLDivElement>(null)
  const runtime = useRef<{
    world: THREE.Scene
    camera: THREE.PerspectiveCamera
    controls: OrbitControls
    render: () => void
  } | null>(null)
  const [available, setAvailable] = useState(true)
  const [rotate, setRotate] = useState(
    data.animate === true && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )

  useEffect(() => {
    const area = host.current
    if (!area) {
      return undefined
    }
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      setAvailable(false)
      return undefined
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.domElement.setAttribute('aria-label', area.getAttribute('aria-label') ?? '')
    area.append(renderer.domElement)
    const world = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 2000)
    camera.position.set(4, 3, 5)
    const controls = new OrbitControls(camera, renderer.domElement)
    // Vertical touch swipes belong to the chat. Horizontal swipes can still orbit.
    renderer.domElement.style.touchAction = 'pan-y'
    controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    controls.enablePan = true
    controls.minDistance = 0.1
    controls.maxDistance = 500
    controls.listenToKeyEvents(renderer.domElement)
    renderer.domElement.tabIndex = 0
    const render = () => renderer.render(world, camera)
    controls.addEventListener('change', render)
    world.add(new THREE.HemisphereLight(0xffffff, 0x6e6e6e, 2.1))
    const light = new THREE.DirectionalLight(0xffffff, 2.3)
    light.position.set(6, 8, 4)
    world.add(light)
    runtime.current = { world, camera, controls, render }

    const resize = () => {
      const width = area.clientWidth
      const height = area.clientHeight
      if (width && height) {
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer.setSize(width, height, false)
        render()
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(area)
    resize()
    const lost = (event: Event) => {
      event.preventDefault()
      setAvailable(false)
    }
    renderer.domElement.addEventListener('webglcontextlost', lost)
    return () => {
      runtime.current = null
      observer.disconnect()
      controls.dispose()
      renderer.domElement.removeEventListener('webglcontextlost', lost)
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    const view = runtime.current
    if (!view) {
      return undefined
    }
    const group = new THREE.Group()
    for (const spec of data.objects) {
      const color = new THREE.Color(spec.color)
      const mesh = new THREE.Mesh(
        geometry(spec),
        new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide })
      )
      mesh.position.set(...(spec.position ?? [0, 0, 0]))
      mesh.rotation.set(...(spec.rotation ?? [0, 0, 0]))
      mesh.scale.set(...(spec.size ?? [1, 1, 1]))
      group.add(mesh)
    }
    const grid = data.grid
      ? new THREE.GridHelper(12, 12, materialColor('outline'), materialColor('outline-variant'))
      : null
    if (grid) {
      group.add(grid)
    }
    view.world.add(group)
    view.render()
    return () => {
      group.removeFromParent()
      for (const object of group.children) {
        if (object instanceof THREE.Mesh || object instanceof THREE.GridHelper) {
          object.geometry.dispose()
          object.material.dispose()
        }
      }
    }
  }, [data.objects, data.grid, theme])

  const camera = data.camera?.join(',') ?? ''
  useEffect(() => {
    const view = runtime.current
    if (view) {
      const [x, y, z] = camera ? camera.split(',').map(Number) : [4, 3, 5]
      view.camera.position.set(x, y, z)
      view.controls.target.set(0, 0, 0)
      view.controls.update()
      view.controls.saveState()
      view.render()
    }
  }, [camera])

  useEffect(() => {
    const view = runtime.current
    const area = host.current
    if (!view || !area || !rotate || !available) {
      return undefined
    }
    view.controls.autoRotate = true
    let frame = 0
    let previous = 0
    function tick(time: number) {
      if (!document.hidden) {
        view?.controls.update(Math.min(0.05, (time - previous) / 1000))
      }
      previous = time
      frame = requestAnimationFrame(tick)
    }
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) {
        previous = performance.now()
        frame = requestAnimationFrame(tick)
      }
    })
    observer.observe(area)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      view.controls.autoRotate = false
    }
  }, [available, rotate])

  return (
    <section className={styles.surfaceStack} aria-label={label}>
      <strong className={styles.widgetHeading}>{label}</strong>
      <div ref={host} className={styles.surfaceCanvas} aria-label={label} hidden={!available} />
      {available ? (
        <div className={styles.actions}>
          <ViewZoom
            zoomIn={() => runtime.current?.controls.dollyIn(0.8)}
            zoomOut={() => runtime.current?.controls.dollyOut(0.8)}
          />
          <Button size="s" variant="outlined" onClick={() => runtime.current?.controls.reset()}>
            {t('intelligentUiResetView')}
          </Button>
          <Button
            size="s"
            variant="outlined"
            aria-pressed={rotate}
            onClick={() => setRotate(!rotate)}
          >
            {t(rotate ? 'intelligentUiPause' : 'intelligentUiPlay')}
          </Button>
        </div>
      ) : (
        <p className={styles.description}>{t('intelligentUiSceneUnavailable')}</p>
      )}
      <p className={styles.description}>{data.objects.map((object) => object.label).join(' · ')}</p>
    </section>
  )
}
