import { quickJsVariant } from './quickJsVariant.js'
import { newQuickJSWASMModuleFromVariant, type QuickJSContext } from 'quickjs-emscripten-core'
import { MAX_WIDGET_SIZE, updateSchema, widgetActionSchema } from './schema.js'
import { surfaceStateSchema, type SurfaceState } from './surfaceData.js'
import { surfaceEventSchema } from './surfaceSchema.js'
import type { WidgetProgramRequest, WidgetProgramReply } from './widgetProgram.js'

const moduleReady = newQuickJSWASMModuleFromVariant(quickJsVariant)
let vm: QuickJSContext | undefined
let state = '{}'
let surface: SurfaceState | undefined
const post = (data: WidgetProgramReply) => self.postMessage(data)
let deadline = 0

// Keep guest evaluation and serialization under the same time and memory limits.
function step(context: QuickJSContext, action: unknown) {
  deadline = performance.now() + 100
  const result = context.unwrapResult(
    context.evalCode('JSON.stringify(update(' + state + ', ' + JSON.stringify(action) + '))')
  )
  try {
    const json = context.getString(result)
    if (json.length > MAX_WIDGET_SIZE) {
      throw new Error('widget output limit')
    }
    const output: unknown = JSON.parse(json)
    if (surface) {
      surface = surfaceStateSchema.parse(output)
      state = JSON.stringify(surface)
      post({ type: 'state', state: surface })
    } else {
      const result = updateSchema.parse(output)
      state = JSON.stringify(result.state)
      post({ type: 'patch', patches: result.patches })
    }
  } finally {
    result.dispose()
  }
}

self.onmessage = async ({ data }: MessageEvent<WidgetProgramRequest>) => {
  try {
    if (data.type === 'init' && !vm && data.source.length <= MAX_WIDGET_SIZE) {
      if (data.initial) {
        surface = surfaceStateSchema.parse(data.initial)
        state = JSON.stringify(surface)
      }
      const module = await moduleReady
      vm = module.newContext()
      vm.runtime.setMemoryLimit(8 * 1024 * 1024)
      vm.runtime.setMaxStackSize(256 * 1024)
      vm.runtime.setInterruptHandler(() => performance.now() > deadline)
      deadline = performance.now() + 100
      vm.unwrapResult(vm.evalCode(data.source)).dispose()
      step(vm, { name: 'init' })
    } else if (data.type === 'action' && vm) {
      if (surface) {
        const action = surfaceEventSchema.parse(data.action)
        if (action.bind && action.value !== undefined && Object.hasOwn(surface, action.bind)) {
          surface = { ...surface, [action.bind]: action.value }
          state = JSON.stringify(surface)
        }
        step(vm, action)
      } else {
        step(vm, widgetActionSchema.parse(data.action))
      }
    }
  } catch {
    try {
      vm?.dispose()
    } finally {
      self.postMessage({ type: 'error' })
      self.close()
    }
  }
}
