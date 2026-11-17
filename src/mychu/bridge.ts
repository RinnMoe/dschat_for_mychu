/**
 * MyCHU 宿主桥。
 *
 * 只使用 Android 原生 WebMessageListener 注入的 MyCHUBridge 对象；不通过
 * addJavaScriptHandler，也不把 Key 写入网页存储。桥不可用时调用方必须回退到
 * 只读/禁用状态，不能假装能力存在。
 */
type HostBridge = {
  addEventListener?: (type: 'message', listener: (event: MessageEvent) => void) => void
  postMessage?: (data: string) => void
}

type HostResponse = {
  id?: unknown
  ok?: unknown
  result?: unknown
  error?: { code?: unknown; message?: unknown }
}

const getBridge = (): HostBridge | undefined =>
  (globalThis as { MyCHUBridge?: HostBridge }).MyCHUBridge
const pending = new Map<
  string,
  {
    resolve: (value: unknown) => void
    reject: (reason: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
>()
let installed = false
let sequence = 0

const install = () => {
  const bridge = getBridge()
  if (installed || !bridge?.addEventListener) { return }
  installed = true
  bridge.addEventListener('message', (event) => {
    if (typeof event.data !== 'string') { return }
    let response: HostResponse
    try {
      response = JSON.parse(event.data) as HostResponse
    } catch {
      return
    }
    if (typeof response.id !== 'string') { return }
    const entry = pending.get(response.id)
    if (!entry) { return }
    pending.delete(response.id)
    clearTimeout(entry.timer)
    if (response.ok === true) {
      entry.resolve(response.result)
    } else {
      const code =
        response.error && typeof response.error.code === 'string'
          ? response.error.code
          : 'host_error'
      entry.reject(new Error(code))
    }
  })
}

export const hasHostBridge = (): boolean => {
  const bridge = getBridge()
  return Boolean(bridge?.postMessage) && Boolean(bridge?.addEventListener)
}

export const callHost = <T>(method: string, params?: unknown): Promise<T> => {
  install()
  const bridge = getBridge()
  if (!bridge?.postMessage) {
    return Promise.reject(new Error('host_bridge_unavailable'))
  }
  const id = `${Date.now()}-${++sequence}`
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('host_timeout'))
    }, 15_000)
    pending.set(id, { resolve: (value) => resolve(value as T), reject, timer })
    try {
      bridge.postMessage?.(JSON.stringify({ id, method, params }))
    } catch (error) {
      pending.delete(id)
      clearTimeout(timer)
      reject(error instanceof Error ? error : new Error('host_post_failed'))
    }
  })
}

export const closeHostPage = (): Promise<boolean> => callHost<boolean>('host.close')

export const openHostSettings = (): Promise<boolean> =>
  callHost<boolean>('host.openDeepSeekSettings')
