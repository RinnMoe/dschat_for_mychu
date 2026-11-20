import { spawnWidgetWorker } from './spawnWidgetWorker.js'
import type { SurfaceState } from './surfaceData.js'
import type { SurfaceEvent } from './surfaceSchema.js'
import type { WidgetAction, WidgetPatch } from './schema.js'

export type WidgetProgramRequest =
  | { type: 'init'; source: string; initial?: SurfaceState }
  | { type: 'action'; action: WidgetAction | SurfaceEvent }
export type WidgetProgramReply =
  | { type: 'patch'; patches: WidgetPatch[] }
  | { type: 'state'; state: SurfaceState }
  | { type: 'error' }

export function createWidgetProgram(
  initial: Extract<WidgetProgramRequest, { type: 'init' }>,
  onUpdate: (data: Exclude<WidgetProgramReply, { type: 'error' }>, pending: number) => void,
  onFailure: () => void
) {
  let worker: Worker
  try {
    worker = spawnWidgetWorker()
  } catch {
    onFailure()
    return null
  }

  let timer = 0
  let pending = 0
  let closed = false
  const stop = () => {
    closed = true
    window.clearTimeout(timer)
    worker.terminate()
  }
  const fail = () => {
    if (!closed) {
      stop()
      onFailure()
    }
  }
  const send = (message: WidgetProgramRequest) => {
    if (closed || pending >= 24) {
      return false
    }
    if (!pending) {
      timer = window.setTimeout(fail, message.type === 'init' ? 3500 : 1000)
    }
    pending++
    worker.postMessage(message)
    return true
  }

  worker.addEventListener('error', fail)
  worker.onmessage = ({ data }: MessageEvent<WidgetProgramReply>) => {
    if (data.type === 'error') {
      fail()
      return
    }
    window.clearTimeout(timer)
    if (--pending > 0) {
      timer = window.setTimeout(fail, 1000)
    }
    onUpdate(data, pending)
  }
  send(initial)
  return {
    dispatch: (action: WidgetAction | SurfaceEvent) => send({ type: 'action', action }),
    stop,
  }
}
