import RELEASE_SYNC from '@jitl/quickjs-wasmfile-release-sync'
import type { QuickJSSyncVariant } from 'quickjs-emscripten-core'

// The dual-mode package declares a CJS namespace for its browser ESM default.
export const quickJsVariant = RELEASE_SYNC as unknown as QuickJSSyncVariant
