import clsx from 'clsx'
import { GlassBackdrop } from '../../app/liquidGlass.js'
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react'
import { MdAdd, MdArrowUpward, MdAttachFile, MdImage, MdPhotoCamera, MdStop } from 'react-icons/md'
import {
  IconCheckOutline16,
  IconChevronDownOutline14,
  IconGlobeLanguageOutline14,
  IconThinkOutline14,
} from '../base/icons.js'
import { REASONING_EFFORTS } from '../../services/api/types.js'
import { setReasoningMode, setSearch, useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { sendMessage, stopReply, useChatStore } from '../../services/chat/store.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconButton } from '../base/IconButton.js'
import { Menu } from '../base/Menu.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ChatInput.module.css'

type ChatInputProps = {
  sessionId: string | null
  composerRef?: RefObject<HTMLDivElement>
}

const reasoningLabels = {
  off: 'reasoningOff',
  low: 'reasoningLow',
  high: 'reasoningHigh',
  max: 'reasoningMax',
} as const
const reasoningModes = ['off', ...REASONING_EFFORTS] as const

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput(props: ChatInputProps) {
  const { sessionId } = props
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} {...props} />
})

const Input = ({ sessionId, composerRef }: ChatInputProps) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const setText = (value: string) => setDraftText(sessionId, value)
  const draftReady = useUploads((state) => prepareDraftMessage(draft, state.tasks) !== null)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const reasoningMode = useSettings((state) => state.reasoningMode)
  const thinking = reasoningMode !== 'off'
  const clearingHistory = useChatStore((state) => state.clearingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [attachMenuOpen, setAttachMenuOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const toggles = togglesRef.current
    if (!toggles) {
      return
    }

    const updateEdges = () => {
      toggles.toggleAttribute('data-scroll-start', toggles.scrollLeft > 1)
      toggles.toggleAttribute(
        'data-scroll-end',
        toggles.scrollWidth - toggles.clientWidth - toggles.scrollLeft > 1
      )
    }
    const scrollWithWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) {
        return
      }
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? toggles.clientWidth : 1
      const previous = toggles.scrollLeft
      toggles.scrollLeft += event.deltaY * unit
      if (toggles.scrollLeft !== previous) {
        event.preventDefault()
      }
    }

    const observer = new ResizeObserver(updateEdges)
    observer.observe(toggles)
    for (const child of toggles.children) {
      observer.observe(child)
    }
    updateEdges()
    toggles.addEventListener('scroll', updateEdges, { passive: true })
    toggles.addEventListener('wheel', scrollWithWheel, { passive: false })
    return () => {
      observer.disconnect()
      toggles.removeEventListener('scroll', updateEdges)
      toggles.removeEventListener('wheel', scrollWithWheel)
    }
  }, [])

  const acceptFiles = (files: File[]) => {
    if (files.length === 0 || useChatStore.getState().clearingHistory || !ensureApiKey()) {
      return
    }
    const error = addDraftFiles(sessionId, files, useSettings.getState().apiKey ?? '')
    if (error) {
      showToast(error)
    }
  }
  const acceptSelectedFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    acceptFiles(Array.from(input.files ?? []))
    input.value = ''
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().clearingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId, id, useSettings.getState().apiKey ?? '')
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().clearingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.clearingHistory && !previous.clearingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = !clearingHistory && !streaming && voice.status === 'idle' && draftReady
  const hasDraft = text.trim().length > 0 || attachments.length > 0
  const showVoice = voice.status !== 'idle' || (!streaming && !hasDraft)

  const send = () => {
    if (
      useChatStore.getState().clearingHistory ||
      voice.status !== 'idle' ||
      !prepareDraftMessage(getDraft(sessionId), useUploads.getState().tasks)
    ) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    if (!ensureApiKey() || !sendMessage(sessionId)) {
      return
    }
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  return (
    <div className={styles.root}>
      <div
        ref={composerRef}
        className={clsx(styles.wrapper, sessionId !== null && styles.floating)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            textareaRef.current?.focus({ preventScroll: true })
          }
        }}
      >
        <GlassBackdrop radius={24} />
        <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
        <div className={styles.textareaWrapper}>
          <textarea
            ref={textareaRef}
            className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
            placeholder={t('chatInputPlaceholderChat')}
            aria-label={t('chatInputPlaceholderChat')}
            rows={2}
            // 移动端不自动聚焦，避免一打开就弹出键盘
            autoFocus={!isMobile}
            disabled={clearingHistory}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onMouseDown={(event) => {
              // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
              if (
                isMobile &&
                event.button === 0 &&
                document.activeElement !== event.currentTarget
              ) {
                event.preventDefault()
                event.currentTarget.focus({ preventScroll: true })
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                send()
              }
            }}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files)
              if (files.length > 0) {
                event.preventDefault()
                acceptFiles(files)
              }
            }}
          />
          {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
          <div className={styles.mirror} aria-hidden>
            {`${text}\n`}
          </div>
        </div>
        <div className={styles.functionRow}>
          {/* 推理等级和智能搜索 */}
          <div ref={togglesRef} className={styles.toggles}>
            <Menu
              options={reasoningModes.map((mode) => ({
                key: mode,
                label: t(reasoningLabels[mode]),
                icon: mode === reasoningMode ? <IconCheckOutline16 /> : null,
                checked: mode === reasoningMode,
                onSelect: () => setReasoningMode(mode),
              }))}
            >
              {({ open, toggle, menuId }) => (
                <button
                  type="button"
                  className={clsx(styles.toggle, thinking && styles.selected)}
                  aria-label={t('reasoningLevel', { level: t(reasoningLabels[reasoningMode]) })}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  aria-controls={open ? menuId : undefined}
                  onClick={toggle}
                >
                  <IconThinkOutline14 />
                  <span className={styles.toggleLabel}>
                    {thinking
                      ? t('reasoningActive', { level: t(reasoningLabels[reasoningMode]) })
                      : t('thinkingSwitch')}
                  </span>
                  <IconChevronDownOutline14 />
                </button>
              )}
            </Menu>
            <Tooltip content={t('deactivatedSearchTooltip')}>
              <button
                type="button"
                className={clsx(styles.toggle, search && styles.selected)}
                aria-label={t('search')}
                aria-pressed={search}
                onClick={() => setSearch(!search)}
              >
                <IconGlobeLanguageOutline14 />
                <span className={styles.toggleLabel}>{t('search')}</span>
              </button>
            </Tooltip>
          </div>
          <div className={styles.right}>
            <IconButton
              size="m"
              tone="primary"
              className={styles.attachButton}
              icon={
                <span className={styles.attachIcon} data-open={attachMenuOpen || undefined}>
                  <MdAdd size={18} />
                </span>
              }
              tooltip={attachMenuOpen ? t('close') : t('uploadFile')}
              aria-expanded={attachMenuOpen}
              disabled={clearingHistory}
              onClick={() => {
                if (ensureApiKey()) {
                  setAttachMenuOpen((value) => !value)
                }
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept={ACCEPT}
              onChange={acceptSelectedFiles}
            />
            <input
              ref={cameraInputRef}
              type="file"
              hidden
              accept="image/*"
              capture="environment"
              onChange={acceptSelectedFiles}
            />
            <input
              ref={photoInputRef}
              type="file"
              multiple
              hidden
              accept="image/*"
              onChange={acceptSelectedFiles}
            />
            {showVoice ? (
              <VoiceButton
                status={voice.status}
                disabled={!voice.available}
                seconds={voice.seconds}
                onClick={() => {
                  if (
                    voice.status !== 'idle' ||
                    (!useChatStore.getState().clearingHistory && ensureApiKey())
                  ) {
                    void voice.toggle()
                  }
                }}
              />
            ) : streaming && sessionId !== null ? (
              <button
                type="button"
                className={styles.sendButton}
                aria-label={t('chatInputStopButtonTooltip')}
                onClick={() => {
                  stopReadAloud()
                  stopReply(sessionId)
                }}
              >
                <MdStop size={16} />
              </button>
            ) : (
              <button
                type="button"
                className={styles.sendButton}
                aria-label={t('send')}
                disabled={!canSend}
                onClick={send}
              >
                <MdArrowUpward size={18} />
              </button>
            )}
          </div>
        </div>
        {dragging ? <DragMask /> : null}
      </div>
      <div
        className={styles.attachTray}
        data-open={attachMenuOpen || undefined}
        aria-hidden={!attachMenuOpen}
      >
        <div className={styles.attachTrayInner}>
          <button
            type="button"
            className={styles.attachAction}
            onClick={() => {
              setAttachMenuOpen(false)
              if (ensureApiKey()) {
                cameraInputRef.current?.click()
              }
            }}
          >
            <MdPhotoCamera size={22} />
            <span>{t('attachCamera')}</span>
          </button>
          <button
            type="button"
            className={styles.attachAction}
            onClick={() => {
              setAttachMenuOpen(false)
              if (ensureApiKey()) {
                photoInputRef.current?.click()
              }
            }}
          >
            <MdImage size={22} />
            <span>{t('attachAlbum')}</span>
          </button>
          <button
            type="button"
            className={styles.attachAction}
            onClick={() => {
              setAttachMenuOpen(false)
              if (ensureApiKey()) {
                fileInputRef.current?.click()
              }
            }}
          >
            <MdAttachFile size={22} />
            <span>{t('attachFile')}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
