import * as z from 'zod'
import { shortText } from './schema.js'

export const plotSchema = z
  .strictObject({
    type: z.enum(['line', 'bar', 'pie', 'doughnut', 'radar']),
    labels: z.array(shortText).min(1).max(120),
    series: z
      .array(
        z.strictObject({
          label: shortText,
          values: z.array(z.number()).min(1).max(120),
        })
      )
      .min(1)
      .max(6),
  })
  .refine(({ type, labels, series }) =>
    series.every(
      ({ values }) =>
        values.length === labels.length &&
        ((type !== 'pie' && type !== 'doughnut') || values.every((n) => n >= 0))
    )
  )
export type PlotData = z.infer<typeof plotSchema>

const mediaUrl = z
  .string()
  .url()
  .max(1600)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        ['upload.wikimedia.org', 'cdn.deepseek.com'].includes(url.host)
      )
    } catch {
      return false
    }
  })

export const gallerySchema = z
  .array(
    z.strictObject({
      type: z.enum(['image', 'video']),
      url: mediaUrl,
      label: shortText,
      credit: shortText.optional(),
    })
  )
  .min(1)
  .max(20)
export type GalleryData = z.infer<typeof gallerySchema>

const coordinates = z.tuple([z.number().min(-85).max(85), z.number().min(-180).max(180)])
export const mapSchema = z.strictObject({
  points: z
    .array(z.strictObject({ at: coordinates, label: shortText, detail: shortText.optional() }))
    .min(1)
    .max(80),
  route: z.array(coordinates).min(2).max(160).optional(),
  source: shortText.optional(),
})
export type MapData = z.infer<typeof mapSchema>

const coordinate = z.number().min(-100).max(100)
const vector = z.tuple([coordinate, coordinate, coordinate])
const indices = z.tuple([
  z.number().int().min(0).max(159),
  z.number().int().min(0).max(159),
  z.number().int().min(0).max(159),
])
const shape = z
  .strictObject({
    shape: z.enum(['box', 'sphere', 'cone', 'cylinder', 'plane', 'mesh']),
    label: shortText,
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    position: vector.optional(),
    rotation: vector.optional(),
    size: z
      .tuple([
        z.number().min(0.05).max(100),
        z.number().min(0.05).max(100),
        z.number().min(0.05).max(100),
      ])
      .optional(),
    vertices: z.array(vector).min(3).max(160).optional(),
    faces: z.array(indices).min(1).max(160).optional(),
  })
  .refine(
    ({ shape: type, vertices, faces }) =>
      type !== 'mesh' ||
      (!!vertices &&
        !!faces &&
        faces.every((face) => face.every((index) => index < vertices.length)))
  )
export const sceneSchema = z.strictObject({
  objects: z.array(shape).min(1).max(24),
  camera: vector.optional(),
  animate: z.boolean().optional(),
  grid: z.boolean().optional(),
})
export type SceneData = z.infer<typeof sceneSchema>
