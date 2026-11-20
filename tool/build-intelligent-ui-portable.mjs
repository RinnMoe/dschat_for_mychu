import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const resolve = createRequire(import.meta.url).resolve
const wasm = await readFile(resolve('@jitl/quickjs-wasmfile-release-sync/wasm'))
const wasmLocation = 'data:application/wasm;base64,' + wasm.toString('base64')

const virtual = (filter, name, contents) => ({
  name,
  setup(builder) {
    builder.onResolve({ filter }, () => ({ path: name, namespace: name }))
    builder.onLoad({ filter: /.*/, namespace: name }, () => ({
      contents,
      loader: 'js',
      resolveDir: root,
    }))
  },
})

const common = {
  absWorkingDir: root,
  write: false,
  bundle: true,
  format: 'iife',
  target: ['chrome105', 'safari16', 'firefox110'],
  platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  logOverride: { 'empty-import-meta': 'silent' },
}

const worker = await build({
  ...common,
  entryPoints: ['src/services/intelligentUi/widget.worker.ts'],
  plugins: [
    virtual(
      /^\.\/quickJsVariant\.js$/,
      'inline-quickjs',
      [
        "import RELEASE from '@jitl/quickjs-wasmfile-release-sync';",
        "import { newVariant } from 'quickjs-emscripten-core';",
        'export const quickJsVariant=newVariant(RELEASE, {wasmLocation:' +
          JSON.stringify(wasmLocation) +
          '});',
      ].join('\n')
    ),
  ],
})
const frameBundle = await build({
  ...common,
  entryPoints: ['src/services/intelligentUi/frame.ts'],
})
const frameTemplate = await readFile(join(root, 'src/services/intelligentUi/frame.html'), 'utf8')
const frameScript =
  '<script>' + frameBundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>'
const frame = frameTemplate
  .replace("script-src 'self'", "script-src 'unsafe-inline'")
  .replace('</body>', () => frameScript + '</body>')

const view = await build({
  ...common,
  entryPoints: ['src/services/intelligentUi/portable.tsx'],
  outdir: join(root, 'dist'),
  jsx: 'automatic',
  loader: { '.png': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl', '.ttf': 'dataurl' },
  plugins: [
    virtual(
      /^\.\/spawnWidgetWorker\.js$/,
      'inline-worker',
      [
        'const source=' + JSON.stringify(worker.outputFiles[0].text) + ';',
        'export function spawnWidgetWorker(){',
        'const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));',
        'try { return new Worker(url); } finally { setTimeout(()=>URL.revokeObjectURL(url),1000); }',
        '}',
      ].join('\n')
    ),
  ],
})
const script = view.outputFiles.find(({ path }) => path.endsWith('.js'))
const css = view.outputFiles.find(({ path }) => path.endsWith('.css'))
if (!script || !css || dirname(script.path) !== join(root, 'dist')) {
  throw new Error('portable runtime output missing')
}
const csp =
  "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:; connect-src data:; style-src 'unsafe-inline'; img-src data: https://basemap.nationalmap.gov https://upload.wikimedia.org https://cdn.deepseek.com; media-src https://upload.wikimedia.org https://cdn.deepseek.com; font-src data:; frame-src 'self' blob:; base-uri 'none'; form-action 'none'"
const html = [
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
  '<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
  '<style>body{font:1rem system-ui,sans-serif;background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface);max-width:52rem;margin:1.5rem auto;padding:0 1rem}h1{font-size:1.3rem}',
  css.text.replace(/<\/style/gi, '<\\/style'),
  '</style></head><body><main id="mychu-surface"></main>',
  '<!--MYCHU_SURFACE_DATA-->',
  '<script id="mychu-portable-frame" type="application/json">',
  JSON.stringify(frame).replaceAll('<', '\\u003c'),
  '</script>',
  '<script>',
  script.text.replace(/<\/script/gi, '<\\/script'),
  '</script></body></html>',
].join('\n')
await writeFile(join(root, 'dist', 'intelligent-ui-portable-template.html'), html, 'utf8')
console.log('Portable Intelligent UI runtime: ' + Buffer.byteLength(html) + ' bytes')
