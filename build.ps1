# Tests the Rust code, builds the WebAssembly module and copies the site into docs/.
# Nothing is deleted: if you remove a file from web/, remove it from docs/ too.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

cargo test --quiet
if ($LASTEXITCODE) { throw 'Tests failed' }
cargo build --release --target wasm32-unknown-unknown
if ($LASTEXITCODE) { throw 'Build failed' }

New-Item -ItemType Directory -Force docs | Out-Null
Copy-Item web/* docs -Recurse -Force
Copy-Item target/wasm32-unknown-unknown/release/ri_an.wasm docs -Force
if (-not (Test-Path docs/.nojekyll)) { New-Item -ItemType File docs/.nojekyll | Out-Null }
Write-Output 'Site ready in docs/'
