import type { TimelineFrame } from './nativeSchema.js'

type BubbleEvent =
  | { type: 'start' | 'done' }
  | { type: 'compare' | 'swap'; left: number; right: number }

export function bubbleSortFrames(
  input: number[],
  describe: (event: BubbleEvent) => string
): TimelineFrame[] {
  const values = [...input]
  const frames: TimelineFrame[] = [{ values: [...values], text: describe({ type: 'start' }) }]
  for (let end = values.length - 1; end > 0; end--) {
    const settled = Array.from({ length: values.length - end - 1 }, (_, index) => end + 1 + index)
    let swapped = false
    for (let index = 0; index < end; index++) {
      const left = values[index]
      const right = values[index + 1]
      const focus = [index, index + 1]
      frames.push({
        values: [...values],
        focus,
        settled,
        text: describe({ type: 'compare', left, right }),
      })
      if (left > right) {
        values[index] = right
        values[index + 1] = left
        frames.push({
          values: [...values],
          focus,
          settled,
          text: describe({ type: 'swap', left, right }),
        })
        swapped = true
      }
    }
    if (!swapped) {
      break
    }
  }
  frames.push({
    values: [...values],
    settled: values.map((_, index) => index),
    text: describe({ type: 'done' }),
  })
  return frames
}
