/**
 * 录音并编码为 ASR 接受的 WAV（单声道、16-bit PCM、16kHz）。
 *
 * 使用设备默认采样率创建 AudioContext，避免部分 Android WebView 拒绝
 * 指定 16kHz 的 AudioContext；ASR 支持 8k/16k/22.05k/24k/32k/44.1k/48k。
 * ScriptProcessorNode 采集 PCM 样本，录音处理在页面内完成。
 */
/** ASR 单次时长上限 120 秒 */
export const MAX_SECONDS = 120

const BUFFER_SIZE = 4096

/**
 * 麦克风采集约束降级序列：
 * 部分 Android WebView / 蓝牙音频路由不支持硬件回声消除或单声道约束，
 * 在 NotReadableError / AbortError / OverconstrainedError 时依次退回到基础音频采集。
 */
export const AUDIO_CONSTRAINT_FALLBACKS: readonly MediaStreamConstraints[] = [
  { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } },
  { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } },
  { audio: true },
]

const RETRYABLE_AUDIO_ERRORS = new Set([
  'NotReadableError',
  'AbortError',
  'OverconstrainedError',
])

const isRetryableAudioError = (error: unknown): boolean =>
  error instanceof DOMException && RETRYABLE_AUDIO_ERRORS.has(error.name)

export const acquireAudioStream = async (
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream> = (constraints) =>
    navigator.mediaDevices.getUserMedia(constraints)
): Promise<MediaStream> => {
  let lastError: unknown
  for (let index = 0; index < AUDIO_CONSTRAINT_FALLBACKS.length; index++) {
    try {
      return await getUserMedia(AUDIO_CONSTRAINT_FALLBACKS[index])
    } catch (error) {
      lastError = error
      if (!isRetryableAudioError(error) || index === AUDIO_CONSTRAINT_FALLBACKS.length - 1) {
        throw error
      }
    }
  }
  throw lastError
}

export type Recording = {
  /** 停止录音并返回 WAV；没有采到声音时返回 null */
  stop: () => Promise<Blob | null>
  /** 放弃录音，释放麦克风 */
  cancel: () => void
  /** 频谱分析节点，只读；采样率与录音一致 */
  analyser: AnalyserNode
}

/** 开始录音；到达时长上限时调用 onLimit，由调用方决定何时 stop */
export const startRecording = async (onLimit: () => void): Promise<Recording> => {
  const stream = await acquireAudioStream()
  let context: AudioContext | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let processor: ScriptProcessorNode | undefined
  let analyser: AnalyserNode | undefined
  let released = false

  const release = () => {
    if (released) {
      return
    }
    released = true
    if (processor) {
      processor.onaudioprocess = null
    }
    // 初始化可能只完成了一部分；单个节点断开失败也不能阻止麦克风释放。
    for (const node of [processor, analyser, source]) {
      try {
        node?.disconnect()
      } catch {
        // 继续释放其余资源。
      }
    }
    for (const track of stream.getTracks()) {
      track.stop()
    }
    void context?.close().catch(() => {})
  }

  try {
    context = new AudioContext()
    const sampleRate = context.sampleRate
    source = context.createMediaStreamSource(stream)
    processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1)
    // 频谱分析用：串在录音链路中间（原样透传），WebKit 不会处理未连到输出的分析节点
    analyser = context.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.2
    const chunks: Float32Array[] = []
    let length = 0
    let limited = false
    processor.onaudioprocess = (event) => {
      if (limited) {
        return
      }
      chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)))
      length += BUFFER_SIZE
      if (length >= MAX_SECONDS * sampleRate) {
        limited = true
        onLimit()
      }
    }
    source.connect(analyser)
    analyser.connect(processor)
    // ScriptProcessorNode 只有连到输出才会持续回调；输出缓冲保持静音
    processor.connect(context.destination)
    // 在 await getUserMedia 之后创建，iOS 上可能处于 suspended
    if (context.state === 'suspended') {
      void context.resume().catch(() => {})
    }

    return {
      stop: async () => {
        release()
        return length === 0 ? null : encodeWav(chunks, length, sampleRate)
      },
      cancel: release,
      analyser,
    }
  } catch (error) {
    release()
    throw error
  }
}

const encodeWav = (chunks: Float32Array[], length: number, sampleRate: number) => {
  const samples = Math.min(length, MAX_SECONDS * sampleRate)
  const buffer = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buffer)
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }
  writeString(0, 'RIFF')
  view.setUint32(4, 36 + samples * 2, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // 单声道
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeString(36, 'data')
  view.setUint32(40, samples * 2, true)
  let offset = 44
  let written = 0
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length && written < samples; i++, written++) {
      const sample = Math.max(-1, Math.min(1, chunk[i]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([buffer], { type: 'audio/wav' })
}
