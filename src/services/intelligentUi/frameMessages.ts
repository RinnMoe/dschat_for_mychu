import type { WidgetAction, WidgetPatch } from './schema.js'

export const FRAME_CONNECT = 'mychu-intelligent-ui-connect'

export type FrameTheme = {
  surface: string
  container: string
  outline: string
  onAccent: string
  accentContainer: string
  onAccentContainer: string
  error: string
  ink: string
  muted: string
  line: string
  accent: string
  fontSize: string
  scheme: 'light' | 'dark'
}

export type FrameUpdate =
  | { type: 'theme'; theme: FrameTheme }
  | { type: 'preview'; html: string; css: string; complete: boolean; waitsForScript: boolean }
  | { type: 'patch'; patches: WidgetPatch[] }

export type FrameEvent =
  | { type: 'height'; height: number }
  | { type: 'content'; empty: boolean }
  | { type: 'action'; action: WidgetAction }
  | { type: 'outbound'; kind: 'sendPrompt' | 'openLink'; value: string }
