import { hostUserIdentity, isEmbedded, type HostUserIdentity } from '../../mychu/host.js'

/**
 * 是否允许在对话中写入/修改 user_identity。
 * 目前读写逻辑均已实现，但先默认关闭写入，待后续版本正式开放修改能力。
 */
export const USER_IDENTITY_WRITE_ENABLED = false

export const USER_IDENTITY_STORAGE_KEY = 'mychu.chat.userIdentity.v1'

const MAX_FIELD_LENGTH = 120
const MAX_NOTES_COUNT = 12

export type UserIdentityProfile = {
  school: string | null
  role: string | null
  campus: string | null
  region: string | null
  college: string | null
  major: string | null
  grade: string | null
  notes: string[]
}

export type UserIdentityPatch = Partial<UserIdentityProfile>

export type UserIdentityClearableField = keyof UserIdentityProfile

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export type UserIdentityOptions = {
  embedded?: boolean
  storage?: StorageLike | null
  writeEnabled?: boolean
  hostIdentity?: HostUserIdentity | null
}

const STRING_FIELDS = [
  'school',
  'role',
  'campus',
  'region',
  'college',
  'major',
  'grade',
] as const

type StringField = (typeof STRING_FIELDS)[number]

const resolveStorage = (override?: StorageLike | null): StorageLike | null => {
  if (override !== undefined) {
    return override
  }
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

const normalizeStringValue = (value: unknown): string | null | undefined => {
  if (value === null) {
    return null
  }
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  return trimmed.slice(0, MAX_FIELD_LENGTH)
}

export const defaultUserIdentity = (
  embedded = isEmbedded(),
  hostIdentity?: HostUserIdentity | null
): UserIdentityProfile => {
  if (!embedded) {
    return {
      school: null,
      role: null,
      campus: null,
      region: null,
      college: null,
      major: null,
      grade: null,
      notes: [],
    }
  }
  const resolved = hostIdentity === undefined ? hostUserIdentity() : hostIdentity
  return {
    school: '长安大学',
    role: normalizeStringValue(resolved?.role) ?? null,
    campus: normalizeStringValue(resolved?.campus) ?? null,
    region: '陕西西安',
    college: null,
    major: null,
    grade: null,
    notes: [],
  }
}

const normalizeNotes = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) {
    return undefined
  }
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }
    const trimmed = item.trim()
    if (!trimmed) {
      continue
    }
    result.push(trimmed.slice(0, MAX_FIELD_LENGTH))
    if (result.length >= MAX_NOTES_COUNT) {
      break
    }
  }
  return result
}

const sanitizeStoredPatch = (raw: unknown): UserIdentityPatch => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }
  const record = raw as Record<string, unknown>
  const patch: UserIdentityPatch = {}
  for (const field of STRING_FIELDS) {
    if (Object.hasOwn(record, field)) {
      const normalized = normalizeStringValue(record[field])
      if (normalized !== undefined) {
        patch[field] = normalized
      }
    }
  }
  if (Object.hasOwn(record, 'notes')) {
    const notes = normalizeNotes(record.notes)
    if (notes !== undefined) {
      patch.notes = notes
    }
  }
  return patch
}

const loadStoredPatch = (storage: StorageLike | null): UserIdentityPatch => {
  if (!storage) {
    return {}
  }
  try {
    const raw = storage.getItem(USER_IDENTITY_STORAGE_KEY)
    if (!raw) {
      return {}
    }
    return sanitizeStoredPatch(JSON.parse(raw))
  } catch {
    return {}
  }
}

const applyPatch = (
  base: UserIdentityProfile,
  patch: UserIdentityPatch
): UserIdentityProfile => ({
  ...base,
  ...patch,
  notes: patch.notes !== undefined ? [...patch.notes] : [...base.notes],
})

export const readUserIdentity = (
  options?: UserIdentityOptions
): { profile: UserIdentityProfile; writeEnabled: boolean } => {
  const embedded = options?.embedded ?? isEmbedded()
  const writeEnabled = options?.writeEnabled ?? USER_IDENTITY_WRITE_ENABLED
  const storage = resolveStorage(options?.storage)
  const base = defaultUserIdentity(embedded, options?.hostIdentity)
  const stored = loadStoredPatch(storage)
  return {
    profile: applyPatch(base, stored),
    writeEnabled,
  }
}

export const writeUserIdentity = (
  patch: Record<string, unknown>,
  clearFields?: string[],
  options?: UserIdentityOptions
):
  | { ok: true; profile: UserIdentityProfile }
  | { ok: false; disabled?: boolean; error: string } => {
  const writeEnabled = options?.writeEnabled ?? USER_IDENTITY_WRITE_ENABLED
  if (!writeEnabled) {
    return {
      ok: false,
      disabled: true,
      error: 'Updating user_identity is currently disabled; read-only mode is active.',
    }
  }

  const embedded = options?.embedded ?? isEmbedded()
  const storage = resolveStorage(options?.storage)
  const currentPatch = loadStoredPatch(storage)
  const nextPatch: UserIdentityPatch = { ...currentPatch }
  const clearSet = new Set(Array.isArray(clearFields) ? clearFields : [])

  for (const field of STRING_FIELDS) {
    if (clearSet.has(field)) {
      nextPatch[field] = null
      continue
    }
    if (!Object.hasOwn(patch, field)) {
      continue
    }
    const rawVal = patch[field]
    if (rawVal === null) {
      nextPatch[field] = null
      continue
    }
    if (typeof rawVal !== 'string') {
      return { ok: false, error: `${field} must be a string or null` }
    }
    const normalized = rawVal.trim()
    nextPatch[field] = normalized ? normalized.slice(0, MAX_FIELD_LENGTH) : null
  }

  if (clearSet.has('notes')) {
    nextPatch.notes = []
  } else if (Object.hasOwn(patch, 'notes')) {
    if (!Array.isArray(patch.notes) || patch.notes.some((item) => typeof item !== 'string')) {
      return { ok: false, error: 'notes must be an array of strings' }
    }
    nextPatch.notes = normalizeNotes(patch.notes) ?? []
  }

  const cleanPatch: UserIdentityPatch = {}
  const base = defaultUserIdentity(embedded, options?.hostIdentity)
  for (const field of STRING_FIELDS as readonly StringField[]) {
    if (Object.hasOwn(nextPatch, field) && nextPatch[field] !== base[field]) {
      cleanPatch[field] = nextPatch[field]
    }
  }
  if (nextPatch.notes !== undefined && nextPatch.notes.length > 0) {
    cleanPatch.notes = nextPatch.notes
  }

  if (storage) {
    try {
      if (Object.keys(cleanPatch).length === 0) {
        storage.removeItem(USER_IDENTITY_STORAGE_KEY)
      } else {
        storage.setItem(USER_IDENTITY_STORAGE_KEY, JSON.stringify(cleanPatch))
      }
    } catch {
      return { ok: false, error: 'Failed to persist user_identity to local storage' }
    }
  }

  return {
    ok: true,
    profile: applyPatch(base, cleanPatch),
  }
}

export const resetUserIdentity = (options?: UserIdentityOptions): void => {
  const storage = resolveStorage(options?.storage)
  try {
    storage?.removeItem(USER_IDENTITY_STORAGE_KEY)
  } catch {
    // Ignore storage removal errors.
  }
}
