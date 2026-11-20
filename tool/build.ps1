param(
  [switch]$SkipInstall,
  [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  throw 'pnpm is required to build chat-demo.'
}

if (-not $AllowDirty) {
  $dirty = git status --porcelain
  if ($LASTEXITCODE -ne 0) { throw 'git status failed.' }
  if ($dirty) {
    throw 'Working tree is dirty. Commit or use -AllowDirty for a local development build.'
  }
}

if (-not $SkipInstall) {
  pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { throw 'pnpm install failed.' }
}

pnpm type
if ($LASTEXITCODE -ne 0) { throw 'pnpm type failed.' }

pnpm lint
if ($LASTEXITCODE -ne 0) { throw 'pnpm lint failed.' }

if (Test-Path dist) {
  Remove-Item -LiteralPath dist -Recurse -Force
}

$env:NODE_ENV = 'production'
if (-not $env:__API_ORIGIN__) {
  $env:__API_ORIGIN__ = 'https://api.deepseek.com'
}
pnpm exec rspack build -c rspack.config.ts
if ($LASTEXITCODE -ne 0) { throw 'rspack build failed.' }

node tool/build-intelligent-ui-portable.mjs
if ($LASTEXITCODE -ne 0) { throw 'portable Intelligent UI build failed.' }

node tool/build-info.mjs
if ($LASTEXITCODE -ne 0) { throw 'build-info generation failed.' }

node tool/manifest.mjs
if ($LASTEXITCODE -ne 0) { throw 'manifest generation failed.' }

Write-Host 'chat-demo build complete: dist/'
