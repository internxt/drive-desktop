$ErrorActionPreference = 'Stop'
$packageJson = Get-Content "package.json" -Raw | ConvertFrom-Json
$version = $packageJson.version

$exePath = "build\Internxt-Setup-$version.exe"
$yamlPath = "build\latest.yml"
$contextMenuDllPath = "packages\context-menu\dist\internxt_context_menu.dll"
$contextMenuHostPath = "packages\context-menu\dist\internxt_context_menu_host.exe"
$contextMenuMsixPath = "packages\context-menu\dist\InternxtContextMenu.msix"
$signArtifact = Join-Path $PSScriptRoot 'sign-artifact.ps1'

# Sign the native files before generating the MSIX. The production packaging
# command deliberately does not recompile them, so these signatures are kept.
& $signArtifact -Path $contextMenuDllPath
& $signArtifact -Path $contextMenuHostPath

# The MSIX manifest publisher must exactly match its signing certificate.
# Derive it from the DLL signature so no separate GitHub variable can drift.
$contextMenuSignature = Get-AuthenticodeSignature $contextMenuDllPath

if (
    $contextMenuSignature.Status -ne "Valid" -or
    -not $contextMenuSignature.SignerCertificate
) {
    throw "The signed context-menu DLL does not have a valid signer certificate."
}

$env:WINDOWS_PACKAGE_PUBLISHER =
    $contextMenuSignature.SignerCertificate.Subject

& npm.cmd run package:context-menu:production

if ($LASTEXITCODE -ne 0) {
    throw "Production context-menu MSIX generation failed."
}

& $signArtifact -Path $contextMenuMsixPath

# Electron Builder now bundles the signed DLL, host, and MSIX into the main
# installer. Production packaging omits the development certificate.
& npx.cmd electron-builder build --publish never

if ($LASTEXITCODE -ne 0) {
    throw "Electron installer generation failed."
}

& $signArtifact -Path $exePath

$hash = (Get-FileHash $exePath -Algorithm SHA512).Hash
$bytes = [System.Convert]::FromHexString($hash)
$base64 = [System.Convert]::ToBase64String($bytes)

Write-Host "Exe base64 hash: $base64"

(Get-Content $yamlPath) `
| ForEach-Object { $_ -replace '^(\s*sha512:\s*).+', ('${1}' + $base64) } `
| Set-Content $yamlPath
